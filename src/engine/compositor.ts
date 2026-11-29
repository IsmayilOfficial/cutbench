import { BUILTIN_LUTS } from '../core/defaults';
import { evaluateKeyframes, mapTimelineToSourceMs } from '../core/keyframes';
import { isSafeMediaUrl } from '../core/timeline';
import type {
  CutbenchProject,
  MediaAsset,
  SafeZonePreset,
  TimelineClip,
} from '../core/types';

export interface MediaElementCache {
  images: Map<string, HTMLImageElement>;
  videos: Map<string, HTMLVideoElement>;
}

export function createMediaCache(): MediaElementCache {
  return {
    images: new Map(),
    videos: new Map(),
  };
}

export function preloadMediaAsset(
  asset: MediaAsset,
  cache: MediaElementCache,
  onReady?: () => void
): void {
  if (!asset.sourceUrl || !isSafeMediaUrl(asset.sourceUrl)) return;
  const isVideoFile =
    asset.kind === 'video' &&
    /\.(mp4|webm|mov|mkv|avi)$/i.test(asset.name) &&
    asset.sourceUrl.startsWith('blob:');

  if (isVideoFile) {
    if (!cache.videos.has(asset.id)) {
      const video = document.createElement('video');
      video.src = asset.sourceUrl;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.onloadeddata = () => onReady?.();
      cache.videos.set(asset.id, video);
    }
    return;
  }

  if (!cache.images.has(asset.id)) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => onReady?.();
    img.src = asset.sourceUrl;
    cache.images.set(asset.id, img);
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [34, 197, 94];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function applyChromaOrMatte(
  srcCanvas: HTMLCanvasElement,
  clip: TimelineClip
): HTMLCanvasElement {
  if (clip.keying.mode === 'none') return srcCanvas;
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return srcCanvas;

  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  if (clip.keying.mode === 'chroma') {
    const [kr, kg, kb] = hexToRgb(clip.keying.chromaColor);
    const tol = clip.keying.tolerance;
    const spill = clip.keying.spillSuppression;
    const feather = Math.max(1, clip.keying.edgeFeather * 6);

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const dist = Math.sqrt((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2);
      if (dist < tol) {
        d[i + 3] = 0;
      } else if (dist < tol + feather) {
        const alpha = (dist - tol) / feather;
        d[i + 3] = Math.round(d[i + 3] * alpha);
      }
      if (spill > 0 && g > Math.max(r, b)) {
        d[i + 1] = Math.round(g - (g - Math.max(r, b)) * spill * 0.65);
      }
    }
  } else {
    // AI Person Segmentation approximation: radial center-weighted foreground matte + chroma edge cleanup
    const cx = w * 0.5;
    const cy = h * 0.48;
    const rx = w * 0.34;
    const ry = h * 0.48;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const norm = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        const gDom = d[idx + 1] - Math.max(d[idx], d[idx + 2]);
        if (norm > 1.15 || gDom > 32) {
          const edge = Math.max(0, 1 - (norm - 0.95) * 3.5);
          d[idx + 3] = gDom > 32 ? 0 : Math.round(d[idx + 3] * edge);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return srcCanvas;
}

function buildFilterString(clip: TimelineClip): string {
  const { exposure, contrast, saturation, temperature, tint, highlights, shadows, lutId } =
    clip.color;
  const lut = lutId ? BUILTIN_LUTS.find((l) => l.id === lutId) : null;

  const brightness = 1 + exposure / 100 + (highlights - shadows) / 400;
  const contrastVal = 1 + (contrast + (lut?.contrastBoost ?? 0) * clip.color.lutIntensity) / 100;
  const satVal = Math.max(
    0,
    1 + (saturation + (lut?.saturationBoost ?? 0) * clip.color.lutIntensity) / 100
  );
  const hueShift = tint * 0.4 + temperature * 0.15;

  const blurFx = clip.effects.find((f) => f.kind === 'blur' && f.enabled);
  const blurVal = evaluateKeyframes(
    clip.keyframes.blur,
    0,
    blurFx ? blurFx.intensity * 10 : 0
  );

  const glowFx = clip.effects.find((f) => f.kind === 'glow' && f.enabled);
  const glowBoost = glowFx ? 1 + glowFx.intensity * 0.25 : 1;

  const parts = [
    `brightness(${Math.max(0.2, brightness * glowBoost).toFixed(2)})`,
    `contrast(${Math.max(0.2, contrastVal).toFixed(2)})`,
    `saturate(${satVal.toFixed(2)})`,
  ];
  if (Math.abs(hueShift) > 0.5) {
    parts.push(`hue-rotate(${hueShift.toFixed(1)}deg)`);
  }
  if (temperature > 8) {
    parts.push(`sepia(${Math.min(0.45, temperature / 220).toFixed(2)})`);
  }
  if (blurVal > 0.1) {
    parts.push(`blur(${blurVal.toFixed(1)}px)`);
  }
  return parts.join(' ');
}

function renderClipVisual(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  asset: MediaAsset | undefined,
  timeMs: number,
  width: number,
  height: number,
  cache: MediaElementCache,
  proxyScale: number
): void {
  const localTimeMs = Math.max(0, timeMs - clip.startMs);
  const sourceTimeMs = mapTimelineToSourceMs(clip, localTimeMs);

  const xNorm = evaluateKeyframes(clip.keyframes.x, localTimeMs, clip.transform.x);
  const yNorm = evaluateKeyframes(clip.keyframes.y, localTimeMs, clip.transform.y);
  const scale = evaluateKeyframes(clip.keyframes.scale, localTimeMs, clip.transform.scale);
  const rot = evaluateKeyframes(
    clip.keyframes.rotationDeg,
    localTimeMs,
    clip.transform.rotationDeg
  );
  let opacity = evaluateKeyframes(clip.keyframes.opacity, localTimeMs, clip.transform.opacity);

  // Transition In handling
  let transSlideX = 0;
  let transScale = 1;
  if (clip.transitionIn !== 'none' && localTimeMs < clip.transitionDurationMs) {
    const p = Math.max(0, Math.min(1, localTimeMs / Math.max(1, clip.transitionDurationMs)));
    if (clip.transitionIn === 'cross-dissolve' || clip.transitionIn === 'fade-black') {
      opacity *= p;
    } else if (clip.transitionIn === 'slide-left' || clip.transitionIn === 'whip-pan') {
      transSlideX = (1 - p) * width * 0.45;
      opacity *= Math.min(1, p * 1.6);
    } else if (clip.transitionIn === 'zoom-cut') {
      transScale = 1 + (1 - p) * 0.35;
      opacity *= p;
    }
  }

  // Shake & Glitch FX offsets
  const shakeFx = clip.effects.find((f) => f.kind === 'shake' && f.enabled);
  const shakeX = shakeFx
    ? Math.sin(localTimeMs * 0.045) * 14 * shakeFx.intensity
    : 0;
  const shakeY = shakeFx
    ? Math.cos(localTimeMs * 0.062) * 10 * shakeFx.intensity
    : 0;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.globalCompositeOperation =
    clip.transform.blendMode === 'normal' ? 'source-over' : clip.transform.blendMode;

  const cx = width * 0.5 + xNorm * width + transSlideX + shakeX;
  const cy = height * 0.5 + yNorm * height + shakeY;
  ctx.translate(cx, cy);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(scale * transScale, scale * transScale);

  // Mask clipping
  if (clip.transform.maskShape !== 'none') {
    ctx.beginPath();
    if (clip.transform.maskShape === 'circle') {
      ctx.arc(0, 0, Math.min(width, height) * 0.36, 0, Math.PI * 2);
    } else if (clip.transform.maskShape === 'ellipse') {
      ctx.ellipse(0, 0, width * 0.42, height * 0.32, 0, 0, Math.PI * 2);
    } else {
      ctx.rect(-width * 0.38, -height * 0.38, width * 0.76, height * 0.76);
    }
    ctx.clip();
  }

  // Crop region
  const { cropTop, cropRight, cropBottom, cropLeft } = clip.transform;
  if (cropTop > 0 || cropRight > 0 || cropBottom > 0 || cropLeft > 0) {
    ctx.beginPath();
    ctx.rect(
      -width * 0.5 + cropLeft * width,
      -height * 0.5 + cropTop * height,
      width * (1 - cropLeft - cropRight),
      height * (1 - cropTop - cropBottom)
    );
    ctx.clip();
  }

  if (clip.text) {
    // Rich Text & Animated Captions
    const t = clip.text;
    let animOffsetY = 0;
    let animScale = 1;
    let animAlpha = 1;
    if (localTimeMs < 320) {
      const p = localTimeMs / 320;
      if (t.animationIn === 'slide-up') animOffsetY = (1 - p) * 28;
      else if (t.animationIn === 'pop') animScale = 0.75 + p * 0.25;
      else if (t.animationIn === 'fade') animAlpha = p;
    }
    ctx.globalAlpha *= animAlpha;
    ctx.scale(animScale, animScale);
    ctx.translate(0, animOffsetY);

    const fontPx = Math.round(t.fontSize * (width / 1920));
    ctx.font = `${t.fontWeight} ${Math.max(18, fontPx)}px "${t.fontFamily}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const metrics = ctx.measureText(t.content);
    const boxW = Math.min(width * 0.88, metrics.width + 44);
    const boxH = Math.max(36, fontPx * 1.55);

    if (t.backgroundBox) {
      ctx.fillStyle = t.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10);
      ctx.fill();
    }
    if (t.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
    }
    if (t.strokeWidth > 0) {
      ctx.strokeStyle = t.strokeColor;
      ctx.lineWidth = t.strokeWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(t.content, 0, 0, width * 0.86);
    }
    ctx.fillStyle = t.fill;
    ctx.fillText(t.content, 0, 0, width * 0.86);
    ctx.restore();
    return;
  }

  if (clip.stickerEmoji) {
    ctx.font = `${Math.round(width * 0.14)}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clip.stickerEmoji, 0, 0);
    ctx.restore();
    return;
  }

  // Video / Image source draw
  ctx.filter = buildFilterString(clip);

  const videoEl = asset ? cache.videos.get(asset.id) : undefined;
  const imgEl = asset ? cache.images.get(asset.id) : undefined;

  // Subtle synthesized motion for procedural sample motion clips
  const motionDrift =
    asset?.synthPreset === 'city-motion'
      ? Math.sin(sourceTimeMs * 0.0005) * 0.03
      : asset?.synthPreset === 'coastal-motion'
      ? (sourceTimeMs / Math.max(1, asset.durationMs)) * 0.05
      : 0;

  if (videoEl && videoEl.readyState >= 2) {
    const targetSec = sourceTimeMs / 1000;
    if (Math.abs(videoEl.currentTime - targetSec) > 0.08) {
      videoEl.currentTime = Math.min(videoEl.duration || targetSec, Math.max(0, targetSec));
    }
    const drawScale = Math.max(width / (videoEl.videoWidth || width), height / (videoEl.videoHeight || height));
    const dw = (videoEl.videoWidth || width) * drawScale;
    const dh = (videoEl.videoHeight || height) * drawScale;
    if (clip.keying.mode !== 'none') {
      const off = document.createElement('canvas');
      off.width = Math.max(160, Math.round(dw * proxyScale * 0.5));
      off.height = Math.max(90, Math.round(dh * proxyScale * 0.5));
      const octx = off.getContext('2d');
      if (octx) {
        octx.drawImage(videoEl, 0, 0, off.width, off.height);
        applyChromaOrMatte(off, clip);
        ctx.drawImage(off, -dw / 2, -dh / 2, dw, dh);
      }
    } else {
      ctx.drawImage(videoEl, -dw / 2, -dh / 2, dw, dh);
    }
  } else if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
    const drawScale =
      Math.max(width / imgEl.naturalWidth, height / imgEl.naturalHeight) * (1 + motionDrift);
    const dw = imgEl.naturalWidth * drawScale;
    const dh = imgEl.naturalHeight * drawScale;

    if (clip.keying.mode !== 'none') {
      const off = document.createElement('canvas');
      off.width = Math.max(160, Math.round(width * 0.45));
      off.height = Math.max(90, Math.round(height * 0.45));
      const octx = off.getContext('2d');
      if (octx) {
        octx.drawImage(imgEl, 0, 0, off.width, off.height);
        applyChromaOrMatte(off, clip);
        ctx.drawImage(off, -dw / 2, -dh / 2, dw, dh);
      }
    } else {
      ctx.drawImage(imgEl, -dw / 2, -dh / 2, dw, dh);
    }
  } else {
    // Clean placeholder frame while asset decodes
    const grad = ctx.createLinearGradient(-width / 2, -height / 2, width / 2, height / 2);
    grad.addColorStop(0, '#18181b');
    grad.addColorStop(1, '#27272a');
    ctx.fillStyle = grad;
    ctx.fillRect(-width / 2, -height / 2, width, height);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(clip.label, 0, 0);
  }

  ctx.filter = 'none';

  // Color LUT & Temperature tint overlay
  const lut = clip.color.lutId ? BUILTIN_LUTS.find((l) => l.id === clip.color.lutId) : null;
  const customTint = clip.color.customLutTint;
  const activeTint = customTint ?? (lut ? lut.tint : null);
  if (activeTint) {
    const [tr, tg, tb] = activeTint;
    ctx.fillStyle = `rgba(${Math.max(0, 128 + tr * 3)}, ${Math.max(
      0,
      128 + tg * 3
    )}, ${Math.max(0, 128 + tb * 3)}, ${(0.14 * clip.color.lutIntensity).toFixed(2)})`;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillRect(-width / 2, -height / 2, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }

  // Glitch scanlines FX
  const glitchFx = clip.effects.find((f) => f.kind === 'glitch' && f.enabled);
  if (glitchFx) {
    const bars = 6;
    for (let i = 0; i < bars; i++) {
      const gy = -height / 2 + ((localTimeMs * 0.37 + i * 113) % height);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(244, 63, 94, 0.22)';
      ctx.fillRect(-width / 2, gy, width, 6 * glitchFx.intensity + 2);
    }
  }

  // Duotone FX
  const duotoneFx = clip.effects.find((f) => f.kind === 'duotone' && f.enabled);
  if (duotoneFx) {
    ctx.fillStyle = `rgba(245, 158, 11, ${(0.28 * duotoneFx.intensity).toFixed(2)})`;
    ctx.globalCompositeOperation = 'color';
    ctx.fillRect(-width / 2, -height / 2, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }

  // Film grain FX
  const grainFx = clip.effects.find((f) => f.kind === 'grain' && f.enabled);
  if (grainFx) {
    ctx.fillStyle = `rgba(255,255,255,${(0.05 * grainFx.intensity).toFixed(3)})`;
    for (let i = 0; i < 65; i++) {
      const gx = ((Math.sin(i * 91.7 + localTimeMs * 0.05) + 1) * 0.5 - 0.5) * width;
      const gy = ((Math.cos(i * 47.3 + localTimeMs * 0.03) + 1) * 0.5 - 0.5) * height;
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  // Vignette FX
  const vigFx = clip.effects.find((f) => f.kind === 'vignette' && f.enabled);
  if (vigFx) {
    const vGrad = ctx.createRadialGradient(0, 0, width * 0.22, 0, 0, width * 0.65);
    vGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vGrad.addColorStop(1, `rgba(0,0,0,${(0.75 * vigFx.intensity).toFixed(2)})`);
    ctx.fillStyle = vGrad;
    ctx.fillRect(-width / 2, -height / 2, width, height);
  }

  ctx.restore();
}

export function drawSafeZoneGuides(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: SafeZonePreset
): void {
  if (preset === 'none') return;
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
  ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);

  if (preset === 'tiktok' || preset === 'reels' || preset === 'shorts') {
    const padX = width * 0.08;
    const topDanger = height * 0.12;
    const bottomDanger = height * 0.24;
    const rightIconCol = width * 0.16;

    ctx.strokeRect(padX, topDanger, width - padX - rightIconCol, height - topDanger - bottomDanger);
    ctx.fillRect(0, height - bottomDanger, width, bottomDanger);
    ctx.fillRect(width - rightIconCol, height * 0.35, rightIconCol, height * 0.41);

    ctx.setLineDash([]);
    const labelText = `${preset.toUpperCase()} SAFE ZONE`;
    const labelSize = Math.max(14, Math.round(width * 0.022));
    ctx.font = `600 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
    const metrics = ctx.measureText(labelText);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.78)';
    ctx.fillRect(padX + 10, topDanger + 10, metrics.width + 16, labelSize + 10);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
    ctx.fillText(labelText, padX + 18, topDanger + 14 + labelSize * 0.85);
  } else if (preset === 'broadcast') {
    // 90% Action Safe + 80% Title Safe
    ctx.strokeRect(width * 0.05, height * 0.05, width * 0.9, height * 0.9);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.strokeRect(width * 0.1, height * 0.1, width * 0.8, height * 0.8);
  }

  ctx.restore();
}

export function renderProjectFrame(
  ctx: CanvasRenderingContext2D,
  project: CutbenchProject,
  timeMs: number,
  cache: MediaElementCache,
  options: { safeZone: SafeZonePreset; proxyScale?: number }
): void {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, width, height);

  // Order tracks bottom-to-top (higher order = background layer, lower order = foreground)
  const orderedTracks = [...project.tracks]
    .filter((t) => t.kind !== 'audio' && !t.muted)
    .sort((a, b) => b.order - a.order);

  const soloTracks = orderedTracks.filter((t) => t.solo);
  const visibleTracks = soloTracks.length > 0 ? soloTracks : orderedTracks;

  for (const track of visibleTracks) {
    const activeClips = project.clips.filter(
      (c) =>
        c.trackId === track.id &&
        timeMs >= c.startMs &&
        timeMs <= c.startMs + c.durationMs
    );

    for (const clip of activeClips) {
      if (track.kind === 'adjustment') {
        // Adjustment layer applies global color grade/vignette pass
        const vig = clip.effects.find((f) => f.kind === 'vignette' && f.enabled);
        if (vig) {
          const vGrad = ctx.createRadialGradient(
            width / 2,
            height / 2,
            width * 0.2,
            width / 2,
            height / 2,
            width * 0.65
          );
          vGrad.addColorStop(0, 'rgba(0,0,0,0)');
          vGrad.addColorStop(1, `rgba(0,0,0,${(0.6 * vig.intensity).toFixed(2)})`);
          ctx.fillStyle = vGrad;
          ctx.fillRect(0, 0, width, height);
        }
        continue;
      }

      const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
      if (asset?.kind === 'compound' && asset.compoundClips) {
        for (const sub of asset.compoundClips) {
          const localTime = timeMs - clip.startMs;
          if (localTime >= sub.startMs && localTime <= sub.startMs + sub.durationMs) {
            const subAsset = project.mediaBin.find((m) => m.id === sub.mediaId);
            renderClipVisual(
              ctx,
              sub,
              subAsset,
              localTime,
              width,
              height,
              cache,
              options.proxyScale ?? 1
            );
          }
        }
      } else {
        renderClipVisual(
          ctx,
          clip,
          asset,
          timeMs,
          width,
          height,
          cache,
          options.proxyScale ?? 1
        );
      }
    }
  }

  drawSafeZoneGuides(ctx, width, height, options.safeZone);
}
