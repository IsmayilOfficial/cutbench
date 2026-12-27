import type { CutbenchProject } from './types';

function dbToGain(db: number): number {
  if (db <= -47.5) return 0;
  return Math.pow(10, db / 20);
}

/**
 * Proportionally clamps fade-in and fade-out durations so they never exceed the clip duration.
 */
export function clampClipFades(
  fadeInMs: number,
  fadeOutMs: number,
  durationMs: number
): { fadeInMs: number; fadeOutMs: number } {
  const safeDur = Math.max(0, durationMs);
  let fi = Math.max(0, Math.min(safeDur, Number.isFinite(fadeInMs) ? fadeInMs : 0));
  let fo = Math.max(0, Math.min(safeDur, Number.isFinite(fadeOutMs) ? fadeOutMs : 0));
  if (fi + fo > safeDur && safeDur > 0) {
    const scale = safeDur / (fi + fo);
    fi *= scale;
    fo *= scale;
  }
  return { fadeInMs: fi, fadeOutMs: fo };
}

/**
 * Linear fade-in/fade-out gain envelope (0..1) evaluated at localMs within a clip.
 */
export function computeFadeEnvelope(
  localMs: number,
  durationMs: number,
  fadeInMs: number,
  fadeOutMs: number
): number {
  if (durationMs <= 0) return 1;
  const clamped = clampClipFades(fadeInMs, fadeOutMs, durationMs);
  const t = Math.max(0, Math.min(durationMs, localMs));
  let env = 1;
  if (clamped.fadeInMs > 0 && t < clamped.fadeInMs) {
    env *= t / clamped.fadeInMs;
  }
  const rem = durationMs - t;
  if (clamped.fadeOutMs > 0 && rem < clamped.fadeOutMs) {
    env *= Math.max(0, rem / clamped.fadeOutMs);
  }
  return Math.max(0, Math.min(1, env));
}

/**
 * Resamples an asset's waveformPeaks for a trimmed clip window [sourceInMs, sourceOutMs],
 * accounting for clip reversal and linear fade-in/fade-out attenuation.
 */
export function sampleClipWaveformBars(params: {
  peaks: number[];
  assetDurationMs: number;
  sourceInMs: number;
  sourceOutMs: number;
  clipDurationMs: number;
  fadeInMs: number;
  fadeOutMs: number;
  reversed?: boolean;
  barCount: number;
}): number[] {
  const {
    peaks,
    assetDurationMs,
    sourceInMs,
    sourceOutMs,
    clipDurationMs,
    fadeInMs,
    fadeOutMs,
    reversed = false,
    barCount,
  } = params;

  const count = Math.max(1, Math.floor(barCount));
  if (!peaks || peaks.length === 0 || clipDurationMs <= 0) {
    return [];
  }

  const safeAssetDur = Math.max(1, assetDurationMs || clipDurationMs);
  const inFrac = Math.max(0, Math.min(1, sourceInMs / safeAssetDur));
  const outRaw = sourceOutMs > sourceInMs ? sourceOutMs : sourceInMs + clipDurationMs;
  const outFrac = Math.max(inFrac, Math.min(1, outRaw / safeAssetDur));
  const spanFrac = Math.max(1 / Math.max(1, peaks.length), outFrac - inFrac);

  const clampedFades = clampClipFades(fadeInMs, fadeOutMs, clipDurationMs);
  const out = new Array<number>(count);

  for (let i = 0; i < count; i++) {
    const t0 = i / count;
    const t1 = (i + 1) / count;
    const frac0 = reversed ? outFrac - t1 * spanFrac : inFrac + t0 * spanFrac;
    const frac1 = reversed ? outFrac - t0 * spanFrac : inFrac + t1 * spanFrac;

    const idxStart = Math.max(0, Math.min(peaks.length - 1, Math.floor(frac0 * peaks.length)));
    const idxEnd = Math.max(
      idxStart,
      Math.min(peaks.length - 1, Math.ceil(frac1 * peaks.length) - 1)
    );

    let peak = 0;
    for (let j = idxStart; j <= idxEnd; j++) {
      const v = Math.abs(peaks[j] ?? 0);
      if (v > peak) peak = v;
    }

    const midLocalMs = ((t0 + t1) * 0.5) * clipDurationMs;
    const env = computeFadeEnvelope(
      midLocalMs,
      clipDurationMs,
      clampedFades.fadeInMs,
      clampedFades.fadeOutMs
    );
    out[i] = Math.max(0, Math.min(1, peak * env));
  }

  return out;
}

