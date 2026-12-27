import type {
  ClipSpeedConfig,
  EasingType,
  Keyframe,
  SpeedCurvePoint,
  TimelineClip,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Solves cubic Bezier y(t) where x(t) = targetX for control points [x1, y1, x2, y2].
 */
export function solveCubicBezier(
  targetX: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number
): number {
  const x = clamp(targetX, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const sampleX = (t: number) =>
    3 * (1 - t) * (1 - t) * t * p1x + 3 * (1 - t) * t * t * p2x + t * t * t;
  const sampleDerivX = (t: number) =>
    3 * (1 - t) * (1 - t) * p1x +
    6 * (1 - t) * t * (p2x - p1x) +
    3 * t * t * (1 - p2x);
  const sampleY = (t: number) =>
    3 * (1 - t) * (1 - t) * t * p1y + 3 * (1 - t) * t * t * p2y + t * t * t;

  let t = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(t) - x;
    const d = sampleDerivX(t);
    if (Math.abs(err) < 1e-5) break;
    if (Math.abs(d) < 1e-6) break;
    t = clamp(t - err / d, 0, 1);
  }

  // Bisection fallback to guarantee convergence
  let lo = 0;
  let hi = 1;
  if (Math.abs(sampleX(t) - x) > 1e-4) {
    t = x;
    for (let i = 0; i < 12; i++) {
      const val = sampleX(t);
      if (Math.abs(val - x) < 1e-5) break;
      if (x > val) lo = t;
      else hi = t;
      t = (lo + hi) * 0.5;
    }
  }

  return sampleY(t);
}

export function applyEasing(
  t: number,
  easing: EasingType,
  bezier?: [number, number, number, number]
): number {
  const u = clamp(t, 0, 1);
  switch (easing) {
    case 'hold':
      return u >= 1 ? 1 : 0;
    case 'linear':
      return u;
    case 'easeIn':
      return u * u * u;
    case 'easeOut':
      return 1 - Math.pow(1 - u, 3);
    case 'easeInOut':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'bezier': {
      const [x1, y1, x2, y2] = bezier ?? [0.42, 0, 0.58, 1];
      return solveCubicBezier(u, x1, y1, x2, y2);
    }
  }
}

export function evaluateKeyframes(
  keyframes: Keyframe[] | undefined,
  localTimeMs: number,
  defaultValue: number
): number {
  if (!keyframes || keyframes.length === 0) return defaultValue;
  const sorted = [...keyframes].sort((a, b) => a.timeMs - b.timeMs);

  if (localTimeMs <= sorted[0].timeMs) return sorted[0].value;
  if (localTimeMs >= sorted[sorted.length - 1].timeMs) {
    return sorted[sorted.length - 1].value;
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (localTimeMs >= k0.timeMs && localTimeMs <= k1.timeMs) {
      const span = k1.timeMs - k0.timeMs;
      if (span <= 0) return k1.value;
      const rawT = (localTimeMs - k0.timeMs) / span;
      const easedT = applyEasing(rawT, k0.easing, k0.bezier);
      return k0.value + (k1.value - k0.value) * easedT;
    }
  }

  return defaultValue;
}

export const SPEED_MIN_RATE = 0.25;
export const SPEED_MAX_RATE = 4.0;

export interface SpeedCurvePreset {
  id: string;
  label: string;
  pts: SpeedCurvePoint[];
}

export const SPEED_CURVE_PRESETS: SpeedCurvePreset[] = [
  { id: 'flat', label: 'Flat 1x', pts: [] },
  {
    id: 'montage',
    label: 'Montage',
    pts: [
      { tNorm: 0, rate: 2.2 },
      { tNorm: 0.25, rate: 0.6 },
      { tNorm: 0.75, rate: 0.6 },
      { tNorm: 1, rate: 2.2 },
    ],
  },
  {
    id: 'hero',
    label: 'Hero Ramp',
    pts: [
      { tNorm: 0, rate: 2.5 },
      { tNorm: 0.35, rate: 0.45 },
      { tNorm: 0.7, rate: 0.45 },
      { tNorm: 1, rate: 2.5 },
    ],
  },
  {
    id: 'bullet',
    label: 'Bullet Time',
    pts: [
      { tNorm: 0, rate: 1.5 },
      { tNorm: 0.4, rate: 0.25 },
      { tNorm: 0.65, rate: 0.25 },
      { tNorm: 1, rate: 1.5 },
    ],
  },
  {
    id: 'surge',
    label: 'Jump Surge',
    pts: [
      { tNorm: 0, rate: 0.8 },
      { tNorm: 0.5, rate: 3.2 },
      { tNorm: 1, rate: 1.0 },
    ],
  },
  {
    id: 'flashOut',
    label: 'Flash Out',
    pts: [
      { tNorm: 0, rate: 0.65 },
      { tNorm: 0.7, rate: 0.85 },
      { tNorm: 1, rate: 3.5 },
    ],
  },
];

export function evaluateSpeedAtNorm(speed: ClipSpeedConfig, tNorm: number): number {
  const pts = speed.curvePoints;
  if (!pts || pts.length === 0) return clamp(speed.rate, SPEED_MIN_RATE, SPEED_MAX_RATE);
  const sorted = [...pts].sort((a, b) => a.tNorm - b.tNorm);
  const u = clamp(tNorm, 0, 1);

  if (u <= sorted[0].tNorm) return clamp(sorted[0].rate, SPEED_MIN_RATE, SPEED_MAX_RATE);
  if (u >= sorted[sorted.length - 1].tNorm) {
    return clamp(sorted[sorted.length - 1].rate, SPEED_MIN_RATE, SPEED_MAX_RATE);
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const p0 = sorted[i];
    const p1 = sorted[i + 1];
    if (u >= p0.tNorm && u <= p1.tNorm) {
      const span = p1.tNorm - p0.tNorm;
      if (span <= 0) return clamp(p1.rate, SPEED_MIN_RATE, SPEED_MAX_RATE);
      const localT = (u - p0.tNorm) / span;
      const smooth = localT * localT * (3 - 2 * localT);
      return clamp(p0.rate + (p1.rate - p0.rate) * smooth, SPEED_MIN_RATE, SPEED_MAX_RATE);
    }
  }
  return clamp(speed.rate, SPEED_MIN_RATE, SPEED_MAX_RATE);
}

export function normalizeSpeedCurvePoints(pts: SpeedCurvePoint[]): SpeedCurvePoint[] {
  return [...pts]
    .map((p) => ({
      tNorm: Number(clamp(p.tNorm, 0, 1).toFixed(4)),
      rate: Number(clamp(Math.round(p.rate * 20) / 20, SPEED_MIN_RATE, SPEED_MAX_RATE).toFixed(2)),
    }))
    .sort((a, b) => a.tNorm - b.tNorm);
}

export function insertSpeedCurvePoint(
  speed: ClipSpeedConfig,
  tNorm: number,
  rate: number
): { points: SpeedCurvePoint[]; activeIndex: number } {
  const baseRate = clamp(speed.rate || 1, SPEED_MIN_RATE, SPEED_MAX_RATE);
  const base: SpeedCurvePoint[] =
    speed.curvePoints && speed.curvePoints.length >= 2
      ? normalizeSpeedCurvePoints(speed.curvePoints)
      : [
          { tNorm: 0, rate: baseRate },
          { tNorm: 1, rate: baseRate },
        ];

  const clampedT = Number(clamp(tNorm, 0, 1).toFixed(4));
  const clampedR = Number(
    clamp(Math.round(rate * 20) / 20, SPEED_MIN_RATE, SPEED_MAX_RATE).toFixed(2)
  );

  const nearIdx = base.findIndex((p) => Math.abs(p.tNorm - clampedT) <= 0.025);
  if (nearIdx !== -1) {
    const updated = base.map((p, i) => (i === nearIdx ? { ...p, rate: clampedR } : p));
    return { points: updated, activeIndex: nearIdx };
  }

  const next = normalizeSpeedCurvePoints([...base, { tNorm: clampedT, rate: clampedR }]);
  const activeIndex = next.findIndex((p) => Math.abs(p.tNorm - clampedT) < 0.001);
  return { points: next, activeIndex: activeIndex === -1 ? 0 : activeIndex };
}

export function moveSpeedCurvePoint(
  pts: SpeedCurvePoint[],
  index: number,
  nextTNorm: number,
  nextRate: number
): SpeedCurvePoint[] {
  if (index < 0 || index >= pts.length) return pts;
  const sorted = normalizeSpeedCurvePoints(pts);
  const clampedRate = Number(
    clamp(Math.round(nextRate * 20) / 20, SPEED_MIN_RATE, SPEED_MAX_RATE).toFixed(2)
  );

  let clampedT = clamp(nextTNorm, 0, 1);
  if (sorted.length >= 2) {
    if (index === 0) {
      clampedT = 0;
    } else if (index === sorted.length - 1) {
      clampedT = 1;
    } else {
      const minT = sorted[index - 1].tNorm + 0.02;
      const maxT = sorted[index + 1].tNorm - 0.02;
      clampedT = minT <= maxT ? clamp(clampedT, minT, maxT) : sorted[index].tNorm;
    }
  }

  return sorted.map((p, i) =>
    i === index ? { tNorm: Number(clampedT.toFixed(4)), rate: clampedRate } : p
  );
}

export function deleteSpeedCurvePoint(
  pts: SpeedCurvePoint[],
  index: number
): SpeedCurvePoint[] {
  if (pts.length <= 2 || index <= 0 || index >= pts.length - 1) {
    return pts;
  }
  const next = pts.filter((_, i) => i !== index);
  return next.length >= 2 ? next : [];
}

export function computeEffectiveAverageSpeed(speed: ClipSpeedConfig): number {
  if (!speed.curvePoints || speed.curvePoints.length < 2) {
    return clamp(speed.rate || 1, SPEED_MIN_RATE, SPEED_MAX_RATE);
  }
  const steps = 32;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    sum += evaluateSpeedAtNorm(speed, (i + 0.5) / steps);
  }
  return sum / steps;
}

