import { BUILTIN_LUTS } from './defaults';
import type {
  ClipColorGrade,
  ColorWheelBalance,
  CubeLutTable,
  ToneCurveChannel,
  ToneCurvePoint,
  ToneCurves,
} from './types';

export const IDENTITY_CURVE: readonly ToneCurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

export const TONE_CURVE_PRESETS: Array<{
  id: string;
  label: string;
  channel: ToneCurveChannel;
  points: ToneCurvePoint[];
}> = [
  {
    id: 'linear',
    label: 'Linear',
    channel: 'luma',
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 's_contrast',
    label: 'S-Curve',
    channel: 'luma',
    points: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.19 },
      { x: 0.75, y: 0.82 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'film_fade',
    label: 'Fade',
    channel: 'luma',
    points: [
      { x: 0, y: 0.08 },
      { x: 0.28, y: 0.26 },
      { x: 0.76, y: 0.8 },
      { x: 1, y: 0.94 },
    ],
  },
  {
    id: 'matte_lift',
    label: 'Matte',
    channel: 'luma',
    points: [
      { x: 0, y: 0.11 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 0.92 },
    ],
  },
  {
    id: 'hard_punch',
    label: 'Punch',
    channel: 'luma',
    points: [
      { x: 0, y: 0 },
      { x: 0.22, y: 0.12 },
      { x: 0.5, y: 0.5 },
      { x: 0.78, y: 0.9 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'highlight_roll',
    label: 'Soft Hi',
    channel: 'luma',
    points: [
      { x: 0, y: 0 },
      { x: 0.55, y: 0.58 },
      { x: 0.82, y: 0.82 },
      { x: 1, y: 0.91 },
    ],
  },
];

export function createDefaultToneCurves(): ToneCurves {
  return {
    luma: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    b: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
  };
}

export function cloneToneCurves(curves?: ToneCurves | null): ToneCurves {
  if (!curves) return createDefaultToneCurves();
  const cloneArr = (arr?: ToneCurvePoint[]) =>
    arr && arr.length >= 2
      ? arr.map((pt) => ({ x: pt.x, y: pt.y }))
      : [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  return {
    luma: cloneArr(curves.luma),
    r: cloneArr(curves.r),
    g: cloneArr(curves.g),
    b: cloneArr(curves.b),
  };
}

export function normalizeCurvePoints(points?: ToneCurvePoint[] | null): ToneCurvePoint[] {
  if (!points || points.length < 2) {
    return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  }
  const sorted = points
    .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))
    .map((pt) => ({
      x: Math.max(0, Math.min(1, pt.x)),
      y: Math.max(0, Math.min(1, pt.y)),
    }))
    .sort((a, b) => a.x - b.x);

  if (sorted.length < 2) {
    return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  }

  // Deduplicate nearly identical x values while keeping start/end points anchored cleanly
  const out: ToneCurvePoint[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    const cur = sorted[i];
    if (cur.x - prev.x < 0.008) {
      if (i === sorted.length - 1) {
        out[out.length - 1] = cur;
      }
      continue;
    }
    out.push(cur);
  }
  if (out.length < 2) {
    return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  }
  return out;
}

export function isCurveNeutral(points?: ToneCurvePoint[] | null): boolean {
  if (!points || points.length < 2) return true;
  return points.every((pt) => Math.abs(pt.y - pt.x) < 0.004);
}

export function areToneCurvesNeutral(curves?: ToneCurves | null): boolean {
  if (!curves) return true;
  return (
    isCurveNeutral(curves.luma) &&
    isCurveNeutral(curves.r) &&
    isCurveNeutral(curves.g) &&
    isCurveNeutral(curves.b)
  );
}

/**
 * Evaluates a tone curve using Fritsch-Carlson monotone cubic Hermite interpolation
 * so S-curves and matte lifts remain smooth without overshoot artifacts.
 */
export function evaluateMonotoneCurve(points: ToneCurvePoint[] | undefined, x: number): number {
  const pts = normalizeCurvePoints(points);
  const clampedX = Math.max(0, Math.min(1, x));
  if (clampedX <= pts[0].x) return Math.max(0, Math.min(1, pts[0].y));
  const last = pts[pts.length - 1];
  if (clampedX >= last.x) return Math.max(0, Math.min(1, last.y));

  const n = pts.length;
  if (n === 2) {
    const t = (clampedX - pts[0].x) / Math.max(1e-6, pts[1].x - pts[0].x);
    return Math.max(0, Math.min(1, pts[0].y + (pts[1].y - pts[0].y) * t));
  }

  const dx = new Array<number>(n - 1);
  const dy = new Array<number>(n - 1);
  const m = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-6, pts[i + 1].x - pts[i].x);
    dy[i] = pts[i + 1].y - pts[i].y;
    m[i] = dy[i] / dx[i];
  }

  const tangents = new Array<number>(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity constraint
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        tangents[i] = tau * a * m[i];
        tangents[i + 1] = tau * b * m[i];
      }
    }
  }

  // Locate interval containing clampedX
  let seg = 0;
  while (seg < n - 2 && clampedX > pts[seg + 1].x) {
    seg++;
  }
  const h = dx[seg];
  const t = (clampedX - pts[seg].x) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const y =
    h00 * pts[seg].y +
    h10 * h * tangents[seg] +
    h01 * pts[seg + 1].y +
    h11 * h * tangents[seg + 1];

  return Math.max(0, Math.min(1, y));
}

