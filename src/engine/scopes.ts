export type ScopeViewMode = 'all' | 'quad' | 'histogram' | 'parade' | 'vectorscope' | 'waveform';

export interface ScopeFrameData {
  histogramR: Uint32Array;
  histogramG: Uint32Array;
  histogramB: Uint32Array;
  histogramLuma: Uint32Array;
  waveformCols: Uint8Array; // 64 cols x 64 luma bins
  paradeR: Uint8Array;      // 48 cols x 64 bins
  paradeG: Uint8Array;      // 48 cols x 64 bins
  paradeB: Uint8Array;      // 48 cols x 64 bins
  vectorPoints: Uint8Array; // Packed [cbNormByte, crNormByte, r, g, b] x N
  vectorCount: number;
  avgLumaPct: number;       // 0..100 measured mean luma
  peakSatPct: number;       // 0..100 measured peak chroma saturation
  skinToneRatioPct: number; // 0..100 % of chromatic pixels within +/-14° of 123° skin line
  shadowCrushPct: number;   // 0..100 % of pixels with luma <= 5
  highlightClipPct: number; // 0..100 % of pixels with luma >= 250
  peakRPct: number;         // 0..100 max red channel level
  peakGPct: number;         // 0..100 max green channel level
  peakBPct: number;         // 0..100 max blue channel level
  avgSatPct: number;        // 0..100 mean saturation of chromatic pixels
  dominantHueDeg: number | null; // 0..360° dominant chromatic hue angle (null when neutral)
}

export interface VectorscopeOptions {
  showSkinLine?: boolean;
  zoom?: number; // 1 = standard, 2 = 2x zoomed center
  showGraticule?: boolean;
  showColorWheel?: boolean; // Calibrated Rec.709 hue spectrum ring
  transparentBg?: boolean; // Transparent canvas exterior for floating stage overlay
  bgAlpha?: number; // 0..1 inner glass opacity when transparentBg is true
}

/**
 * Computes real-time histogram, RGB parade, luma waveform, Rec.709 vectorscope,
 * and IRE clipping/crush diagnostics directly from an RGBA pixel buffer.
 */
