import { evaluateKeyframes } from './keyframes';
import { makeId } from './timeline';
import type {
  ClipTransform,
  Keyframe,
  SafeZonePreset,
  TimelineClip,
  Track,
} from './types';

export type GizmoHandleId =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'rotate';

export interface ClipGizmoBox {
  clipId: string;
  cx: number;
  cy: number;
  baseW: number;
  baseH: number;
  scale: number;
  rotationDeg: number;
  xNorm: number;
  yNorm: number;
  scaledW: number;
  scaledH: number;
  isText: boolean;
  isSticker: boolean;
}

export interface SnapLineCandidate {
  axis: 'x' | 'y';
  posPx: number;
  label: string;
  kind: 'center' | 'edge' | 'safe-zone';
}

export interface ActiveSnapGuide {
  axis: 'x' | 'y';
  posPx: number;
  label: string;
  kind: 'center' | 'edge' | 'safe-zone';
}

export function computeClipGizmoBox(
  clip: TimelineClip,
  localTimeMs: number,
  canvasWidth: number,
  canvasHeight: number,
  measuredTextWidthPx?: number
): ClipGizmoBox {
  const xNorm = evaluateKeyframes(clip.keyframes.x, localTimeMs, clip.transform.x);
  const yNorm = evaluateKeyframes(clip.keyframes.y, localTimeMs, clip.transform.y);
  const scale = Math.max(
    0.05,
    evaluateKeyframes(clip.keyframes.scale, localTimeMs, clip.transform.scale)
  );
  const rotationDeg = evaluateKeyframes(
    clip.keyframes.rotationDeg,
    localTimeMs,
    clip.transform.rotationDeg
  );

  let baseW = canvasWidth;
  let baseH = canvasHeight;
  if (clip.text) {
    const fontPx = Math.max(18, Math.round(clip.text.fontSize * (canvasWidth / 1920)));
    const textLen = Math.max(1, clip.text.content.length);
    const estWidth = measuredTextWidthPx ?? textLen * fontPx * 0.56;
    baseW = Math.max(120, Math.min(canvasWidth * 0.88, estWidth + 44));
    baseH = Math.max(40, fontPx * 1.65);
  } else if (clip.stickerEmoji) {
    const stickerSide = Math.max(64, Math.round(canvasWidth * 0.16));
    baseW = stickerSide;
    baseH = stickerSide;
  }

  return {
    clipId: clip.id,
    cx: canvasWidth * 0.5 + xNorm * canvasWidth,
    cy: canvasHeight * 0.5 + yNorm * canvasHeight,
    baseW,
    baseH,
    scale,
    rotationDeg,
    xNorm,
    yNorm,
    scaledW: baseW * scale,
    scaledH: baseH * scale,
    isText: Boolean(clip.text),
    isSticker: Boolean(clip.stickerEmoji),
  };
}

export function computeSnapTargets(
  width: number,
  height: number,
  safeZone: SafeZonePreset
): { xTargets: SnapLineCandidate[]; yTargets: SnapLineCandidate[] } {
  const xTargets: SnapLineCandidate[] = [
    { axis: 'x', posPx: width * 0.5, label: 'Center X', kind: 'center' },
    { axis: 'x', posPx: 0, label: 'Left Edge', kind: 'edge' },
    { axis: 'x', posPx: width, label: 'Right Edge', kind: 'edge' },
  ];
  const yTargets: SnapLineCandidate[] = [
    { axis: 'y', posPx: height * 0.5, label: 'Center Y', kind: 'center' },
    { axis: 'y', posPx: 0, label: 'Top Edge', kind: 'edge' },
    { axis: 'y', posPx: height, label: 'Bottom Edge', kind: 'edge' },
  ];

  if (safeZone === 'tiktok' || safeZone === 'reels' || safeZone === 'shorts') {
    xTargets.push(
      { axis: 'x', posPx: width * 0.08, label: 'Safe Left', kind: 'safe-zone' },
      { axis: 'x', posPx: width * (1 - 0.16), label: 'Safe Right', kind: 'safe-zone' }
    );
    yTargets.push(
      { axis: 'y', posPx: height * 0.12, label: 'Safe Top', kind: 'safe-zone' },
      { axis: 'y', posPx: height * (1 - 0.24), label: 'Safe Bottom', kind: 'safe-zone' }
    );
  } else if (safeZone === 'broadcast') {
    xTargets.push(
      { axis: 'x', posPx: width * 0.05, label: 'Action Left', kind: 'safe-zone' },
      { axis: 'x', posPx: width * 0.95, label: 'Action Right', kind: 'safe-zone' },
      { axis: 'x', posPx: width * 0.1, label: 'Title Left', kind: 'safe-zone' },
      { axis: 'x', posPx: width * 0.9, label: 'Title Right', kind: 'safe-zone' }
    );
    yTargets.push(
      { axis: 'y', posPx: height * 0.05, label: 'Action Top', kind: 'safe-zone' },
      { axis: 'y', posPx: height * 0.95, label: 'Action Bottom', kind: 'safe-zone' },
      { axis: 'y', posPx: height * 0.1, label: 'Title Top', kind: 'safe-zone' },
      { axis: 'y', posPx: height * 0.9, label: 'Title Bottom', kind: 'safe-zone' }
    );
  }

  return { xTargets, yTargets };
}