export function buildCurveLut256(points?: ToneCurvePoint[] | null): Uint8Array {
  const lut = new Uint8Array(256);
  if (isCurveNeutral(points)) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }
  for (let i = 0; i < 256; i++) {
    lut[i] = Math.round(evaluateMonotoneCurve(points ?? undefined, i / 255) * 255);
  }
  return lut;
}

export const DEFAULT_COLOR_WHEEL: ColorWheelBalance = {
  r: 0,
  g: 0,
  b: 0,
  luma: 0,
};

export function createNeutralColorGrade(): ClipColorGrade {
  return {
    exposure: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    tint: 0,
    highlights: 0,
    shadows: 0,
    lift: { ...DEFAULT_COLOR_WHEEL },
    gamma: { ...DEFAULT_COLOR_WHEEL },
    gain: { ...DEFAULT_COLOR_WHEEL },
    curves: createDefaultToneCurves(),
    lutId: null,
    lutIntensity: 0.85,
    customLutName: null,
    customLutTint: null,
    customLutTable: null,
  };
}

export function isColorWheelNeutral(w?: ColorWheelBalance | null): boolean {
  if (!w) return true;
  return (
    Math.abs(w.r) < 0.002 &&
    Math.abs(w.g) < 0.002 &&
    Math.abs(w.b) < 0.002 &&
    Math.abs(w.luma) < 0.002
  );
}

export function hasPixelColorGrade(color: ClipColorGrade): boolean {
  return (
    !isColorWheelNeutral(color.lift) ||
    !isColorWheelNeutral(color.gamma) ||
    !isColorWheelNeutral(color.gain) ||
    !areToneCurvesNeutral(color.curves) ||
    Boolean(color.customLutTable && color.lutIntensity > 0.001) ||
    Boolean(color.lutId && color.lutIntensity > 0.001) ||
    Boolean(color.customLutTint && color.lutIntensity > 0.001)
  );
}