/**
 * Integrates speed curve (or constant speed) and respects freezeFrameMs and reverse playback
 * to compute the exact source media timestamp (ms) for a given timeline offset within a clip.
 */
export function mapTimelineToSourceMs(
  clip: TimelineClip,
  timelineOffsetMs: number
): number {
  if (clip.freezeFrameMs !== null) {
    return clip.freezeFrameMs;
  }

  const clampedOffset = clamp(timelineOffsetMs, 0, clip.durationMs);
  const sourceSpan = Math.max(1, clip.sourceOutMs - clip.sourceInMs);
  const progressNorm = clampedOffset / Math.max(1, clip.durationMs);

  let mappedProgress = progressNorm;
  const curve = clip.speed.curvePoints;
  if (curve && curve.length >= 2) {
    // Numerical integration across 32 steps to map normalized timeline time -> normalized source time
    const steps = 32;
    let totalIntegral = 0;
    let partialIntegral = 0;
    for (let i = 0; i < steps; i++) {
      const mid = (i + 0.5) / steps;
      const rate = evaluateSpeedAtNorm(clip.speed, mid);
      totalIntegral += rate / steps;
      if (mid <= progressNorm) {
        partialIntegral += rate / steps;
      }
    }
    mappedProgress = totalIntegral > 0 ? clamp(partialIntegral / totalIntegral, 0, 1) : progressNorm;
  }

  if (clip.reversed) {
    return clip.sourceOutMs - mappedProgress * sourceSpan;
  }
  return clip.sourceInMs + mappedProgress * sourceSpan;
}

