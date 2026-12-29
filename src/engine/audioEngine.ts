import {
  clampUnit01,
  hasActiveAudioIsolation,
  processAudioIsolationBuffers,
  resolveNoiseProfile,
  resolveVocalMode,
} from '../core/audioIsolation';
import {
  applyLufsNormalization,
  clampClipFades,
  clampEqDb,
  computeDuckIntervals,
  computeFadeEnvelope,
  type DecodedChannelPair,
  DUCK_RAMP_MS,
  encodeWavFromStereoPcm,
  ENHANCE_SPEECH_SPEC,
  EQ_BANDS,
  evaluateClipVolumeDbAtMs,
  evaluateDuckScaleAtTime,
  hasVolumeAutomation,
  mixProjectAudioBuffers,
} from '../core/audioMix';
import { evaluateSpeedAtNorm } from '../core/keyframes';
import { isSafeMediaUrl } from '../core/timeline';
import type { ClipAudioSettings, CutbenchProject, MediaAsset, Track } from '../core/types';

function dbToGain(db: number): number {
  if (db <= -47.5) return 0;
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 0.0001) return -60;
  return Math.max(-60, Math.min(12, 20 * Math.log10(gain)));
}

export interface StereoMeterReading {
  leftPeak: number;  // linear 0..1+ (1 = 0 dBFS)
  rightPeak: number; // linear 0..1+
  leftRms: number;   // linear 0..1
  rightRms: number;  // linear 0..1
  peakDb: number;    // dBFS (-60..+12)
  clipped: boolean;
}

export interface MixerMeterSnapshot {
  tracks: Record<string, StereoMeterReading>;
  master: StereoMeterReading;
  isLiveAudio: boolean;
}

interface TrackAudioBus {
  eqLow: BiquadFilterNode | null;
  eqMid: BiquadFilterNode | null;
  eqHigh: BiquadFilterNode | null;
  gain: GainNode;
  panner: StereoPannerNode | null;
  splitter: ChannelSplitterNode | null;
  analyserL: AnalyserNode;
  analyserR: AnalyserNode | null;
}

const SILENT_READING: StereoMeterReading = {
  leftPeak: 0,
  rightPeak: 0,
  leftRms: 0,
  rightRms: 0,
  peakDb: -60,
  clipped: false,
};

function readAnalyserStats(analyser: AnalyserNode, scratch: Float32Array<ArrayBuffer>): { peak: number; rms: number } {
  analyser.getFloatTimeDomainData(scratch);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < scratch.length; i++) {
    const abs = Math.abs(scratch[i]);
    if (abs > peak) peak = abs;
    sumSq += scratch[i] * scratch[i];
  }
  return { peak, rms: Math.sqrt(sumSq / Math.max(1, scratch.length)) };
}

function synthesizeChannels(
  asset: MediaAsset,
  sampleRate: number
): DecodedChannelPair {
  const lengthSamples = Math.max(
    Math.floor(sampleRate * 0.5),
    Math.floor((asset.durationMs / 1000) * sampleRate)
  );
  const L = new Float32Array(lengthSamples);
  const R = new Float32Array(lengthSamples);

  if (asset.synthPreset === 'city-motion' || asset.synthPreset === 'coastal-motion') {
    return { left: L, right: R, sampleRate };
  }

  if (asset.synthPreset === 'whoosh') {
    for (let i = 0; i < lengthSamples; i++) {
      const t = i / lengthSamples;
      const env = Math.sin(Math.PI * t) * Math.exp(-t * 1.4);
      const noise = Math.sin(i * 1.732) * 0.25;
      const sweep = Math.sin(2 * Math.PI * (120 + 620 * t) * (i / sampleRate)) * 0.25;
      L[i] = (noise + sweep) * env;
      R[i] = (noise * 0.9 + sweep) * env;
    }
  } else if (asset.synthPreset === 'beat') {
    const bpm = 120;
    const beatSec = 60 / bpm;
    for (let i = 0; i < lengthSamples; i++) {
      const sec = i / sampleRate;
      const beatPos = sec % beatSec;
      const kickEnv = Math.exp(-beatPos * 14);
      const kick = Math.sin(2 * Math.PI * (55 + 90 * kickEnv) * beatPos) * kickEnv * 0.45;
      L[i] = kick;
      R[i] = kick;
    }
  } else {
    const freqs = [220, 261.63, 329.63, 392, 493.88];
    for (let i = 0; i < lengthSamples; i++) {
      const sec = i / sampleRate;
      const pulse = 0.65 + 0.35 * Math.sin(2 * Math.PI * 1.0 * sec);
      let sample = 0;
      for (let f = 0; f < freqs.length; f++) {
        sample += Math.sin(2 * Math.PI * freqs[f] * sec) * (0.07 / (f * 0.3 + 1));
      }
      L[i] = sample * pulse;
      R[i] = sample * pulse * 0.95;
    }
  }

  return { left: L, right: R, sampleRate };
}