export function hasAnyColorGrade(color: ClipColorGrade): boolean {
  return (
    color.exposure !== 0 ||
    color.contrast !== 0 ||
    color.saturation !== 0 ||
    color.temperature !== 0 ||
    color.tint !== 0 ||
    color.highlights !== 0 ||
    color.shadows !== 0 ||
    hasPixelColorGrade(color)
  );
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Evaluates a 3D .cube LUT at normalized input (r, g, b) using trilinear interpolation.
 * Follows Adobe .cube specification ordering (R varies fastest, G middle, B slowest).
 */
export function sampleCubeLut3D(
  table: CubeLutTable,
  rIn: number,
  gIn: number,
  bIn: number
): [number, number, number] {
  const { size, domainMin, domainMax, data } = table;
  if (size < 2 || data.length < size * size * size * 3) {
    return [rIn, gIn, bIn];
  }

  const maxIdx = size - 1;
  const rx = clamp01((rIn - domainMin[0]) / Math.max(1e-6, domainMax[0] - domainMin[0])) * maxIdx;
  const gx = clamp01((gIn - domainMin[1]) / Math.max(1e-6, domainMax[1] - domainMin[1])) * maxIdx;
  const bx = clamp01((bIn - domainMin[2]) / Math.max(1e-6, domainMax[2] - domainMin[2])) * maxIdx;

  const r0 = Math.floor(rx);
  const g0 = Math.floor(gx);
  const b0 = Math.floor(bx);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = rx - r0;
  const fg = gx - g0;
  const fb = bx - b0;

  const idx = (ri: number, gi: number, bi: number) => ((bi * size + gi) * size + ri) * 3;

  const c000 = idx(r0, g0, b0);
  const c100 = idx(r1, g0, b0);
  const c010 = idx(r0, g1, b0);
  const c110 = idx(r1, g1, b0);
  const c001 = idx(r0, g0, b1);
  const c101 = idx(r1, g0, b1);
  const c011 = idx(r0, g1, b1);
  const c111 = idx(r1, g1, b1);

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  const outR = lerp(
    lerp(lerp(data[c000], data[c100], fr), lerp(data[c010], data[c110], fr), fg),
    lerp(lerp(data[c001], data[c101], fr), lerp(data[c011], data[c111], fr), fg),
    fb
  );
  const outG = lerp(
    lerp(lerp(data[c000 + 1], data[c100 + 1], fr), lerp(data[c010 + 1], data[c110 + 1], fr), fg),
    lerp(lerp(data[c001 + 1], data[c101 + 1], fr), lerp(data[c011 + 1], data[c111 + 1], fr), fg),
    fb
  );
  const outB = lerp(
    lerp(lerp(data[c000 + 2], data[c100 + 2], fr), lerp(data[c010 + 2], data[c110 + 2], fr), fg),
    lerp(lerp(data[c001 + 2], data[c101 + 2], fr), lerp(data[c011 + 2], data[c111 + 2], fr), fg),
    fb
  );

  return [clamp01(outR), clamp01(outG), clamp01(outB)];
}

/**
 * Downsamples large 3D LUTs (e.g. 33^3 or 65^3) to a compact grid (default 17^3)
 * using trilinear sampling so project JSON persistence and worker transfer stay fast.
 */
export function resampleCubeLut3D(table: CubeLutTable, targetSize = 17): CubeLutTable {
  if (table.size <= targetSize) return table;
  const out = new Array<number>(targetSize * targetSize * targetSize * 3);
  const denom = Math.max(1, targetSize - 1);
  let p = 0;
  for (let b = 0; b < targetSize; b++) {
    const bv = table.domainMin[2] + (b / denom) * (table.domainMax[2] - table.domainMin[2]);
    for (let g = 0; g < targetSize; g++) {
      const gv = table.domainMin[1] + (g / denom) * (table.domainMax[1] - table.domainMin[1]);
      for (let r = 0; r < targetSize; r++) {
        const rv = table.domainMin[0] + (r / denom) * (table.domainMax[0] - table.domainMin[0]);
        const [sr, sg, sb] = sampleCubeLut3D(table, rv, gv, sbClamp(bv));
        out[p++] = Number(sr.toFixed(5));
        out[p++] = Number(sg.toFixed(5));
        out[p++] = Number(sb.toFixed(5));
      }
    }
  }
  return {
    title: table.title,
    size: targetSize,
    originalSize: table.originalSize ?? table.size,
    domainMin: table.domainMin,
    domainMax: table.domainMax,
    data: out,
  };
}

function sbClamp(v: number): number {
  return Number.isFinite(v) ? v : 0;
}

/**
 * Applies a rich per-pixel built-in LUT transform (tone curve + split-tone + saturation).
 */
function applyBuiltinLutLook(
  r: number,
  g: number,
  b: number,
  lutId: string
): [number, number, number] {
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sCurve = (v: number, strength: number) => {
    const c = clamp01(v);
    const s = c * c * (3 - 2 * c);
    return c + (s - c) * strength;
  };

  if (lutId === 'lut_teal_amber') {
    // Nordic Dusk: cool teal shadows, warm amber highlights, subtle contrast S-curve
    const sr = sCurve(r, 0.35);
    const sg = sCurve(g, 0.3);
    const sb = sCurve(b, 0.3);
    const sh = Math.pow(1 - luma, 1.4);
    const hi = Math.pow(luma, 1.25);
    let outR = sr - sh * 0.07 + hi * 0.095;
    let outG = sg + sh * 0.02 + hi * 0.025;
    let outB = sb + sh * 0.085 - hi * 0.085;
    const outL = 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;
    outR = outL + (outR - outL) * 1.12;
    outG = outL + (outG - outL) * 1.12;
    outB = outL + (outB - outL) * 1.12;
    return [clamp01(outR), clamp01(outG), clamp01(outB)];
  }

  if (lutId === 'lut_filmic_matte') {
    // Matte Print 2383: lifted blacks, rolled-off highlights, muted warm-olive mids
    const lift = (v: number) => 0.045 + sCurve(v, 0.42) * 0.895;
    let outR = lift(r) + 0.025 * (1 - luma) + 0.02 * luma;
    let outG = lift(g) + 0.015 * (1 - luma) + 0.008 * luma;
    let outB = lift(b) + 0.005 * (1 - luma) - 0.03 * luma;
    const outL = 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;
    outR = outL + (outR - outL) * 0.88;
    outG = outL + (outG - outL) * 0.88;
    outB = outL + (outB - outL) * 0.88;
    return [clamp01(outR), clamp01(outG), clamp01(outB)];
  }

  if (lutId === 'lut_crisp_day') {
    // Daylight Clean: bright open mids, crisp blue-sky separation, clean saturation
    let outR = sCurve(r + 0.02, 0.26) - 0.015 * (1 - luma);
    let outG = sCurve(g + 0.025, 0.26) + 0.01;
    let outB = sCurve(b + 0.03, 0.26) + 0.035 * (1 - luma);
    const outL = 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;
    outR = outL + (outR - outL) * 1.18;
    outG = outL + (outG - outL) * 1.18;
    outB = outL + (outB - outL) * 1.18;
    return [clamp01(outR), clamp01(outG), clamp01(outB)];
  }

  if (lutId === 'lut_silver_mono') {
    // Silver Halide B&W: high-contrast panchromatic response with gentle shadow silver
    const mono = clamp01(0.29 * r + 0.59 * g + 0.12 * b);
    const curved = sCurve(mono, 0.55);
    return [clamp01(curved + 0.008), clamp01(curved + 0.005), clamp01(curved - 0.004)];
  }

  // Fallback using metadata tint/contrast/saturation
  const meta = BUILTIN_LUTS.find((l) => l.id === lutId);
  if (!meta) return [r, g, b];
  const [tr, tg, tb] = meta.tint;
  return [
    clamp01(r + tr / 255),
    clamp01(g + tg / 255),
    clamp01(b + tb / 255),
  ];
}

/**
 * Applies Lift / Gamma / Gain color wheels, true 3D .cube LUT trilinear lookup,
 * and built-in LUT tone transforms directly to an RGBA pixel buffer in-place.
 */
export function applyPixelColorGrade(
  rgba: Uint8ClampedArray,
  color: ClipColorGrade
): void {
  const lift = color.lift;
  const gamma = color.gamma;
  const gain = color.gain;
  const doLift = !isColorWheelNeutral(lift);
  const doGamma = !isColorWheelNeutral(gamma);
  const doGain = !isColorWheelNeutral(gain);

  const lR = lift ? lift.r * 0.28 + lift.luma * 0.22 : 0;
  const lG = lift ? lift.g * 0.28 + lift.luma * 0.22 : 0;
  const lB = lift ? lift.b * 0.28 + lift.luma * 0.22 : 0;

  const gmR = gamma ? Math.pow(2, -(gamma.r * 0.65 + gamma.luma * 0.55)) : 1;
  const gmG = gamma ? Math.pow(2, -(gamma.g * 0.65 + gamma.luma * 0.55)) : 1;
  const gmB = gamma ? Math.pow(2, -(gamma.b * 0.65 + gamma.luma * 0.55)) : 1;

  const gnR = gain ? Math.max(0.25, 1 + gain.r * 0.55 + gain.luma * 0.45) : 1;
  const gnG = gain ? Math.max(0.25, 1 + gain.g * 0.55 + gain.luma * 0.45) : 1;
  const gnB = gain ? Math.max(0.25, 1 + gain.b * 0.55 + gain.luma * 0.45) : 1;

  const doCurves = !areToneCurvesNeutral(color.curves);
  const intensity = clamp01(color.lutIntensity ?? 0.85);
  const customTable = color.customLutTable && color.customLutTable.size >= 2 ? color.customLutTable : null;
  const activeLutId = color.lutId;
  const customTint = !customTable ? color.customLutTint : null;

  if (!doLift && !doGamma && !doGain && !doCurves && intensity <= 0.001) return;

  // Compose master Luma + per-channel R/G/B curves into single 256-entry LUTs per channel
  let lutR: Uint8Array | null = null;
  let lutG: Uint8Array | null = null;
  let lutB: Uint8Array | null = null;
  if (doCurves && color.curves) {
    const lumaLut = buildCurveLut256(color.curves.luma);
    const rawR = buildCurveLut256(color.curves.r);
    const rawG = buildCurveLut256(color.curves.g);
    const rawB = buildCurveLut256(color.curves.b);
    lutR = new Uint8Array(256);
    lutG = new Uint8Array(256);
    lutB = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const m = lumaLut[i];
      lutR[i] = rawR[m];
      lutG[i] = rawG[m];
      lutB[i] = rawB[m];
    }
  }

  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    let r = rgba[i] / 255;
    let g = rgba[i + 1] / 255;
    let b = rgba[i + 2] / 255;

    // ASC-CDL style Lift -> Gain -> Gamma color wheels
    if (doLift) {
      r = clamp01(r + lR * (1 - r));
      g = clamp01(g + lG * (1 - g));
      b = clamp01(b + lB * (1 - b));
    }
    if (doGain) {
      r = clamp01(r * gnR);
      g = clamp01(g * gnG);
      b = clamp01(b * gnB);
    }
    if (doGamma) {
      r = clamp01(Math.pow(r, gmR));
      g = clamp01(Math.pow(g, gmG));
      b = clamp01(Math.pow(b, gmB));
    }

    // Master Luma & per-channel RGB Tone Curves (precomposed 256-entry LUTs)
    if (lutR && lutG && lutB) {
      r = lutR[Math.round(clamp01(r) * 255)] / 255;
      g = lutG[Math.round(clamp01(g) * 255)] / 255;
      b = lutB[Math.round(clamp01(b) * 255)] / 255;
    }

    // Active LUT blend (3D .cube table takes priority when loaded alongside/instead of builtin)
    if (intensity > 0.001) {
      if (customTable) {
        const [lr, lg, lb] = sampleCubeLut3D(customTable, r, g, b);
        r = r + (lr - r) * intensity;
        g = g + (lg - g) * intensity;
        b = b + (lb - b) * intensity;
      } else if (activeLutId) {
        const [lr, lg, lb] = applyBuiltinLutLook(r, g, b, activeLutId);
        r = r + (lr - r) * intensity;
        g = g + (lg - g) * intensity;
        b = b + (lb - b) * intensity;
      } else if (customTint) {
        const [tr, tg, tb] = customTint;
        r = clamp01(r + (tr / 255) * intensity * 0.45);
        g = clamp01(g + (tg / 255) * intensity * 0.45);
        b = clamp01(b + (tb / 255) * intensity * 0.45);
      }
    }

    rgba[i] = Math.round(clamp01(r) * 255);
    rgba[i + 1] = Math.round(clamp01(g) * 255);
    rgba[i + 2] = Math.round(clamp01(b) * 255);
  }
}