/**
 * Clamps a horizontal batch delta so that every selected keyframe remains inside
 * [0, clipDurationMs] while preserving the exact relative spacing between them.
 */
export function computeClampedBatchDeltaMs(
  origTimesMs: number[],
  requestedDeltaMs: number,
  clipDurationMs: number
): number {
  if (origTimesMs.length === 0) return 0;
  const safeDur = Math.max(0, clipDurationMs);
  let minAllowed = -Infinity;
  let maxAllowed = Infinity;
  for (const t of origTimesMs) {
    minAllowed = Math.max(minAllowed, -t);
    maxAllowed = Math.min(maxAllowed, safeDur - t);
  }
  return Math.round(clamp(requestedDeltaMs, minAllowed, maxAllowed));
}

/**
 * Retimes all keyframes on a clip whose IDs belong to selectedIds by deltaMs,
 * clamping the group as a rigid block so relative spacing is preserved.
 */
export function retimeClipKeyframesBatch(
  clip: TimelineClip,
  selectedIds: Set<string>,
  requestedDeltaMs: number
): TimelineClip {
  if (selectedIds.size === 0) return clip;
  const origTimes: number[] = [];
  for (const list of Object.values(clip.keyframes)) {
    if (!list) continue;
    for (const kf of list) {
      if (selectedIds.has(kf.id)) {
        origTimes.push(kf.timeMs);
      }
    }
  }
  if (origTimes.length === 0) return clip;
  const clampedDelta = computeClampedBatchDeltaMs(
    origTimes,
    requestedDeltaMs,
    clip.durationMs
  );
  if (clampedDelta === 0) return clip;

  const nextKeyframes: TimelineClip['keyframes'] = { ...clip.keyframes };
  for (const prop of Object.keys(nextKeyframes) as Array<keyof TimelineClip['keyframes']>) {
    const list = nextKeyframes[prop];
    if (!list || list.length === 0) continue;
    nextKeyframes[prop] = list
      .map((kf) =>
        selectedIds.has(kf.id)
          ? {
              ...kf,
              timeMs: Math.round(clamp(kf.timeMs + clampedDelta, 0, clip.durationMs)),
            }
          : kf
      )
      .sort((a, b) => a.timeMs - b.timeMs);
  }
  return { ...clip, keyframes: nextKeyframes };
}