export function computeScopesFromRgba(
  img: Uint8ClampedArray,
  sampleW: number,
  sampleH: number
): ScopeFrameData | null {
  if (sampleW <= 0 || sampleH <= 0 || img.length < sampleW * sampleH * 4) {
    return null;
  }

  const histogramR = new Uint32Array(64);
  const histogramG = new Uint32Array(64);
  const histogramB = new Uint32Array(64);
  const histogramLuma = new Uint32Array(64);

  const waveW = 64;
  const waveH = 64;
  const waveformCols = new Uint8Array(waveW * waveH);

  const paradeW = 48;
  const paradeR = new Uint8Array(paradeW * waveH);
  const paradeG = new Uint8Array(paradeW * waveH);
  const paradeB = new Uint8Array(paradeW * waveH);

  const totalPixels = sampleW * sampleH;
  const vectorPoints = new Uint8Array(Math.ceil(totalPixels / 2) * 5);
  let vectorCount = 0;
  let lumaSum = 0;
  let maxSat = 0;
  let chromaticCount = 0;
  let skinAlignedCount = 0;
  let satSum = 0;
  let hueVecX = 0;
  let hueVecY = 0;
  let crushedCount = 0;
  let clippedCount = 0;
  let maxR = 0;
  let maxG = 0;
  let maxB = 0;

  // Skin-tone I-line direction vector in (x=Cb, y=-Cr) unit screen space (~123° upper-left)
  const skinUx = -0.48 / Math.hypot(-0.48, -0.84);
  const skinUy = -0.84 / Math.hypot(-0.48, -0.84);

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      if (r > maxR) maxR = r;
      if (g > maxG) maxG = g;
      if (b > maxB) maxB = b;

      const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      lumaSum += luma;
      if (luma <= 5) crushedCount++;
      if (luma >= 250) clippedCount++;

      histogramR[r >> 2]++;
      histogramG[g >> 2]++;
      histogramB[b >> 2]++;
      histogramLuma[luma >> 2]++;

      const wCol = Math.min(waveW - 1, Math.floor((x / sampleW) * waveW));
      const wBin = Math.min(waveH - 1, Math.floor((1 - luma / 255) * (waveH - 1)));
      const wIdx = wBin * waveW + wCol;
      waveformCols[wIdx] = Math.min(255, waveformCols[wIdx] + 24);

      const pCol = Math.min(paradeW - 1, Math.floor((x / sampleW) * paradeW));
      const rBin = Math.min(waveH - 1, Math.floor((1 - r / 255) * (waveH - 1)));
      const gBin = Math.min(waveH - 1, Math.floor((1 - g / 255) * (waveH - 1)));
      const bBin = Math.min(waveH - 1, Math.floor((1 - b / 255) * (waveH - 1)));
      paradeR[rBin * paradeW + pCol] = Math.min(255, paradeR[rBin * paradeW + pCol] + 32);
      paradeG[gBin * paradeW + pCol] = Math.min(255, paradeG[gBin * paradeW + pCol] + 32);
      paradeB[bBin * paradeW + pCol] = Math.min(255, paradeB[bBin * paradeW + pCol] + 32);

      if ((x + y) % 2 === 0) {
        // Rec.709 Cb / Cr projection (-0.5..+0.5 mapped to 0..255)
        const cb = (-0.114572 * r - 0.385428 * g + 0.5 * b) / 255;
        const cr = (0.5 * r - 0.454153 * g - 0.045847 * b) / 255;
        const mag = Math.hypot(cb, cr) * 2; // normalized 0..1 radius
        if (mag > maxSat) maxSat = mag;
        if (mag > 0.06) {
          chromaticCount++;
          satSum += Math.min(1, mag);
          hueVecX += cb;
          hueVecY += -cr;
          const denom = Math.hypot(cb, cr) || 1;
          const vx = cb / denom;
          const vy = -cr / denom;
          const dot = vx * skinUx + vy * skinUy;
          // cos(14°) ≈ 0.970
          if (dot >= 0.97) skinAlignedCount++;
        }
        const base = vectorCount * 5;
        vectorPoints[base] = Math.max(0, Math.min(255, Math.round((cb + 0.5) * 255)));
        vectorPoints[base + 1] = Math.max(0, Math.min(255, Math.round((-cr + 0.5) * 255)));
        vectorPoints[base + 2] = r;
        vectorPoints[base + 3] = g;
        vectorPoints[base + 4] = b;
        vectorCount++;
      }
    }
  }

  const avgSatPct =
    chromaticCount > 0 ? Math.min(100, Math.round((satSum / chromaticCount) * 100)) : 0;
  const hueMag = Math.hypot(hueVecX, hueVecY);
  const dominantHueDeg =
    chromaticCount > 0 && hueMag > 0.01
      ? Math.round(((Math.atan2(hueVecY, hueVecX) * 180) / Math.PI + 360) % 360)
      : null;

  return {
    histogramR,
    histogramG,
    histogramB,
    histogramLuma,
    waveformCols,
    paradeR,
    paradeG,
    paradeB,
    vectorPoints,
    vectorCount,
    avgLumaPct: Math.round((lumaSum / Math.max(1, totalPixels * 255)) * 100),
    peakSatPct: Math.min(100, Math.round(maxSat * 100)),
    skinToneRatioPct: chromaticCount > 0 ? Math.round((skinAlignedCount / chromaticCount) * 100) : 0,
    shadowCrushPct: Math.round((crushedCount / Math.max(1, totalPixels)) * 1000) / 10,
    highlightClipPct: Math.round((clippedCount / Math.max(1, totalPixels)) * 1000) / 10,
    peakRPct: Math.round((maxR / 255) * 100),
    peakGPct: Math.round((maxG / 255) * 100),
    peakBPct: Math.round((maxB / 255) * 100),
    avgSatPct,
    dominantHueDeg,
  };
}

/**
 * Samples a downscaled preview frame in typed arrays for real-time
 * Histogram, RGB Parade, Luma Waveform, and Rec.709 Vectorscope rendering.
 */
export function computeScopesFromCanvas(sourceCanvas: HTMLCanvasElement): ScopeFrameData | null {
  const sampleW = 120;
  const sampleH = 68;
  const off = document.createElement('canvas');
  off.width = sampleW;
  off.height = sampleH;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH);
  const img = ctx.getImageData(0, 0, sampleW, sampleH).data;
  return computeScopesFromRgba(img, sampleW, sampleH);
}

