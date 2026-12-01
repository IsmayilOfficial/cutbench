import React from 'react';
import {
  Activity,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from 'lucide-react';
import { shouldUseProxyPlayback } from '../core/proxy';
import { evaluateKeyframes } from '../core/keyframes';
import {
  buildSvgMaskPath,
  clampNormalized,
  createMaskPointsFromBounds,
  isPointInMaskPolygon,
  projectToClipNormalized,
  resolveClipMask,
} from '../core/mask';
import { buildRenderGraph } from '../core/renderGraph';
import { formatTimecode } from '../core/timeline';
import type {
  CutbenchProject,
  MaskPoint,
  MaskShape,
  SafeZonePreset,
  TimelineClip,
  WorkspaceMode,
} from '../core/types';
import {
  type MediaElementCache,
  renderProjectFrame,
} from '../engine/compositor';
import {
  computeScopesFromCanvas,
  drawScopeCanvas,
  type ScopeViewMode,
} from '../engine/scopes';
import {
  cacheVideoElementFrame,
  clearDecodedFrameCache,
} from '../engine/webcodecsDecoder';
import type {
  RenderWorkerInMessage,
  RenderWorkerOutMessage,
} from '../workers/render.worker';

interface PreviewStageProps {
  project: CutbenchProject;
  playheadMs: number;
  durationMs: number;
  isPlaying: boolean;
  playbackRate: number;
  loopEnabled: boolean;
  safeZone: SafeZonePreset;
  workspaceMode: WorkspaceMode;
  mediaCache: MediaElementCache;
  mediaTick: number;
  selectedClip: TimelineClip | null;
  isMaskEditing: boolean;
  onPreviewMaskDrag?: (
    clipId: string,
    updater: (clip: TimelineClip) => TimelineClip
  ) => void;
  onCommitMaskDrag?: (clipId: string) => void;
  onTogglePlay: () => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleLoop: () => void;
  onSeek: (ms: number) => void;
  onChangeSafeZone: (preset: SafeZonePreset) => void;
  onToggleProxyMode: () => void;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  project,
  playheadMs,
  durationMs,
  isPlaying,
  playbackRate,
  loopEnabled,
  safeZone,
  workspaceMode,
  mediaCache,
  mediaTick,
  selectedClip,
  isMaskEditing,
  onPreviewMaskDrag,
  onCommitMaskDrag,
  onTogglePlay,
  onChangePlaybackRate,
  onToggleLoop,
  onSeek,
  onChangeSafeZone,
  onToggleProxyMode,
}) => {
  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const scopeCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const uploadedBitmapsRef = React.useRef<Map<string, string>>(new Map());
  const revisionRef = React.useRef(0);

  const [showScopes, setShowScopes] = React.useState(false);
  const [scopeMode, setScopeMode] = React.useState<ScopeViewMode>('all');
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const maskOverlayRef = React.useRef<SVGSVGElement>(null);
  const maskDragRef = React.useRef<
    | {
        kind: 'point';
        pointIndex: number;
        dirty: boolean;
      }
    | {
        kind: 'move';
        startU: number;
        startV: number;
        origPoints: MaskPoint[];
        dirty: boolean;
      }
    | {
        kind: 'draw';
        shape: MaskShape;
        startU: number;
        startV: number;
        dirty: boolean;
      }
    | null
  >(null);

  const scopeConfigRef = React.useRef({ showScopes, scopeMode });
  scopeConfigRef.current = { showScopes, scopeMode };

  const proxyScale = project.settings.proxyMode === 'always' ? 0.5 : 1;

  const isSelectedClipActive = Boolean(
    selectedClip &&
      playheadMs >= selectedClip.startMs &&
      playheadMs <= selectedClip.startMs + selectedClip.durationMs
  );
  const maskLocalMs = selectedClip
    ? Math.max(0, Math.min(selectedClip.durationMs, playheadMs - selectedClip.startMs))
    : 0;
  const evalMaskTransform = selectedClip
    ? {
        x: evaluateKeyframes(selectedClip.keyframes.x, maskLocalMs, selectedClip.transform.x),
        y: evaluateKeyframes(selectedClip.keyframes.y, maskLocalMs, selectedClip.transform.y),
        scale: evaluateKeyframes(
          selectedClip.keyframes.scale,
          maskLocalMs,
          selectedClip.transform.scale
        ),
        rotationDeg: evaluateKeyframes(
          selectedClip.keyframes.rotationDeg,
          maskLocalMs,
          selectedClip.transform.rotationDeg
        ),
      }
    : null;
  const activeMask = selectedClip ? resolveClipMask(selectedClip.transform) : null;

  React.useEffect(() => {
    revisionRef.current += 1;
  }, [project]);

  // Spawn dedicated OffscreenCanvas Worker once for frame-cached compositing
  React.useEffect(() => {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
      return;
    }
    const worker = new Worker(
      new URL('../workers/render.worker.ts', import.meta.url),
      { type: 'module' }
    );
    workerRef.current = worker;

    worker.onmessage = (e: MessageEvent<RenderWorkerOutMessage>) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        e.data.bitmap.close();
        return;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        e.data.bitmap.close();
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(e.data.bitmap, 0, 0, canvas.width, canvas.height);
      e.data.bitmap.close();

      const cfg = scopeConfigRef.current;
      if (cfg.showScopes && scopeCanvasRef.current) {
        const data = computeScopesFromCanvas(canvas);
        if (data) drawScopeCanvas(scopeCanvasRef.current, data, cfg.scopeMode);
      }
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
      uploadedBitmapsRef.current.clear();
      clearDecodedFrameCache();
    };
  }, []);

  // Recompute scopes immediately when toggling Scopes panel or switching scope mode
  React.useEffect(() => {
    if (!showScopes) return;
    const canvas = canvasRef.current;
    const scopeCanvas = scopeCanvasRef.current;
    if (!canvas || !scopeCanvas || canvas.width === 0 || canvas.height === 0) return;
    const data = computeScopesFromCanvas(canvas);
    if (data) drawScopeCanvas(scopeCanvas, data, scopeMode);
  }, [showScopes, scopeMode]);

  // Upload decoded image/video frames to OffscreenCanvas Worker and trigger composite
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const maxDim = project.settings.proxyMode === 'always' ? 640 : 1280;
    const aspect = project.settings.width / project.settings.height;
    const renderW = aspect >= 1 ? maxDim : Math.round(maxDim * aspect);
    const renderH = aspect >= 1 ? Math.round(maxDim / aspect) : maxDim;

    if (canvas.width !== renderW || canvas.height !== renderH) {
      canvas.width = renderW;
      canvas.height = renderH;
    }

    const graph = buildRenderGraph(project, playheadMs);
    const hasLiveVideoOrKeying = graph.nodes.some(
      (n) => n.keying.mode !== 'none' || mediaCache.videos.has(n.mediaId)
    );

    const worker = workerRef.current;
    if (worker && !hasLiveVideoOrKeying && typeof createImageBitmap === 'function') {
      let cancelled = false;
      const pendingUploads: Promise<void>[] = [];
      for (const asset of project.mediaBin) {
        const useProxy = shouldUseProxyPlayback(asset, project.settings.proxyMode);
        const proxyImg = useProxy ? mediaCache.proxyImages.get(asset.id) : undefined;
        const origImg = mediaCache.images.get(asset.id);
        const img =
          proxyImg && proxyImg.complete && proxyImg.naturalWidth > 0 ? proxyImg : origImg;
        const targetUrl =
          img === proxyImg && asset.proxyUrl ? asset.proxyUrl : asset.sourceUrl;

        if (
          img &&
          img.complete &&
          img.naturalWidth > 0 &&
          uploadedBitmapsRef.current.get(asset.id) !== targetUrl
        ) {
          pendingUploads.push(
            createImageBitmap(img).then((bmp) => {
              if (cancelled || !workerRef.current) {
                bmp.close();
                return;
              }
              uploadedBitmapsRef.current.set(asset.id, targetUrl);
              const msg: RenderWorkerInMessage = {
                type: 'setBitmap',
                mediaId: asset.id,
                bitmap: bmp,
              };
              workerRef.current.postMessage(msg, [bmp]);
            })
          );
        }
      }

      const renderMsg: RenderWorkerInMessage = {
        type: 'render',
        graph,
        safeZone,
        proxyScale,
        revision: revisionRef.current,
        renderW,
        renderH,
      };

      const allAssetsUploaded = graph.nodes.every(
        (n) => Boolean(n.text || n.stickerEmoji || uploadedBitmapsRef.current.has(n.mediaId))
      );

      if (pendingUploads.length > 0 || !allAssetsUploaded) {
        renderProjectFrame(ctx, project, playheadMs, mediaCache, {
          safeZone,
          proxyScale,
        });
        if (showScopes && scopeCanvasRef.current) {
          const data = computeScopesFromCanvas(canvas);
          if (data) drawScopeCanvas(scopeCanvasRef.current, data, scopeMode);
        }
      }

      if (pendingUploads.length > 0) {
        void Promise.all(pendingUploads).then(() => {
          if (!cancelled) workerRef.current?.postMessage(renderMsg);
        });
      } else if (allAssetsUploaded) {
        worker.postMessage(renderMsg);
      }

      return () => {
        cancelled = true;
      };
    }

    renderProjectFrame(ctx, project, playheadMs, mediaCache, {
      safeZone,
      proxyScale,
    });

    for (const c of project.clips) {
      if (playheadMs >= c.startMs && playheadMs <= c.startMs + c.durationMs) {
        const videoEl = mediaCache.videos.get(c.mediaId);
        if (videoEl && videoEl.readyState >= 2) {
          void cacheVideoElementFrame(
            `${c.mediaId}_${Math.round(playheadMs / 33)}`,
            videoEl
          );
        }
      }
    }

    if (showScopes && scopeCanvasRef.current) {
      const data = computeScopesFromCanvas(canvas);
      if (data) {
        drawScopeCanvas(scopeCanvasRef.current, data, scopeMode);
      }
    }
  }, [project, playheadMs, safeZone, mediaCache, mediaTick, workspaceMode, showScopes, scopeMode, proxyScale]);

  const handleToggleFullscreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      stageRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  React.useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const frameStepMs = Math.round(1000 / project.settings.fps);

  return (
    <section
      ref={stageRef}
      aria-label="Video preview player"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-zinc-100 dark:bg-zinc-950 hc-surface"
    >
      {/* Preview Toolbar */}
      <div className="h-9 px-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs shrink-0 hc-border">
        <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          <span className="font-mono-tabular">
            {project.settings.width}x{project.settings.height}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{project.settings.fps} fps</span>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Safe zone guide"
            value={safeZone}
            onChange={(e) => onChangeSafeZone(e.target.value as SafeZonePreset)}
            className="h-6 px-2 text-[11px] rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 outline-none"
          >
            <option value="none">Safe Zones: Off</option>
            <option value="tiktok">TikTok Safe Zone</option>
            <option value="reels">Instagram Reels</option>
            <option value="shorts">YouTube Shorts</option>
            <option value="broadcast">16:9 Broadcast</option>
          </select>

          <button
            type="button"
            onClick={onToggleProxyMode}
            title="Toggle lightweight 540p/720p proxy preview for 4 GB RAM PCs"
            className={`h-6 px-2 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
              project.settings.proxyMode === 'always'
                ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Proxy: {project.settings.proxyMode === 'always' ? 'On' : 'Auto'}
          </button>

          <button
            type="button"
            onClick={() => setShowScopes((s) => !s)}
            aria-pressed={showScopes}
            title="Toggle real-time Video Scopes (Histogram, RGB Parade, Vectorscope)"
            className={`h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
              showScopes
                ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Activity className="w-3 h-3" />
            <span>Scopes</span>
          </button>
        </div>
      </div>

      {/* Main Canvas Stage + Optional Scopes Side-Panel */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 gap-3 overflow-hidden relative">
        <div
          className="relative flex items-center justify-center max-w-full max-h-full rounded-md overflow-hidden border border-zinc-300 dark:border-zinc-800 bg-black shadow-lg"
          style={{
            aspectRatio: `${project.settings.width} / ${project.settings.height}`,
            height: '100%',
            width: 'auto',
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            className="w-full h-full object-contain block"
          />
          {isMaskEditing && selectedClip && isSelectedClipActive && evalMaskTransform && activeMask && (
            <svg
              ref={maskOverlayRef}
              data-testid="mask-overlay"
              viewBox={`0 0 ${project.settings.width} ${project.settings.height}`}
              className="absolute inset-0 w-full h-full touch-none select-none cursor-crosshair"
              onPointerDown={(e) => {
                const svg = maskOverlayRef.current;
                if (!svg || !onPreviewMaskDrag) return;
                const rect = svg.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const W = project.settings.width;
                const H = project.settings.height;
                const px = ((e.clientX - rect.left) / rect.width) * W;
                const py = ((e.clientY - rect.top) / rect.height) * H;
                const { u, v } = projectToClipNormalized(px, py, evalMaskTransform, W, H);

                // 1. Hit test individual path point handles first
                const hitThreshold = Math.max(0.025, 16 / Math.max(1, rect.width));
                let hitIdx = -1;
                let bestDist = hitThreshold;
                if (activeMask.shape !== 'none') {
                  activeMask.points.forEach((pt, idx) => {
                    const d = Math.hypot(pt.x - u, pt.y - v);
                    if (d < bestDist) {
                      bestDist = d;
                      hitIdx = idx;
                    }
                  });
                }

                svg.setPointerCapture(e.pointerId);
                if (hitIdx >= 0) {
                  maskDragRef.current = { kind: 'point', pointIndex: hitIdx, dirty: false };
                  return;
                }

                // 2. Dragging inside existing mask translates all path points
                if (
                  activeMask.shape !== 'none' &&
                  activeMask.points.length >= 3 &&
                  isPointInMaskPolygon(u, v, activeMask.points)
                ) {
                  maskDragRef.current = {
                    kind: 'move',
                    startU: u,
                    startV: v,
                    origPoints: activeMask.points.map((p) => ({ ...p })),
                    dirty: false,
                  };
                  return;
                }

                // 3. Dragging elsewhere draws a fresh rectangular or elliptical mask
                const drawShape: MaskShape =
                  activeMask.shape === 'none' ? 'rectangle' : activeMask.shape;
                maskDragRef.current = {
                  kind: 'draw',
                  shape: drawShape,
                  startU: u,
                  startV: v,
                  dirty: false,
                };
              }}
              onPointerMove={(e) => {
                const drag = maskDragRef.current;
                const svg = maskOverlayRef.current;
                if (!drag || !svg || !onPreviewMaskDrag) return;
                const rect = svg.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const W = project.settings.width;
                const H = project.settings.height;
                const px = ((e.clientX - rect.left) / rect.width) * W;
                const py = ((e.clientY - rect.top) / rect.height) * H;
                const { u, v } = projectToClipNormalized(px, py, evalMaskTransform, W, H);

                if (drag.kind === 'point') {
                  drag.dirty = true;
                  onPreviewMaskDrag(selectedClip.id, (c) => {
                    const cur = resolveClipMask(c.transform);
                    const nextPts = cur.points.map((pt, idx) =>
                      idx === drag.pointIndex
                        ? { ...pt, x: clampNormalized(u), y: clampNormalized(v) }
                        : pt
                    );
                    return {
                      ...c,
                      transform: {
                        ...c.transform,
                        maskShape: cur.shape,
                        maskFeather: cur.featherPx,
                        mask: { ...cur, points: nextPts },
                      },
                    };
                  });
                } else if (drag.kind === 'move') {
                  const du = u - drag.startU;
                  const dv = v - drag.startV;
                  if (Math.hypot(du, dv) < 0.003 && !drag.dirty) return;
                  drag.dirty = true;
                  onPreviewMaskDrag(selectedClip.id, (c) => {
                    const cur = resolveClipMask(c.transform);
                    const nextPts = drag.origPoints.map((pt) => ({
                      ...pt,
                      x: clampNormalized(pt.x + du),
                      y: clampNormalized(pt.y + dv),
                    }));
                    return {
                      ...c,
                      transform: {
                        ...c.transform,
                        maskShape: cur.shape,
                        maskFeather: cur.featherPx,
                        mask: { ...cur, points: nextPts },
                      },
                    };
                  });
                } else if (drag.kind === 'draw') {
                  if (Math.hypot(u - drag.startU, v - drag.startV) < 0.012 && !drag.dirty) {
                    return;
                  }
                  drag.dirty = true;
                  const pts = createMaskPointsFromBounds(drag.shape, drag.startU, drag.startV, u, v);
                  onPreviewMaskDrag(selectedClip.id, (c) => {
                    const cur = resolveClipMask(c.transform);
                    return {
                      ...c,
                      transform: {
                        ...c.transform,
                        maskShape: drag.shape,
                        maskFeather: cur.featherPx,
                        mask: {
                          ...cur,
                          shape: drag.shape,
                          points: pts,
                        },
                      },
                    };
                  });
                }
              }}
              onPointerUp={(e) => {
                const drag = maskDragRef.current;
                maskDragRef.current = null;
                if (maskOverlayRef.current?.hasPointerCapture(e.pointerId)) {
                  maskOverlayRef.current.releasePointerCapture(e.pointerId);
                }
                if (drag?.dirty) {
                  onCommitMaskDrag?.(selectedClip.id);
                }
              }}
              onPointerCancel={() => {
                const drag = maskDragRef.current;
                maskDragRef.current = null;
                if (drag?.dirty) {
                  onCommitMaskDrag?.(selectedClip.id);
                }
              }}
            >
              {(() => {
                const W = project.settings.width;
                const H = project.settings.height;
                const cx = W * 0.5 + evalMaskTransform.x * W;
                const cy = H * 0.5 + evalMaskTransform.y * H;
                const pathD =
                  activeMask.shape !== 'none' && activeMask.points.length >= 3
                    ? buildSvgMaskPath(activeMask, W, H)
                    : '';
                const strokeColor = activeMask.mode === 'hide' ? '#ef4444' : '#f59e0b';
                const strokeW = Math.max(2, W * 0.0024);
                const handleR = Math.max(6, W * 0.0065);
                return (
                  <g
                    transform={`translate(${cx} ${cy}) rotate(${evalMaskTransform.rotationDeg}) scale(${evalMaskTransform.scale}) translate(${-W * 0.5} ${-H * 0.5})`}
                  >
                    {pathD && activeMask.mode === 'reveal' && (
                      <path
                        d={`M 0 0 H ${W} V ${H} H 0 Z ${pathD}`}
                        fill="rgba(9, 9, 11, 0.36)"
                        fillRule="evenodd"
                        className="pointer-events-none"
                      />
                    )}
                    {pathD && activeMask.mode === 'hide' && (
                      <path
                        d={pathD}
                        fill="rgba(239, 68, 68, 0.18)"
                        className="pointer-events-none"
                      />
                    )}
                    {pathD && (
                      <path
                        d={pathD}
                        fill="transparent"
                        stroke={strokeColor}
                        strokeWidth={strokeW}
                        strokeDasharray={`${Math.max(6, W * 0.007)} ${Math.max(4, W * 0.005)}`}
                        className="cursor-move"
                      />
                    )}
                    {activeMask.points.map((pt, idx) => (
                      <g key={pt.id}>
                        <circle
                          cx={pt.x * W}
                          cy={pt.y * H}
                          r={handleR * 2.1}
                          fill="transparent"
                          className="cursor-grab active:cursor-grabbing"
                        />
                        <circle
                          data-testid={`mask-point-${idx}`}
                          cx={pt.x * W}
                          cy={pt.y * H}
                          r={handleR}
                          fill={strokeColor}
                          stroke="#09090b"
                          strokeWidth={Math.max(2, W * 0.0022)}
                          className="cursor-grab active:cursor-grabbing"
                        />
                      </g>
                    ))}
                  </g>
                );
              })()}
            </svg>
          )}
        </div>

        {showScopes && (
          <aside
            aria-label="Real-time video scopes"
            className="w-64 shrink-0 h-full max-h-[340px] rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-0.5">
              {(
                [
                  ['all', 'All'],
                  ['histogram', 'Hist'],
                  ['parade', 'Parade'],
                  ['vectorscope', 'Vector'],
                  ['waveform', 'Wave'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setScopeMode(mode)}
                  className={`flex-1 py-1 text-[10px] font-medium rounded ${
                    scopeMode === mode
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <canvas
              ref={scopeCanvasRef}
              width={240}
              height={scopeMode === 'all' ? 280 : 190}
              data-testid="scopes-canvas"
              className="w-full flex-1 rounded bg-zinc-950 border border-zinc-800"
            />
          </aside>
        )}
      </div>

      {/* Transport Controls */}
      <div className="h-11 px-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between gap-4 shrink-0 hc-surface hc-border">
        <div className="flex items-center gap-2 font-mono-tabular text-xs">
          <span className="text-amber-500 font-semibold" data-testid="playhead-timecode">
            {formatTimecode(playheadMs, project.settings.fps)}
          </span>
          <span className="text-zinc-400">/</span>
          <span className="text-zinc-500">
            {formatTimecode(durationMs, project.settings.fps)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Jump to start"
            onClick={() => onSeek(0)}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Step back one frame"
            onClick={() => onSeek(Math.max(0, playheadMs - frameStepMs))}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <StepBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause playback' : 'Play timeline'}
            onClick={onTogglePlay}
            className="w-8 h-8 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 flex items-center justify-center transition-colors mx-1"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            type="button"
            aria-label="Step forward one frame"
            onClick={() => onSeek(Math.min(durationMs, playheadMs + frameStepMs))}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Jump to end"
            onClick={() => onSeek(durationMs)}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="Preview playback speed"
            className="flex items-center rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 p-0.5 mr-1"
          >
            {[0.5, 1, 2].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onChangePlaybackRate(rate)}
                className={`px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold rounded transition-colors ${
                  playbackRate === rate
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {rate}x
              </button>
            ))}
            {playbackRate < 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-amber-400">
                {playbackRate}x
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="Toggle loop playback"
            onClick={onToggleLoop}
            className={`p-1.5 rounded transition-colors ${
              loopEnabled
                ? 'text-amber-500 bg-amber-500/10'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Toggle fullscreen preview"
            onClick={handleToggleFullscreen}
            className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