/**
 * Removes all keyframes whose IDs are in selectedIds from a clip.
 */
export function deleteClipKeyframesBatch(
  clip: TimelineClip,
  selectedIds: Set<string>
): TimelineClip {
  if (selectedIds.size === 0) return clip;
  let changed = false;
  const nextKeyframes: TimelineClip['keyframes'] = { ...clip.keyframes };
  for (const prop of Object.keys(nextKeyframes) as Array<keyof TimelineClip['keyframes']>) {
    const list = nextKeyframes[prop];
    if (!list || list.length === 0) continue;
    const filtered = list.filter((kf) => !selectedIds.has(kf.id));
    if (filtered.length !== list.length) {
      changed = true;
      nextKeyframes[prop] = filtered;
    }
  }
  return changed ? { ...clip, keyframes: nextKeyframes } : clip;
}

/**
 * Returns the IDs of all points whose (x, y) coordinates fall within the normalized marquee box.
 */
export function selectItemsInRect(
  items: Array<{ id: string; x: number; y: number }>,
  rect: { x1: number; y1: number; x2: number; y2: number }
): string[] {
  const minX = Math.min(rect.x1, rect.x2);
  const maxX = Math.max(rect.x1, rect.x2);
  const minY = Math.min(rect.y1, rect.y2);
  const maxY = Math.max(rect.y1, rect.y2);
  return items
    .filter((it) => it.x >= minX && it.x <= maxX && it.y >= minY && it.y <= maxY)
    .map((it) => it.id);
}

