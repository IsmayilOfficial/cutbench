import type { TimelineClip, TransitionKind } from './types';

export type TransitionCategory = 'all' | 'dissolve' | 'wipe' | 'slide' | 'dynamic';

export interface TransitionPreset {
  kind: Exclude<TransitionKind, 'none'>;
  label: string;
  category: Exclude<TransitionCategory, 'all'>;
  description: string;
  defaultDurationMs: number;
}

export const TRANSITION_PRESETS: TransitionPreset[] = [
  {
    kind: 'cross-dissolve',
    label: 'Cross Dissolve',
    category: 'dissolve',
    description: 'Smooth optical opacity blend between outgoing and incoming clips',
    defaultDurationMs: 600,
  },
  {
    kind: 'fade-black',
    label: 'Fade Through Black',
    category: 'dissolve',
    description: 'Dip outgoing clip to black before fading incoming clip up',
    defaultDurationMs: 700,
  },
  {
    kind: 'wipe-left',
    label: 'Wipe Left → Right',
    category: 'wipe',
    description: 'Linear horizontal wipe revealing the next clip from left to right',
    defaultDurationMs: 550,
  },
  {
    kind: 'wipe-right',
    label: 'Wipe Right → Left',
    category: 'wipe',
    description: 'Linear horizontal wipe sweeping in from the right edge',
    defaultDurationMs: 550,
  },
  {
    kind: 'wipe-up',
    label: 'Wipe Bottom → Top',
    category: 'wipe',
    description: 'Vertical curtain wipe revealing incoming scene upward',
    defaultDurationMs: 550,
  },
  {
    kind: 'slide-left',
    label: 'Push Slide Left',
    category: 'slide',
    description: 'Incoming clip pushes outgoing clip off-frame to the left',
    defaultDurationMs: 480,
  },
  {
    kind: 'slide-right',
    label: 'Push Slide Right',
    category: 'slide',
    description: 'Incoming clip pushes outgoing clip off-frame to the right',
    defaultDurationMs: 480,
  },
  {
    kind: 'whip-pan',
    label: 'Whip Pan',
    category: 'slide',
    description: 'High-energy eased lateral push with crisp motion sweep',
    defaultDurationMs: 360,
  },
  {
    kind: 'zoom-cut',
    label: 'Zoom Cut',
    category: 'dynamic',
    description: 'Outgoing punch-in cross-dissolving into incoming zoom settle',
    defaultDurationMs: 420,
  },
];

export interface AdjacentClipPair {
  trackId: string;
  fromClip: TimelineClip;
  toClip: TimelineClip;
  cutTimeMs: number;
  gapMs: number;
}

/**
 * Finds adjacent clip pairs on the same track whose cut boundary gap is within maxGapMs.
 */
export function findAdjacentClipPairs(
  clips: TimelineClip[],
  trackId?: string,
  maxGapMs = 150
): AdjacentClipPair[] {
  const byTrack = new Map<string, TimelineClip[]>();
  for (const clip of clips) {
    if (trackId && clip.trackId !== trackId) continue;
    const list = byTrack.get(clip.trackId) ?? [];
    list.push(clip);
    byTrack.set(clip.trackId, list);
  }

  const pairs: AdjacentClipPair[] = [];
  for (const [tid, list] of byTrack.entries()) {
    const sorted = [...list].sort((a, b) => a.startMs - b.startMs);
    for (let i = 0; i < sorted.length - 1; i++) {
      const fromClip = sorted[i];
      const toClip = sorted[i + 1];
      const fromEnd = fromClip.startMs + fromClip.durationMs;
      const gapMs = toClip.startMs - fromEnd;
      if (Math.abs(gapMs) <= maxGapMs) {
        pairs.push({
          trackId: tid,
          fromClip,
          toClip,
          cutTimeMs: toClip.startMs,
          gapMs,
        });
      }
    }
  }
  return pairs;
}

/**
 * Resolves the nearest adjacent pair on a track if a user drops a transition near a cut seam.
 */
export function findNearestAdjacentPairAtTime(
  clips: TimelineClip[],
  trackId: string,
  dropTimeMs: number,
  toleranceMs = 900
): AdjacentClipPair | null {
  const pairs = findAdjacentClipPairs(clips, trackId);
  let best: AdjacentClipPair | null = null;
  let bestDist = toleranceMs;
  for (const pair of pairs) {
    const dist = Math.abs(dropTimeMs - pair.cutTimeMs);
    if (dist <= bestDist) {
      bestDist = dist;
      best = pair;
    }
  }
  return best;
}

/**
 * Applies or clears a transition between two adjacent clips on the same track.
 */
