import type { ClipKeying } from './types';

export const CHROMA_KEY_PRESETS = [
  { id: 'green', label: 'Green Screen', color: '#22c55e' },
  { id: 'studio-green', label: 'Studio Green', color: '#2e7d47' },
  { id: 'blue', label: 'Blue Screen', color: '#2563eb' },
] as const;

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [34, 197, 94];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function rgbToCbCr(r: number, g: number, b: number): [number, number] {
  const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
  return [cb, cr];
}

/**
 * Pure RGBA pixel processor for Green/Blue/Custom Chroma Key removal and AI Matte cutout.
 * Supports threshold/tolerance, edge feathering, and green/blue spill suppression.
 */
export function applyChromaKeyToRgba(
  d: Uint8ClampedArray,
  width: number,
  height: number,
  keying: ClipKeying
): void {
  if (keying.mode === 'none') return;

  if (keying.mode === 'chroma') {
    const [kr, kg, kb] = hexToRgb(keying.chromaColor);
    const [kCb, kCr] = rgbToCbCr(kr, kg, kb);
    const kY = 0.299 * kr + 0.587 * kg + 0.114 * kb;

    const threshold = Math.max(1, keying.tolerance);
    const spill = Math.max(0, Math.min(1, keying.spillSuppression));
    const feather = Math.max(2, keying.edgeFeather * 8);

    const dominantChannel: 'g' | 'b' | 'r' =
      kg >= kr && kg >= kb ? 'g' : kb >= kr && kb >= kg ? 'b' : 'r';

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];

      const [cb, cr] = rgbToCbCr(r, g, b);
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      const chromaDist = Math.hypot(cb - kCb, cr - kCr) * 1.75;
      const lumaDiff = Math.abs(y - kY);
      const dist = chromaDist * 0.82 + lumaDiff * 0.25;

      if (dist < threshold) {
        d[i + 3] = 0;
      } else if (dist < threshold + feather) {
        const alpha = (dist - threshold) / feather;
        d[i + 3] = Math.round(d[i + 3] * alpha);
      }

      if (spill > 0 && d[i + 3] > 0) {
        if (dominantChannel === 'g') {
          const limit = Math.max(r, b);
          if (g > limit) {
            d[i + 1] = Math.round(g - (g - limit) * spill * 0.85);
          }
        } else if (dominantChannel === 'b') {
          const limit = Math.max(r, g);
          if (b > limit) {
            d[i + 2] = Math.round(b - (b - limit) * spill * 0.85);
          }
        } else {
          const limit = Math.max(g, b);
          if (r > limit) {
            d[i] = Math.round(r - (r - limit) * spill * 0.85);
          }
        }
      }
    }
    return;
  }

  // AI Person Segmentation approximation: radial foreground matte + green backdrop cleanup
  const cx = width * 0.5;
  const cy = height * 0.48;
  const rx = width * 0.34;
  const ry = height * 0.48;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const norm = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      const gDom = d[idx + 1] - Math.max(d[idx], d[idx + 2]);
      if (norm > 1.15 || gDom > 32) {
        const edge = Math.max(0, 1 - (norm - 0.95) * 3.5);
        d[idx + 3] = gDom > 32 ? 0 : Math.round(d[idx + 3] * edge);
      }
    }
  }
}