/**
 * Generates original CC0 procedural audio buffers for built-in synth beds / SFX
 * and provides real-time Web Audio playback with live per-track gain/pan buses,
 * stereo peak metering, mic voiceover recording, and WAV encoding.
 */
export class CutbenchAudioEngine {
  private ctx: AudioContext | null = null;
  private activeSources: AudioNode[] = [];
  private trackBuses = new Map<string, TrackAudioBus>();
  private masterGain: GainNode | null = null;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private masterVolumeDb = 0;
  private masterMuted = false;
  private isPlayingAudio = false;
  private meterScratch = new Float32Array(new ArrayBuffer(256 * 4));
  private bufferCache = new Map<string, AudioBuffer>();
  private processedBufferCache = new Map<string, AudioBuffer>();
  private mediaRecorder: MediaRecorder | null = null;
  private micStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;

  private ensureContext(sampleRate = 48000): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ sampleRate });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.ensureMasterBus(this.ctx);
    return this.ctx;
  }

  private ensureMasterBus(ctx: AudioContext): GainNode {
    if (this.masterGain && this.masterAnalyserL) return this.masterGain;
    const gain = ctx.createGain();
    gain.gain.value = this.masterMuted ? 0 : Math.min(4, dbToGain(this.masterVolumeDb));

    const analyserL = ctx.createAnalyser();
    analyserL.fftSize = 256;
    let analyserR: AnalyserNode | null = null;

    if (typeof ctx.createChannelSplitter === 'function') {
      const splitter = ctx.createChannelSplitter(2);
      analyserR = ctx.createAnalyser();
      analyserR.fftSize = 256;
      gain.connect(splitter);
      splitter.connect(analyserL, 0);
      splitter.connect(analyserR, 1);
    } else {
      gain.connect(analyserL);
    }

    gain.connect(ctx.destination);
    this.masterGain = gain;
    this.masterAnalyserL = analyserL;
    this.masterAnalyserR = analyserR;
    return gain;
  }

  private ensureTrackBus(ctx: AudioContext, track: Track): TrackAudioBus {
    const existing = this.trackBuses.get(track.id);
    if (existing) return existing;

    const master = this.ensureMasterBus(ctx);
    const gain = ctx.createGain();
    let eqLow: BiquadFilterNode | null = null;
    let eqMid: BiquadFilterNode | null = null;
    let eqHigh: BiquadFilterNode | null = null;

    if (typeof ctx.createBiquadFilter === 'function') {
      eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = EQ_BANDS.low.freqHz;
      eqLow.gain.value = clampEqDb(track.eqLowDb);

      eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = EQ_BANDS.mid.freqHz;
      eqMid.Q.value = EQ_BANDS.mid.q;
      eqMid.gain.value = clampEqDb(track.eqMidDb);

      eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = EQ_BANDS.high.freqHz;
      eqHigh.gain.value = clampEqDb(track.eqHighDb);

      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(gain);
    }

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const analyserL = ctx.createAnalyser();
    analyserL.fftSize = 256;
    let splitter: ChannelSplitterNode | null = null;
    let analyserR: AnalyserNode | null = null;

    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, track.pan));
      gain.connect(panner);
      panner.connect(master);
      if (typeof ctx.createChannelSplitter === 'function') {
        splitter = ctx.createChannelSplitter(2);
        analyserR = ctx.createAnalyser();
        analyserR.fftSize = 256;
        panner.connect(splitter);
        splitter.connect(analyserL, 0);
        splitter.connect(analyserR, 1);
      } else {
        panner.connect(analyserL);
      }
    } else {
      gain.connect(master);
      gain.connect(analyserL);
    }

    const bus: TrackAudioBus = {
      eqLow,
      eqMid,
      eqHigh,
      gain,
      panner,
      splitter,
      analyserL,
      analyserR,
    };
    this.trackBuses.set(track.id, bus);
    return bus;
  }

  public setMasterVolumeDb(db: number): void {
    this.masterVolumeDb = Math.max(-48, Math.min(12, db));
    if (this.ctx && this.masterGain) {
      const target = this.masterMuted ? 0 : Math.min(4, dbToGain(this.masterVolumeDb));
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  public setMasterMuted(muted: boolean): void {
    this.masterMuted = muted;
    if (this.ctx && this.masterGain) {
      const target = this.masterMuted ? 0 : Math.min(4, dbToGain(this.masterVolumeDb));
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  public syncMasterMix(volumeDb: number, muted: boolean): void {
    this.masterVolumeDb = Math.max(-48, Math.min(12, Number.isFinite(volumeDb) ? volumeDb : 0));
    this.masterMuted = Boolean(muted);
    if (this.ctx && this.masterGain) {
      const target = this.masterMuted ? 0 : Math.min(4, dbToGain(this.masterVolumeDb));
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  public getMasterState(): { volumeDb: number; muted: boolean } {
    return { volumeDb: this.masterVolumeDb, muted: this.masterMuted };
  }

  /**
   * Smoothly updates live Web Audio gain, mute/solo, and stereo panner nodes
   * without restarting playback or interrupting audio clips.
   */
  public syncTrackMix(tracks: Track[]): void {
    if (!this.ctx) return;
    const hasSolo = tracks.some((t) => t.solo);
    const now = this.ctx.currentTime;

    for (const track of tracks) {
      const bus = this.trackBuses.get(track.id);
      if (!bus) continue;
      const audible = !track.muted && (!hasSolo || track.solo);
      const targetGain = audible ? Math.min(4, dbToGain(track.volumeDb)) : 0;
      bus.gain.gain.setTargetAtTime(targetGain, now, 0.015);
      if (bus.panner) {
        bus.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, track.pan)), now, 0.015);
      }
      if (bus.eqLow) {
        bus.eqLow.gain.setTargetAtTime(clampEqDb(track.eqLowDb), now, 0.015);
      }
      if (bus.eqMid) {
        bus.eqMid.gain.setTargetAtTime(clampEqDb(track.eqMidDb), now, 0.015);
      }
      if (bus.eqHigh) {
        bus.eqHigh.gain.setTargetAtTime(clampEqDb(track.eqHighDb), now, 0.015);
      }
    }
  }

  /**
   * Reads real stereo peak/RMS levels from active Web Audio analyser nodes.
   * When paused or before AudioContext starts, derives truthful preview levels
   * from each clip's actual waveformPeaks at the current playhead position.
   */
  public getMixerLevels(
    project: CutbenchProject,
    playheadMs: number
  ): MixerMeterSnapshot {
    const tracks: Record<string, StereoMeterReading> = {};
    const audioTracks = project.tracks.filter((t) => t.kind === 'audio' || t.kind === 'video');

    if (this.isPlayingAudio && this.ctx && this.ctx.state === 'running' && this.masterAnalyserL) {
      for (const tr of audioTracks) {
        const bus = this.trackBuses.get(tr.id);
        if (!bus) {
          tracks[tr.id] = SILENT_READING;
          continue;
        }
        const l = readAnalyserStats(bus.analyserL, this.meterScratch);
        const r = bus.analyserR
          ? readAnalyserStats(bus.analyserR, this.meterScratch)
          : l;
        const maxPeak = Math.max(l.peak, r.peak);
        tracks[tr.id] = {
          leftPeak: l.peak,
          rightPeak: r.peak,
          leftRms: l.rms,
          rightRms: r.rms,
          peakDb: gainToDb(maxPeak),
          clipped: maxPeak >= 0.99,
        };
      }
      const ml = readAnalyserStats(this.masterAnalyserL, this.meterScratch);
      const mr = this.masterAnalyserR
        ? readAnalyserStats(this.masterAnalyserR, this.meterScratch)
        : ml;
      const mMax = Math.max(ml.peak, mr.peak);
      return {
        tracks,
        master: {
          leftPeak: ml.peak,
          rightPeak: mr.peak,
          leftRms: ml.rms,
          rightRms: mr.rms,
          peakDb: gainToDb(mMax),
          clipped: mMax >= 0.99,
        },
        isLiveAudio: true,
      };
    }

    // Truthful paused/scrub preview levels from actual clip waveformPeaks + track gain/pan
    const hasSolo = audioTracks.some((t) => t.solo);
    let masterSumSqL = 0;
    let masterSumSqR = 0;

    for (const tr of audioTracks) {
      const audible = !tr.muted && (!hasSolo || tr.solo);
      if (!audible) {
        tracks[tr.id] = SILENT_READING;
        continue;
      }

      const activeClips = project.clips.filter(
        (c) =>
          c.trackId === tr.id &&
          playheadMs >= c.startMs &&
          playheadMs <= c.startMs + c.durationMs
      );

      let trPeak = 0;
      for (const clip of activeClips) {
        const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
        if (!asset || !asset.hasAudio || asset.waveformPeaks.length === 0) continue;
        const localFrac = Math.max(
          0,
          Math.min(1, (playheadMs - clip.startMs) / Math.max(1, clip.durationMs))
        );
        const peakIdx = Math.min(
          asset.waveformPeaks.length - 1,
          Math.floor(localFrac * asset.waveformPeaks.length)
        );
        const raw = Math.max(0, asset.waveformPeaks[peakIdx] ?? 0);
        const duckIntervals = computeDuckIntervals(project, clip);
        const duckScale =
          duckIntervals.length > 0 ? evaluateDuckScaleAtTime(duckIntervals, playheadMs) : 1;
        const fadeEnv = computeFadeEnvelope(
          playheadMs - clip.startMs,
          clip.durationMs,
          clip.audio.fadeInMs,
          clip.audio.fadeOutMs
        );
        const volDb = evaluateClipVolumeDbAtMs(clip, playheadMs - clip.startMs);
        const clipLin = raw * dbToGain(volDb + tr.volumeDb) * duckScale * fadeEnv;
        if (clipLin > trPeak) trPeak = clipLin;
      }

      const panAngle = ((Math.max(-1, Math.min(1, tr.pan)) + 1) * Math.PI) / 4;
      const l = trPeak * Math.cos(panAngle);
      const r = trPeak * Math.sin(panAngle);
      const maxP = Math.max(l, r);

      masterSumSqL += l * l;
      masterSumSqR += r * r;

      tracks[tr.id] = {
        leftPeak: l,
        rightPeak: r,
        leftRms: l * 0.707,
        rightRms: r * 0.707,
        peakDb: gainToDb(maxP),
        clipped: maxP >= 0.99,
      };
    }

    const effectiveMasterMuted = project.settings.masterMuted ?? this.masterMuted;
    const effectiveMasterDb = project.settings.masterVolumeDb ?? this.masterVolumeDb;
    const masterGainLin = effectiveMasterMuted ? 0 : dbToGain(effectiveMasterDb);
    const mL = Math.sqrt(masterSumSqL) * masterGainLin;
    const mR = Math.sqrt(masterSumSqR) * masterGainLin;
    const mMax = Math.max(mL, mR);

    return {
      tracks,
      master: {
        leftPeak: mL,
        rightPeak: mR,
        leftRms: mL * 0.707,
        rightRms: mR * 0.707,
        peakDb: gainToDb(mMax),
        clipped: mMax >= 0.99,
      },
      isLiveAudio: false,
    };
  }

  public stopPlayback(): void {
    this.isPlayingAudio = false;
    for (const node of this.activeSources) {
      try {
        if ('stop' in node && typeof (node as AudioBufferSourceNode).stop === 'function') {
          (node as AudioBufferSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    }
    this.activeSources = [];
  }

  public async getOrCreateAssetBuffer(asset: MediaAsset): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(asset.id)) {
      return this.bufferCache.get(asset.id)!;
    }
    const ctx = this.ensureContext();
    if (!ctx) return null;

    if (
      asset.sourceUrl &&
      (asset.kind === 'audio' || asset.kind === 'video') &&
      asset.sourceUrl.startsWith('blob:') &&
      isSafeMediaUrl(asset.sourceUrl)
    ) {
      try {
        const res = await fetch(asset.sourceUrl);
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.bufferCache.set(asset.id, decoded);
        return decoded;
      } catch {
        // Fall through to synthesis if browser cannot decode audio stream
      }
    }

    // Procedural original CC0 synthesis for built-in sound beds & SFX
    const lengthSamples = Math.max(
      ctx.sampleRate * 0.5,
      Math.floor((asset.durationMs / 1000) * ctx.sampleRate)
    );
    const buf = ctx.createBuffer(2, lengthSamples, ctx.sampleRate);
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);

    if (asset.synthPreset === 'whoosh') {
      for (let i = 0; i < lengthSamples; i++) {
        const t = i / lengthSamples;
        const env = Math.sin(Math.PI * t) * Math.exp(-t * 1.4);
        const noise = (Math.random() * 2 - 1) * 0.35;
        const sweep = Math.sin(2 * Math.PI * (120 + 620 * t) * (i / ctx.sampleRate)) * 0.25;
        L[i] = (noise + sweep) * env;
        R[i] = (noise * 0.9 + sweep) * env;
      }
    } else if (asset.synthPreset === 'beat') {
      const bpm = 120;
      const beatSec = 60 / bpm;
      for (let i = 0; i < lengthSamples; i++) {
        const sec = i / ctx.sampleRate;
        const beatPos = sec % beatSec;
        const kickEnv = Math.exp(-beatPos * 14);
        const kick = Math.sin(2 * Math.PI * (55 + 90 * kickEnv) * beatPos) * kickEnv * 0.45;
        L[i] = kick;
        R[i] = kick;
      }
    } else {
      // Warm ambient chord bed (A minor 9th harmonic)
      const freqs = [220, 261.63, 329.63, 392, 493.88];
      for (let i = 0; i < lengthSamples; i++) {
        const sec = i / ctx.sampleRate;
        const pulse = 0.65 + 0.35 * Math.sin(2 * Math.PI * 1.0 * sec);
        let sample = 0;
        for (let f = 0; f < freqs.length; f++) {
          sample += Math.sin(2 * Math.PI * freqs[f] * sec) * (0.07 / (f * 0.3 + 1));
        }
        L[i] = sample * pulse;
        R[i] = sample * pulse * 0.95;
      }
    }

    this.bufferCache.set(asset.id, buf);
    return buf;
  }

  private getProcessedClipBuffer(
    ctx: AudioContext,
    assetId: string,
    raw: AudioBuffer,
    audio: ClipAudioSettings
  ): AudioBuffer {
    if (!hasActiveAudioIsolation(audio)) return raw;
    const nr = clampUnit01(audio.noiseReduction);
    const prof = resolveNoiseProfile(audio.noiseProfile);
    const vi = clampUnit01(audio.vocalIsolation);
    const mode = resolveVocalMode(audio.vocalMode);
    const key = `${assetId}:${raw.sampleRate}:${nr.toFixed(2)}:${prof}:${vi.toFixed(2)}:${mode}`;
    const cached = this.processedBufferCache.get(key);
    if (cached) return cached;

    const srcL = raw.getChannelData(0);
    const srcR = raw.numberOfChannels > 1 ? raw.getChannelData(1) : srcL;
    const processed = processAudioIsolationBuffers(srcL, srcR, audio, raw.sampleRate);
    const out = ctx.createBuffer(2, raw.length, raw.sampleRate);
    out.getChannelData(0).set(processed.left);
    out.getChannelData(1).set(processed.right);

    if (this.processedBufferCache.size >= 16) {
      const oldest = this.processedBufferCache.keys().next().value;
      if (oldest) this.processedBufferCache.delete(oldest);
    }
    this.processedBufferCache.set(key, out);
    return out;
  }

  public async startPlayback(project: CutbenchProject, startTimeMs: number): Promise<void> {
    this.stopPlayback();
    const ctx = this.ensureContext(project.settings.sampleRate);
    if (!ctx) return;

    this.isPlayingAudio = true;

    // Ensure buses exist for all audio/video tracks and sync live mute/solo/gain/pan
    for (const tr of project.tracks) {
      if (tr.kind === 'audio' || tr.kind === 'video') {
        this.ensureTrackBus(ctx, tr);
      }
    }
    this.syncMasterMix(
      project.settings.masterVolumeDb ?? this.masterVolumeDb,
      project.settings.masterMuted ?? this.masterMuted
    );
    this.syncTrackMix(project.tracks);

    for (const clip of project.clips) {
      const track = project.tracks.find((t) => t.id === clip.trackId);
      if (!track || (track.kind !== 'audio' && track.kind !== 'video')) continue;

      const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
      if (!asset || !asset.hasAudio) continue;

      const clipEnd = clip.startMs + clip.durationMs;
      if (clipEnd <= startTimeMs) continue;

      const rawBuffer = await this.getOrCreateAssetBuffer(asset);
      if (!rawBuffer || !this.isPlayingAudio) continue;

      const buffer = this.getProcessedClipBuffer(ctx, asset.id, rawBuffer, clip.audio);
      const trackBus = this.ensureTrackBus(ctx, track);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = Math.max(0.25, Math.min(4, clip.speed.rate));

      const clipGain = ctx.createGain();
      const hasVolAuto = hasVolumeAutomation(clip);
      const baseGain = Math.max(0, Math.min(4, dbToGain(clip.audio.volumeDb)));
      const trackInput: AudioNode = trackBus.eqLow ?? trackBus.gain;

      const clipNodes: AudioNode[] = [source, clipGain];
      if (clip.audio.enhanceSpeech && typeof ctx.createBiquadFilter === 'function') {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = ENHANCE_SPEECH_SPEC.highpassFreqHz;
        hp.Q.value = ENHANCE_SPEECH_SPEC.highpassQ;

        const presence = ctx.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = ENHANCE_SPEECH_SPEC.presenceFreqHz;
        presence.Q.value = ENHANCE_SPEECH_SPEC.presenceQ;
        presence.gain.value = ENHANCE_SPEECH_SPEC.presenceGainDb;

        source.connect(hp);
        hp.connect(presence);
        presence.connect(clipGain);
        clipNodes.push(hp, presence);
      } else {
        source.connect(clipGain);
      }
      clipGain.connect(trackInput);

      const whenOffsetSec = Math.max(0, (clip.startMs - startTimeMs) / 1000);
      const offsetIntoClipMs = Math.max(0, startTimeMs - clip.startMs);
      const offsetIntoClipSec = offsetIntoClipMs / 1000;
      const sourceOffsetSec = Math.min(
        Math.max(0, buffer.duration - 0.05),
        clip.sourceInMs / 1000 + offsetIntoClipSec
      );
      const playDurationSec = Math.max(
        0.05,
        (clipEnd - Math.max(startTimeMs, clip.startMs)) / 1000
      );

      const clipPlayStartAt = ctx.currentTime + whenOffsetSec;
      const activeStartMs = Math.max(startTimeMs, clip.startMs);
      const activeEndMs = clipEnd;

      if (clip.speed.curvePoints && clip.speed.curvePoints.length >= 2) {
        const rateSteps = 16;
        for (let step = 0; step <= rateSteps; step++) {
          const frac = step / rateSteps;
          const globalMs = activeStartMs + frac * (activeEndMs - activeStartMs);
          const localNorm = Math.max(
            0,
            Math.min(1, (globalMs - clip.startMs) / Math.max(1, clip.durationMs))
          );
          const r = Math.max(0.25, Math.min(4, evaluateSpeedAtNorm(clip.speed, localNorm)));
          const atTime = clipPlayStartAt + (globalMs - activeStartMs) / 1000;
          if (step === 0) {
            source.playbackRate.setValueAtTime(r, atTime);
          } else {
            source.playbackRate.linearRampToValueAtTime(r, atTime);
          }
        }
      }

      const clampedFades = clampClipFades(
        clip.audio.fadeInMs,
        clip.audio.fadeOutMs,
        clip.durationMs
      );
      const duckIntervals = computeDuckIntervals(project, clip, activeStartMs, activeEndMs);

      if (
        !hasVolAuto &&
        clampedFades.fadeInMs <= 0 &&
        clampedFades.fadeOutMs <= 0 &&
        duckIntervals.length === 0
      ) {
        clipGain.gain.setValueAtTime(baseGain, clipPlayStartAt);
      } else {
        // Schedule piecewise linear volume automation × fade × smart-ducking envelope points without ramp conflicts
        const knots = new Set<number>([activeStartMs, activeEndMs]);
        if (clampedFades.fadeInMs > 0) {
          const t = clip.startMs + clampedFades.fadeInMs;
          if (t > activeStartMs && t < activeEndMs) knots.add(t);
        }
        if (clampedFades.fadeOutMs > 0) {
          const t = clipEnd - clampedFades.fadeOutMs;
          if (t > activeStartMs && t < activeEndMs) knots.add(t);
        }
        for (const [s, e] of duckIntervals) {
          for (const t of [s - DUCK_RAMP_MS, s, e, e + DUCK_RAMP_MS]) {
            if (t > activeStartMs && t < activeEndMs) knots.add(t);
          }
        }
        if (hasVolAuto && clip.keyframes.volumeDb) {
          const sortedVolKfs = [...clip.keyframes.volumeDb].sort((a, b) => a.timeMs - b.timeMs);
          for (let k = 0; k < sortedVolKfs.length; k++) {
            const kf = sortedVolKfs[k];
            const gt = clip.startMs + kf.timeMs;
            if (gt > activeStartMs && gt < activeEndMs) knots.add(gt);
            if (k < sortedVolKfs.length - 1) {
              const nextKf = sortedVolKfs[k + 1];
              const nextGt = clip.startMs + nextKf.timeMs;
              if (kf.easing === 'hold' && nextGt > activeStartMs && nextGt < activeEndMs) {
                if (nextGt - 2 > activeStartMs) knots.add(nextGt - 2);
              } else if (kf.easing !== 'linear' && nextGt > gt + 40) {
                const subSteps = 12;
                for (let s = 1; s < subSteps; s++) {
                  const mid = gt + ((nextGt - gt) * s) / subSteps;
                  if (mid > activeStartMs && mid < activeEndMs) knots.add(mid);
                }
              }
            }
          }
        }
        const sortedKnots = Array.from(knots).sort((a, b) => a - b);

        sortedKnots.forEach((globalMs, idx) => {
          const localMs = globalMs - clip.startMs;
          const fadeEnv = computeFadeEnvelope(
            localMs,
            clip.durationMs,
            clampedFades.fadeInMs,
            clampedFades.fadeOutMs
          );
          const duckScale =
            duckIntervals.length > 0
              ? evaluateDuckScaleAtTime(duckIntervals, globalMs)
              : 1;
          const clipGainLin = hasVolAuto
            ? Math.max(0, Math.min(4, dbToGain(evaluateClipVolumeDbAtMs(clip, localMs))))
            : baseGain;
          const val = Math.max(0, clipGainLin * fadeEnv * duckScale);
          const atTime = clipPlayStartAt + (globalMs - activeStartMs) / 1000;
          if (idx === 0) {
            clipGain.gain.setValueAtTime(val, atTime);
          } else {
            clipGain.gain.linearRampToValueAtTime(val, atTime);
          }
        });
      }

      source.start(clipPlayStartAt, sourceOffsetSec, playDurationSec);
      this.activeSources.push(...clipNodes);
    }
  }

  public async startVoiceoverRecording(
    onLevel: (level01: number) => void
  ): Promise<{ stop: () => Promise<{ url: string; durationMs: number; peaks: number[] }> }> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.micStream = stream;
    const ctx = this.ensureContext();
    const chunks: BlobPart[] = [];
    const startedAt = performance.now();
    const peaks: number[] = [];

    if (ctx) {
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      this.analyser = analyser;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const poll = () => {
        if (!this.analyser) return;
        this.analyser.getByteTimeDomainData(data);
        let maxDev = 0;
        for (let i = 0; i < data.length; i++) {
          maxDev = Math.max(maxDev, Math.abs(data[i] - 128) / 128);
        }
        peaks.push(Number(maxDev.toFixed(2)));
        onLevel(maxDev);
        if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
          requestAnimationFrame(poll);
        }
      };
      requestAnimationFrame(poll);
    }

    const recorder = new MediaRecorder(stream);
    this.mediaRecorder = recorder;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.start();

    return {
      stop: () =>
        new Promise((resolve) => {
          recorder.onstop = () => {
            const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
            const url = URL.createObjectURL(blob);
            const durationMs = Math.max(500, Math.round(performance.now() - startedAt));
            this.analyser = null;
            this.micStream?.getTracks().forEach((t) => t.stop());
            this.micStream = null;
            resolve({
              url,
              durationMs,
              peaks: peaks.length > 0 ? peaks.slice(0, 64) : [0.2, 0.5, 0.7, 0.4],
            });
          };
          recorder.stop();
        }),
    };
  }
}