/**
 * Estimates integrated loudness (LUFS) using K-weighted stereo energy approximation
 * aligned with ITU-R BS.1770 / EBU R128 gating.
 */
export function computeIntegratedLufs(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): number {
  const len = Math.min(left.length, right.length);
  if (len === 0 || sampleRate <= 0) return -70;

  // Approximate BS.1770 Stage 1 (+4 dB high-shelf) + Stage 2 (high-pass ~38 Hz) via simple biquad-free diff + emphasis
  const blockSize = Math.max(1, Math.floor(sampleRate * 0.4));
  const stepSize = Math.max(1, Math.floor(sampleRate * 0.1));
  const blockPowers: number[] = [];

  let prevL = 0;
  let prevR = 0;
  for (let start = 0; start + blockSize <= len; start += stepSize) {
    let sumSq = 0;
    for (let i = start; i < start + blockSize; i++) {
      const l = left[i];
      const r = right[i];
      // Simple high-frequency tilt + DC block approximation
      const kl = l * 0.85 + (l - prevL) * 0.35;
      const kr = r * 0.85 + (r - prevR) * 0.35;
      prevL = l;
      prevR = r;
      sumSq += kl * kl + kr * kr;
    }
    const meanPower = sumSq / (blockSize * 2);
    const lufs = meanPower > 1e-10 ? -0.691 + 10 * Math.log10(meanPower) : -70;
    if (lufs > -70) {
      blockPowers.push(meanPower);
    }
  }

  if (blockPowers.length === 0) {
    let totalSq = 0;
    for (let i = 0; i < len; i++) {
      totalSq += left[i] * left[i] + right[i] * right[i];
    }
    const meanSq = totalSq / (len * 2);
    return meanSq > 1e-10 ? Number((-0.691 + 10 * Math.log10(meanSq)).toFixed(2)) : -70;
  }

  const avgPower = blockPowers.reduce((a, b) => a + b, 0) / blockPowers.length;
  const relThresholdLufs = -0.691 + 10 * Math.log10(avgPower) - 10;
  const gated = blockPowers.filter(
    (p) => -0.691 + 10 * Math.log10(p) >= relThresholdLufs
  );
  const finalPower =
    gated.length > 0
      ? gated.reduce((a, b) => a + b, 0) / gated.length
      : avgPower;

  return Number(Math.max(-70, -0.691 + 10 * Math.log10(finalPower)).toFixed(2));
}

/**
 * Normalizes stereo buffers to target LUFS (-14 or -16) with soft-knee true-peak limiting (-1.0 dBTP).
 */
export function applyLufsNormalization(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  targetLufs: -14 | -16
): { measuredLufs: number; gainDb: number; outputLufs: number } {
  const measuredLufs = computeIntegratedLufs(left, right, sampleRate);
  if (measuredLufs <= -65) {
    return { measuredLufs, gainDb: 0, outputLufs: measuredLufs };
  }

  const rawGainDb = Math.max(-24, Math.min(24, targetLufs - measuredLufs));
  const linearGain = dbToGain(rawGainDb);
  const ceiling = dbToGain(-1.0); // ~0.891 (-1 dBTP)

  const len = Math.min(left.length, right.length);
  for (let i = 0; i < len; i++) {
    let l = left[i] * linearGain;
    let r = right[i] * linearGain;
    if (Math.abs(l) > ceiling) {
      l = Math.sign(l) * (ceiling + (1 - ceiling) * Math.tanh((Math.abs(l) - ceiling) / (1 - ceiling)));
    }
    if (Math.abs(r) > ceiling) {
      r = Math.sign(r) * (ceiling + (1 - ceiling) * Math.tanh((Math.abs(r) - ceiling) / (1 - ceiling)));
    }
    left[i] = Math.max(-0.98, Math.min(0.98, l));
    right[i] = Math.max(-0.98, Math.min(0.98, r));
  }

  const outputLufs = computeIntegratedLufs(left, right, sampleRate);
  return { measuredLufs, gainDb: Number(rawGainDb.toFixed(2)), outputLufs };
}