export function applyTransitionBetweenClips(
  clips: TimelineClip[],
  fromClipId: string,
  toClipId: string,
  kind: TransitionKind,
  durationMs?: number
): TimelineClip[] {
  const fromClip = clips.find((c) => c.id === fromClipId);
  const toClip = clips.find((c) => c.id === toClipId);
  if (!fromClip || !toClip || fromClip.trackId !== toClip.trackId) {
    return clips;
  }

  const fromEnd = fromClip.startMs + fromClip.durationMs;
  if (Math.abs(toClip.startMs - fromEnd) > 150) {
    return clips;
  }

  const maxAllowed = Math.max(
    120,
    Math.min(Math.floor(fromClip.durationMs * 0.8), Math.floor(toClip.durationMs * 0.8))
  );
  const resolvedDuration = Math.min(maxAllowed, Math.max(120, durationMs ?? 600));

  return clips.map((c) => {
    if (c.id !== toClip.id) return c;
    return {
      ...c,
      startMs: fromEnd,
      transitionIn: kind,
      transitionDurationMs: kind === 'none' ? 450 : resolvedDuration,
    };
  });
}

export interface TransitionCompositingState {
  alphaMultiplier: number;
  offsetX: number;
  offsetY: number;
  scaleMultiplier: number;
  clipRect?: { x: number; y: number; w: number; h: number };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Computes deterministic frame compositing transform + clip rect for outgoing (A) and incoming (B) clips.
 */
export function computeTransitionCompositing(
  kind: TransitionKind,
  rawProgress: number,
  role: 'outgoing' | 'incoming',
  width: number,
  height: number
): TransitionCompositingState {
  const p = Math.max(0, Math.min(1, rawProgress));
  if (kind === 'none') {
    return {
      alphaMultiplier: role === 'incoming' ? 1 : 0,
      offsetX: 0,
      offsetY: 0,
      scaleMultiplier: 1,
    };
  }

  const eased = easeInOutCubic(p);

  switch (kind) {
    case 'cross-dissolve':
      return {
        alphaMultiplier: role === 'outgoing' ? 1 : p,
        offsetX: 0,
        offsetY: 0,
        scaleMultiplier: 1,
      };

    case 'fade-black':
      if (role === 'outgoing') {
        return {
          alphaMultiplier: p < 0.5 ? 1 - p * 2 : 0,
          offsetX: 0,
          offsetY: 0,
          scaleMultiplier: 1,
        };
      }
      return {
        alphaMultiplier: p < 0.5 ? 0 : (p - 0.5) * 2,
        offsetX: 0,
        offsetY: 0,
        scaleMultiplier: 1,
      };

    case 'wipe-left':
      if (role === 'outgoing') {
        return { alphaMultiplier: 1, offsetX: 0, offsetY: 0, scaleMultiplier: 1 };
      }
      return {
        alphaMultiplier: 1,
        offsetX: 0,
        offsetY: 0,
        scaleMultiplier: 1,
        clipRect: { x: 0, y: 0, w: width * eased, h: height },
      };

    case 'wipe-right':
      if (role === 'outgoing') {
        return { alphaMultiplier: 1, offsetX: 0, offsetY: 0, scaleMultiplier: 1 };
      }
      return {
        alphaMultiplier: 1,
        offsetX: 0,
        offsetY: 0,
        scaleMultiplier: 1,
        clipRect: { x: width * (1 - eased), y: 0, w: width * eased, h: height },
      };

    case 'wipe-up':
      if (role === 'outgoing') {
        return { alphaMultiplier: 1, offsetX: 0, offsetY: 0, scaleMultiplier: 1 };
      }
      return {
        alphaMultiplier: 1,
        offsetX: 0,
        offsetY: 0,
        scaleMultiplier: 1,
        clipRect: { x: 0, y: height * (1 - eased), w: width, h: height * eased },
      };

    case 'slide-left':
    case 'whip-pan':
      return {
        alphaMultiplier: 1,
        offsetX: role === 'outgoing' ? -eased * width : (1 - eased) * width,
        offsetY: 0,
        scaleMultiplier: 1,
      };

    case 'slide-right':
      return {
        alphaMultiplier: 1,
        offsetX: role === 'outgoing' ? eased * width : -(1 - eased) * width,
        offsetY: 0,
        scaleMultiplier: 1,
      };

    case 'zoom-cut':
      return {
        alphaMultiplier: role === 'outgoing' ? 1 - p : p,
        offsetX: 0,
        offsetY: 0,
        scaleMultiplier: role === 'outgoing' ? 1 + eased * 0.25 : 1 + (1 - eased) * 0.35,
      };
  }
}