export function snapClipTranslation(params: {
  candidateCx: number;
  candidateCy: number;
  scaledW: number;
  scaledH: number;
  rotationDeg: number;
  width: number;
  height: number;
  safeZone: SafeZonePreset;
  snapEnabled: boolean;
  thresholdPx?: number;
}): {
  snappedCx: number;
  snappedCy: number;
  snappedXNorm: number;
  snappedYNorm: number;
  activeGuides: ActiveSnapGuide[];
} {
  const {
    candidateCx,
    candidateCy,
    scaledW,
    scaledH,
    rotationDeg,
    width,
    height,
    safeZone,
    snapEnabled,
    thresholdPx = Math.max(10, width * 0.012),
  } = params;

  const minX = -0.8 * width + width * 0.5;
  const maxX = 0.8 * width + width * 0.5;
  const minY = -0.8 * height + height * 0.5;
  const maxY = 0.8 * height + height * 0.5;

  let snappedCx = Math.max(minX, Math.min(maxX, candidateCx));
  let snappedCy = Math.max(minY, Math.min(maxY, candidateCy));
  const activeGuides: ActiveSnapGuide[] = [];

  if (snapEnabled) {
    const rad = (rotationDeg * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const halfAabbW = (scaledW * cos + scaledH * sin) * 0.5;
    const halfAabbH = (scaledW * sin + scaledH * cos) * 0.5;

    const { xTargets, yTargets } = computeSnapTargets(width, height, safeZone);

    // Check center, left edge, and right edge against vertical targets
    let bestDx = thresholdPx + 1;
    let chosenXTarget: SnapLineCandidate | null = null;
    let chosenXShift = 0;

    for (const target of xTargets) {
      const anchors =
        target.kind === 'center'
          ? [0]
          : [-halfAabbW, halfAabbW];
      for (const offset of anchors) {
        const diff = target.posPx - (snappedCx + offset);
        if (Math.abs(diff) <= thresholdPx && Math.abs(diff) < Math.abs(bestDx)) {
          bestDx = diff;
          chosenXTarget = target;
          chosenXShift = diff;
        }
      }
    }
    if (chosenXTarget) {
      snappedCx = Math.max(minX, Math.min(maxX, snappedCx + chosenXShift));
      activeGuides.push(chosenXTarget);
    }

    // Check center, top edge, and bottom edge against horizontal targets
    let bestDy = thresholdPx + 1;
    let chosenYTarget: SnapLineCandidate | null = null;
    let chosenYShift = 0;

    for (const target of yTargets) {
      const anchors =
        target.kind === 'center'
          ? [0]
          : [-halfAabbH, halfAabbH];
      for (const offset of anchors) {
        const diff = target.posPx - (snappedCy + offset);
        if (Math.abs(diff) <= thresholdPx && Math.abs(diff) < Math.abs(bestDy)) {
          bestDy = diff;
          chosenYTarget = target;
          chosenYShift = diff;
        }
      }
    }
    if (chosenYTarget) {
      snappedCy = Math.max(minY, Math.min(maxY, snappedCy + chosenYShift));
      activeGuides.push(chosenYTarget);
    }
  }

  return {
    snappedCx,
    snappedCy,
    snappedXNorm: Number(((snappedCx - width * 0.5) / width).toFixed(4)),
    snappedYNorm: Number(((snappedCy - height * 0.5) / height).toFixed(4)),
    activeGuides,
  };
}

export function normalizeAngleDeg(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180 && deg > 0) a = 180;
  return a;
}