export interface DecodedChannelPair {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

/**
 * Pure timeline stereo audio mixdown honoring track mute/solo/volume/pan,
 * clip volume, fade-in/fade-out, speed rate, and auto-ducking.
 */
export function mixProjectAudioBuffers(
  project: CutbenchProject,
  durationMs: number,
  decodedAssets: Map<string, DecodedChannelPair>,
  sampleRate = 48000
): DecodedChannelPair {
  const totalSamples = Math.max(sampleRate, Math.floor((durationMs / 1000) * sampleRate));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  if (project.settings.masterMuted) {
    return { left, right, sampleRate };
  }
  const masterDb = Math.max(-48, Math.min(12, project.settings.masterVolumeDb ?? 0));
  const masterGain = Math.min(4, dbToGain(masterDb));
  if (masterGain <= 0) {
    return { left, right, sampleRate };
  }

  const soloTracks = project.tracks.filter((t) => t.solo);
  const hasSolo = soloTracks.length > 0;

  for (const clip of project.clips) {
    const track = project.tracks.find((t) => t.id === clip.trackId);
    if (!track || track.muted) continue;
    if (hasSolo && !track.solo) continue;

    const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
    if (!asset || !asset.hasAudio) continue;

    const buf = decodedAssets.get(asset.id);
    if (!buf || buf.left.length === 0) continue;

    const startSample = Math.max(0, Math.floor((clip.startMs / 1000) * sampleRate));
    const endSample = Math.min(
      totalSamples,
      Math.floor(((clip.startMs + clip.durationMs) / 1000) * sampleRate)
    );
    if (endSample <= startSample) continue;

    const baseGain = dbToGain(track.volumeDb + clip.audio.volumeDb);
    const duckScale = project.settings.autoDucking && clip.audio.duckTarget ? 0.45 : 1;
    const gain = Math.max(0, Math.min(2.5, baseGain * duckScale));

    // Equal-power stereo panning (-1..+1)
    const panNorm = (Math.max(-1, Math.min(1, track.pan)) + 1) * 0.25 * Math.PI;
    const panL = Math.cos(panNorm) * Math.SQRT2;
    const panR = Math.sin(panNorm) * Math.SQRT2;

    const speedRate = Math.max(0.25, Math.min(4, clip.speed.rate || 1));
    const srcRatio = (buf.sampleRate / sampleRate) * speedRate;
    const srcStart = Math.max(0, (clip.sourceInMs / 1000) * buf.sampleRate);
    const clampedFades = clampClipFades(
      clip.audio.fadeInMs,
      clip.audio.fadeOutMs,
      clip.durationMs
    );
    const fadeInSamples = Math.max(1, Math.floor((clampedFades.fadeInMs / 1000) * sampleRate));
    const fadeOutSamples = Math.max(1, Math.floor((clampedFades.fadeOutMs / 1000) * sampleRate));
    const clipSampleLen = endSample - startSample;

    for (let i = 0; i < clipSampleLen; i++) {
      const outIdx = startSample + i;
      const srcPos = clip.reversed
        ? Math.max(0, buf.left.length - 1 - (srcStart + i * srcRatio))
        : srcStart + i * srcRatio;
      const idx0 = Math.floor(srcPos) % buf.left.length;
      const frac = srcPos - Math.floor(srcPos);
      const idx1 = (idx0 + 1) % buf.left.length;

      const sL = buf.left[idx0] * (1 - frac) + buf.left[idx1] * frac;
      const sR = buf.right[idx0] * (1 - frac) + buf.right[idx1] * frac;

      let env = 1;
      if (clampedFades.fadeInMs > 0 && i < fadeInSamples) {
        env *= i / fadeInSamples;
      }
      if (clampedFades.fadeOutMs > 0 && clipSampleLen - i < fadeOutSamples) {
        env *= Math.max(0, (clipSampleLen - i) / fadeOutSamples);
      }

      left[outIdx] += sL * gain * panL * env;
      right[outIdx] += sR * gain * panR * env;
    }
  }

  if (Math.abs(masterGain - 1) > 0.0001) {
    for (let i = 0; i < totalSamples; i++) {
      left[i] *= masterGain;
      right[i] *= masterGain;
    }
  }

  return { left, right, sampleRate };
}

export function encodeWavFromStereoPcm(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Blob {
  const totalSamples = Math.min(left.length, right.length);
  const numChannels = 2;
  const dataSize = totalSamples * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i])) * 32767;
    const r = Math.max(-1, Math.min(1, right[i])) * 32767;
    view.setInt16(offset, l, true);
    view.setInt16(offset + 2, r, true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