/**
 * Decodes/synthesizes all active timeline audio clips, mixes to stereo at the
 * project sample rate, and applies optional EBU R128 LUFS normalization.
 */
export async function renderMixedProjectAudio(
  project: CutbenchProject,
  durationMs: number,
  normalizeLufs: boolean,
  targetLufs: -14 | -16,
  startOffsetMs = 0
): Promise<{
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  measuredLufs: number;
  outputLufs: number;
}> {
  const sampleRate = project.settings.sampleRate;
  const decodedMap = new Map<string, DecodedChannelPair>();

  let offlineCtx: OfflineAudioContext | null = null;
  if (typeof OfflineAudioContext !== 'undefined') {
    offlineCtx = new OfflineAudioContext(2, sampleRate, sampleRate);
  }

  for (const asset of project.mediaBin) {
    if (!asset.hasAudio) continue;
    if (
      offlineCtx &&
      asset.sourceUrl &&
      asset.sourceUrl.startsWith('blob:') &&
      isSafeMediaUrl(asset.sourceUrl)
    ) {
      try {
        const res = await fetch(asset.sourceUrl);
        const arr = await res.arrayBuffer();
        const decoded = await offlineCtx.decodeAudioData(arr);
        const left = new Float32Array(decoded.getChannelData(0));
        const right =
          decoded.numberOfChannels > 1
            ? new Float32Array(decoded.getChannelData(1))
            : new Float32Array(left);
        decodedMap.set(asset.id, { left, right, sampleRate: decoded.sampleRate });
        continue;
      } catch {
        // Fall back to procedural buffer if video/audio has no decodable audio track
      }
    }
    if (asset.kind === 'audio' || asset.aiGenerated) {
      decodedMap.set(asset.id, synthesizeChannels(asset, sampleRate));
    }
  }

  const mix = mixProjectAudioBuffers(project, durationMs, decodedMap, sampleRate, startOffsetMs);
  if (normalizeLufs) {
    const stats = applyLufsNormalization(mix.left, mix.right, sampleRate, targetLufs);
    return {
      left: mix.left,
      right: mix.right,
      sampleRate,
      measuredLufs: stats.measuredLufs,
      outputLufs: stats.outputLufs,
    };
  }

  return {
    left: mix.left,
    right: mix.right,
    sampleRate,
    measuredLufs: -23,
    outputLufs: -23,
  };
}

/**
 * Encodes a mixed and optionally LUFS-normalized stereo WAV Blob.
 */
export async function encodeMixedWavFromProject(
  project: CutbenchProject,
  durationMs: number,
  normalizeLufs = true,
  targetLufs: -14 | -16 = -14,
  startOffsetMs = 0
): Promise<Blob> {
  const mix = await renderMixedProjectAudio(
    project,
    durationMs,
    normalizeLufs,
    targetLufs,
    startOffsetMs
  );
  return encodeWavFromStereoPcm(mix.left, mix.right, mix.sampleRate);
}

/**
 * Synchronous fallback WAV encoder preserved for unit compatibility.
 */
export function encodeWavFromProject(project: CutbenchProject, durationMs: number): Blob {
  const sampleRate = project.settings.sampleRate;
  const totalSamples = Math.max(sampleRate, Math.floor((durationMs / 1000) * sampleRate));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const sec = i / sampleRate;
    const env = Math.min(1, sec * 2) * Math.min(1, (durationMs / 1000 - sec) * 2);
    const val = Math.sin(2 * Math.PI * 220 * sec) * 0.15 * Math.max(0, env);
    left[i] = val;
    right[i] = val;
  }
  return encodeWavFromStereoPcm(left, right, sampleRate);
}