function drawHistogramRegion(
  ctx: CanvasRenderingContext2D,
  data: ScopeFrameData,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const gy = ry + (rh / 4) * i;
    ctx.beginPath();
    ctx.moveTo(rx, gy);
    ctx.lineTo(rx + rw, gy);
    ctx.stroke();
  }

  let maxVal = 1;
  for (let i = 0; i < 64; i++) {
    if (data.histogramR[i] > maxVal) maxVal = data.histogramR[i];
    if (data.histogramG[i] > maxVal) maxVal = data.histogramG[i];
    if (data.histogramB[i] > maxVal) maxVal = data.histogramB[i];
  }

  const drawCurve = (arr: Uint32Array, color: string) => {
    ctx.beginPath();
    ctx.moveTo(rx, ry + rh);
    for (let i = 0; i < 64; i++) {
      const px = rx + (i / 63) * rw;
      const py = ry + rh - (arr[i] / maxVal) * (rh - 6);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(rx + rw, ry + rh);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  ctx.globalCompositeOperation = 'screen';
  drawCurve(data.histogramR, 'rgba(239, 68, 68, 0.55)');
  drawCurve(data.histogramG, 'rgba(34, 197, 94, 0.55)');
  drawCurve(data.histogramB, 'rgba(59, 130, 246, 0.55)');
  ctx.globalCompositeOperation = 'source-over';
  drawCurve(data.histogramLuma, 'rgba(255, 255, 255, 0.16)');
  ctx.restore();
}

function drawIreGraticule(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  showLabels = true
): void {
  const levels: Array<{ ire: number; norm: number; color: string }> = [
    { ire: 100, norm: 0.02, color: 'rgba(244,63,94,0.34)' },
    { ire: 75, norm: 0.25, color: 'rgba(255,255,255,0.12)' },
    { ire: 50, norm: 0.5, color: 'rgba(245,158,11,0.22)' },
    { ire: 25, norm: 0.75, color: 'rgba(255,255,255,0.12)' },
    { ire: 0, norm: 0.98, color: 'rgba(56,189,248,0.28)' },
  ];
  ctx.save();
  ctx.lineWidth = 1;
  ctx.font = '8px ui-monospace, monospace';
  for (const lv of levels) {
    const gy = Math.round(ry + lv.norm * rh) + 0.5;
    ctx.strokeStyle = lv.color;
    ctx.beginPath();
    ctx.moveTo(rx, gy);
    ctx.lineTo(rx + rw, gy);
    ctx.stroke();
    if (showLabels && rh >= 56) {
      ctx.fillStyle = 'rgba(212,212,216,0.58)';
      const labelY = lv.ire === 100 ? gy + 8 : lv.ire === 0 ? gy - 2 : gy - 2;
      ctx.fillText(String(lv.ire), rx + 3, labelY);
    }
  }
  ctx.restore();
}

function drawParadeRegion(
  ctx: CanvasRenderingContext2D,
  data: ScopeFrameData,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  showGraticule = true
): void {
  const safeW = Math.max(3, Math.floor(rw));
  const safeH = Math.max(3, Math.floor(rh));
  const paradeW = 48;
  const waveH = 64;
  const img = ctx.createImageData(safeW, safeH);
  const buf = img.data;
  const segW = Math.max(1, Math.floor(safeW / 3));

  const paintChannel = (
    channelBins: Uint8Array,
    xOffset: number,
    cr: number,
    cg: number,
    cb: number
  ) => {
    for (let py = 0; py < safeH; py++) {
      const binY = Math.min(waveH - 1, Math.floor((py / safeH) * waveH));
      for (let px = 0; px < segW; px++) {
        const colX = Math.min(paradeW - 1, Math.floor((px / segW) * paradeW));
        const val = channelBins[binY * paradeW + colX];
        if (val > 0) {
          const alpha = Math.min(1, val / 150);
          const off = (py * safeW + (xOffset + px)) * 4;
          buf[off] = Math.round(cr * alpha);
          buf[off + 1] = Math.round(cg * alpha);
          buf[off + 2] = Math.round(cb * alpha);
          buf[off + 3] = 255;
        }
      }
    }
  };

  // Fill background dark zinc
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 9;
    buf[i + 1] = 9;
    buf[i + 2] = 11;
    buf[i + 3] = 255;
  }

  paintChannel(data.paradeR, 0, 248, 84, 84);
  paintChannel(data.paradeG, segW, 64, 224, 128);
  paintChannel(data.paradeB, segW * 2, 78, 152, 255);
  ctx.putImageData(img, Math.round(rx), Math.round(ry));

  if (showGraticule) {
    drawIreGraticule(ctx, rx, ry, safeW, safeH, safeW >= 120);
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rx + segW + 0.5, ry);
  ctx.lineTo(rx + segW + 0.5, ry + safeH);
  ctx.moveTo(rx + segW * 2 + 0.5, ry);
  ctx.lineTo(rx + segW * 2 + 0.5, ry + safeH);
  ctx.stroke();

  if (safeH >= 48) {
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(248,113,113,0.9)';
    ctx.fillText('R', rx + segW - 10, ry + 11);
    ctx.fillStyle = 'rgba(74,222,128,0.9)';
    ctx.fillText('G', rx + segW * 2 - 10, ry + 11);
    ctx.fillStyle = 'rgba(96,165,250,0.9)';
    ctx.fillText('B', rx + safeW - 10, ry + 11);
  }
  ctx.restore();
}