/**
 * Generates an intensity-scaled CSS filter string for fast preview styling.
 */
export function buildScaledLutCssFilter(lutId: string | null, intensity: number): string {
  const k = clamp01(intensity);
  if (!lutId || k <= 0.001) return 'none';
  if (lutId === 'lut_teal_amber') {
    return `contrast(${(1 + 0.15 * k).toFixed(3)}) saturate(${(1 + 0.1 * k).toFixed(3)}) sepia(${(0.25 * k).toFixed(3)}) hue-rotate(${(-15 * k).toFixed(1)}deg)`;
  }
  if (lutId === 'lut_filmic_matte') {
    return `contrast(${(1 + 0.2 * k).toFixed(3)}) saturate(${(1 - 0.1 * k).toFixed(3)}) brightness(${(1 - 0.04 * k).toFixed(3)}) sepia(${(0.12 * k).toFixed(3)})`;
  }
  if (lutId === 'lut_crisp_day') {
    return `contrast(${(1 + 0.1 * k).toFixed(3)}) saturate(${(1 + 0.15 * k).toFixed(3)}) brightness(${(1 + 0.04 * k).toFixed(3)})`;
  }
  if (lutId === 'lut_silver_mono') {
    return `grayscale(${k.toFixed(3)}) contrast(${(1 + 0.25 * k).toFixed(3)}) brightness(${(1 + 0.02 * k).toFixed(3)})`;
  }
  return 'none';
}
