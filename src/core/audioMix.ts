import { createClipAudioIsolationProcessor } from './audioIsolation';
import { evaluateKeyframes, evaluateSpeedAtNorm } from './keyframes';
import type { CutbenchProject, EasingType, Keyframe, TimelineClip } from './types';

function dbToGain(db: number): number {
  if (db <= -47.5) return 0;
  return Math.pow(10, db / 20);
}

export const VOLUME_DB_MIN = -48;
export const VOLUME_DB_MAX = 12;
export const VOLUME_DB_UNITY = 0;

export interface VolumeAutomationNode {
  id: string;
  timeMs: number;
  db: number;
  xFrac: number;
  yFrac: number;
  easing: EasingType;
  bezier?: [number, number, number, number];
}

export interface VolumeEasingPreset {
  id: string;
  label: string;
  easing: EasingType;
  bezier?: [number, number, number, number];
}

export const VOLUME_EASING_PRESETS: VolumeEasingPreset[] = [
  { id: 'linear', label: 'Linear', easing: 'linear', bezier: [0, 0, 1, 1] },
  { id: 'easeIn', label: 'Ease In', easing: 'easeIn', bezier: [0.42, 0, 1, 1] },
  { id: 'easeOut', label: 'Ease Out', easing: 'easeOut', bezier: [0, 0, 0.58, 1] },
  { id: 'easeInOut', label: 'In-Out', easing: 'easeInOut', bezier: [0.42, 0, 0.58, 1] },
  { id: 'smoothS', label: 'Smooth S', easing: 'bezier', bezier: [0.65, 0, 0.35, 1] },
  { id: 'fastDip', label: 'Fast Dip', easing: 'bezier', bezier: [0.16, 1, 0.3, 1] },
  { id: 'slowRise', label: 'Slow Rise', easing: 'bezier', bezier: [0.7, 0, 0.84, 0] },
  { id: 'hold', label: 'Hold', easing: 'hold' },
];

export function clampVolumeBezier(
  bezier: [number, number, number, number]
): [number, number, number, number] {
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0)) * 100) / 100;
  return [c(bezier[0]), c(bezier[1]), c(bezier[2]), c(bezier[3])];
}

export function getVolumeEasingBezier(
  easing: EasingType,
  custom?: [number, number, number, number]
): [number, number, number, number] {
  switch (easing) {
    case 'linear':
      return [0, 0, 1, 1];
    case 'easeIn':
      return [0.42, 0, 1, 1];
    case 'easeOut':
      return [0, 0, 0.58, 1];
    case 'easeInOut':
      return [0.42, 0, 0.58, 1];
    case 'bezier':
      return custom ? clampVolumeBezier(custom) : [0.42, 0, 0.58, 1];
    case 'hold':
      return [1, 0, 1, 0];
  }
}

export function formatVolumeEasingLabel(easing: EasingType): string {
  switch (easing) {
    case 'linear':
      return 'Linear';
    case 'easeIn':
      return 'Ease In';
    case 'easeOut':
      return 'Ease Out';
    case 'easeInOut':
      return 'In-Out';
    case 'bezier':
      return 'Bezier';
    case 'hold':
      return 'Hold';
  }
}

export function clampVolumeDb(db: number | undefined | null): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) return 0;
  const clamped = Math.max(VOLUME_DB_MIN, Math.min(VOLUME_DB_MAX, db));
  return Math.round(clamped * 10) / 10;
}

export function formatVolumeDb(db: number): string {
  const safe = clampVolumeDb(db);
  if (safe <= -47.5) return '-∞ dB';
  if (Math.abs(safe) < 0.05) return '0.0 dB';
  return `${safe > 0 ? '+' : ''}${safe.toFixed(1)} dB`;
}

/**
 * Maps clip volume in dB (-48..+12) to normalized vertical position (0 = top/+12 dB, 1 = bottom/-48 dB).
 */
export function volumeDbToNormY(db: number): number {
  const safe = clampVolumeDb(db);
  return (VOLUME_DB_MAX - safe) / (VOLUME_DB_MAX - VOLUME_DB_MIN);
}

/**
 * Inverse mapping from normalized vertical position (0 = top/+12 dB, 1 = bottom/-48 dB) to dB.
 */
export function normYToVolumeDb(normY: number): number {
  const u = Math.max(0, Math.min(1, Number.isFinite(normY) ? normY : volumeDbToNormY(0)));
  return clampVolumeDb(VOLUME_DB_MAX - u * (VOLUME_DB_MAX - VOLUME_DB_MIN));
}

export function hasVolumeAutomation(clip: TimelineClip): boolean {
  return Boolean(clip.keyframes?.volumeDb && clip.keyframes.volumeDb.length > 0);
}

