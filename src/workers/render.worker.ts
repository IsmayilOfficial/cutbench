import { applyPixelColorGrade, hasPixelColorGrade } from '../core/colorGrade';
import { resolveClipMask, traceMaskSubpath } from '../core/mask';
import type { RenderClipNode, RenderFrameGraph } from '../core/renderGraph';
import { computeTransitionCompositing } from '../core/transitions';
import type { SafeZonePreset } from '../core/types';

export type RenderWorkerInMessage =
  | { type: 'setBitmap'; mediaId: string; bitmap: ImageBitmap }
  | {
      type: 'render';
      graph: RenderFrameGraph;
      safeZone: SafeZonePreset;
      proxyScale: number;
      revision: number;
      renderW: number;
      renderH: number;
    }
  | { type: 'clearCache' };

export type RenderWorkerOutMessage = {
  type: 'frame';
  bitmap: ImageBitmap;
  playheadMs: number;
  cacheHit: boolean;
  cachedFrames: number;
};

const bitmaps = new Map<string, ImageBitmap>();
const frameCache = new Map<string, ImageBitmap>();
const MAX_FRAME_CACHE = 32;
let workCanvas: OffscreenCanvas | null = null;
let motionSrcCanvas: OffscreenCanvas | null = null;
let motionAccumCanvas: OffscreenCanvas | null = null;
let maskContentCanvas: OffscreenCanvas | null = null;
let maskAlphaCanvas: OffscreenCanvas | null = null;
let gradeScratchCanvas: OffscreenCanvas | null = null;

function ensureWorkerCanvas(
  existing: OffscreenCanvas | null,
  w: number,
  h: number
): OffscreenCanvas {
  if (!existing || existing.width !== w || existing.height !== h) {
    return new OffscreenCanvas(w, h);
  }
  return existing;
}

function putFrameCache(key: string, bmp: ImageBitmap): void {
  if (frameCache.has(key)) {
    frameCache.get(key)?.close();
    frameCache.delete(key);
  } else if (frameCache.size >= MAX_FRAME_CACHE) {
    const oldestKey = frameCache.keys().next().value;
    if (oldestKey) {
      frameCache.get(oldestKey)?.close();
      frameCache.delete(oldestKey);
    }
  }
  frameCache.set(key, bmp);
}

function buildFilter(node: RenderClipNode): string {
  const { exposure, contrast, saturation, temperature, tint, highlights, shadows } = node.color;
  const brightness = 1 + exposure / 100 + (highlights - shadows) / 400;
  const contrastVal = 1 + contrast / 100;
  const satVal = Math.max(0, 1 + saturation / 100);
  const hueShift = tint * 0.4 + temperature * 0.15;
  const blurFx = node.effects.find((f) => f.kind === 'blur');
  const glowFx = node.effects.find((f) => f.kind === 'glow');
  const glowBoost = glowFx ? 1 + glowFx.intensity * 0.25 : 1;

  const parts = [
    `brightness(${Math.max(0.2, brightness * glowBoost).toFixed(2)})`,
    `contrast(${Math.max(0.2, contrastVal).toFixed(2)})`,
    `saturate(${satVal.toFixed(2)})`,
  ];
  if (Math.abs(hueShift) > 0.5) parts.push(`hue-rotate(${hueShift.toFixed(1)}deg)`);
  if (temperature > 8) parts.push(`sepia(${Math.min(0.45, temperature / 220).toFixed(2)})`);
  if (blurFx && blurFx.intensity > 0.02) parts.push(`blur(${(blurFx.intensity * 10).toFixed(1)}px)`);
  return parts.join(' ');
}

function drawSafeZone(
  ctx: OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  preset: SafeZonePreset
): void {
  if (preset === 'none') return;
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
  ctx.lineWidth = Math.max(1.5, w * 0.002);
  ctx.setLineDash([6, 4]);
  const topPad = preset === 'broadcast' ? 0.08 : 0.12;
  const bottomPad = preset === 'tiktok' || preset === 'reels' ? 0.24 : 0.12;
  const rightPad = preset === 'tiktok' || preset === 'shorts' ? 0.16 : 0.08;
  ctx.strokeRect(
    w * 0.06,
    h * topPad,
    w * (1 - 0.06 - rightPad),
    h * (1 - topPad - bottomPad)
  );
  ctx.setLineDash([]);
  ctx.restore();
}

