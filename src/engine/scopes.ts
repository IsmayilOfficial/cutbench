export interface ScopeFrameData {
  histogramR: Uint32Array;
  histogramG: Uint32Array;
  histogramB: Uint32Array;
  histogramLuma: Uint32Array;
  waveformCols: Uint8Array; // 64 columns x 64 luma bins flattened
  vectorPoints: Array<{ x: number; y: number; r: number; g: number; b: number }>;
}

/**
 * Samples a downscaled canvas region to compute real-time Histogram, Luma Waveform, and RGB Vectorscope.
 */
export function computeScopesFromCanvas(sourceCanvas: HTMLCanvasElement): ScopeFrameData | null {
  const sampleW = 96;
  const sampleH = 54;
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
  const vectorPoints: Array<{ x: number; y: number; r: number; g: number; b: number }> = [];

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const luma = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);

      histogramR[r >> 2]++;
      histogramG[g >> 2]++;
      histogramB[b >> 2]++;
      histogramLuma[luma >> 2]++;

      const col = Math.min(waveW - 1, Math.floor((x / sampleW) * waveW));
      const bin = Math.min(waveH - 1, Math.floor((1 - luma / 255) * (waveH - 1)));
      const cellIdx = bin * waveW + col;
      waveformCols[cellIdx] = Math.min(255, waveformCols[cellIdx] + 28);

      if ((x + y) % 3 === 0) {
        // YCbCr-style chroma projection for vectorscope
        const cb = -0.168736 * r - 0.331264 * g + 0.5 * b; // -128..128
        const cr = 0.5 * r - 0.418688 * g - 0.081312 * b; // -128..128
        vectorPoints.push({
          x: cb / 128,
          y: -cr / 128,
          r,
          g,
          b,
        });
      }
    }
  }

  return {
    histogramR,
    histogramG,
    histogramB,
    histogramLuma,
    waveformCols,
    vectorPoints,
  };
}

export function drawScopeCanvas(
  target: HTMLCanvasElement,
  data: ScopeFrameData,
  mode: 'histogram' | 'waveform' | 'vectorscope'
): void {
  const ctx = target.getContext('2d');
  if (!ctx) return;
  const w = target.width;
  const h = target.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, w, h);

  // Subtle graticule lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const gy = (h / 4) * i;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  if (mode === 'histogram') {
    const maxVal = Math.max(
      1,
      ...Array.from(data.histogramLuma),
      ...Array.from(data.histogramR),
      ...Array.from(data.histogramG),
      ...Array.from(data.histogramB)
    );
    const drawCurve = (arr: Uint32Array, color: string) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < 64; i++) {
        const px = (i / 63) * w;
        const py = h - (arr[i] / maxVal) * (h - 8);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    ctx.globalCompositeOperation = 'screen';
    drawCurve(data.histogramR, 'rgba(239, 68, 68, 0.45)');
    drawCurve(data.histogramG, 'rgba(34, 197, 94, 0.45)');
    drawCurve(data.histogramB, 'rgba(59, 130, 246, 0.45)');
    ctx.globalCompositeOperation = 'source-over';
  } else if (mode === 'waveform') {
    const waveW = 64;
    const waveH = 64;
    const cellW = w / waveW;
    const cellH = h / waveH;
    for (let y = 0; y < waveH; y++) {
      for (let x = 0; x < waveW; x++) {
        const intensity = data.waveformCols[y * waveW + x];
        if (intensity > 0) {
          const alpha = Math.min(1, intensity / 180);
          ctx.fillStyle = `rgba(56, 189, 248, ${alpha})`;
          ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH));
        }
      }
    }
  } else {
    // Vectorscope
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.44;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    for (const pt of data.vectorPoints) {
      ctx.fillStyle = `rgba(${pt.r}, ${pt.g}, ${pt.b}, 0.55)`;
      ctx.fillRect(cx + pt.x * radius, cy + pt.y * radius, 2, 2);
    }
  }
}