export function evaluateClipVolumeDbAtMs(clip: TimelineClip, localMs: number): number {
  return clampVolumeDb(
    evaluateKeyframes(clip.keyframes?.volumeDb, localMs, clip.audio.volumeDb)
  );
}

/**
 * Builds normalized automation node points and an edge-to-edge polyline spanning [0..1] across a clip.
 */
export function buildVolumeAutomationGeometry(clip: TimelineClip): {
  nodes: VolumeAutomationNode[];
  polyline: Array<{ xFrac: number; yFrac: number; db: number; timeMs: number }>;
  isAutomated: boolean;
} {
  const dur = Math.max(1, clip.durationMs);
  const kfs = clip.keyframes?.volumeDb;
  if (!kfs || kfs.length === 0) {
    const db = clampVolumeDb(clip.audio.volumeDb);
    const yFrac = volumeDbToNormY(db);
    return {
      nodes: [],
      polyline: [
        { xFrac: 0, yFrac, db, timeMs: 0 },
        { xFrac: 1, yFrac, db, timeMs: clip.durationMs },
      ],
      isAutomated: false,
    };
  }

  const sorted = [...kfs].sort((a, b) => a.timeMs - b.timeMs);
  const nodes: VolumeAutomationNode[] = sorted.map((kf) => {
    const timeMs = Math.max(0, Math.min(clip.durationMs, kf.timeMs));
    const db = clampVolumeDb(kf.value);
    return {
      id: kf.id,
      timeMs,
      db,
      xFrac: timeMs / dur,
      yFrac: volumeDbToNormY(db),
      easing: kf.easing,
      bezier: kf.bezier ? clampVolumeBezier(kf.bezier) : undefined,
    };
  });

  const polyline: Array<{ xFrac: number; yFrac: number; db: number; timeMs: number }> = [];
  if (nodes[0].xFrac > 0.0005) {
    polyline.push({ xFrac: 0, yFrac: nodes[0].yFrac, db: nodes[0].db, timeMs: 0 });
  }
  for (let i = 0; i < nodes.length; i++) {
    const n0 = nodes[i];
    polyline.push({ xFrac: n0.xFrac, yFrac: n0.yFrac, db: n0.db, timeMs: n0.timeMs });
    if (i < nodes.length - 1) {
      const n1 = nodes[i + 1];
      if (n0.easing === 'hold') {
        polyline.push({ xFrac: n1.xFrac, yFrac: n0.yFrac, db: n0.db, timeMs: n1.timeMs });
      } else if (n0.easing !== 'linear' && n1.timeMs - n0.timeMs > 20) {
        const steps = 16;
        for (let s = 1; s < steps; s++) {
          const tMs = n0.timeMs + ((n1.timeMs - n0.timeMs) * s) / steps;
          const db = evaluateClipVolumeDbAtMs(clip, tMs);
          polyline.push({ xFrac: tMs / dur, yFrac: volumeDbToNormY(db), db, timeMs: tMs });
        }
      }
    }
  }
  const last = nodes[nodes.length - 1];
  if (last.xFrac < 0.9995) {
    polyline.push({ xFrac: 1, yFrac: last.yFrac, db: last.db, timeMs: clip.durationMs });
  }

  return { nodes, polyline, isAutomated: true };
}

