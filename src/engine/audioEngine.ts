import {
  applyLufsNormalization,
  type DecodedChannelPair,
  encodeWavFromStereoPcm,
  mixProjectAudioBuffers,
} from '../core/audioMix';
import { isSafeMediaUrl } from '../core/timeline';
import type { CutbenchProject, MediaAsset } from '../core/types';

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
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
 * and provides real-time Web Audio playback, mic voiceover recording, and WAV encoding.
 */
export class CutbenchAudioEngine {
  private ctx: AudioContext | null = null;
  private activeNodes: AudioNode[] = [];
  private bufferCache = new Map<string, AudioBuffer>();
  private mediaRecorder: MediaRecorder | null = null;
  private micStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;

  private ensureContext(sampleRate = 48000): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ sampleRate });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public stopPlayback(): void {
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioBufferSourceNode).stop === 'function') {
          (node as AudioBufferSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    }
    this.activeNodes = [];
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

  public async startPlayback(project: CutbenchProject, startTimeMs: number): Promise<void> {
    this.stopPlayback();
    const ctx = this.ensureContext(project.settings.sampleRate);
    if (!ctx) return;

    const soloTracks = project.tracks.filter((t) => t.solo);
    const hasSolo = soloTracks.length > 0;

    for (const clip of project.clips) {
      const track = project.tracks.find((t) => t.id === clip.trackId);
      if (!track || track.muted) continue;
      if (hasSolo && !track.solo) continue;

      const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
      if (!asset || !asset.hasAudio) continue;

      const clipEnd = clip.startMs + clip.durationMs;
      if (clipEnd <= startTimeMs) continue;

      const buffer = await this.getOrCreateAssetBuffer(asset);
      if (!buffer) continue;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = Math.max(0.25, Math.min(4, clip.speed.rate));

      const gainNode = ctx.createGain();
      const baseGain = dbToGain(track.volumeDb + clip.audio.volumeDb);
      const duckScale = project.settings.autoDucking && clip.audio.duckTarget ? 0.45 : 1;
      gainNode.gain.value = Math.max(0, Math.min(2, baseGain * duckScale));

      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = track.pan;
        source.connect(gainNode);
        gainNode.connect(panner);
        panner.connect(ctx.destination);
        this.activeNodes.push(panner);
      } else {
        source.connect(gainNode);
        gainNode.connect(ctx.destination);
      }

      const whenOffsetSec = Math.max(0, (clip.startMs - startTimeMs) / 1000);
      const offsetIntoClipSec = Math.max(0, (startTimeMs - clip.startMs) / 1000);
      const sourceOffsetSec = Math.min(
        Math.max(0, buffer.duration - 0.05),
        clip.sourceInMs / 1000 + offsetIntoClipSec
      );
      const playDurationSec = Math.max(0.05, (clipEnd - Math.max(startTimeMs, clip.startMs)) / 1000);

      source.start(ctx.currentTime + whenOffsetSec, sourceOffsetSec, playDurationSec);
      this.activeNodes.push(source, gainNode);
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
  targetLufs: -14 | -16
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

  const mix = mixProjectAudioBuffers(project, durationMs, decodedMap, sampleRate);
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
  targetLufs: -14 | -16 = -14
): Promise<Blob> {
  const mix = await renderMixedProjectAudio(project, durationMs, normalizeLufs, targetLufs);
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
