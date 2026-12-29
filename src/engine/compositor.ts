import { applyChromaKeyToRgba } from '../core/chromaKey';
import {
  applyPixelColorGrade,
  areToneCurvesNeutral,
  hasPixelColorGrade,
} from '../core/colorGrade';
import { evaluateKeyframes, mapTimelineToSourceMs } from '../core/keyframes';
import { renderKineticTextToCanvas } from '../core/kineticText';
import { resolveClipMask, traceMaskSubpath } from '../core/mask';
import { computeKeyframeMotionVector } from '../core/motionBlur';
import { shouldUseProxyPlayback } from '../core/proxy';
import { isSafeMediaUrl } from '../core/timeline';
import {
  computeTransitionCompositing,
  findAdjacentClipPairs,
} from '../core/transitions';
import type {
  CutbenchProject,
  MediaAsset,
  SafeZonePreset,
  TimelineClip,
  TransitionKind,
} from '../core/types';

export interface MediaElementCache {
  images: Map<string, HTMLImageElement>;
  videos: Map<string, HTMLVideoElement>;
  proxyImages: Map<string, HTMLImageElement>;
  proxyVideos: Map<string, HTMLVideoElement>;
  proxyUrls: Map<string, string>;
  motionSrcCanvas?: HTMLCanvasElement;
  motionAccumCanvas?: HTMLCanvasElement;
  maskContentCanvas?: HTMLCanvasElement;
  maskAlphaCanvas?: HTMLCanvasElement;
  gradeScratchCanvas?: HTMLCanvasElement;
}

export function createMediaCache(): MediaElementCache {
  return {
    images: new Map(),
    videos: new Map(),
    proxyImages: new Map(),
    proxyVideos: new Map(),
    proxyUrls: new Map(),
  };
}

function ensureScratchCanvas(
  existing: HTMLCanvasElement | undefined,
  width: number,
  height: number
): HTMLCanvasElement {
  const cvs = existing ?? document.createElement('canvas');
  if (cvs.width !== width) cvs.width = width;
  if (cvs.height !== height) cvs.height = height;
  return cvs;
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
  } else if (!cache.images.has(asset.id)) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => onReady?.();
    img.src = asset.sourceUrl;
    cache.images.set(asset.id, img);
  }

  // Also preload lightweight 540p proxy media if generated (never overwrites original source)
  if (asset.proxyUrl && isSafeMediaUrl(asset.proxyUrl)) {
    const prevProxyUrl = cache.proxyUrls.get(asset.id);
    if (prevProxyUrl !== asset.proxyUrl) {
      cache.proxyUrls.set(asset.id, asset.proxyUrl);
      if (asset.kind === 'video') {
        const proxyVideo = document.createElement('video');
        proxyVideo.src = asset.proxyUrl;
        proxyVideo.muted = true;
        proxyVideo.playsInline = true;
        proxyVideo.preload = 'auto';
        proxyVideo.onloadeddata = () => onReady?.();
        cache.proxyVideos.set(asset.id, proxyVideo);
      } else if (asset.kind === 'image') {
        const proxyImg = new Image();
        proxyImg.crossOrigin = 'anonymous';
        proxyImg.onload = () => onReady?.();
        proxyImg.src = asset.proxyUrl;
        cache.proxyImages.set(asset.id, proxyImg);
      }
    }
  }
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
  applyChromaKeyToRgba(imgData.data, w, h, clip.keying);
  ctx.putImageData(imgData, 0, 0);
  return srcCanvas;
}