export function upsertVolumeKeyframe(
  clip: TimelineClip,
  timeMs: number,
  db: number,
  id?: string,
  mergeToleranceMs = 30
): { clip: TimelineClip; nodeId: string } {
  const safeTime = Math.round(Math.max(0, Math.min(clip.durationMs, timeMs)));
  const safeDb = clampVolumeDb(db);
  const existing = clip.keyframes?.volumeDb ?? [];

  const nearIdx = existing.findIndex(
    (kf) => Math.abs(kf.timeMs - safeTime) <= mergeToleranceMs
  );
  if (nearIdx !== -1) {
    const target = existing[nearIdx];
    const nextList = existing
      .map((kf, idx) => (idx === nearIdx ? { ...kf, timeMs: safeTime, value: safeDb } : kf))
      .sort((a, b) => a.timeMs - b.timeMs);
    return {
      nodeId: target.id,
      clip: {
        ...clip,
        audio: nextList.length === 1 ? { ...clip.audio, volumeDb: safeDb } : clip.audio,
        keyframes: { ...clip.keyframes, volumeDb: nextList },
      },
    };
  }

  const nodeId = id ?? `kf_vol_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const newKf: Keyframe = {
    id: nodeId,
    timeMs: safeTime,
    value: safeDb,
    easing: 'linear',
  };
  const nextList = [...existing, newKf].sort((a, b) => a.timeMs - b.timeMs);
  return {
    nodeId,
    clip: {
      ...clip,
      audio: nextList.length === 1 ? { ...clip.audio, volumeDb: safeDb } : clip.audio,
      keyframes: { ...clip.keyframes, volumeDb: nextList },
    },
  };
}

export function moveVolumeKeyframe(
  clip: TimelineClip,
  keyframeId: string,
  nextTimeMs: number,
  nextDb: number
): TimelineClip {
  const existing = clip.keyframes?.volumeDb;
  if (!existing || existing.length === 0) return clip;
  const safeTime = Math.round(Math.max(0, Math.min(clip.durationMs, nextTimeMs)));
  const safeDb = clampVolumeDb(nextDb);
  const nextList = existing
    .map((kf) => (kf.id === keyframeId ? { ...kf, timeMs: safeTime, value: safeDb } : kf))
    .sort((a, b) => a.timeMs - b.timeMs);
  return {
    ...clip,
    audio: nextList.length === 1 ? { ...clip.audio, volumeDb: safeDb } : clip.audio,
    keyframes: { ...clip.keyframes, volumeDb: nextList },
  };
}

export function removeVolumeKeyframe(clip: TimelineClip, keyframeId: string): TimelineClip {
  const existing = clip.keyframes?.volumeDb;
  if (!existing || existing.length === 0) return clip;
  const removed = existing.find((kf) => kf.id === keyframeId);
  const nextList = existing.filter((kf) => kf.id !== keyframeId);
  return {
    ...clip,
    audio:
      nextList.length === 0 && removed
        ? { ...clip.audio, volumeDb: clampVolumeDb(removed.value) }
        : clip.audio,
    keyframes: { ...clip.keyframes, volumeDb: nextList },
  };
}

export function shiftClipVolumeFromBase(
  origClip: TimelineClip,
  deltaDb: number,
  snapToUnity = false
): TimelineClip {
  const existing = origClip.keyframes?.volumeDb;
  if (!existing || existing.length === 0) {
    let nextDb = clampVolumeDb(origClip.audio.volumeDb + deltaDb);
    if (snapToUnity && Math.abs(nextDb) <= 0.8) nextDb = 0;
    return {
      ...origClip,
      audio: { ...origClip.audio, volumeDb: nextDb },
    };
  }

  let effectiveDelta = deltaDb;
  if (snapToUnity) {
    const avg = existing.reduce((sum, kf) => sum + kf.value, 0) / existing.length;
    if (Math.abs(avg + deltaDb) <= 0.8) effectiveDelta = -avg;
  }

  const nextList = existing.map((kf) => ({
    ...kf,
    value: clampVolumeDb(kf.value + effectiveDelta),
  }));
  return {
    ...origClip,
    audio: {
      ...origClip.audio,
      volumeDb: clampVolumeDb(origClip.audio.volumeDb + effectiveDelta),
    },
    keyframes: { ...origClip.keyframes, volumeDb: nextList },
  };
}

export function clearClipVolumeAutomation(
  clip: TimelineClip,
  resetToUnity = false
): TimelineClip {
  return {
    ...clip,
    audio: resetToUnity ? { ...clip.audio, volumeDb: 0 } : clip.audio,
    keyframes: { ...clip.keyframes, volumeDb: [] },
  };
}

export function setVolumeKeyframeEasing(
  clip: TimelineClip,
  keyframeId: string,
  easing: EasingType,
  bezier?: [number, number, number, number]
): TimelineClip {
  const existing = clip.keyframes?.volumeDb;
  if (!existing || existing.length === 0) return clip;
  const nextBezier =
    easing === 'bezier'
      ? clampVolumeBezier(bezier ?? getVolumeEasingBezier('bezier'))
      : undefined;
  const nextList = existing.map((kf) =>
    kf.id === keyframeId ? { ...kf, easing, bezier: nextBezier } : kf
  );
  return {
    ...clip,
    keyframes: { ...clip.keyframes, volumeDb: nextList },
  };
}

export function setAllVolumeKeyframesEasing(
  clip: TimelineClip,
  easing: EasingType,
  bezier?: [number, number, number, number]
): TimelineClip {
  const existing = clip.keyframes?.volumeDb;
  if (!existing || existing.length === 0) return clip;
  const nextBezier =
    easing === 'bezier'
      ? clampVolumeBezier(bezier ?? getVolumeEasingBezier('bezier'))
      : undefined;
  const nextList = existing.map((kf) => ({ ...kf, easing, bezier: nextBezier }));
  return {
    ...clip,
    keyframes: { ...clip.keyframes, volumeDb: nextList },
  };
}

/**
 * Computes normalized timeline overlay coordinates for a volume segment's P1 and P2 Bezier handles.
 */
export function getSegmentBezierHandleFracs(
  n0: VolumeAutomationNode,
  n1: VolumeAutomationNode
): {
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  bezier: [number, number, number, number];
} {
  const bezier = getVolumeEasingBezier(n0.easing, n0.bezier);
  const dx = n1.xFrac - n0.xFrac;
  const dy = n1.yFrac - n0.yFrac;
  return {
    p1x: n0.xFrac + bezier[0] * dx,
    p1y: n0.yFrac + bezier[1] * dy,
    p2x: n0.xFrac + bezier[2] * dx,
    p2y: n0.yFrac + bezier[3] * dy,
    bezier,
  };
}

/**
 * Converts a dragged inline Bezier handle position (in clip-normalized 0..1 coordinates)
 * back into a clamped cubic-bezier tuple [x1, y1, x2, y2].
 */
export function updateSegmentBezierFromHandleFrac(
  n0: VolumeAutomationNode,
  n1: VolumeAutomationNode,
  currentBezier: [number, number, number, number],
  handle: 'p1' | 'p2',
  dragXFrac: number,
  dragYFrac: number
): [number, number, number, number] {
  const dx = n1.xFrac - n0.xFrac;
  const dy = n1.yFrac - n0.yFrac;
  const nx = Math.abs(dx) > 1e-4 ? (dragXFrac - n0.xFrac) / dx : handle === 'p1' ? 0 : 1;
  const ny =
    Math.abs(dy) > 0.005
      ? (dragYFrac - n0.yFrac) / dy
      : handle === 'p1'
      ? currentBezier[1]
      : currentBezier[3];
  const next: [number, number, number, number] =
    handle === 'p1'
      ? [nx, ny, currentBezier[2], currentBezier[3]]
      : [currentBezier[0], currentBezier[1], nx, ny];
  return clampVolumeBezier(next);
}

export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;

export const EQ_BANDS = {
  low: { freqHz: 120, q: Math.SQRT1_2, label: 'LO' },
  mid: { freqHz: 1000, q: 1.0, label: 'MID' },
  high: { freqHz: 6000, q: Math.SQRT1_2, label: 'HI' },
} as const;

export const ENHANCE_SPEECH_SPEC = {
  highpassFreqHz: 90,
  highpassQ: Math.SQRT1_2,
  presenceFreqHz: 3200,
  presenceQ: 1.1,
  presenceGainDb: 3.5,
} as const;

export const DUCK_GAIN_SCALE = 0.38;
export const DUCK_RAMP_MS = 120;

export interface TrackEqPreset {
  id: 'flat' | 'voice' | 'warm' | 'bright';
  label: string;
  eqLowDb: number;
  eqMidDb: number;
  eqHighDb: number;
}

export const TRACK_EQ_PRESETS: TrackEqPreset[] = [
  { id: 'flat', label: 'Flat', eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 },
  { id: 'voice', label: 'Voice', eqLowDb: -4, eqMidDb: 3, eqHighDb: 2.5 },
  { id: 'warm', label: 'Warm', eqLowDb: 3.5, eqMidDb: 1, eqHighDb: -2.5 },
  { id: 'bright', label: 'Bright', eqLowDb: -2, eqMidDb: 1.5, eqHighDb: 4.5 },
];

export function clampEqDb(db: number | undefined | null): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) return 0;
  return Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Math.round(db * 2) / 2));
}

export function hasActiveTrackEq(
  eqLowDb?: number,
  eqMidDb?: number,
  eqHighDb?: number
): boolean {
  return (
    Math.abs(clampEqDb(eqLowDb)) > 0.05 ||
    Math.abs(clampEqDb(eqMidDb)) > 0.05 ||
    Math.abs(clampEqDb(eqHighDb)) > 0.05
  );
}

export type BiquadType = 'lowshelf' | 'peaking' | 'highshelf' | 'highpass';

export interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface BiquadState {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

export function createBiquadState(): BiquadState {
  return { x1: 0, x2: 0, y1: 0, y2: 0 };
}

/**
 * Computes normalized RBJ Audio EQ Cookbook biquad filter coefficients matching
 * Web Audio API BiquadFilterNode (with S=1 shelf slope corresponding to Q = 1/sqrt(2)).
 */
export function computeBiquadCoeffs(
  type: BiquadType,
  freqHz: number,
  sampleRate: number,
  gainDb = 0,
  q = Math.SQRT1_2
): BiquadCoeffs {
  const safeSr = Math.max(8000, sampleRate);
  const clampedFreq = Math.max(10, Math.min(safeSr * 0.45, freqHz));
  const w0 = (2 * Math.PI * clampedFreq) / safeSr;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const safeQ = Math.max(0.1, q);
  const A = Math.pow(10, gainDb / 40);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (type === 'highpass') {
    const alpha = sinw0 / (2 * safeQ);
    b0 = (1 + cosw0) / 2;
    b1 = -(1 + cosw0);
    b2 = (1 + cosw0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw0;
    a2 = 1 - alpha;
  } else if (type === 'peaking') {
    const alpha = sinw0 / (2 * safeQ);
    b0 = 1 + alpha * A;
    b1 = -2 * cosw0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosw0;
    a2 = 1 - alpha / A;
  } else if (type === 'lowshelf') {
    const alpha = (sinw0 / 2) * Math.sqrt(2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - (A - 1) * cosw0 + twoSqrtAAlpha);
    b1 = 2 * A * (A - 1 - (A + 1) * cosw0);
    b2 = A * (A + 1 - (A - 1) * cosw0 - twoSqrtAAlpha);
    a0 = A + 1 + (A - 1) * cosw0 + twoSqrtAAlpha;
    a1 = -2 * (A - 1 + (A + 1) * cosw0);
    a2 = A + 1 + (A - 1) * cosw0 - twoSqrtAAlpha;
  } else {
    // highshelf
    const alpha = (sinw0 / 2) * Math.sqrt(2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 + (A - 1) * cosw0 + twoSqrtAAlpha);
    b1 = -2 * A * (A - 1 + (A + 1) * cosw0);
    b2 = A * (A + 1 + (A - 1) * cosw0 - twoSqrtAAlpha);
    a0 = A + 1 - (A - 1) * cosw0 + twoSqrtAAlpha;
    a1 = 2 * (A - 1 - (A + 1) * cosw0);
    a2 = A + 1 - (A - 1) * cosw0 - twoSqrtAAlpha;
  }

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

export function processBiquadSample(
  sample: number,
  coeffs: BiquadCoeffs,
  state: BiquadState
): number {
  const out =
    coeffs.b0 * sample +
    coeffs.b1 * state.x1 +
    coeffs.b2 * state.x2 -
    coeffs.a1 * state.y1 -
    coeffs.a2 * state.y2;
  state.x2 = state.x1;
  state.x1 = sample;
  state.y2 = state.y1;
  state.y1 = Number.isFinite(out) ? out : 0;
  return state.y1;
}

function biquadMagDbAtFreq(coeffs: BiquadCoeffs, freqHz: number, sampleRate: number): number {
  const w = (2 * Math.PI * Math.max(10, Math.min(sampleRate * 0.49, freqHz))) / sampleRate;
  const cos1 = Math.cos(w);
  const sin1 = Math.sin(w);
  const cos2 = Math.cos(2 * w);
  const sin2 = Math.sin(2 * w);

  const numRe = coeffs.b0 + coeffs.b1 * cos1 + coeffs.b2 * cos2;
  const numIm = -(coeffs.b1 * sin1 + coeffs.b2 * sin2);
  const denRe = 1 + coeffs.a1 * cos1 + coeffs.a2 * cos2;
  const denIm = -(coeffs.a1 * sin1 + coeffs.a2 * sin2);

  const numMagSq = numRe * numRe + numIm * numIm;
  const denMagSq = Math.max(1e-12, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-12, numMagSq / denMagSq));
}

/**
 * Evaluates the combined 3-band EQ magnitude response in dB at freqHz for mini curve plots and tests.
 */
export function computeEqResponseDb(
  freqHz: number,
  eqLowDb = 0,
  eqMidDb = 0,
  eqHighDb = 0,
  sampleRate = 48000
): number {
  const low = clampEqDb(eqLowDb);
  const mid = clampEqDb(eqMidDb);
  const high = clampEqDb(eqHighDb);
  let db = 0;
  if (Math.abs(low) > 0.001) {
    db += biquadMagDbAtFreq(
      computeBiquadCoeffs('lowshelf', EQ_BANDS.low.freqHz, sampleRate, low, EQ_BANDS.low.q),
      freqHz,
      sampleRate
    );
  }
  if (Math.abs(mid) > 0.001) {
    db += biquadMagDbAtFreq(
      computeBiquadCoeffs('peaking', EQ_BANDS.mid.freqHz, sampleRate, mid, EQ_BANDS.mid.q),
      freqHz,
      sampleRate
    );
  }
  if (Math.abs(high) > 0.001) {
    db += biquadMagDbAtFreq(
      computeBiquadCoeffs('highshelf', EQ_BANDS.high.freqHz, sampleRate, high, EQ_BANDS.high.q),
      freqHz,
      sampleRate
    );
  }
  return db;
}

function applyBiquadBufferInPlace(samples: Float32Array, coeffs: BiquadCoeffs): void {
  const state = createBiquadState();
  for (let i = 0; i < samples.length; i++) {
    samples[i] = processBiquadSample(samples[i], coeffs, state);
  }
}

/**
 * Returns sorted, merged [startMs, endMs] intervals where an audible non-ducked
 * voice/audio clip overlaps the target clip's playback window.
 */
export function computeDuckIntervals(
  project: CutbenchProject,
  targetClip: TimelineClip,
  rangeStartMs = targetClip.startMs,
  rangeEndMs = targetClip.startMs + targetClip.durationMs
): Array<[number, number]> {
  if (!project.settings.autoDucking || !targetClip.audio.duckTarget) return [];
  const winStart = Math.max(targetClip.startMs, rangeStartMs);
  const winEnd = Math.min(targetClip.startMs + targetClip.durationMs, rangeEndMs);
  if (winEnd <= winStart) return [];

  const hasSolo = project.tracks.some((t) => t.solo);
  const raw: Array<[number, number]> = [];

  for (const other of project.clips) {
    if (other.id === targetClip.id || other.audio.duckTarget) continue;
    const tr = project.tracks.find((t) => t.id === other.trackId);
    if (!tr || tr.muted || (hasSolo && !tr.solo)) continue;
    if (tr.kind !== 'audio' && tr.kind !== 'video') continue;
    const asset = project.mediaBin.find((m) => m.id === other.mediaId);
    if (!asset || !asset.hasAudio) continue;

    const s = Math.max(winStart, other.startMs);
    const e = Math.min(winEnd, other.startMs + other.durationMs);
    if (e > s) {
      raw.push([s, e]);
    }
  }

  if (raw.length === 0) return [];
  raw.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = raw[i];
    if (cur[0] <= prev[1] + DUCK_RAMP_MS * 0.5) {
      prev[1] = Math.max(prev[1], cur[1]);
    } else {
      merged.push([cur[0], cur[1]]);
    }
  }
  return merged;
}

/**
 * Returns true when `targetClip` should be ducked at `globalTimeMs` because another
 * audible non-ducked voice/audio clip is active at that exact moment.
 */
export function isClipDuckedAtTime(
  project: CutbenchProject,
  targetClip: TimelineClip,
  globalTimeMs: number
): boolean {
  if (!project.settings.autoDucking || !targetClip.audio.duckTarget) return false;
  const intervals = computeDuckIntervals(project, targetClip);
  return intervals.some(([s, e]) => globalTimeMs >= s && globalTimeMs <= e);
}

/**
 * Smooth ducking multiplier (DUCK_GAIN_SCALE..1.0) evaluated at `globalTimeMs`
 * with linear attack/release ramps.
 */
export function evaluateDuckScaleAtTime(
  intervals: Array<[number, number]>,
  globalTimeMs: number,
  rampMs = DUCK_RAMP_MS
): number {
  if (intervals.length === 0) return 1;
  let minScale = 1;
  for (const [s, e] of intervals) {
    if (globalTimeMs >= s && globalTimeMs <= e) {
      return DUCK_GAIN_SCALE;
    }
    if (rampMs > 0) {
      if (globalTimeMs >= s - rampMs && globalTimeMs < s) {
        const t = (globalTimeMs - (s - rampMs)) / rampMs;
        minScale = Math.min(minScale, 1 - t * (1 - DUCK_GAIN_SCALE));
      } else if (globalTimeMs > e && globalTimeMs <= e + rampMs) {
        const t = (globalTimeMs - e) / rampMs;
        minScale = Math.min(minScale, DUCK_GAIN_SCALE + t * (1 - DUCK_GAIN_SCALE));
      }
    }
  }
  return minScale;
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
  volumeDbAtLocalMs?: (localMs: number) => number;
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
    volumeDbAtLocalMs,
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
    const volScale = volumeDbAtLocalMs
      ? Math.max(0, Math.min(2.0, dbToGain(volumeDbAtLocalMs(midLocalMs))))
      : 1;
    out[i] = Math.max(0, Math.min(1, peak * env * volScale));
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
 * Pure timeline stereo audio mixdown honoring track mute/solo/volume/pan/3-band EQ,
 * clip volume, fade-in/fade-out, Enhance Speech shaping, speed rate, and smart auto-ducking.
 */
export function mixProjectAudioBuffers(
  project: CutbenchProject,
  durationMs: number,
  decodedAssets: Map<string, DecodedChannelPair>,
  sampleRate = 48000,
  startOffsetMs = 0
): DecodedChannelPair {
  const safeOffsetMs = Math.max(0, startOffsetMs);
  const rangeEndMs = safeOffsetMs + durationMs;
  const totalSamples = Math.max(
    Math.round(sampleRate * 0.1),
    Math.floor((durationMs / 1000) * sampleRate)
  );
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

  const hasSolo = project.tracks.some((t) => t.solo);
  const enhanceHpCoeffs = computeBiquadCoeffs(
    'highpass',
    ENHANCE_SPEECH_SPEC.highpassFreqHz,
    sampleRate,
    0,
    ENHANCE_SPEECH_SPEC.highpassQ
  );
  const enhancePresenceCoeffs = computeBiquadCoeffs(
    'peaking',
    ENHANCE_SPEECH_SPEC.presenceFreqHz,
    sampleRate,
    ENHANCE_SPEECH_SPEC.presenceGainDb,
    ENHANCE_SPEECH_SPEC.presenceQ
  );

  for (const track of project.tracks) {
    if (track.muted || (hasSolo && !track.solo)) continue;
    if (track.kind !== 'audio' && track.kind !== 'video') continue;

    const trackClips = project.clips.filter((c) => c.trackId === track.id);
    if (trackClips.length === 0) continue;

    const eqActive = hasActiveTrackEq(track.eqLowDb, track.eqMidDb, track.eqHighDb);
    const trL = eqActive ? new Float32Array(totalSamples) : left;
    const trR = eqActive ? new Float32Array(totalSamples) : right;

    // Equal-power stereo panning (-1..+1)
    const panNorm = (Math.max(-1, Math.min(1, track.pan)) + 1) * 0.25 * Math.PI;
    const panL = Math.cos(panNorm) * Math.SQRT2;
    const panR = Math.sin(panNorm) * Math.SQRT2;

    let renderedAny = false;

    for (const clip of trackClips) {
      const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
      if (!asset || !asset.hasAudio) continue;

      const buf = decodedAssets.get(asset.id);
      if (!buf || buf.left.length === 0) continue;

      const clipEndMs = clip.startMs + clip.durationMs;
      if (clipEndMs <= safeOffsetMs || clip.startMs >= rangeEndMs) continue;

      const startSample = Math.max(
        0,
        Math.floor(((clip.startMs - safeOffsetMs) / 1000) * sampleRate)
      );
      const endSample = Math.min(
        totalSamples,
        Math.floor(((clipEndMs - safeOffsetMs) / 1000) * sampleRate)
      );
      if (endSample <= startSample) continue;

      renderedAny = true;

      const hasVolAuto = hasVolumeAutomation(clip);
      const staticGain = Math.max(0, Math.min(4, dbToGain(track.volumeDb + clip.audio.volumeDb)));
      const duckIntervals = computeDuckIntervals(project, clip, safeOffsetMs, rangeEndMs);
      const hasDuck = duckIntervals.length > 0;

      const hasSpeedCurve = Boolean(clip.speed.curvePoints && clip.speed.curvePoints.length >= 2);
      const speedRate = Math.max(0.25, Math.min(4, clip.speed.rate || 1));
      const baseSrcRatio = buf.sampleRate / sampleRate;
      const srcStart = Math.max(0, (clip.sourceInMs / 1000) * buf.sampleRate);
      const clampedFades = clampClipFades(
        clip.audio.fadeInMs,
        clip.audio.fadeOutMs,
        clip.durationMs
      );
      const fadeInSamples = Math.max(1, Math.floor((clampedFades.fadeInMs / 1000) * sampleRate));
      const fadeOutSamples = Math.max(1, Math.floor((clampedFades.fadeOutMs / 1000) * sampleRate));
      const totalClipSamples = Math.max(1, Math.floor((clip.durationMs / 1000) * sampleRate));
      const clipLocalOffsetSamples = Math.max(
        0,
        Math.floor(((safeOffsetMs - clip.startMs) / 1000) * sampleRate)
      );
      const renderLen = endSample - startSample;

      let curveSrcAdvance = 0;
      if (hasSpeedCurve && clipLocalOffsetSamples > 0) {
        const preSteps = Math.min(64, Math.max(8, Math.round((clipLocalOffsetSamples / totalClipSamples) * 32)));
        const endNorm = Math.min(1, clipLocalOffsetSamples / totalClipSamples);
        for (let k = 0; k < preSteps; k++) {
          const mid = ((k + 0.5) / preSteps) * endNorm;
          curveSrcAdvance +=
            (clipLocalOffsetSamples / preSteps) *
            baseSrcRatio *
            evaluateSpeedAtNorm(clip.speed, mid);
        }
      }

      const isolationProc = createClipAudioIsolationProcessor(clip.audio, sampleRate);
      const useEnhance = Boolean(clip.audio.enhanceSpeech);
      const hpL = useEnhance ? createBiquadState() : null;
      const hpR = useEnhance ? createBiquadState() : null;
      const prL = useEnhance ? createBiquadState() : null;
      const prR = useEnhance ? createBiquadState() : null;

      const VOL_BLOCK = 32;
      let volCurGain = hasVolAuto
        ? Math.max(
            0,
            Math.min(
              4,
              dbToGain(
                track.volumeDb +
                  evaluateClipVolumeDbAtMs(clip, (clipLocalOffsetSamples / sampleRate) * 1000)
              )
            )
          )
        : staticGain;
      let volStepGain = 0;

      for (let i = 0; i < renderLen; i++) {
        const outIdx = startSample + i;
        const localIdx = clipLocalOffsetSamples + i;
        if (hasVolAuto && i % VOL_BLOCK === 0) {
          const nextIdx = Math.min(renderLen, i + VOL_BLOCK);
          const span = Math.max(1, nextIdx - i);
          const targetLocalMs = ((clipLocalOffsetSamples + nextIdx) / sampleRate) * 1000;
          const targetGain = Math.max(
            0,
            Math.min(4, dbToGain(track.volumeDb + evaluateClipVolumeDbAtMs(clip, targetLocalMs)))
          );
          volStepGain = (targetGain - volCurGain) / span;
        }
        const sampleAdvance = hasSpeedCurve
          ? curveSrcAdvance
          : localIdx * baseSrcRatio * speedRate;
        if (hasSpeedCurve) {
          const localNorm = Math.min(1, localIdx / totalClipSamples);
          curveSrcAdvance += baseSrcRatio * evaluateSpeedAtNorm(clip.speed, localNorm);
        }
        const srcPos = clip.reversed
          ? Math.max(0, buf.left.length - 1 - (srcStart + sampleAdvance))
          : srcStart + sampleAdvance;
        const idx0 = Math.floor(srcPos) % buf.left.length;
        const frac = srcPos - Math.floor(srcPos);
        const idx1 = (idx0 + 1) % buf.left.length;

        let sL = buf.left[idx0] * (1 - frac) + buf.left[idx1] * frac;
        let sR = buf.right[idx0] * (1 - frac) + buf.right[idx1] * frac;

        if (isolationProc) {
          [sL, sR] = isolationProc.processStereoSample(sL, sR);
        }

        if (useEnhance && hpL && hpR && prL && prR) {
          sL = processBiquadSample(
            processBiquadSample(sL, enhanceHpCoeffs, hpL),
            enhancePresenceCoeffs,
            prL
          );
          sR = processBiquadSample(
            processBiquadSample(sR, enhanceHpCoeffs, hpR),
            enhancePresenceCoeffs,
            prR
          );
        }

        let env = 1;
        if (clampedFades.fadeInMs > 0 && localIdx < fadeInSamples) {
          env *= localIdx / fadeInSamples;
        }
        if (clampedFades.fadeOutMs > 0 && totalClipSamples - localIdx < fadeOutSamples) {
          env *= Math.max(0, (totalClipSamples - localIdx) / fadeOutSamples);
        }

        const duckScale = hasDuck
          ? evaluateDuckScaleAtTime(duckIntervals, safeOffsetMs + (outIdx / sampleRate) * 1000)
          : 1;

        const g = volCurGain * env * duckScale;
        if (hasVolAuto) {
          volCurGain += volStepGain;
        }
        trL[outIdx] += sL * g * panL;
        trR[outIdx] += sR * g * panR;
      }
    }

    if (eqActive && renderedAny) {
      const low = clampEqDb(track.eqLowDb);
      const mid = clampEqDb(track.eqMidDb);
      const high = clampEqDb(track.eqHighDb);
      if (Math.abs(low) > 0.05) {
        const coeffs = computeBiquadCoeffs(
          'lowshelf',
          EQ_BANDS.low.freqHz,
          sampleRate,
          low,
          EQ_BANDS.low.q
        );
        applyBiquadBufferInPlace(trL, coeffs);
        applyBiquadBufferInPlace(trR, coeffs);
      }
      if (Math.abs(mid) > 0.05) {
        const coeffs = computeBiquadCoeffs(
          'peaking',
          EQ_BANDS.mid.freqHz,
          sampleRate,
          mid,
          EQ_BANDS.mid.q
        );
        applyBiquadBufferInPlace(trL, coeffs);
        applyBiquadBufferInPlace(trR, coeffs);
      }
      if (Math.abs(high) > 0.05) {
        const coeffs = computeBiquadCoeffs(
          'highshelf',
          EQ_BANDS.high.freqHz,
          sampleRate,
          high,
          EQ_BANDS.high.q
        );
        applyBiquadBufferInPlace(trL, coeffs);
        applyBiquadBufferInPlace(trR, coeffs);
      }
      for (let i = 0; i < totalSamples; i++) {
        left[i] += trL[i];
        right[i] += trR[i];
      }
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