function drawNode(
  ctx: OffscreenCanvasRenderingContext2D,
  node: RenderClipNode,
  w: number,
  h: number,
  graphW: number,
  skipMotionBlur = false
): void {
  const transitionState =
    node.transitionKind !== 'none' && node.transitionRole
      ? computeTransitionCompositing(
          node.transitionKind,
          node.transitionProgress,
          node.transitionRole,
          w,
          h
        )
      : { alphaMultiplier: 1, offsetX: 0, offsetY: 0, scaleMultiplier: 1 };

  const opacity = node.transform.opacity * transitionState.alphaMultiplier;
  if (opacity <= 0.001) return;

  const shakeFx = node.effects.find((f) => f.kind === 'shake');
  const shakeX = shakeFx ? Math.sin(node.localTimeMs * 0.045) * 14 * shakeFx.intensity : 0;
  const shakeY = shakeFx ? Math.cos(node.localTimeMs * 0.062) * 10 * shakeFx.intensity : 0;

  const cx = w * 0.5 + node.transform.x * w + transitionState.offsetX + shakeX;
  const cy = h * 0.5 + node.transform.y * h + transitionState.offsetY + shakeY;
  const coordScale = w / Math.max(1, graphW);
  const mv = node.motionVector;

  if (!skipMotionBlur && mv && mv.magnitudePx * coordScale >= 1.0 && mv.samples.length > 1) {
    motionSrcCanvas = ensureWorkerCanvas(motionSrcCanvas, w, h);
    motionAccumCanvas = ensureWorkerCanvas(motionAccumCanvas, w, h);
    const srcCtx = motionSrcCanvas.getContext('2d');
    const accumCtx = motionAccumCanvas.getContext('2d');
    if (srcCtx && accumCtx) {
      srcCtx.clearRect(0, 0, w, h);
      const neutralNode: RenderClipNode = {
        ...node,
        transitionKind: 'none',
        transitionRole: undefined,
        motionVector: undefined,
        transform: {
          ...node.transform,
          x: 0,
          y: 0,
          scale: 1,
          rotationDeg: 0,
          opacity: 1,
          blendMode: 'normal',
        },
      };
      drawNode(srcCtx, neutralNode, w, h, graphW, true);

      accumCtx.clearRect(0, 0, w, h);
      accumCtx.save();
      accumCtx.globalCompositeOperation = 'lighter';
      const scaledBridgeBlur = mv.bridgeBlurPx * coordScale;
      if (scaledBridgeBlur > 0.25) {
        accumCtx.filter = `blur(${scaledBridgeBlur.toFixed(2)}px)`;
      }
      for (const tap of mv.samples) {
        accumCtx.save();
        accumCtx.globalAlpha = tap.weight;
        accumCtx.translate(cx + tap.dxPx * coordScale, cy + tap.dyPx * coordScale);
        accumCtx.rotate(((node.transform.rotationDeg + tap.rotationDeltaDeg) * Math.PI) / 180);
        const tapScale = Math.max(
          0.05,
          node.transform.scale * transitionState.scaleMultiplier + tap.scaleDelta
        );
        accumCtx.scale(tapScale, tapScale);
        accumCtx.drawImage(motionSrcCanvas, -w * 0.5, -h * 0.5, w, h);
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
        node.transform.blendMode === 'normal' ? 'source-over' : node.transform.blendMode;
      ctx.drawImage(motionAccumCanvas, 0, 0, w, h);
      ctx.restore();
      return;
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
    node.transform.blendMode === 'normal' ? 'source-over' : node.transform.blendMode;
  ctx.translate(cx, cy);
  ctx.rotate((node.transform.rotationDeg * Math.PI) / 180);
  ctx.scale(
    node.transform.scale * transitionState.scaleMultiplier,
    node.transform.scale * transitionState.scaleMultiplier
  );

  const resolvedMask = resolveClipMask(node.transform);
  if (resolvedMask.shape !== 'none' && resolvedMask.points.length >= 3) {
    if (resolvedMask.featherPx > 0.5 || resolvedMask.opacity < 0.99) {
      maskContentCanvas = ensureWorkerCanvas(maskContentCanvas, w, h);
      maskAlphaCanvas = ensureWorkerCanvas(maskAlphaCanvas, w, h);
      const cCtx = maskContentCanvas.getContext('2d');
      const aCtx = maskAlphaCanvas.getContext('2d');
      if (cCtx && aCtx) {
        cCtx.clearRect(0, 0, w, h);
        const unmaskedNode: RenderClipNode = {
          ...node,
          transitionKind: 'none',
          transitionRole: undefined,
          motionVector: undefined,
          transform: {
            ...node.transform,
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
        };
        drawNode(cCtx, unmaskedNode, w, h, graphW, true);

        aCtx.clearRect(0, 0, w, h);
        aCtx.save();
        const scaledFeather = resolvedMask.featherPx * coordScale;
        if (resolvedMask.mode === 'reveal') {
          if (resolvedMask.opacity < 0.99) {
            aCtx.fillStyle = `rgba(255, 255, 255, ${(1 - resolvedMask.opacity).toFixed(3)})`;
            aCtx.fillRect(0, 0, w, h);
          }
          aCtx.translate(w * 0.5, h * 0.5);
          if (scaledFeather > 0.25) {
            aCtx.filter = `blur(${scaledFeather.toFixed(2)}px)`;
          }
          aCtx.fillStyle = '#ffffff';
          aCtx.beginPath();
          traceMaskSubpath(aCtx, resolvedMask, w, h);
          aCtx.fill();
        } else {
          aCtx.fillStyle = '#ffffff';
          aCtx.fillRect(0, 0, w, h);
          aCtx.translate(w * 0.5, h * 0.5);
          aCtx.globalCompositeOperation = 'destination-out';
          aCtx.globalAlpha = resolvedMask.opacity;
          if (scaledFeather > 0.25) {
            aCtx.filter = `blur(${scaledFeather.toFixed(2)}px)`;
          }
          aCtx.fillStyle = '#ffffff';
          aCtx.beginPath();
          traceMaskSubpath(aCtx, resolvedMask, w, h);
          aCtx.fill();
        }
        aCtx.restore();

        cCtx.save();
        cCtx.globalCompositeOperation = 'destination-in';
        cCtx.drawImage(maskAlphaCanvas, 0, 0, w, h);
        cCtx.restore();

        ctx.drawImage(maskContentCanvas, -w * 0.5, -h * 0.5, w, h);
        ctx.restore();
        return;
      }
    }

    ctx.beginPath();
    if (resolvedMask.mode === 'hide') {
      ctx.rect(-w * 2, -h * 2, w * 4, h * 4);
      traceMaskSubpath(ctx, resolvedMask, w, h);
      ctx.clip('evenodd');
    } else {
      traceMaskSubpath(ctx, resolvedMask, w, h);
      ctx.clip();
    }
  }

  const { cropTop, cropRight, cropBottom, cropLeft } = node.transform;
  if (cropTop > 0 || cropRight > 0 || cropBottom > 0 || cropLeft > 0) {
    ctx.beginPath();
    ctx.rect(
      -w * 0.5 + cropLeft * w,
      -h * 0.5 + cropTop * h,
      w * (1 - cropLeft - cropRight),
      h * (1 - cropTop - cropBottom)
    );
    ctx.clip();
  }

  if (node.text) {
    const t = node.text;
    const fontPx = Math.max(16, Math.round(t.fontSize * (w / 1920)));
    ctx.font = `${t.fontWeight} ${fontPx}px "${t.fontFamily}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const m = ctx.measureText(t.content);
    const boxW = Math.min(w * 0.88, m.width + 40);
    const boxH = Math.max(32, fontPx * 1.55);
    if (t.backgroundBox) {
      ctx.fillStyle = t.backgroundColor;
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10);
      ctx.fill();
    }
    if (t.strokeWidth > 0) {
      ctx.strokeStyle = t.strokeColor;
      ctx.lineWidth = t.strokeWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(t.content, 0, 0, w * 0.86);
    }
    ctx.fillStyle = t.fill;
    ctx.fillText(t.content, 0, 0, w * 0.86);
    ctx.restore();
    return;
  }

  if (node.stickerEmoji) {
    ctx.font = `${Math.round(w * 0.14)}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(node.stickerEmoji, 0, 0);
    ctx.restore();
    return;
  }

  const filterStr = buildFilter(node);
  const needsPixelGrade = hasPixelColorGrade(node.color);
  const bmp = bitmaps.get(node.mediaId);
  if (bmp) {
    const drift =
      node.synthPreset === 'city-motion'
        ? Math.sin(node.sourceTimeMs * 0.0005) * 0.03
        : node.synthPreset === 'coastal-motion'
        ? (node.sourceTimeMs / Math.max(1, node.durationMs)) * 0.05
        : 0;
    const drawScale = Math.max(w / bmp.width, h / bmp.height) * (1 + drift);
    const dw = bmp.width * drawScale;
    const dh = bmp.height * drawScale;
    if (needsPixelGrade) {
      const scaleFactor = Math.min(1, 640 / Math.max(1, w, h));
      const sw = Math.max(16, Math.round(dw * scaleFactor));
      const sh = Math.max(16, Math.round(dh * scaleFactor));
      gradeScratchCanvas = ensureWorkerCanvas(gradeScratchCanvas, sw, sh);
      const gCtx = gradeScratchCanvas.getContext('2d', { willReadFrequently: true });
      if (gCtx) {
        gCtx.clearRect(0, 0, sw, sh);
        gCtx.filter = filterStr;
        gCtx.drawImage(bmp, 0, 0, sw, sh);
        gCtx.filter = 'none';
        const imgData = gCtx.getImageData(0, 0, sw, sh);
        applyPixelColorGrade(imgData.data, node.color);
        gCtx.putImageData(imgData, 0, 0);
        ctx.drawImage(gradeScratchCanvas, -dw / 2, -dh / 2, dw, dh);
      } else {
        ctx.filter = filterStr;
        ctx.drawImage(bmp, -dw / 2, -dh / 2, dw, dh);
      }
    } else {
      ctx.filter = filterStr;
      ctx.drawImage(bmp, -dw / 2, -dh / 2, dw, dh);
    }
  } else {
    const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    grad.addColorStop(0, '#18181b');
    grad.addColorStop(1, '#27272a');
    ctx.fillStyle = grad;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }

  ctx.filter = 'none';

  const glitchFx = node.effects.find((f) => f.kind === 'glitch');
  if (glitchFx) {
    for (let i = 0; i < 6; i++) {
      const gy = -h / 2 + ((node.localTimeMs * 0.37 + i * 113) % h);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(244, 63, 94, 0.22)';
      ctx.fillRect(-w / 2, gy, w, 6 * glitchFx.intensity + 2);
    }
  }

  const duotoneFx = node.effects.find((f) => f.kind === 'duotone');
  if (duotoneFx) {
    ctx.fillStyle = `rgba(245, 158, 11, ${(0.28 * duotoneFx.intensity).toFixed(2)})`;
    ctx.globalCompositeOperation = 'color';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }

  const grainFx = node.effects.find((f) => f.kind === 'grain');
  if (grainFx) {
    ctx.fillStyle = `rgba(255,255,255,${(0.05 * grainFx.intensity).toFixed(3)})`;
    for (let i = 0; i < 65; i++) {
      const gx = ((Math.sin(i * 91.7 + node.localTimeMs * 0.05) + 1) * 0.5 - 0.5) * w;
      const gy = ((Math.cos(i * 47.3 + node.localTimeMs * 0.03) + 1) * 0.5 - 0.5) * h;
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  const vigFx = node.effects.find((f) => f.kind === 'vignette');
  if (vigFx) {
    const rg = ctx.createRadialGradient(0, 0, w * 0.25, 0, 0, w * 0.65);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(1, `rgba(0,0,0,${(vigFx.intensity * 0.78).toFixed(2)})`);
    ctx.fillStyle = rg;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }

  ctx.restore();
}

self.onmessage = async (e: MessageEvent<RenderWorkerInMessage>) => {
  const msg = e.data;
  if (msg.type === 'setBitmap') {
    bitmaps.get(msg.mediaId)?.close();
    bitmaps.set(msg.mediaId, msg.bitmap);
    for (const bmp of frameCache.values()) bmp.close();
    frameCache.clear();
    return;
  }
  if (msg.type === 'clearCache') {
    for (const bmp of frameCache.values()) bmp.close();
    frameCache.clear();
    return;
  }
  if (msg.type === 'render') {
    const { graph, safeZone, renderW, renderH, revision } = msg;
    if (!workCanvas || workCanvas.width !== renderW || workCanvas.height !== renderH) {
      workCanvas = new OffscreenCanvas(renderW, renderH);
    }
    const ctx = workCanvas.getContext('2d');
    if (!ctx) return;

    const bucket = Math.round(graph.playheadMs / 33);
    const cacheKey = `${revision}_${bucket}_${renderW}x${renderH}_${safeZone}`;
    const cached = frameCache.get(cacheKey);
    if (cached && typeof createImageBitmap === 'function') {
      const clone = await createImageBitmap(cached);
      const out: RenderWorkerOutMessage = {
        type: 'frame',
        bitmap: clone,
        playheadMs: graph.playheadMs,
        cacheHit: true,
        cachedFrames: frameCache.size,
      };
      (self as unknown as Worker).postMessage(out, [clone]);
      return;
    }

    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, renderW, renderH);
    for (const node of graph.nodes) {
      drawNode(ctx, node, renderW, renderH, graph.width);
    }
    drawSafeZone(ctx, renderW, renderH, safeZone);

    const allBitmapsReady = graph.nodes.every(
      (n) => Boolean(n.text || n.stickerEmoji || bitmaps.has(n.mediaId))
    );

    if (typeof createImageBitmap === 'function') {
      const outBmp = workCanvas.transferToImageBitmap();
      if (allBitmapsReady) {
        const cacheCopy = await createImageBitmap(outBmp);
        putFrameCache(cacheKey, cacheCopy);
      }
      const out: RenderWorkerOutMessage = {
        type: 'frame',
        bitmap: outBmp,
        playheadMs: graph.playheadMs,
        cacheHit: false,
        cachedFrames: frameCache.size,
      };
      (self as unknown as Worker).postMessage(out, [outBmp]);
    }
  }
};