export function buildFilterString(
  clip: TimelineClip,
  bypassColorGrade = false,
  bypassEffects = false
): string {
  const { exposure, contrast, saturation, temperature, tint, highlights, shadows } = clip.color;

  const blurFx = !bypassEffects
    ? clip.effects.find((f) => f.kind === 'blur' && f.enabled)
    : undefined;
  const blurVal = !bypassEffects
    ? evaluateKeyframes(
        clip.keyframes.blur,
        0,
        blurFx ? blurFx.intensity * 10 : 0
      )
    : 0;

  const glowFx = !bypassEffects
    ? clip.effects.find((f) => f.kind === 'glow' && f.enabled)
    : undefined;
  const glowBoost = glowFx ? 1 + glowFx.intensity * 0.25 : 1;

  const parts: string[] = [];
  if (!bypassColorGrade) {
    const brightness = 1 + exposure / 100 + (highlights - shadows) / 400;
    const contrastVal = 1 + contrast / 100;
    const satVal = Math.max(0, 1 + saturation / 100);
    const hueShift = tint * 0.4 + temperature * 0.15;

    parts.push(`brightness(${Math.max(0.2, brightness * glowBoost).toFixed(2)})`);
    parts.push(`contrast(${Math.max(0.2, contrastVal).toFixed(2)})`);
    parts.push(`saturate(${satVal.toFixed(2)})`);
    if (Math.abs(hueShift) > 0.5) {
      parts.push(`hue-rotate(${hueShift.toFixed(1)}deg)`);
    }
    if (temperature > 8) {
      parts.push(`sepia(${Math.min(0.45, temperature / 220).toFixed(2)})`);
    }
  } else if (glowFx) {
    parts.push(`brightness(${glowBoost.toFixed(2)})`);
  }

  if (blurVal > 0.1) {
    parts.push(`blur(${blurVal.toFixed(1)}px)`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function summarizeClipGradeAndEffects(clip: TimelineClip): {
  hasColorAdjust: boolean;
  hasLut: boolean;
  activeEffectCount: number;
} {
  const c = clip.color;
  const hasWheel = (w?: { r: number; g: number; b: number; luma: number }) =>
    Boolean(
      w &&
        (Math.abs(w.r) > 0.001 ||
          Math.abs(w.g) > 0.001 ||
          Math.abs(w.b) > 0.001 ||
          Math.abs(w.luma) > 0.001)
    );
  const hasColorAdjust =
    Math.abs(c.exposure) > 0 ||
    Math.abs(c.contrast) > 0 ||
    Math.abs(c.saturation) > 0 ||
    Math.abs(c.temperature) > 0 ||
    Math.abs(c.tint) > 0 ||
    Math.abs(c.highlights) > 0 ||
    Math.abs(c.shadows) > 0 ||
    hasWheel(c.lift) ||
    hasWheel(c.gamma) ||
    hasWheel(c.gain) ||
    !areToneCurvesNeutral(c.curves);
  const hasLut = Boolean(c.lutId || c.customLutTable || c.customLutTint);
  const activeEffectCount = clip.effects.filter((f) => f.enabled).length;
  return { hasColorAdjust, hasLut, activeEffectCount };
}

interface TransitionRenderOverride {
  kind: TransitionKind;
  progress: number;
  role: 'outgoing' | 'incoming';
}

function renderClipVisual(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  asset: MediaAsset | undefined,
  timeMs: number,
  width: number,
  height: number,
  cache: MediaElementCache,
  proxyScale: number,
  transitionOverride?: TransitionRenderOverride,
  useProxy = false,
  fps = 30,
  skipMotionBlur = false,
  projectWidth = width,
  bypassColorGrade = false,
  fullResColorGrade = false,
  bypassEffects = false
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
  const baseOpacity = evaluateKeyframes(
    clip.keyframes.opacity,
    localTimeMs,
    clip.transform.opacity
  );

  let activeTransition = transitionOverride;
  if (!activeTransition && clip.transitionIn !== 'none' && localTimeMs < clip.transitionDurationMs) {
    activeTransition = {
      kind: clip.transitionIn,
      progress: Math.max(0, Math.min(1, localTimeMs / Math.max(1, clip.transitionDurationMs))),
      role: 'incoming',
    };
  }

  const transitionState = activeTransition
    ? computeTransitionCompositing(
        activeTransition.kind,
        activeTransition.progress,
        activeTransition.role,
        width,
        height
      )
    : { alphaMultiplier: 1, offsetX: 0, offsetY: 0, scaleMultiplier: 1 };

  const opacity = baseOpacity * transitionState.alphaMultiplier;
  if (opacity <= 0.001) return;

  // Shake & Glitch FX offsets
  const shakeFx = !bypassEffects
    ? clip.effects.find((f) => f.kind === 'shake' && f.enabled)
    : undefined;
  const shakeX = shakeFx
    ? Math.sin(localTimeMs * 0.045) * 14 * shakeFx.intensity
    : 0;
  const shakeY = shakeFx
    ? Math.cos(localTimeMs * 0.062) * 10 * shakeFx.intensity
    : 0;

  const cx = width * 0.5 + xNorm * width + transitionState.offsetX + shakeX;
  const cy = height * 0.5 + yNorm * height + transitionState.offsetY + shakeY;

  if (!skipMotionBlur && !bypassEffects) {
    const motionBlurFx = clip.effects.find((f) => f.kind === 'motion-blur' && f.enabled);
    if (motionBlurFx && motionBlurFx.intensity > 0) {
      const motionVec = computeKeyframeMotionVector(
        clip,
        localTimeMs,
        width,
        height,
        fps,
        motionBlurFx.intensity
      );
      if (motionVec.magnitudePx >= 1.0 && motionVec.samples.length > 1) {
        cache.motionSrcCanvas = ensureScratchCanvas(cache.motionSrcCanvas, width, height);
        cache.motionAccumCanvas = ensureScratchCanvas(cache.motionAccumCanvas, width, height);
        const srcCtx = cache.motionSrcCanvas.getContext('2d');
        const accumCtx = cache.motionAccumCanvas.getContext('2d');
        if (srcCtx && accumCtx) {
          srcCtx.clearRect(0, 0, width, height);
          const neutralClip: TimelineClip = {
            ...clip,
            transitionIn: 'none',
            transform: {
              ...clip.transform,
              x: 0,
              y: 0,
              scale: 1,
              rotationDeg: 0,
              opacity: 1,
              blendMode: 'normal',
            },
            keyframes: {},
          };
          renderClipVisual(
            srcCtx,
            neutralClip,
            asset,
            clip.startMs + localTimeMs,
            width,
            height,
            cache,
            proxyScale,
            undefined,
            useProxy,
            fps,
            true,
            projectWidth,
            bypassColorGrade,
            fullResColorGrade,
            bypassEffects
          );

          accumCtx.clearRect(0, 0, width, height);
          accumCtx.save();
          accumCtx.globalCompositeOperation = 'lighter';
          if (motionVec.bridgeBlurPx > 0.25) {
            accumCtx.filter = `blur(${motionVec.bridgeBlurPx.toFixed(2)}px)`;
          }
          for (const tap of motionVec.samples) {
            accumCtx.save();
            accumCtx.globalAlpha = tap.weight;
            accumCtx.translate(cx + tap.dxPx, cy + tap.dyPx);
            accumCtx.rotate(((rot + tap.rotationDeltaDeg) * Math.PI) / 180);
            const tapScale = Math.max(
              0.05,
              scale * transitionState.scaleMultiplier + tap.scaleDelta
            );
            accumCtx.scale(tapScale, tapScale);
            accumCtx.drawImage(
              cache.motionSrcCanvas,
              -width * 0.5,
              -height * 0.5,
              width,
              height
            );
            accumCtx.restore();
          }
          accumCtx.restore();

          ctx.save();
          if (transitionState.clipRect) {
            ctx.beginPath();
            ctx.rect(
              transitionState.clipRect.x,
              transitionState.clipRect.y,
              transitionState.clipRect.w,
              transitionState.clipRect.h
            );
            ctx.clip();
          }
          ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
          ctx.globalCompositeOperation =
            clip.transform.blendMode === 'normal'
              ? 'source-over'
              : clip.transform.blendMode;
          ctx.drawImage(cache.motionAccumCanvas, 0, 0, width, height);
          ctx.restore();
          return;
        }
      }
    }
  }

  ctx.save();
  if (transitionState.clipRect) {
    ctx.beginPath();
    ctx.rect(
      transitionState.clipRect.x,
      transitionState.clipRect.y,
      transitionState.clipRect.w,
      transitionState.clipRect.h
    );
    ctx.clip();
  }

  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.globalCompositeOperation =
    clip.transform.blendMode === 'normal' ? 'source-over' : clip.transform.blendMode;

  ctx.translate(cx, cy);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(
    scale * transitionState.scaleMultiplier,
    scale * transitionState.scaleMultiplier
  );

  // Mask clipping (Reveal / Hide with path points & optional feathering)
  const resolvedMask = resolveClipMask(clip.transform);
  const coordScale = width / Math.max(1, projectWidth);
  if (resolvedMask.shape !== 'none' && resolvedMask.points.length >= 3) {
    if (resolvedMask.featherPx > 0.5 || resolvedMask.opacity < 0.99) {
      cache.maskContentCanvas = ensureScratchCanvas(cache.maskContentCanvas, width, height);
      cache.maskAlphaCanvas = ensureScratchCanvas(cache.maskAlphaCanvas, width, height);
      const cCtx = cache.maskContentCanvas.getContext('2d');
      const aCtx = cache.maskAlphaCanvas.getContext('2d');
      if (cCtx && aCtx) {
        cCtx.clearRect(0, 0, width, height);
        const unmaskedClip: TimelineClip = {
          ...clip,
          transitionIn: 'none',
          transform: {
            ...clip.transform,
            x: 0,
            y: 0,
            scale: 1,
            rotationDeg: 0,
            opacity: 1,
            blendMode: 'normal',
            maskShape: 'none',
            maskFeather: 0,
            mask: undefined,
          },
          keyframes: {},
        };
        renderClipVisual(
          cCtx,
          unmaskedClip,
          asset,
          clip.startMs + localTimeMs,
          width,
          height,
          cache,
          proxyScale,
          undefined,
          useProxy,
          fps,
          true,
          projectWidth,
          bypassColorGrade,
          fullResColorGrade,
          bypassEffects
        );

        aCtx.clearRect(0, 0, width, height);
        aCtx.save();
        const scaledFeather = resolvedMask.featherPx * coordScale;
        if (resolvedMask.mode === 'reveal') {
          if (resolvedMask.opacity < 0.99) {
            aCtx.fillStyle = `rgba(255, 255, 255, ${(1 - resolvedMask.opacity).toFixed(3)})`;
            aCtx.fillRect(0, 0, width, height);
          }
          aCtx.translate(width * 0.5, height * 0.5);
          if (scaledFeather > 0.25) {
            aCtx.filter = `blur(${scaledFeather.toFixed(2)}px)`;
          }
          aCtx.fillStyle = '#ffffff';
          aCtx.beginPath();
          traceMaskSubpath(aCtx, resolvedMask, width, height);
          aCtx.fill();
        } else {
          aCtx.fillStyle = '#ffffff';
          aCtx.fillRect(0, 0, width, height);
          aCtx.translate(width * 0.5, height * 0.5);
          aCtx.globalCompositeOperation = 'destination-out';
          aCtx.globalAlpha = resolvedMask.opacity;
          if (scaledFeather > 0.25) {
            aCtx.filter = `blur(${scaledFeather.toFixed(2)}px)`;
          }
          aCtx.fillStyle = '#ffffff';
          aCtx.beginPath();
          traceMaskSubpath(aCtx, resolvedMask, width, height);
          aCtx.fill();
        }
        aCtx.restore();

        cCtx.save();
        cCtx.globalCompositeOperation = 'destination-in';
        cCtx.drawImage(cache.maskAlphaCanvas, 0, 0, width, height);
        cCtx.restore();

        ctx.drawImage(cache.maskContentCanvas, -width * 0.5, -height * 0.5, width, height);
        ctx.restore();
        return;
      }
    }

    ctx.beginPath();
    if (resolvedMask.mode === 'hide') {
      ctx.rect(-width * 2, -height * 2, width * 4, height * 4);
      traceMaskSubpath(ctx, resolvedMask, width, height);
      ctx.clip('evenodd');
    } else {
      traceMaskSubpath(ctx, resolvedMask, width, height);
      ctx.clip();
    }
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
    renderKineticTextToCanvas(ctx, clip.text, localTimeMs, clip.durationMs, width);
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
  const filterStr = buildFilterString(clip, bypassColorGrade, bypassEffects);
  const needsPixelGrade = !bypassColorGrade && hasPixelColorGrade(clip.color);

  const proxyVideoEl = useProxy && asset ? cache.proxyVideos.get(asset.id) : undefined;
  const origVideoEl = asset ? cache.videos.get(asset.id) : undefined;
  const videoEl =
    proxyVideoEl && proxyVideoEl.readyState >= 2 ? proxyVideoEl : origVideoEl;

  const proxyImgEl = useProxy && asset ? cache.proxyImages.get(asset.id) : undefined;
  const origImgEl = asset ? cache.images.get(asset.id) : undefined;
  const imgEl =
    proxyImgEl && proxyImgEl.complete && proxyImgEl.naturalWidth > 0
      ? proxyImgEl
      : origImgEl;

  // Subtle synthesized motion for procedural sample motion clips
  const motionDrift =
    asset?.synthPreset === 'city-motion'
      ? Math.sin(sourceTimeMs * 0.0005) * 0.03
      : asset?.synthPreset === 'coastal-motion'
      ? (sourceTimeMs / Math.max(1, asset.durationMs)) * 0.05
      : 0;

  const drawGradedSource = (
    source: CanvasImageSource,
    dw: number,
    dh: number
  ) => {
    if (!needsPixelGrade) {
      ctx.filter = filterStr;
      ctx.drawImage(source, -dw / 2, -dh / 2, dw, dh);
      ctx.filter = 'none';
      return;
    }
    const maxDim = fullResColorGrade ? Math.max(width, height) : 640;
    const scaleFactor = Math.min(1, maxDim / Math.max(1, width, height));
    const sw = Math.max(16, Math.round(dw * scaleFactor));
    const sh = Math.max(16, Math.round(dh * scaleFactor));
    cache.gradeScratchCanvas = ensureScratchCanvas(cache.gradeScratchCanvas, sw, sh);
    const gCtx = cache.gradeScratchCanvas.getContext('2d', { willReadFrequently: true });
    if (!gCtx) {
      ctx.filter = filterStr;
      ctx.drawImage(source, -dw / 2, -dh / 2, dw, dh);
      ctx.filter = 'none';
      return;
    }
    gCtx.clearRect(0, 0, sw, sh);
    gCtx.filter = filterStr;
    gCtx.drawImage(source, 0, 0, sw, sh);
    gCtx.filter = 'none';
    const imgData = gCtx.getImageData(0, 0, sw, sh);
    applyPixelColorGrade(imgData.data, clip.color);
    gCtx.putImageData(imgData, 0, 0);
    ctx.drawImage(cache.gradeScratchCanvas, -dw / 2, -dh / 2, dw, dh);
  };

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
        drawGradedSource(off, dw, dh);
      }
    } else {
      drawGradedSource(videoEl, dw, dh);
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
        drawGradedSource(off, dw, dh);
      }
    } else {
      drawGradedSource(imgEl, dw, dh);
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

  if (!bypassEffects) {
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
  options: {
    safeZone: SafeZonePreset;
    proxyScale?: number;
    preferOriginalSource?: boolean;
    bypassColorGrade?: boolean;
    bypassEffects?: boolean;
  }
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
    const trackPairs = findAdjacentClipPairs(project.clips, track.id);
    const outgoingByToClipId = new Map<string, TimelineClip>();
    for (const pair of trackPairs) {
      outgoingByToClipId.set(pair.toClip.id, pair.fromClip);
    }

    const activeClips = project.clips
      .filter(
        (c) =>
          c.trackId === track.id &&
          timeMs >= c.startMs &&
          timeMs <= c.startMs + c.durationMs
      )
      .sort((a, b) => a.startMs - b.startMs);

    const suppressedAsOutgoing = new Set<string>();
    const activeOutgoingPartners = new Map<string, TimelineClip>();
    for (const clip of activeClips) {
      const localTimeMs = Math.max(0, timeMs - clip.startMs);
      const trWindow = Math.max(1, clip.transitionDurationMs);
      if (clip.transitionIn !== 'none' && localTimeMs < trWindow) {
        const partner = outgoingByToClipId.get(clip.id);
        if (partner) {
          activeOutgoingPartners.set(clip.id, partner);
          suppressedAsOutgoing.add(partner.id);
        }
      }
    }

    for (const clip of activeClips) {
      if (suppressedAsOutgoing.has(clip.id)) continue;

      if (track.kind === 'adjustment') {
        if (options.bypassEffects) continue;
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

      const localTimeMs = Math.max(0, timeMs - clip.startMs);
      const trWindow = Math.max(1, clip.transitionDurationMs);
      const inTransition = clip.transitionIn !== 'none' && localTimeMs < trWindow;
      const transitionProgress = inTransition
        ? Math.max(0, Math.min(1, localTimeMs / trWindow))
        : 1;

      const outgoingPartner = activeOutgoingPartners.get(clip.id);
      if (inTransition && outgoingPartner) {
        const outAsset = project.mediaBin.find((m) => m.id === outgoingPartner.mediaId);
        const outUseProxy = shouldUseProxyPlayback(
          outAsset,
          project.settings.proxyMode,
          options.preferOriginalSource
        );
        renderClipVisual(
          ctx,
          outgoingPartner,
          outAsset,
          outgoingPartner.startMs + outgoingPartner.durationMs,
          width,
          height,
          cache,
          options.proxyScale ?? 1,
          {
            kind: clip.transitionIn,
            progress: transitionProgress,
            role: 'outgoing',
          },
          outUseProxy,
          project.settings.fps,
          false,
          project.settings.width,
          Boolean(options.bypassColorGrade),
          Boolean(options.preferOriginalSource),
          Boolean(options.bypassEffects)
        );
      }

      const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
      const useProxy = shouldUseProxyPlayback(
        asset,
        project.settings.proxyMode,
        options.preferOriginalSource
      );
      if (asset?.kind === 'compound' && asset.compoundClips) {
        for (const sub of asset.compoundClips) {
          const localTime = timeMs - clip.startMs;
          if (localTime >= sub.startMs && localTime <= sub.startMs + sub.durationMs) {
            const subAsset = project.mediaBin.find((m) => m.id === sub.mediaId);
            const subUseProxy = shouldUseProxyPlayback(
              subAsset,
              project.settings.proxyMode,
              options.preferOriginalSource
            );
            renderClipVisual(
              ctx,
              sub,
              subAsset,
              localTime,
              width,
              height,
              cache,
              options.proxyScale ?? 1,
              undefined,
              subUseProxy,
              project.settings.fps,
              false,
              project.settings.width,
              Boolean(options.bypassColorGrade),
              Boolean(options.preferOriginalSource),
              Boolean(options.bypassEffects)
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
          options.proxyScale ?? 1,
          inTransition
            ? {
                kind: clip.transitionIn,
                progress: transitionProgress,
                role: 'incoming',
              }
            : undefined,
          useProxy,
          project.settings.fps,
          false,
          project.settings.width,
          Boolean(options.bypassColorGrade),
          Boolean(options.preferOriginalSource),
          Boolean(options.bypassEffects)
        );
      }
    }
  }

  drawSafeZoneGuides(ctx, width, height, options.safeZone);
}