export function snapClipRotation(
  rawDeg: number,
  step15Enabled = false,
  cardinalSnapEnabled = true
): { angleDeg: number; snappedLabel: string | null } {
  const norm = normalizeAngleDeg(rawDeg);
  if (step15Enabled) {
    const snapped = Math.round(norm / 15) * 15;
    const finalDeg = normalizeAngleDeg(snapped);
    return {
      angleDeg: Math.round(finalDeg),
      snappedLabel: `${Math.round(finalDeg)}° (15° snap)`,
    };
  }

  if (cardinalSnapEnabled) {
    const cardinals = [-180, -90, 0, 90, 180];
    for (const c of cardinals) {
      if (Math.abs(norm - c) <= 3.5) {
        const normalizedCardinal = c === -180 ? 180 : c;
        return {
          angleDeg: normalizedCardinal,
          snappedLabel: `${normalizedCardinal}°`,
        };
      }
    }
  }

  return {
    angleDeg: Math.round(norm * 10) / 10,
    snappedLabel: null,
  };
}

/**
 * Returns the topmost foreground active clip under project coordinate `(px, py)`.
 */
export function hitTestClipAtPoint(
  clips: TimelineClip[],
  tracks: Track[],
  playheadMs: number,
  px: number,
  py: number,
  width: number,
  height: number,
  measureTextWidth?: (clip: TimelineClip) => number | undefined
): TimelineClip | null {
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const activeVisual = clips
    .filter((c) => {
      const tr = trackMap.get(c.trackId);
      if (!tr || tr.muted || tr.kind === 'audio' || tr.kind === 'adjustment') return false;
      return playheadMs >= c.startMs && playheadMs <= c.startMs + c.durationMs;
    })
    .sort((a, b) => {
      // Lower track.order renders on top (foreground first)
      const ta = trackMap.get(a.trackId)?.order ?? 0;
      const tb = trackMap.get(b.trackId)?.order ?? 0;
      if (ta !== tb) return ta - tb;
      return b.startMs - a.startMs;
    });

  for (const clip of activeVisual) {
    const localMs = Math.max(0, playheadMs - clip.startMs);
    const box = computeClipGizmoBox(
      clip,
      localMs,
      width,
      height,
      measureTextWidth ? measureTextWidth(clip) : undefined
    );
    const dx = px - box.cx;
    const dy = py - box.cy;
    const rad = (box.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const localX = dx * cos + dy * sin;
    const localY = -dx * sin + dy * cos;

    if (
      Math.abs(localX) <= box.scaledW * 0.5 + 8 &&
      Math.abs(localY) <= box.scaledH * 0.5 + 8
    ) {
      return clip;
    }
  }

  return null;
}

/**
 * Updates static `transform` properties AND updates/inserts keyframes at `localTimeMs`
 * whenever the target property already has a keyframe track.
 */
export function applyTransformKeyframedUpdate(
  clip: TimelineClip,
  localTimeMs: number,
  patch: Partial<Pick<ClipTransform, 'x' | 'y' | 'scale' | 'rotationDeg'>>
): TimelineClip {
  const nextTransform: ClipTransform = { ...clip.transform };
  const nextKeyframes: Partial<Record<'x' | 'y' | 'scale' | 'rotationDeg', Keyframe[]>> = {};
  let touchedKeyframe = false;

  const props = ['x', 'y', 'scale', 'rotationDeg'] as const;
  for (const prop of props) {
    const nextVal = patch[prop];
    if (nextVal === undefined) continue;
    nextTransform[prop] = nextVal;
    const existing = clip.keyframes[prop];
    if (existing && existing.length > 0) {
      touchedKeyframe = true;
      const filtered = existing.filter((k) => Math.abs(k.timeMs - localTimeMs) > 40);
      nextKeyframes[prop] = [
        ...filtered,
        {
          id: makeId('kf'),
          timeMs: Math.round(localTimeMs),
          value: nextVal,
          easing: 'easeInOut' as const,
        },
      ].sort((a, b) => a.timeMs - b.timeMs);
    }
  }

  if (!touchedKeyframe) {
    return {
      ...clip,
      transform: nextTransform,
    };
  }

  return {
    ...clip,
    transform: nextTransform,
    keyframes: {
      ...clip.keyframes,
      ...nextKeyframes,
    },
  };
}