function drawWaveformRegion(
  ctx: CanvasRenderingContext2D,
  data: ScopeFrameData,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  showGraticule = true
): void {
  const safeW = Math.max(2, Math.floor(rw));
  const safeH = Math.max(2, Math.floor(rh));
  const waveW = 64;
  const waveH = 64;
  const img = ctx.createImageData(safeW, safeH);
  const buf = img.data;
  for (let py = 0; py < safeH; py++) {
    const binY = Math.min(waveH - 1, Math.floor((py / safeH) * waveH));
    for (let px = 0; px < safeW; px++) {
      const colX = Math.min(waveW - 1, Math.floor((px / safeW) * waveW));
      const val = data.waveformCols[binY * waveW + colX];
      const off = (py * safeW + px) * 4;
      if (val > 0) {
        const a = Math.min(1, val / 150);
        buf[off] = Math.round(56 * a + 9);
        buf[off + 1] = Math.round(196 * a + 9);
        buf[off + 2] = Math.round(248 * a + 11);
      } else {
        buf[off] = 9;
        buf[off + 1] = 9;
        buf[off + 2] = 11;
      }
      buf[off + 3] = 255;
    }
  }
  ctx.putImageData(img, Math.round(rx), Math.round(ry));
  if (showGraticule) {
    drawIreGraticule(ctx, rx, ry, safeW, safeH, safeW >= 120);
  }
}

