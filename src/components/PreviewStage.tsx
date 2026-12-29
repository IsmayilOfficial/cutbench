import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  CircleDot,
  Columns2,
  Eye,
  Maximize2,
  Minimize2,
  Move,
  Pause,
  Play,
  Repeat,
  Rows2,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from 'lucide-react';
import { VectorscopeStageOverlay } from './VectorscopeStageOverlay';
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
import {
  type ActiveSnapGuide,
  applyTransformKeyframedUpdate,
  computeClipGizmoBox,
  type GizmoHandleId,
  hitTestClipAtPoint,
  snapClipRotation,
  snapClipTranslation,
} from '../core/transformGizmo';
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
  summarizeClipGradeAndEffects,
} from '../engine/compositor';
import {
  computeScopesFromCanvas,
  drawScopeCanvas,
  type ScopeFrameData,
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
  onExitMaskEditing?: () => void;
  onSelectClip?: (clipId: string) => void;
  onPreviewMaskDrag?: (
    clipId: string,
    updater: (clip: TimelineClip) => TimelineClip
  ) => void;
  onCommitMaskDrag?: (clipId: string) => void;
  onPreviewTransformDrag?: (
    clipId: string,
    updater: (clip: TimelineClip) => TimelineClip
  ) => void;
  onCommitTransformDrag?: (clipId: string, label?: string) => void;
  onCancelTransformDrag?: () => void;
  onTogglePlay: () => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleLoop: () => void;
  onSeek: (ms: number) => void;
  onChangeSafeZone: (preset: SafeZonePreset) => void;
  onToggleProxyMode: () => void;
  stageCompareEnabled?: boolean;
  onToggleStageCompare?: () => void;
  externalPreviewCanvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  externalRawCanvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  onPreviewFrameRendered?: () => void;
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
  onExitMaskEditing,
  onSelectClip,
  onPreviewMaskDrag,
  onCommitMaskDrag,
  onPreviewTransformDrag,
  onCommitTransformDrag,
  onCancelTransformDrag,
  onTogglePlay,
  onChangePlaybackRate,
  onToggleLoop,
  onSeek,
  onChangeSafeZone,
  onToggleProxyMode,
  stageCompareEnabled = false,
  onToggleStageCompare,
  externalPreviewCanvasRef,
  externalRawCanvasRef,
  onPreviewFrameRendered,
}) => {
  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const rawOverlayCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const rawThumbCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const scopeCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const uploadedBitmapsRef = React.useRef<Map<string, string>>(new Map());
  const revisionRef = React.useRef(0);
  const lastFrameNotifyRef = React.useRef(0);
  const stageSplitDragRef = React.useRef(false);

  const stageCanvasAreaRef = React.useRef<HTMLDivElement>(null);
  const [showScopes, setShowScopes] = React.useState(false);
  const [showVectorOverlay, setShowVectorOverlay] = React.useState(false);
  const [vectorOverlayTick, setVectorOverlayTick] = React.useState(0);
  const showVectorOverlayRef = React.useRef(showVectorOverlay);
  showVectorOverlayRef.current = showVectorOverlay;
  const [scopeMode, setScopeMode] = React.useState<ScopeViewMode>('all');
  const [scopeSource, setScopeSource] = React.useState<'after' | 'before'>('after');
  const [scopeStats, setScopeStats] = React.useState<Pick<
    ScopeFrameData,
    'avgLumaPct' | 'shadowCrushPct' | 'highlightClipPct' | 'peakRPct' | 'peakGPct' | 'peakBPct'
  > | null>(null);
  const [stageSplitPct, setStageSplitPct] = React.useState(50);
  const [compareMode, setCompareMode] = React.useState<'vertical' | 'horizontal' | 'side-by-side'>('vertical');
  const [compareBypass, setCompareBypass] = React.useState<'all' | 'color'>('all');
  const [swapCompare, setSwapCompare] = React.useState(false);
  const [bypassHold, setBypassHold] = React.useState(false);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [showTransformGizmo, setShowTransformGizmo] = React.useState(true);
  const [gizmoHud, setGizmoHud] = React.useState<{
    mode: 'move' | 'scale' | 'rotate';
    text: string;
    guides: ActiveSnapGuide[];
  } | null>(null);

  // Expose live canvas refs to Inspector color tools
  React.useEffect(() => {
    if (externalPreviewCanvasRef) {
      externalPreviewCanvasRef.current = canvasRef.current;
    }
    if (!rawThumbCanvasRef.current && typeof document !== 'undefined') {
      rawThumbCanvasRef.current = document.createElement('canvas');
    }
    if (externalRawCanvasRef) {
      externalRawCanvasRef.current = rawThumbCanvasRef.current;
    }
  }, [externalPreviewCanvasRef, externalRawCanvasRef]);

  const notifyFrameRendered = React.useCallback(
    (force = false) => {
      const now = performance.now();
      if (!force && isPlaying && now - lastFrameNotifyRef.current < 100) return;
      lastFrameNotifyRef.current = now;
      if (showVectorOverlayRef.current) {
        setVectorOverlayTick((t) => t + 1);
      }
      onPreviewFrameRendered?.();
    },
    [onPreviewFrameRendered, isPlaying]
  );
  const [inlineTextEdit, setInlineTextEdit] = React.useState<{
    clipId: string;
    origContent: string;
    draft: string;
  } | null>(null);
  const inlineCancelledRef = React.useRef(false);

  const gizmoOverlayRef = React.useRef<SVGSVGElement>(null);
  const gizmoDragRef = React.useRef<
    | {
        mode: 'move';
        clipId: string;
        localMs: number;
        startPx: number;
        startPy: number;
        origCx: number;
        origCy: number;
        scaledW: number;
        scaledH: number;
        rotationDeg: number;
        dirty: boolean;
      }
    | {
        mode: 'scale';
        clipId: string;
        localMs: number;
        handle: GizmoHandleId;
        cx: number;
        cy: number;
        origScale: number;
        startDistPx: number;
        dirty: boolean;
      }
    | {
        mode: 'rotate';
        clipId: string;
        localMs: number;
        cx: number;
        cy: number;
        origRotationDeg: number;
        startPointerAngleDeg: number;
        dirty: boolean;
      }
    | null
  >(null);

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

  const updateScopesDisplay = React.useCallback(
    (
      overrideShow?: boolean,
      overrideMode?: ScopeViewMode,
      overrideSource?: 'after' | 'before'
    ) => {
      const activeShow = overrideShow ?? showScopes;
      if (!activeShow || !scopeCanvasRef.current) return;
      const activeMode = overrideMode ?? scopeMode;
      const activeSource = overrideSource ?? scopeSource;
      const src =
        activeSource === 'before' &&
        rawThumbCanvasRef.current &&
        rawThumbCanvasRef.current.width > 0 &&
        rawThumbCanvasRef.current.height > 0
          ? rawThumbCanvasRef.current
          : canvasRef.current;
      if (!src || src.width === 0 || src.height === 0) return;
      try {
        const data = computeScopesFromCanvas(src);
        if (!data) return;
        drawScopeCanvas(scopeCanvasRef.current, data, activeMode);
        setScopeStats((prev) => {
          if (
            prev &&
            prev.avgLumaPct === data.avgLumaPct &&
            prev.shadowCrushPct === data.shadowCrushPct &&
            prev.highlightClipPct === data.highlightClipPct &&
            prev.peakRPct === data.peakRPct &&
            prev.peakGPct === data.peakGPct &&
            prev.peakBPct === data.peakBPct
          ) {
            return prev;
          }
          return {
            avgLumaPct: data.avgLumaPct,
            shadowCrushPct: data.shadowCrushPct,
            highlightClipPct: data.highlightClipPct,
            peakRPct: data.peakRPct,
            peakGPct: data.peakGPct,
            peakBPct: data.peakBPct,
          };
        });
      } catch {
        // Ignore transient canvas read failures
      }
    },
    [showScopes, scopeMode, scopeSource]
  );

  const scopeConfigRef = React.useRef({ showScopes, scopeMode, scopeSource });
  scopeConfigRef.current = { showScopes, scopeMode, scopeSource };
  const updateScopesDisplayRef = React.useRef(updateScopesDisplay);
  updateScopesDisplayRef.current = updateScopesDisplay;
  const notifyFrameRenderedRef = React.useRef(notifyFrameRendered);
  notifyFrameRenderedRef.current = notifyFrameRendered;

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

  const measureClipTextWidth = React.useCallback(
    (clip: TimelineClip): number | undefined => {
      if (!clip.text) return undefined;
      const cvs = canvasRef.current;
      const ctx = cvs?.getContext('2d');
      if (!ctx) return undefined;
      const fontPx = Math.max(
        18,
        Math.round(clip.text.fontSize * (project.settings.width / 1920))
      );
      ctx.save();
      ctx.font = `${clip.text.fontWeight} ${fontPx}px "${clip.text.fontFamily}", sans-serif`;
      const rawDisplay = clip.text.uppercase
        ? clip.text.content.toUpperCase()
        : clip.text.content;
      const lines = rawDisplay.split(/\r?\n/);
      const maxMeasured = lines.reduce(
        (m, line) => Math.max(m, ctx.measureText(line).width),
        0
      );
      const width = Math.min(project.settings.width * 0.84, maxMeasured);
      ctx.restore();
      return width;
    },
    [project.settings.width]
  );

  const selectedGizmoBox = React.useMemo(() => {
    if (!selectedClip || !isSelectedClipActive) return null;
    return computeClipGizmoBox(
      selectedClip,
      maskLocalMs,
      project.settings.width,
      project.settings.height,
      measureClipTextWidth(selectedClip)
    );
  }, [
    selectedClip,
    isSelectedClipActive,
    maskLocalMs,
    project.settings.width,
    project.settings.height,
    measureClipTextWidth,
  ]);

  React.useEffect(() => {
    if (isPlaying && inlineTextEdit) {
      setInlineTextEdit(null);
    }
  }, [isPlaying, inlineTextEdit]);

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
      if (cfg.showScopes && cfg.scopeSource === 'after') {
        updateScopesDisplayRef.current(true, cfg.scopeMode, 'after');
      }
      notifyFrameRenderedRef.current(false);
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
      uploadedBitmapsRef.current.clear();
      clearDecodedFrameCache();
    };
  }, []);

  // Recompute scopes immediately when toggling Scopes panel, mode, or Before/After source
  React.useEffect(() => {
    if (!showScopes) return;
    updateScopesDisplay(true, scopeMode, scopeSource);
  }, [showScopes, scopeMode, scopeSource, updateScopesDisplay]);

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
        if (showScopes && scopeSource === 'after') {
          updateScopesDisplayRef.current(true, scopeMode, 'after');
        }
        notifyFrameRenderedRef.current(false);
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

    if (showScopes && scopeSource === 'after') {
      updateScopesDisplayRef.current(true, scopeMode, 'after');
    }
    notifyFrameRenderedRef.current(false);
  }, [project, playheadMs, safeZone, mediaCache, mediaTick, workspaceMode, showScopes, scopeMode, scopeSource, proxyScale]);

  // Keep raw ungraded snapshot updated for live LUT grid previews & main-stage Before/After wipe
  React.useEffect(() => {
    const thumb = rawThumbCanvasRef.current ?? document.createElement('canvas');
    rawThumbCanvasRef.current = thumb;
    if (externalRawCanvasRef) externalRawCanvasRef.current = thumb;

    const aspect = project.settings.width / Math.max(1, project.settings.height);
    const thumbW = aspect >= 1 ? 240 : Math.round(240 * aspect);
    const thumbH = aspect >= 1 ? Math.round(240 / aspect) : 240;
    if (thumb.width !== thumbW || thumb.height !== thumbH) {
      thumb.width = thumbW;
      thumb.height = thumbH;
    }
    const tCtx = thumb.getContext('2d');
    if (tCtx) {
      renderProjectFrame(tCtx, project, playheadMs, mediaCache, {
        safeZone: 'none',
        proxyScale: 0.5,
        bypassColorGrade: true,
        bypassEffects: true,
      });
    }

    if (stageCompareEnabled && rawOverlayCanvasRef.current) {
      const overlay = rawOverlayCanvasRef.current;
      const maxDim = project.settings.proxyMode === 'always' ? 640 : 1280;
      const rw = aspect >= 1 ? maxDim : Math.round(maxDim * aspect);
      const rh = aspect >= 1 ? Math.round(maxDim / aspect) : maxDim;
      if (overlay.width !== rw || overlay.height !== rh) {
        overlay.width = rw;
        overlay.height = rh;
      }
      const oCtx = overlay.getContext('2d');
      if (oCtx) {
        renderProjectFrame(oCtx, project, playheadMs, mediaCache, {
          safeZone: 'none',
          proxyScale,
          bypassColorGrade: true,
          bypassEffects: compareBypass === 'all',
        });
      }
    }
    if (showScopes && scopeSource === 'before') {
      updateScopesDisplayRef.current(true, scopeMode, 'before');
    }
    notifyFrameRenderedRef.current(false);
  }, [
    project,
    playheadMs,
    mediaCache,
    mediaTick,
    stageCompareEnabled,
    compareMode,
    compareBypass,
    showScopes,
    scopeMode,
    scopeSource,
    proxyScale,
    externalRawCanvasRef,
  ]);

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
            data-testid="toggle-gizmo-btn"
            aria-pressed={showTransformGizmo && !isMaskEditing}
            onClick={() => {
              if (isMaskEditing) {
                onExitMaskEditing?.();
                setShowTransformGizmo(true);
              } else {
                setShowTransformGizmo((v) => !v);
              }
            }}
            title="Toggle on-canvas Transform & Text Gizmos"
            className={`h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
              showTransformGizmo && !isMaskEditing
                ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Move className="w-3 h-3" />
            <span>Gizmo</span>
          </button>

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

          {onToggleStageCompare && (
            <button
              type="button"
              data-testid="toggle-stage-compare-btn"
              onClick={onToggleStageCompare}
              aria-pressed={stageCompareEnabled}
              title="Toggle A/B split-screen wipe: Original vs. Color, LUTs & FX (\)"
              className={`h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                stageCompareEnabled
                  ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              <span>A/B Wipe</span>
            </button>
          )}

          <button
            type="button"
            data-testid="toggle-vectorscope-overlay-btn"
            onClick={() => setShowVectorOverlay((v) => !v)}
            aria-pressed={showVectorOverlay}
            title="Toggle floating Vectorscope Color Wheel overlay on Preview Stage"
            className={`h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
              showVectorOverlay
                ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <CircleDot className="w-3 h-3" />
            <span>Vector</span>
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
      <div
        ref={stageCanvasAreaRef}
        className="flex-1 min-h-0 flex items-center justify-center p-4 gap-3 overflow-hidden relative"
      >
        <div
          className={`relative max-w-full max-h-full rounded-md overflow-hidden border border-zinc-300 dark:border-zinc-800 bg-black shadow-lg ${
            stageCompareEnabled && compareMode === 'side-by-side'
              ? 'grid grid-cols-2 gap-px bg-zinc-800'
              : 'flex items-center justify-center'
          }`}
          style={{
            aspectRatio:
              stageCompareEnabled && compareMode === 'side-by-side'
                ? `${project.settings.width * 2} / ${project.settings.height}`
                : `${project.settings.width} / ${project.settings.height}`,
            height: stageCompareEnabled && compareMode === 'side-by-side' ? 'auto' : '100%',
            width: stageCompareEnabled && compareMode === 'side-by-side' ? '100%' : 'auto',
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            className={`w-full h-full object-contain block bg-black ${
              stageCompareEnabled && compareMode === 'side-by-side'
                ? swapCompare
                  ? 'order-1'
                  : 'order-2'
                : ''
            }`}
          />

          {/* Main Stage Before / After Compare Overlay & Side-by-Side Raw Panel */}
          {stageCompareEnabled && (() => {
            const visibleTrackIds = new Set(
              project.tracks
                .filter((t) => t.kind !== 'audio' && !t.muted)
                .map((t) => t.id)
            );
            let lutCount = 0;
            let fxCount = 0;
            let hasColor = false;
            for (const c of project.clips) {
              if (!visibleTrackIds.has(c.trackId)) continue;
              if (playheadMs < c.startMs || playheadMs > c.startMs + c.durationMs) continue;
              const sum = summarizeClipGradeAndEffects(c);
              if (sum.hasLut) lutCount++;
              if (sum.hasColorAdjust) hasColor = true;
              fxCount += sum.activeEffectCount;
            }
            const bParts: string[] = [];
            if (hasColor) bParts.push('Color');
            if (lutCount > 0) bParts.push(lutCount === 1 ? 'LUT' : `${lutCount} LUTs`);
            if (compareBypass === 'all' && fxCount > 0) bParts.push(`${fxCount} FX`);
            const bBadgeText =
              bParts.length > 0
                ? `B · ${bParts.join(' + ')}`
                : compareBypass === 'all'
                  ? 'B · Graded + FX'
                  : 'B · Graded';
            const aBadgeText =
              compareBypass === 'all' ? 'A · Original' : 'A · Raw Color';

            return (
            <>
              {compareMode === 'side-by-side' ? (
                <div
                  data-testid="stage-compare-overlay"
                  className={`relative w-full h-full bg-black overflow-hidden ${
                    swapCompare ? 'order-2' : 'order-1'
                  }`}
                >
                  <canvas
                    ref={rawOverlayCanvasRef}
                    className="w-full h-full object-contain block pointer-events-none"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-mono-tabular text-zinc-200 pointer-events-none">
                    {aBadgeText}
                  </span>
                </div>
              ) : (
                <div
                  data-testid="stage-compare-overlay"
                  role="slider"
                  tabIndex={0}
                  aria-label={
                    compareMode === 'horizontal'
                      ? 'Before and after horizontal wipe position'
                      : 'Before and after vertical wipe position'
                  }
                  aria-orientation={compareMode === 'horizontal' ? 'vertical' : 'horizontal'}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(stageSplitPct)}
                  className={`absolute inset-0 select-none touch-none focus:outline-none focus:ring-2 focus:ring-amber-500/60 ${
                    bypassHold
                      ? 'cursor-default'
                      : compareMode === 'horizontal'
                        ? 'cursor-ns-resize'
                        : 'cursor-ew-resize'
                  }`}
                  onDoubleClick={() => setStageSplitPct(50)}
                  onKeyDown={(e) => {
                    const step = e.shiftKey ? 10 : 2;
                    if (compareMode === 'horizontal') {
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setStageSplitPct((v) => Math.max(0, v - step));
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setStageSplitPct((v) => Math.min(100, v + step));
                      }
                    } else {
                      if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        setStageSplitPct((v) => Math.max(0, v - step));
                      } else if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        setStageSplitPct((v) => Math.min(100, v + step));
                      }
                    }
                    if (e.key === 'Home') {
                      e.preventDefault();
                      setStageSplitPct(0);
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      setStageSplitPct(100);
                    } else if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setStageSplitPct(50);
                    }
                  }}
                  onPointerDown={(e) => {
                    if (bypassHold) return;
                    stageSplitDragRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (compareMode === 'horizontal' && rect.height > 0) {
                      setStageSplitPct(
                        Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100))
                      );
                    } else if (rect.width > 0) {
                      setStageSplitPct(
                        Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
                      );
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!stageSplitDragRef.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (compareMode === 'horizontal' && rect.height > 0) {
                      setStageSplitPct(
                        Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100))
                      );
                    } else if (rect.width > 0) {
                      setStageSplitPct(
                        Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
                      );
                    }
                  }}
                  onPointerUp={(e) => {
                    if (stageSplitDragRef.current) {
                      stageSplitDragRef.current = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  onPointerCancel={() => {
                    stageSplitDragRef.current = false;
                  }}
                >
                  <canvas
                    ref={rawOverlayCanvasRef}
                    className="w-full h-full object-contain block pointer-events-none"
                    style={{
                      clipPath: bypassHold
                        ? 'none'
                        : compareMode === 'horizontal'
                          ? swapCompare
                            ? `inset(${stageSplitPct}% 0 0 0)`
                            : `inset(0 0 ${100 - stageSplitPct}% 0)`
                          : swapCompare
                            ? `inset(0 0 0 ${stageSplitPct}%)`
                            : `inset(0 ${100 - stageSplitPct}% 0 0)`,
                    }}
                  />

                  {bypassHold ? (
                    <span className="absolute top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded bg-amber-500 text-zinc-950 text-[10px] font-mono-tabular font-bold shadow pointer-events-none">
                      {compareBypass === 'all' ? 'ORIGINAL BYPASS (NO LUT/FX)' : 'RAW COLOR BYPASS'}
                    </span>
                  ) : compareMode === 'horizontal' ? (
                    <>
                      <span
                        className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 border text-[10px] font-mono-tabular pointer-events-none ${
                          swapCompare
                            ? 'border-amber-500/40 text-amber-400'
                            : 'border-white/15 text-zinc-200'
                        }`}
                      >
                        {swapCompare ? bBadgeText : aBadgeText}
                      </span>
                      <span
                        className={`absolute bottom-12 left-2.5 px-2 py-0.5 rounded bg-black/75 border text-[10px] font-mono-tabular pointer-events-none ${
                          swapCompare
                            ? 'border-white/15 text-zinc-200'
                            : 'border-amber-500/40 text-amber-400'
                        }`}
                      >
                        {swapCompare ? aBadgeText : bBadgeText}
                      </span>
                      <div
                        className="absolute left-0 right-0 h-[3px] -translate-y-1/2 bg-black/60 pointer-events-none flex items-center"
                        style={{ top: `${stageSplitPct}%` }}
                      >
                        <div className="w-full h-px bg-amber-400 shadow" />
                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-amber-500 border-2 border-zinc-950 flex items-center justify-center text-xs font-bold text-zinc-950 shadow-lg ring-1 ring-white/40">
                          ↕
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <span
                        className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 border text-[10px] font-mono-tabular pointer-events-none ${
                          swapCompare
                            ? 'border-amber-500/40 text-amber-400'
                            : 'border-white/15 text-zinc-200'
                        }`}
                      >
                        {swapCompare ? bBadgeText : aBadgeText}
                      </span>
                      <span
                        className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 border text-[10px] font-mono-tabular pointer-events-none ${
                          swapCompare
                            ? 'border-white/15 text-zinc-200'
                            : 'border-amber-500/40 text-amber-400'
                        }`}
                      >
                        {swapCompare ? aBadgeText : bBadgeText}
                      </span>
                      <div
                        className="absolute top-0 bottom-0 w-[3px] -translate-x-1/2 bg-black/60 pointer-events-none flex justify-center"
                        style={{ left: `${stageSplitPct}%` }}
                      >
                        <div className="h-full w-px bg-amber-400 shadow" />
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-amber-500 border-2 border-zinc-950 flex items-center justify-center text-xs font-bold text-zinc-950 shadow-lg ring-1 ring-white/40">
                          ↔
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Side-by-Side Graded Badge */}
              {compareMode === 'side-by-side' && (
                <span
                  className={`absolute top-2.5 px-2 py-0.5 rounded bg-black/75 border border-amber-500/40 text-[10px] font-mono-tabular text-amber-400 pointer-events-none z-10 ${
                    swapCompare ? 'left-2.5' : 'right-2.5'
                  }`}
                >
                  {bBadgeText}
                </span>
              )}

              {/* Floating Compare Mode Control Bar */}
              <div
                data-testid="stage-compare-toolbar"
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-1.5 py-1 rounded-md bg-zinc-950/90 border border-white/15 shadow-lg backdrop-blur-sm text-[10px] font-mono-tabular cb-panel-fade-in"
              >
                <button
                  type="button"
                  data-testid="compare-mode-vertical"
                  aria-pressed={compareMode === 'vertical'}
                  onClick={() => setCompareMode('vertical')}
                  title="Vertical split wipe (drag left/right)"
                  className={`px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors ${
                    compareMode === 'vertical'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <Columns2 className="w-3 h-3" />
                  <span>V</span>
                </button>
                <button
                  type="button"
                  data-testid="compare-mode-horizontal"
                  aria-pressed={compareMode === 'horizontal'}
                  onClick={() => setCompareMode('horizontal')}
                  title="Horizontal split wipe (drag up/down)"
                  className={`px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors ${
                    compareMode === 'horizontal'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <Rows2 className="w-3 h-3" />
                  <span>H</span>
                </button>
                <button
                  type="button"
                  data-testid="compare-mode-side-by-side"
                  aria-pressed={compareMode === 'side-by-side'}
                  onClick={() => setCompareMode('side-by-side')}
                  title="Side-by-side full frame comparison"
                  className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap ${
                    compareMode === 'side-by-side'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  2-Up
                </button>

                <span className="w-px h-3.5 bg-white/15 mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  data-testid="compare-bypass-all"
                  aria-pressed={compareBypass === 'all'}
                  onClick={() => setCompareBypass('all')}
                  title="Contrast original video against Color, LUTs, and active Effects"
                  className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap ${
                    compareBypass === 'all'
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 font-semibold'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  LUT+FX
                </button>
                <button
                  type="button"
                  data-testid="compare-bypass-color"
                  aria-pressed={compareBypass === 'color'}
                  onClick={() => setCompareBypass('color')}
                  title="Contrast raw color against Color & LUTs only (keep effects)"
                  className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap ${
                    compareBypass === 'color'
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 font-semibold'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  Color
                </button>

                <span className="w-px h-3.5 bg-white/15 mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  data-testid="compare-swap-btn"
                  aria-pressed={swapCompare}
                  onClick={() => setSwapCompare((v) => !v)}
                  title="Swap A and B sides"
                  className={`px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors ${
                    swapCompare
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      : 'text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>Swap</span>
                </button>

                {compareMode !== 'side-by-side' && (
                  <>
                    <button
                      type="button"
                      data-testid="compare-hold-raw-btn"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setBypassHold(true);
                      }}
                      onPointerUp={() => setBypassHold(false)}
                      onPointerLeave={() => setBypassHold(false)}
                      onPointerCancel={() => setBypassHold(false)}
                      title="Hold to view full original feed"
                      className={`px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors whitespace-nowrap ${
                        bypassHold
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>Hold A</span>
                    </button>
                    <button
                      type="button"
                      data-testid="compare-split-reset"
                      onClick={() => setStageSplitPct(50)}
                      title="Click or double-click frame to reset split to 50%"
                      className="px-1.5 py-0.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-white/10"
                    >
                      {Math.round(stageSplitPct)}%
                    </button>
                  </>
                )}
              </div>
            </>
            );
          })()}

          {/* Interactive On-Canvas Transform & Text Gizmo Overlay */}
          {!isPlaying && !isMaskEditing && !stageCompareEnabled && showTransformGizmo && (
            <svg
              ref={gizmoOverlayRef}
              data-testid="transform-gizmo-overlay"
              viewBox={`0 0 ${project.settings.width} ${project.settings.height}`}
              className="absolute inset-0 w-full h-full touch-none select-none"
              onPointerDown={(e) => {
                if (inlineTextEdit) return;
                const svg = gizmoOverlayRef.current;
                if (!svg) return;
                const rect = svg.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;

                const W = project.settings.width;
                const H = project.settings.height;
                const px = ((e.clientX - rect.left) / rect.width) * W;
                const py = ((e.clientY - rect.top) / rect.height) * H;

                const hit = hitTestClipAtPoint(
                  project.clips,
                  project.tracks,
                  playheadMs,
                  px,
                  py,
                  W,
                  H,
                  measureClipTextWidth
                );
                const targetClip =
                  hit && selectedClip && hit.id === selectedClip.id
                    ? selectedClip
                    : hit ?? (isSelectedClipActive ? selectedClip : null);
                if (!targetClip) return;

                if (targetClip.id !== selectedClip?.id) {
                  onSelectClip?.(targetClip.id);
                }
                const localMs = Math.max(0, playheadMs - targetClip.startMs);
                const box = computeClipGizmoBox(
                  targetClip,
                  localMs,
                  W,
                  H,
                  measureClipTextWidth(targetClip)
                );

                svg.setPointerCapture(e.pointerId);
                gizmoDragRef.current = {
                  mode: 'move',
                  clipId: targetClip.id,
                  localMs,
                  startPx: px,
                  startPy: py,
                  origCx: box.cx,
                  origCy: box.cy,
                  scaledW: box.scaledW,
                  scaledH: box.scaledH,
                  rotationDeg: box.rotationDeg,
                  dirty: false,
                };
              }}
              onDoubleClick={(e) => {
                const svg = gizmoOverlayRef.current;
                if (!svg) return;
                const rect = svg.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const W = project.settings.width;
                const H = project.settings.height;
                const px = ((e.clientX - rect.left) / rect.width) * W;
                const py = ((e.clientY - rect.top) / rect.height) * H;
                const hit = hitTestClipAtPoint(
                  project.clips,
                  project.tracks,
                  playheadMs,
                  px,
                  py,
                  W,
                  H,
                  measureClipTextWidth
                );
                const textClip =
                  hit?.text
                    ? hit
                    : selectedClip?.text && isSelectedClipActive
                    ? selectedClip
                    : null;
                if (!textClip || !textClip.text) return;
                onSelectClip?.(textClip.id);
                inlineCancelledRef.current = false;
                setInlineTextEdit({
                  clipId: textClip.id,
                  origContent: textClip.text.content,
                  draft: textClip.text.content,
                });
              }}
              onPointerMove={(e) => {
                const drag = gizmoDragRef.current;
                const svg = gizmoOverlayRef.current;
                if (!drag || !svg || !onPreviewTransformDrag) return;
                const rect = svg.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;

                const W = project.settings.width;
                const H = project.settings.height;
                const px = ((e.clientX - rect.left) / rect.width) * W;
                const py = ((e.clientY - rect.top) / rect.height) * H;

                if (drag.mode === 'move') {
                  const dx = px - drag.startPx;
                  const dy = py - drag.startPy;
                  if (Math.hypot(dx, dy) < 3 && !drag.dirty) return;
                  drag.dirty = true;
                  const snapped = snapClipTranslation({
                    candidateCx: drag.origCx + dx,
                    candidateCy: drag.origCy + dy,
                    scaledW: drag.scaledW,
                    scaledH: drag.scaledH,
                    rotationDeg: drag.rotationDeg,
                    width: W,
                    height: H,
                    safeZone,
                    snapEnabled: project.settings.snapEnabled && !e.altKey,
                  });
                  onPreviewTransformDrag(drag.clipId, (c) =>
                    applyTransformKeyframedUpdate(c, drag.localMs, {
                      x: snapped.snappedXNorm,
                      y: snapped.snappedYNorm,
                    })
                  );
                  const snapText =
                    snapped.activeGuides.length > 0
                      ? ` · ${snapped.activeGuides.map((g) => g.label).join(' + ')}`
                      : '';
                  setGizmoHud({
                    mode: 'move',
                    text: `X ${Math.round(snapped.snappedXNorm * 100)}% · Y ${Math.round(
                      snapped.snappedYNorm * 100
                    )}%${snapText}`,
                    guides: snapped.activeGuides,
                  });
                } else if (drag.mode === 'scale') {
                  const currDist = Math.max(8, Math.hypot(px - drag.cx, py - drag.cy));
                  let nextScale = Math.max(
                    0.2,
                    Math.min(3, drag.origScale * (currDist / Math.max(8, drag.startDistPx)))
                  );
                  const snapped100 =
                    project.settings.snapEnabled &&
                    !e.altKey &&
                    Math.abs(nextScale - 1) <= 0.025;
                  if (snapped100) nextScale = 1;
                  nextScale = Number(nextScale.toFixed(2));
                  drag.dirty = true;
                  onPreviewTransformDrag(drag.clipId, (c) =>
                    applyTransformKeyframedUpdate(c, drag.localMs, { scale: nextScale })
                  );
                  setGizmoHud({
                    mode: 'scale',
                    text: `${Math.round(nextScale * 100)}%${snapped100 ? ' · 100% Snap' : ''}`,
                    guides: [],
                  });
                } else if (drag.mode === 'rotate') {
                  const currAngleDeg =
                    (Math.atan2(py - drag.cy, px - drag.cx) * 180) / Math.PI;
                  const rawDeg =
                    drag.origRotationDeg + (currAngleDeg - drag.startPointerAngleDeg);
                  const snapped = snapClipRotation(
                    rawDeg,
                    e.shiftKey,
                    project.settings.snapEnabled && !e.altKey
                  );
                  drag.dirty = true;
                  onPreviewTransformDrag(drag.clipId, (c) =>
                    applyTransformKeyframedUpdate(c, drag.localMs, {
                      rotationDeg: snapped.angleDeg,
                    })
                  );
                  setGizmoHud({
                    mode: 'rotate',
                    text: `${snapped.angleDeg}°${
                      snapped.snappedLabel ? ' · Snap' : ''
                    }`,
                    guides: [],
                  });
                }
              }}
              onPointerUp={(e) => {
                const drag = gizmoDragRef.current;
                gizmoDragRef.current = null;
                setGizmoHud(null);
                if (gizmoOverlayRef.current?.hasPointerCapture(e.pointerId)) {
                  gizmoOverlayRef.current.releasePointerCapture(e.pointerId);
                }
                if (drag?.dirty) {
                  const label =
                    drag.mode === 'move'
                      ? 'Move Clip on Canvas'
                      : drag.mode === 'scale'
                      ? 'Scale Clip on Canvas'
                      : 'Rotate Clip on Canvas';
                  onCommitTransformDrag?.(drag.clipId, label);
                }
              }}
              onPointerCancel={() => {
                const drag = gizmoDragRef.current;
                gizmoDragRef.current = null;
                setGizmoHud(null);
                if (drag?.dirty) {
                  onCommitTransformDrag?.(drag.clipId, 'Transform Clip on Canvas');
                }
              }}
            >
              {/* Center, Edge & Safe-Zone Alignment Snap Guides */}
              {gizmoHud && gizmoHud.guides.length > 0 && (
                <g data-testid="transform-snap-guides" className="pointer-events-none">
                  {gizmoHud.guides.map((g, i) => {
                    const color = g.kind === 'center' ? '#38bdf8' : '#f59e0b';
                    const sw = Math.max(2, project.settings.width * 0.002);
                    const dash = `${Math.max(8, project.settings.width * 0.008)} ${Math.max(
                      5,
                      project.settings.width * 0.005
                    )}`;
                    return g.axis === 'x' ? (
                      <line
                        key={`${g.axis}_${i}`}
                        x1={g.posPx}
                        y1={0}
                        x2={g.posPx}
                        y2={project.settings.height}
                        stroke={color}
                        strokeWidth={sw}
                        strokeDasharray={dash}
                      />
                    ) : (
                      <line
                        key={`${g.axis}_${i}`}
                        x1={0}
                        y1={g.posPx}
                        x2={project.settings.width}
                        y2={g.posPx}
                        stroke={color}
                        strokeWidth={sw}
                        strokeDasharray={dash}
                      />
                    );
                  })}
                </g>
              )}

              {/* Selected Clip Bounding Box + 8 Scale Handles + Rotate Handle */}
              {selectedGizmoBox && selectedClip && !inlineTextEdit && (() => {
                const W = project.settings.width;
                const H = project.settings.height;
                const inset = !selectedGizmoBox.isText && !selectedGizmoBox.isSticker && selectedGizmoBox.scale >= 0.96 ? Math.max(8, W * 0.008) : 0;
                const bw = Math.max(24, selectedGizmoBox.scaledW - inset * 2);
                const bh = Math.max(24, selectedGizmoBox.scaledH - inset * 2);
                const hw = bw * 0.5;
                const hh = bh * 0.5;
                const topYWorld = selectedGizmoBox.cy - hh;
                const stemInside = topYWorld < Math.max(36, H * 0.055);
                const rotStemY = stemInside
                  ? -hh + Math.max(28, W * 0.026)
                  : -hh - Math.max(28, W * 0.026);
                const handleR = Math.max(6, W * 0.006);
                const strokeW = Math.max(2, W * 0.002);

                const handles: Array<{
                  id: GizmoHandleId;
                  lx: number;
                  ly: number;
                  cursor: string;
                }> = [
                  { id: 'nw', lx: -hw, ly: -hh, cursor: 'nwse-resize' },
                  { id: 'n', lx: 0, ly: -hh, cursor: 'ns-resize' },
                  { id: 'ne', lx: hw, ly: -hh, cursor: 'nesw-resize' },
                  { id: 'e', lx: hw, ly: 0, cursor: 'ew-resize' },
                  { id: 'se', lx: hw, ly: hh, cursor: 'nwse-resize' },
                  { id: 's', lx: 0, ly: hh, cursor: 'ns-resize' },
                  { id: 'sw', lx: -hw, ly: hh, cursor: 'nesw-resize' },
                  { id: 'w', lx: -hw, ly: 0, cursor: 'ew-resize' },
                ];

                const startHandleDrag = (
                  e: React.PointerEvent,
                  handleId: GizmoHandleId
                ) => {
                  e.stopPropagation();
                  const svg = gizmoOverlayRef.current;
                  if (!svg) return;
                  const rect = svg.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) return;
                  const px = ((e.clientX - rect.left) / rect.width) * W;
                  const py = ((e.clientY - rect.top) / rect.height) * H;
                  svg.setPointerCapture(e.pointerId);

                  if (handleId === 'rotate') {
                    gizmoDragRef.current = {
                      mode: 'rotate',
                      clipId: selectedClip.id,
                      localMs: maskLocalMs,
                      cx: selectedGizmoBox.cx,
                      cy: selectedGizmoBox.cy,
                      origRotationDeg: selectedGizmoBox.rotationDeg,
                      startPointerAngleDeg:
                        (Math.atan2(py - selectedGizmoBox.cy, px - selectedGizmoBox.cx) *
                          180) /
                        Math.PI,
                      dirty: false,
                    };
                  } else {
                    gizmoDragRef.current = {
                      mode: 'scale',
                      clipId: selectedClip.id,
                      localMs: maskLocalMs,
                      handle: handleId,
                      cx: selectedGizmoBox.cx,
                      cy: selectedGizmoBox.cy,
                      origScale: selectedGizmoBox.scale,
                      startDistPx: Math.max(
                        12,
                        Math.hypot(px - selectedGizmoBox.cx, py - selectedGizmoBox.cy)
                      ),
                      dirty: false,
                    };
                  }
                };

                return (
                  <g
                    transform={`translate(${selectedGizmoBox.cx} ${selectedGizmoBox.cy}) rotate(${selectedGizmoBox.rotationDeg})`}
                  >
                    <rect
                      data-testid="gizmo-bounding-box"
                      x={-hw}
                      y={-hh}
                      width={bw}
                      height={bh}
                      fill="transparent"
                      stroke="#f59e0b"
                      strokeWidth={strokeW}
                      className="cursor-move"
                    />
                    <line
                      x1={0}
                      y1={-hh}
                      x2={0}
                      y2={rotStemY}
                      stroke="#f59e0b"
                      strokeWidth={strokeW}
                      className="pointer-events-none"
                    />
                    {handles.map((h) => (
                      <g
                        key={h.id}
                        onPointerDown={(e) => startHandleDrag(e, h.id)}
                        style={{ cursor: h.cursor }}
                      >
                        <rect
                          x={h.lx - handleR * 2}
                          y={h.ly - handleR * 2}
                          width={handleR * 4}
                          height={handleR * 4}
                          fill="transparent"
                        />
                        <rect
                          data-testid={`gizmo-handle-${h.id}`}
                          x={h.lx - handleR}
                          y={h.ly - handleR}
                          width={handleR * 2}
                          height={handleR * 2}
                          rx={Math.max(2, handleR * 0.25)}
                          fill="#f59e0b"
                          stroke="#09090b"
                          strokeWidth={strokeW}
                        />
                      </g>
                    ))}
                    <g
                      onPointerDown={(e) => startHandleDrag(e, 'rotate')}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <circle cx={0} cy={rotStemY} r={handleR * 2.3} fill="transparent" />
                      <circle
                        data-testid="gizmo-handle-rotate"
                        cx={0}
                        cy={rotStemY}
                        r={handleR * 1.15}
                        fill="#fafafa"
                        stroke="#f59e0b"
                        strokeWidth={strokeW * 1.2}
                      />
                    </g>
                  </g>
                );
              })()}
            </svg>
          )}

          {/* Live Angle / Scale / Position HUD during Gizmo Drag */}
          {gizmoHud && (
            <div
              data-testid="gizmo-live-readout"
              className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded bg-zinc-950/90 border border-amber-500/60 text-[11px] font-mono-tabular text-amber-400 shadow-md whitespace-nowrap"
            >
              {gizmoHud.text}
            </div>
          )}

          {/* Inline On-Canvas Text Editor on Double-Click */}
          {inlineTextEdit && selectedGizmoBox && (
            <div
              className="absolute z-20"
              style={{
                left: `${(selectedGizmoBox.cx / project.settings.width) * 100}%`,
                top: `${(selectedGizmoBox.cy / project.settings.height) * 100}%`,
                width: `${Math.min(
                  88,
                  Math.max(24, (selectedGizmoBox.scaledW / project.settings.width) * 100 + 6)
                )}%`,
                transform: `translate(-50%, -50%) rotate(${selectedGizmoBox.rotationDeg}deg)`,
                minWidth: '200px',
                maxWidth: '90%',
              }}
            >
              <input
                type="text"
                autoFocus
                data-testid="inline-text-editor"
                aria-label="Edit text clip inline"
                value={inlineTextEdit.draft}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setInlineTextEdit((prev) =>
                    prev ? { ...prev, draft: nextVal } : null
                  );
                  onPreviewTransformDrag?.(inlineTextEdit.clipId, (c) =>
                    c.text
                      ? {
                          ...c,
                          label: nextVal.trim().slice(0, 24) || 'Text',
                          text: { ...c.text, content: nextVal },
                        }
                      : c
                  );
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    inlineCancelledRef.current = true;
                    if (inlineTextEdit.draft !== inlineTextEdit.origContent) {
                      onCommitTransformDrag?.(inlineTextEdit.clipId, 'Edit Text Content');
                    } else {
                      onCancelTransformDrag?.();
                    }
                    setInlineTextEdit(null);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    inlineCancelledRef.current = true;
                    onCancelTransformDrag?.();
                    setInlineTextEdit(null);
                  }
                }}
                onBlur={() => {
                  if (inlineCancelledRef.current) {
                    inlineCancelledRef.current = false;
                    return;
                  }
                  if (inlineTextEdit.draft !== inlineTextEdit.origContent) {
                    onCommitTransformDrag?.(inlineTextEdit.clipId, 'Edit Text Content');
                  } else {
                    onCancelTransformDrag?.();
                  }
                  setInlineTextEdit(null);
                }}
                className="w-full px-3 py-1.5 rounded bg-zinc-950/95 border-2 border-amber-500 text-white text-center text-sm font-semibold outline-none shadow-xl"
              />
            </div>
          )}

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
            className={`${
              scopeMode === 'quad' ? 'w-96 max-h-[420px]' : 'w-64 max-h-[390px]'
            } shrink-0 h-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 flex flex-col gap-1.5 cb-panel-fade-in hc-surface hc-border`}
          >
            <div className="flex items-center justify-between gap-0.5">
              {(
                [
                  ['all', 'All'],
                  ['quad', 'Quad'],
                  ['parade', 'Parade'],
                  ['waveform', 'Wave'],
                  ['histogram', 'Hist'],
                  ['vectorscope', 'Vec'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`scope-mode-${mode}`}
                  aria-pressed={scopeMode === mode}
                  onClick={() => setScopeMode(mode)}
                  className={`flex-1 py-1 text-[10px] font-medium rounded transition-colors ${
                    scopeMode === mode
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-1 text-[9px]">
              <span className="text-zinc-500 font-medium uppercase tracking-wider px-0.5">
                Signal Source
              </span>
              <div className="inline-flex rounded border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                <button
                  type="button"
                  data-testid="scopes-source-after"
                  aria-pressed={scopeSource === 'after'}
                  onClick={() => setScopeSource('after')}
                  className={`px-1.5 py-0.5 font-medium transition-colors ${
                    scopeSource === 'after'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  After
                </button>
                <button
                  type="button"
                  data-testid="scopes-source-before"
                  aria-pressed={scopeSource === 'before'}
                  onClick={() => setScopeSource('before')}
                  className={`px-1.5 py-0.5 font-medium transition-colors ${
                    scopeSource === 'before'
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  Before
                </button>
              </div>
            </div>

            <canvas
              ref={scopeCanvasRef}
              width={scopeMode === 'quad' ? 380 : 240}
              height={scopeMode === 'quad' ? 270 : scopeMode === 'all' ? 290 : 190}
              data-testid="scopes-canvas"
              className="w-full flex-1 min-h-0 rounded bg-zinc-950 border border-zinc-800"
            />

            <div className="grid grid-cols-3 gap-1 pt-0.5 text-[10px] font-mono-tabular border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex flex-col">
                <span className="text-[9px] text-zinc-500 font-sans">Avg Luma</span>
                <span className="text-zinc-800 dark:text-zinc-200">
                  {scopeStats ? `${scopeStats.avgLumaPct}%` : '—'}
                </span>
              </div>
              <div className="flex flex-col text-center">
                <span className="text-[9px] text-zinc-500 font-sans">Crush</span>
                <span
                  className={
                    scopeStats && scopeStats.shadowCrushPct > 1
                      ? 'text-amber-500 font-semibold'
                      : 'text-zinc-800 dark:text-zinc-200'
                  }
                >
                  {scopeStats ? `${scopeStats.shadowCrushPct}%` : '—'}
                </span>
              </div>
              <div className="flex flex-col text-right">
                <span className="text-[9px] text-zinc-500 font-sans">Clip</span>
                <span
                  className={
                    scopeStats && scopeStats.highlightClipPct > 1
                      ? 'text-rose-500 font-semibold'
                      : 'text-zinc-800 dark:text-zinc-200'
                  }
                >
                  {scopeStats ? `${scopeStats.highlightClipPct}%` : '—'}
                </span>
              </div>
            </div>

            {scopeMode === 'parade' && scopeStats && (
              <div className="flex items-center justify-between text-[9px] font-mono-tabular px-0.5 text-zinc-500">
                <span className="text-rose-400">R peak {scopeStats.peakRPct}%</span>
                <span className="text-emerald-400">G peak {scopeStats.peakGPct}%</span>
                <span className="text-sky-400">B peak {scopeStats.peakBPct}%</span>
              </div>
            )}
          </aside>
        )}

        {showVectorOverlay && (
          <VectorscopeStageOverlay
            previewCanvasRef={canvasRef}
            rawCanvasRef={rawThumbCanvasRef}
            boundsRef={stageCanvasAreaRef}
            frameTick={vectorOverlayTick}
            onClose={() => setShowVectorOverlay(false)}
          />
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
