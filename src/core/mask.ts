import type {
  ClipMask,
  ClipTransform,
  MaskPoint,
  MaskShape,
} from './types';

function makePointId(index: number): string {
  return `mp_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

export function clampNormalized(v: number): number {
  if (!Number.isFinite(v)) return 0.5;
  return Math.max(-0.25, Math.min(1.25, v));
}

export function createDefaultMask(): ClipMask {
  return {
    shape: 'none',
    mode: 'reveal',
    featherPx: 0,
    opacity: 1,
    points: [],
  };
}

export function createDefaultMaskPoints(shape: MaskShape): MaskPoint[] {
  if (shape === 'none') return [];
  if (shape === 'circle') {
    return createMaskPointsFromBounds('circle', 0.18, 0.18, 0.82, 0.82);
  }
  if (shape === 'ellipse') {
    return createMaskPointsFromBounds('ellipse', 0.14, 0.18, 0.86, 0.82);
  }
  return createMaskPointsFromBounds('rectangle', 0.16, 0.16, 0.84, 0.84);
}

/**
 * Generates 4 canonical path points from normalized [0..1] bounding box coordinates.
 * - Rectangle: [TopLeft, TopRight, BottomRight, BottomLeft]
 * - Ellipse / Circle: 4 cardinal spline points [Top, Right, Bottom, Left]
 */
export function createMaskPointsFromBounds(
  shape: MaskShape,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): MaskPoint[] {
  if (shape === 'none') return [];
  const minX = clampNormalized(Math.min(x0, x1));
  const maxX = clampNormalized(Math.max(x0, x1));
  const minY = clampNormalized(Math.min(y0, y1));
  const maxY = clampNormalized(Math.max(y0, y1));

  if (shape === 'ellipse' || shape === 'circle') {
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const rx = Math.max(0.015, (maxX - minX) * 0.5);
    const ry = Math.max(0.015, (maxY - minY) * 0.5);
    return [
      { id: makePointId(0), x: cx, y: cy - ry }, // Top
      { id: makePointId(1), x: cx + rx, y: cy }, // Right
      { id: makePointId(2), x: cx, y: cy + ry }, // Bottom
      { id: makePointId(3), x: cx - rx, y: cy }, // Left
    ];
  }

  return [
    { id: makePointId(0), x: minX, y: minY },
    { id: makePointId(1), x: maxX, y: minY },
    { id: makePointId(2), x: maxX, y: maxY },
    { id: makePointId(3), x: minX, y: maxY },
  ];
}

export function cloneClipMask(mask?: ClipMask): ClipMask | undefined {
  if (!mask) return undefined;
  return {
    ...mask,
    points: mask.points.map((p) => ({ ...p })),
  };
}

/**
 * Resolves the effective ClipMask from either explicit `transform.mask` or legacy
 * `maskShape` / `maskFeather` properties.
 */
export function resolveClipMask(
  transform: Pick<ClipTransform, 'maskShape' | 'maskFeather' | 'mask'>
): ClipMask {
  if (transform.mask) {
    const shape = transform.mask.shape ?? transform.maskShape ?? 'none';
    if (shape === 'none') {
      return {
        shape: 'none',
        mode: transform.mask.mode ?? 'reveal',
        featherPx: Math.max(0, Math.min(60, transform.mask.featherPx ?? transform.maskFeather ?? 0)),
        opacity: Math.max(0, Math.min(1, transform.mask.opacity ?? 1)),
        points: [],
      };
    }
    const pts =
      transform.mask.points && transform.mask.points.length >= 3
        ? transform.mask.points
        : createDefaultMaskPoints(shape);
    return {
      shape,
      mode: transform.mask.mode === 'hide' ? 'hide' : 'reveal',
      featherPx: Math.max(0, Math.min(60, transform.mask.featherPx ?? transform.maskFeather ?? 0)),
      opacity: Math.max(0, Math.min(1, transform.mask.opacity ?? 1)),
      points: pts,
    };
  }

  if (transform.maskShape && transform.maskShape !== 'none') {
    return {
      shape: transform.maskShape,
      mode: 'reveal',
      featherPx: Math.max(0, Math.min(60, transform.maskFeather ?? 0)),
      opacity: 1,
      points: createDefaultMaskPoints(transform.maskShape),
    };
  }

  return createDefaultMask();
}

export interface MaskCurveSegment {
  kind: 'line' | 'cubic';
  x1: number;
  y1: number;
  cp1x?: number;
  cp1y?: number;
  cp2x?: number;
  cp2y?: number;
}

/**
 * Computes closed path segments in pixel coordinates centered around (0, 0) for Canvas 2D,
 * or shifted by (originX, originY) for SVG overlays.
 */
export function computeMaskSegments(
  mask: ClipMask,
  width: number,
  height: number,
  centeredAtZero = true
): { startX: number; startY: number; segments: MaskCurveSegment[] } | null {
  if (mask.shape === 'none' || mask.points.length < 3) return null;

  const toPx = (pt: MaskPoint) => ({
    x: (centeredAtZero ? pt.x - 0.5 : pt.x) * width,
    y: (centeredAtZero ? pt.y - 0.5 : pt.y) * height,
  });

  const pts = mask.points.map(toPx);
  const n = pts.length;

  if (mask.shape === 'rectangle') {
    const segments: MaskCurveSegment[] = [];
    for (let i = 0; i < n; i++) {
      const next = pts[(i + 1) % n];
      segments.push({ kind: 'line', x1: next.x, y1: next.y });
    }
    return { startX: pts[0].x, startY: pts[0].y, segments };
  }

  // Smooth C1 closed cubic Bezier loop with chord-length-weighted tangents.
  // Matches exact 0.55228 * radius Bezier constant at N = 4 while staying smooth on subdivided arcs.
  const k = (4 / 3) * (Math.SQRT2 - 1); // ~0.55228
  const tangents = pts.map((curr, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const dIn = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const dOut = Math.hypot(next.x - curr.x, next.y - curr.y);
    const total = Math.max(1e-5, dIn + dOut);
    const vx = (next.x - prev.x) / total;
    const vy = (next.y - prev.y) / total;
    return {
      inX: vx * dIn * k,
      inY: vy * dIn * k,
      outX: vx * dOut * k,
      outY: vy * dOut * k,
    };
  });

  const segments: MaskCurveSegment[] = [];
  for (let i = 0; i < n; i++) {
    const curr = pts[i];
    const nextIdx = (i + 1) % n;
    const next = pts[nextIdx];
    const tCurr = tangents[i];
    const tNext = tangents[nextIdx];
    segments.push({
      kind: 'cubic',
      cp1x: curr.x + tCurr.outX,
      cp1y: curr.y + tCurr.outY,
      cp2x: next.x - tNext.inX,
      cp2y: next.y - tNext.inY,
      x1: next.x,
      y1: next.y,
    });
  }

  return { startX: pts[0].x, startY: pts[0].y, segments };
}

/**
 * Traces the mask subpath onto any Canvas 2D / OffscreenCanvas context (clip-local space).
 * Does NOT call beginPath() or close-outer-rect so callers can compose evenodd holes.
 */
export function traceMaskSubpath(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  mask: ClipMask,
  width: number,
  height: number
): boolean {
  const geom = computeMaskSegments(mask, width, height, true);
  if (!geom) return false;

  ctx.moveTo(geom.startX, geom.startY);
  for (const seg of geom.segments) {
    if (seg.kind === 'line') {
      ctx.lineTo(seg.x1, seg.y1);
    } else {
      ctx.bezierCurveTo(
        seg.cp1x ?? seg.x1,
        seg.cp1y ?? seg.y1,
        seg.cp2x ?? seg.x1,
        seg.cp2y ?? seg.y1,
        seg.x1,
        seg.y1
      );
    }
  }
  ctx.closePath();
  return true;
}

/**
 * Generates an SVG path string in uncentered [0..width, 0..height] coordinates.
 */
export function buildSvgMaskPath(
  mask: ClipMask,
  width: number,
  height: number
): string {
  const geom = computeMaskSegments(mask, width, height, false);
  if (!geom) return '';

  const parts: string[] = [`M ${geom.startX.toFixed(2)} ${geom.startY.toFixed(2)}`];
  for (const seg of geom.segments) {
    if (seg.kind === 'line') {
      parts.push(`L ${seg.x1.toFixed(2)} ${seg.y1.toFixed(2)}`);
    } else {
      parts.push(
        `C ${(seg.cp1x ?? seg.x1).toFixed(2)} ${(seg.cp1y ?? seg.y1).toFixed(2)}, ${(
          seg.cp2x ?? seg.x1
        ).toFixed(2)} ${(seg.cp2y ?? seg.y1).toFixed(2)}, ${seg.x1.toFixed(2)} ${seg.y1.toFixed(2)}`
      );
    }
  }
  parts.push('Z');
  return parts.join(' ');
}

/**
 * Inserts a new path point at the midpoint of the longest segment in `points`.
 * For elliptical/circular splines, evaluates the cubic Bezier curve midpoint B(0.5)
 * so the inserted point lies cleanly on the curved contour.
 */
export function insertMaskPointOnLongestEdge(
  points: MaskPoint[],
  shape: MaskShape = 'rectangle'
): MaskPoint[] {
  if (points.length < 3) return points;
  const n = points.length;
  let bestIdx = 0;
  let bestLen = -1;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > bestLen) {
      bestLen = len;
      bestIdx = i;
    }
  }
  const a = points[bestIdx];
  const b = points[(bestIdx + 1) % n];

  let midX = (a.x + b.x) * 0.5;
  let midY = (a.y + b.y) * 0.5;

  if (shape === 'ellipse' || shape === 'circle') {
    const k = (4 / 3) * (Math.SQRT2 - 1);
    const prevA = points[(bestIdx - 1 + n) % n];
    const nextB = points[(bestIdx + 2) % n];
    const dInA = Math.hypot(a.x - prevA.x, a.y - prevA.y);
    const dOutA = Math.hypot(b.x - a.x, b.y - a.y);
    const dOutB = Math.hypot(nextB.x - b.x, nextB.y - b.y);
    const cp1x = a.x + ((b.x - prevA.x) / Math.max(1e-5, dInA + dOutA)) * dOutA * k;
    const cp1y = a.y + ((b.y - prevA.y) / Math.max(1e-5, dInA + dOutA)) * dOutA * k;
    const cp2x = b.x - ((nextB.x - a.x) / Math.max(1e-5, dOutA + dOutB)) * dOutA * k;
    const cp2y = b.y - ((nextB.y - a.y) / Math.max(1e-5, dOutA + dOutB)) * dOutA * k;
    midX = 0.125 * a.x + 0.375 * cp1x + 0.375 * cp2x + 0.125 * b.x;
    midY = 0.125 * a.y + 0.375 * cp1y + 0.375 * cp2y + 0.125 * b.y;
  }

  const inserted: MaskPoint = {
    id: makePointId(n),
    x: clampNormalized(midX),
    y: clampNormalized(midY),
  };
  const next = [...points];
  next.splice(bestIdx + 1, 0, inserted);
  return next;
}

export function isPointInMaskPolygon(
  u: number,
  v: number,
  points: MaskPoint[]
): boolean {
  if (points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    const intersect =
      yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Converts project-space coordinates `(px, py)` in [0..width, 0..height] into clip-local
 * normalized coordinates `(u, v)` accounting for evaluated clip translation, rotation, and scale.
 */
export function projectToClipNormalized(
  px: number,
  py: number,
  transform: Pick<ClipTransform, 'x' | 'y' | 'scale' | 'rotationDeg'>,
  width: number,
  height: number
): { u: number; v: number } {
  const cx = width * 0.5 + transform.x * width;
  const cy = height * 0.5 + transform.y * height;
  const dx = px - cx;
  const dy = py - cy;
  const rad = (transform.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = dx * cos + dy * sin;
  const ry = -dx * sin + dy * cos;
  const safeScale = Math.abs(transform.scale) > 0.01 ? transform.scale : 0.01;
  return {
    u: clampNormalized(0.5 + rx / (safeScale * width)),
    v: clampNormalized(0.5 + ry / (safeScale * height)),
  };
}