function drawVectorscopeRegion(
  ctx: CanvasRenderingContext2D,
  data: ScopeFrameData,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  options?: VectorscopeOptions
): void {
  const showSkinLine = options?.showSkinLine ?? true;
  const showColorWheel = options?.showColorWheel ?? false;
  const transparentBg = options?.transparentBg ?? false;
  const bgAlpha = Math.max(0.15, Math.min(1, options?.bgAlpha ?? 0.82));
  const zoom = Math.max(1, options?.zoom ?? 1);

  const cx = rw / 2;
  const cy = rh / 2;
  const outerRadius = Math.min(rw, rh) * (showColorWheel ? 0.39 : 0.44);
  const wheelInnerR = outerRadius + 2;
  const wheelOuterR = outerRadius + Math.max(5, Math.min(9, Math.min(rw, rh) * 0.042));
  const radius = outerRadius * zoom;
  const outerR2 = outerRadius * outerRadius;
  const gcx = rx + cx;
  const gcy = ry + cy;

  if (transparentBg) {
    // Draw translucent circular glass backing so live footage peeks through cleanly
    ctx.save();
    ctx.fillStyle = `rgba(9, 9, 11, ${bgAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(gcx, gcy, showColorWheel ? wheelOuterR + 1 : outerRadius + 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const img = ctx.createImageData(rw, rh);
  const buf = img.data;
  if (!transparentBg) {
    for (let i = 0; i < buf.length; i += 4) {
      buf[i] = 9;
      buf[i + 1] = 9;
      buf[i + 2] = 11;
      buf[i + 3] = 255;
    }
  }

  for (let i = 0; i < data.vectorCount; i++) {
    const base = i * 5;
    const xNorm = (data.vectorPoints[base] / 255 - 0.5) * 2;
    const yNorm = (data.vectorPoints[base + 1] / 255 - 0.5) * 2;
    const dx = xNorm * radius;
    const dy = yNorm * radius;
    if (dx * dx + dy * dy > outerR2) continue;
    const px = Math.round(cx + dx);
    const py = Math.round(cy + dy);
    if (px >= 0 && px < rw && py >= 0 && py < rh) {
      const off = (py * rw + px) * 4;
      buf[off] = Math.min(255, Math.max(buf[off], data.vectorPoints[base + 2]));
      buf[off + 1] = Math.min(255, Math.max(buf[off + 1], data.vectorPoints[base + 3]));
      buf[off + 2] = Math.min(255, Math.max(buf[off + 2], data.vectorPoints[base + 4]));
      buf[off + 3] = 255;
    }
  }

  if (transparentBg) {
    // Composite imageData onto an offscreen-equivalent layer via putImageData on temp or blend manually
    // Using a cached temp canvas avoids erasing the translucent backing arc
    const tmp = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (tmp) {
      tmp.width = rw;
      tmp.height = rh;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        tctx.putImageData(img, 0, 0);
        ctx.drawImage(tmp, rx, ry);
      }
    } else {
      ctx.putImageData(img, rx, ry);
    }
  } else {
    ctx.putImageData(img, rx, ry);
  }

  // Rec.709 color targets (exact Cb/Cr vector coordinates)
  const targets: Array<[string, number, number, string]> = [
    ['R', -0.23, -0.82, '#ef4444'],
    ['Yl', -0.78, -0.14, '#eab308'],
    ['G', -0.58, 0.66, '#22c55e'],
    ['Cy', 0.23, 0.82, '#06b6d4'],
    ['B', 0.78, 0.14, '#3b82f6'],
    ['Mg', 0.58, -0.66, '#d946ef'],
  ];

  // Calibrated Rec.709 hue color wheel ring around the vectorscope bezel
  if (showColorWheel) {
    ctx.save();
    const stops = targets
      .map(([, tx, ty, hex]) => ({
        angle: (Math.atan2(ty, tx) + Math.PI * 2) % (Math.PI * 2),
        hex,
      }))
      .sort((a, b) => a.angle - b.angle);

    const hexToRgb = (hex: string): [number, number, number] => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];

    const segs = 72;
    const midR = (wheelInnerR + wheelOuterR) * 0.5;
    const strokeW = Math.max(3, wheelOuterR - wheelInnerR);
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'butt';

    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1.15) / segs) * Math.PI * 2;
      const aMid = (s + 0.5) / segs * Math.PI * 2;

      // Find surrounding Rec.709 stops
      let prev = stops[stops.length - 1];
      let next = stops[0];
      let prevA = prev.angle - Math.PI * 2;
      let nextA = next.angle;
      for (let k = 0; k < stops.length; k++) {
        if (aMid >= stops[k].angle) {
          prev = stops[k];
          prevA = stops[k].angle;
          next = stops[(k + 1) % stops.length];
          nextA = k === stops.length - 1 ? next.angle + Math.PI * 2 : next.angle;
        }
      }
      const span = Math.max(0.0001, nextA - prevA);
      const t = Math.max(0, Math.min(1, (aMid - prevA) / span));
      const [r0, g0, b0] = hexToRgb(prev.hex);
      const [r1, g1, b1] = hexToRgb(next.hex);
      const rr = Math.round(r0 + (r1 - r0) * t);
      const gg = Math.round(g0 + (g1 - g0) * t);
      const bb = Math.round(b0 + (b1 - b0) * t);

      ctx.strokeStyle = `rgba(${rr},${gg},${bb},0.88)`;
      ctx.beginPath();
      ctx.arc(gcx, gcy, midR, a0, a1);
      ctx.stroke();
    }

    // Subtle inner & outer borders around the color wheel ring
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(gcx, gcy, wheelInnerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(gcx, gcy, wheelOuterR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Rec.709 Vectorscope graticule, skin-tone line, and color targets
  ctx.save();
  ctx.beginPath();
  ctx.arc(gcx, gcy, outerRadius, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = showColorWheel ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(gcx, gcy, radius * 0.75, 0, Math.PI * 2);
  ctx.arc(gcx, gcy, radius * 0.5, 0, Math.PI * 2);
  ctx.arc(gcx, gcy, radius * 0.25, 0, Math.PI * 2);
  ctx.moveTo(gcx - outerRadius, gcy);
  ctx.lineTo(gcx + outerRadius, gcy);
  ctx.moveTo(gcx, gcy - outerRadius);
  ctx.lineTo(gcx, gcy + outerRadius);
  ctx.stroke();

  // Center crosshair dot
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(gcx, gcy, 1.5, 0, Math.PI * 2);
  ctx.fill();

  if (showSkinLine) {
    // Skin-tone I-line (~123 deg in Cb/Cr space -> upper-left quadrant)
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(gcx, gcy);
    ctx.lineTo(gcx - radius * 0.48, gcy - radius * 0.84);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.font = 'bold 8px monospace';
  for (const [label, tx, ty, hex] of targets) {
    const px = gcx + tx * radius * 0.75;
    const py = gcy + ty * radius * 0.75;
    ctx.strokeStyle = showColorWheel ? hex : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(px - 3, py - 3, 6, 6);
    ctx.fillStyle = showColorWheel ? 'rgba(250,250,250,0.9)' : 'rgba(228,228,231,0.65)';
    ctx.fillText(label, px + 5, py + 3);
  }
  ctx.restore();

  // Outer bezel ring
  if (!showColorWheel) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(gcx, gcy, outerRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawScopeCanvas(
  target: HTMLCanvasElement,
  data: ScopeFrameData,
  mode: ScopeViewMode,
  options?: VectorscopeOptions
): void {
  const ctx = target.getContext('2d');
  if (!ctx) return;
  const w = target.width;
  const h = target.height;
  ctx.clearRect(0, 0, w, h);
  if (!(mode === 'vectorscope' && options?.transparentBg)) {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);
  }

  const showGraticule = options?.showGraticule ?? true;

  if (mode === 'quad') {
    const pad = 6;
    const labelH = 12;
    const cellW = Math.max(40, Math.floor((w - pad * 3) / 2));
    const cellH = Math.max(40, Math.floor((h - pad * 3 - labelH * 2) / 2));
    ctx.font = '600 9px sans-serif';
    ctx.fillStyle = 'rgba(161,161,170,0.88)';

    // Top-left: Luma Waveform
    const x1 = pad;
    const y1 = pad;
    ctx.fillText('LUMA WAVEFORM (IRE)', x1, y1 + 9);
    drawWaveformRegion(ctx, data, x1, y1 + labelH, cellW, cellH, showGraticule);

    // Top-right: RGB Parade
    const x2 = pad * 2 + cellW;
    ctx.fillText('RGB PARADE', x2, y1 + 9);
    drawParadeRegion(ctx, data, x2, y1 + labelH, cellW, cellH, showGraticule);

    // Bottom-left: Histogram
    const y2 = pad * 2 + labelH + cellH;
    ctx.fillText('HISTOGRAM (RGB / LUMA)', x1, y2 + 9);
    drawHistogramRegion(ctx, data, x1, y2 + labelH, cellW, cellH);

    // Bottom-right: Vectorscope
    ctx.fillText('VECTORSCOPE (REC.709)', x2, y2 + 9);
    drawVectorscopeRegion(ctx, data, x2, y2 + labelH, cellW, cellH, options);
    return;
  }

  if (mode === 'all') {
    const bandH = Math.floor((h - 24) / 3);
    ctx.font = '600 9px sans-serif';
    ctx.fillStyle = 'rgba(161,161,170,0.85)';

    ctx.fillText('LUMA WAVEFORM (IRE)', 6, 9);
    drawWaveformRegion(ctx, data, 0, 12, w, bandH, showGraticule);

    const y2 = 12 + bandH + 10;
    ctx.fillText('RGB PARADE', 6, y2 - 2);
    drawParadeRegion(ctx, data, 0, y2, w, bandH, showGraticule);

    const y3 = y2 + bandH + 10;
    ctx.fillText('VECTORSCOPE (REC.709)', 6, y3 - 2);
    drawVectorscopeRegion(ctx, data, 0, y3, w, Math.max(40, h - y3), options);
    return;
  }

  if (mode === 'histogram') {
    drawHistogramRegion(ctx, data, 0, 0, w, h);
  } else if (mode === 'parade') {
    drawParadeRegion(ctx, data, 0, 0, w, h, showGraticule);
  } else if (mode === 'waveform') {
    drawWaveformRegion(ctx, data, 0, 0, w, h, showGraticule);
  } else {
    drawVectorscopeRegion(ctx, data, 0, 0, w, h, options);
  }
}
