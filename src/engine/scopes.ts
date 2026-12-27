export type ScopeViewMode = 'all' | 'histogram' | 'parade' | 'vectorscope' | 'waveform';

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
  peakSatPct: number;       // 0..100 measured 95th-percentile chroma saturation
  skinToneRatioPct: number; // 0..100 % of chromatic pixels within +/-14° of 123° skin line
}

export interface VectorscopeOptions {
  showSkinLine?: boolean;
  zoom?: number; // 1 = standard, 2 = 2x zoomed center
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
  // Skin-tone I-line direction vector in (x=Cb, y=-Cr) unit screen space (~123° upper-left)
  const skinUx = -0.48 / Math.hypot(-0.48, -0.84);
  const skinUy = -0.84 / Math.hypot(-0.48, -0.84);

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      lumaSum += luma;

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
          const vx = cb / Math.hypot(cb, cr);
          const vy = -cr / Math.hypot(cb, cr);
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
  };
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

function drawParadeRegion(
  ctx: CanvasRenderingContext2D,
  data: ScopeFrameData,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): void {
  const paradeW = 48;
  const waveH = 64;
  const img = ctx.createImageData(rw, rh);
  const buf = img.data;
  const segW = Math.floor(rw / 3);

  const paintChannel = (
    channelBins: Uint8Array,
    xOffset: number,
    cr: number,
    cg: number,
    cb: number
  ) => {
    for (let py = 0; py < rh; py++) {
      const binY = Math.min(waveH - 1, Math.floor((py / rh) * waveH));
      for (let px = 0; px < segW; px++) {
        const colX = Math.min(paradeW - 1, Math.floor((px / segW) * paradeW));
        const val = channelBins[binY * paradeW + colX];
        if (val > 0) {
          const alpha = Math.min(1, val / 160);
          const off = (py * rw + (xOffset + px)) * 4;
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
  ctx.putImageData(img, rx, ry);

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rx + segW, ry);
  ctx.lineTo(rx + segW, ry + rh);
  ctx.moveTo(rx + segW * 2, ry);
  ctx.lineTo(rx + segW * 2, ry + rh);
  ctx.stroke();
}

function drawWaveformRegion(
  ctx: CanvasRenderingContext2D,
  data: ScopeFrameData,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): void {
  const waveW = 64;
  const waveH = 64;
  const img = ctx.createImageData(rw, rh);
  const buf = img.data;
  for (let py = 0; py < rh; py++) {
    const binY = Math.min(waveH - 1, Math.floor((py / rh) * waveH));
    for (let px = 0; px < rw; px++) {
      const colX = Math.min(waveW - 1, Math.floor((px / rw) * waveW));
      const val = data.waveformCols[binY * waveW + colX];
      const off = (py * rw + px) * 4;
      if (val > 0) {
        const a = Math.min(1, val / 160);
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
  ctx.putImageData(img, rx, ry);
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
  const zoom = Math.max(1, options?.zoom ?? 1);

  const img = ctx.createImageData(rw, rh);
  const buf = img.data;
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 9;
    buf[i + 1] = 9;
    buf[i + 2] = 11;
    buf[i + 3] = 255;
  }

  const cx = rw / 2;
  const cy = rh / 2;
  const outerRadius = Math.min(rw, rh) * 0.44;
  const radius = outerRadius * zoom;
  const outerR2 = outerRadius * outerRadius;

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
    }
  }
  ctx.putImageData(img, rx, ry);

  // Rec.709 Vectorscope graticule, skin-tone line, and color targets
  const gcx = rx + cx;
  const gcy = ry + cy;
  ctx.save();
  ctx.beginPath();
  ctx.arc(gcx, gcy, outerRadius, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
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

  if (showSkinLine) {
    // Skin-tone I-line (~123 deg in Cb/Cr space -> upper-left quadrant)
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(gcx, gcy);
    ctx.lineTo(gcx - radius * 0.48, gcy - radius * 0.84);
    ctx.stroke();
  }

  const targets: Array<[string, number, number]> = [
    ['R', -0.23, -0.82],
    ['Yl', -0.78, -0.14],
    ['G', -0.58, 0.66],
    ['Cy', 0.23, 0.82],
    ['B', 0.78, 0.14],
    ['Mg', 0.58, -0.66],
  ];
  ctx.font = '9px monospace';
  ctx.fillStyle = 'rgba(228,228,231,0.65)';
  for (const [label, tx, ty] of targets) {
    const px = gcx + tx * radius * 0.75;
    const py = gcy + ty * radius * 0.75;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.strokeRect(px - 3, py - 3, 6, 6);
    ctx.fillText(label, px + 5, py + 3);
  }
  ctx.restore();

  // Outer bezel ring
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(gcx, gcy, outerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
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
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, w, h);

  if (mode === 'all') {
    const bandH = Math.floor((h - 24) / 3);
    ctx.font = '600 9px sans-serif';
    ctx.fillStyle = 'rgba(161,161,170,0.85)';

    ctx.fillText('HISTOGRAM (RGB / LUMA)', 6, 9);
    drawHistogramRegion(ctx, data, 0, 12, w, bandH);

    const y2 = 12 + bandH + 10;
    ctx.fillText('RGB PARADE', 6, y2 - 2);
    drawParadeRegion(ctx, data, 0, y2, w, bandH);

    const y3 = y2 + bandH + 10;
    ctx.fillText('VECTORSCOPE (REC.709)', 6, y3 - 2);
    drawVectorscopeRegion(ctx, data, 0, y3, w, Math.max(40, h - y3), options);
    return;
  }

  if (mode === 'histogram') {
    drawHistogramRegion(ctx, data, 0, 0, w, h);
  } else if (mode === 'parade') {
    drawParadeRegion(ctx, data, 0, 0, w, h);
  } else if (mode === 'waveform') {
    drawWaveformRegion(ctx, data, 0, 0, w, h);
  } else {
    drawVectorscopeRegion(ctx, data, 0, 0, w, h, options);
  }
}
