import React from 'react';
import { GripHorizontal, X, ZoomIn } from 'lucide-react';
import {
  computeScopesFromCanvas,
  drawScopeCanvas,
  type ScopeFrameData,
} from '../engine/scopes';

interface VectorscopeStageOverlayProps {
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  rawCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  boundsRef: React.RefObject<HTMLDivElement | null>;
  frameTick: number;
  onClose: () => void;
}

type OverlaySizeKey = 'sm' | 'md' | 'lg';

const SIZE_PX: Record<OverlaySizeKey, number> = {
  sm: 148,
  md: 188,
  lg: 236,
};

const NEXT_SIZE: Record<OverlaySizeKey, OverlaySizeKey> = {
  sm: 'md',
  md: 'lg',
  lg: 'sm',
};

export const VectorscopeStageOverlay: React.FC<VectorscopeStageOverlayProps> = ({
  previewCanvasRef,
  rawCanvasRef,
  boundsRef,
  frameTick,
  onClose,
}) => {
  const scopeCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const cachedDataRef = React.useRef<ScopeFrameData | null>(null);
  const dragRef = React.useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
  } | null>(null);

  const [sizeKey, setSizeKey] = React.useState<OverlaySizeKey>('md');
  const [showColorWheel, setShowColorWheel] = React.useState(true);
  const [showSkinLine, setShowSkinLine] = React.useState(true);
  const [zoom2x, setZoom2x] = React.useState(false);
  const [sourceMode, setSourceMode] = React.useState<'after' | 'before'>('after');
  const [opacityPct, setOpacityPct] = React.useState(88);
  const [pos, setPos] = React.useState<{ left: number; top: number } | null>(null);
  const [stats, setStats] = React.useState<{
    peakSatPct: number;
    avgSatPct: number;
    skinToneRatioPct: number;
    avgLumaPct: number;
    dominantHueDeg: number | null;
  } | null>(null);

  const canvasDim = SIZE_PX[sizeKey];

  const drawOverlay = React.useCallback(
    (data: ScopeFrameData) => {
      const target = scopeCanvasRef.current;
      if (!target) return;
      if (target.width !== canvasDim || target.height !== canvasDim) {
        target.width = canvasDim;
        target.height = canvasDim;
      }
      drawScopeCanvas(target, data, 'vectorscope', {
        showColorWheel,
        showSkinLine,
        zoom: zoom2x ? 2 : 1,
        transparentBg: true,
        bgAlpha: Math.max(0.28, Math.min(0.96, opacityPct / 100)),
      });
    },
    [canvasDim, showColorWheel, showSkinLine, zoom2x, opacityPct]
  );

  // Sample live preview frame (After graded or Before raw) whenever frameTick or source changes
  React.useEffect(() => {
    const src =
      sourceMode === 'before' &&
      rawCanvasRef.current &&
      rawCanvasRef.current.width > 0 &&
      rawCanvasRef.current.height > 0
        ? rawCanvasRef.current
        : previewCanvasRef.current;
    if (!src || src.width === 0 || src.height === 0) return;
    try {
      const data = computeScopesFromCanvas(src);
      if (!data) return;
      cachedDataRef.current = data;
      drawOverlay(data);
      setStats((prev) => {
        if (
          prev &&
          prev.peakSatPct === data.peakSatPct &&
          prev.avgSatPct === data.avgSatPct &&
          prev.skinToneRatioPct === data.skinToneRatioPct &&
          prev.avgLumaPct === data.avgLumaPct &&
          prev.dominantHueDeg === data.dominantHueDeg
        ) {
          return prev;
        }
        return {
          peakSatPct: data.peakSatPct,
          avgSatPct: data.avgSatPct,
          skinToneRatioPct: data.skinToneRatioPct,
          avgLumaPct: data.avgLumaPct,
          dominantHueDeg: data.dominantHueDeg,
        };
      });
    } catch {
      // Ignore transient canvas read failures
    }
  }, [previewCanvasRef, rawCanvasRef, frameTick, sourceMode, drawOverlay]);

  // Redraw immediately when toggling display options without resampling pixels
  React.useEffect(() => {
    if (cachedDataRef.current) {
      drawOverlay(cachedDataRef.current);
    }
  }, [showColorWheel, showSkinLine, zoom2x, sizeKey, opacityPct, drawOverlay]);

  const handleDragStart = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    const bounds = boundsRef.current?.getBoundingClientRect();
    const panel = panelRef.current?.getBoundingClientRect();
    if (!bounds || !panel) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft: panel.left - bounds.left,
      origTop: panel.top - bounds.top,
    };
  };

  const handleDragMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    const bounds = boundsRef.current?.getBoundingClientRect();
    const panel = panelRef.current?.getBoundingClientRect();
    if (!bounds || !panel) return;
    const maxLeft = Math.max(0, bounds.width - panel.width - 4);
    const maxTop = Math.max(0, bounds.height - panel.height - 4);
    const nextLeft = Math.max(4, Math.min(maxLeft, dragRef.current.origLeft + (e.clientX - dragRef.current.startX)));
    const nextTop = Math.max(4, Math.min(maxTop, dragRef.current.origTop + (e.clientY - dragRef.current.startY)));
    setPos({ left: nextLeft, top: nextTop });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const wheelSizeClass =
    sizeKey === 'sm' ? 'w-36 h-36' : sizeKey === 'lg' ? 'w-[236px] h-[236px]' : 'w-[188px] h-[188px]';

  return (
    <div
      ref={panelRef}
      data-testid="vectorscope-stage-overlay"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : undefined}
      className={`absolute z-30 select-none rounded-xl border border-white/15 bg-zinc-950/75 backdrop-blur-md shadow-2xl p-2 flex flex-col gap-1.5 cb-panel-fade-in ${
        pos ? '' : 'bottom-14 right-3'
      }`}
    >
      {/* Drag Header + Quick Actions */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        onDoubleClick={() => setPos(null)}
        title="Drag to reposition · Double-click to reset corner"
        className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing px-0.5"
      >
        <div className="flex items-center gap-1 min-w-0">
          <GripHorizontal className="w-3 h-3 text-zinc-400 shrink-0" />
          <span className="text-[9px] font-semibold tracking-wider uppercase text-zinc-200 truncate">
            Vectorscope
          </span>
          {sourceMode === 'before' && (
            <span className="px-1 rounded bg-white/10 text-[8px] font-mono-tabular text-zinc-300">
              RAW
            </span>
          )}
        </div>
        <div
          className="flex items-center gap-0.5 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            data-testid="vectorscope-overlay-size-btn"
            onClick={() => setSizeKey((k) => NEXT_SIZE[k])}
            title="Cycle overlay size (S / M / L)"
            className="px-1 py-0.5 rounded text-[9px] font-mono-tabular text-zinc-300 hover:bg-white/10 uppercase"
          >
            {sizeKey}
          </button>
          <button
            type="button"
            aria-label="Close vectorscope overlay"
            data-testid="vectorscope-overlay-close-btn"
            onClick={onClose}
            className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Calibrated Rec.709 Vectorscope Color Wheel Canvas */}
      <div className="flex items-center justify-center relative">
        <canvas
          ref={scopeCanvasRef}
          width={canvasDim}
          height={canvasDim}
          data-testid="vectorscope-overlay-canvas"
          className={`${wheelSizeClass} block object-contain rounded-full`}
        />
      </div>

      {/* Real-time Hue & Saturation Telemetry */}
      <div className="grid grid-cols-4 gap-1 text-[9px] font-mono-tabular border-t border-white/10 pt-1 px-0.5">
        <div className="flex flex-col">
          <span className="text-[8px] text-zinc-400 font-sans">Peak</span>
          <span className="text-zinc-100" data-testid="vectorscope-overlay-peak-sat">
            {stats ? `${stats.peakSatPct}%` : '—'}
          </span>
        </div>
        <div className="flex flex-col text-center">
          <span className="text-[8px] text-zinc-400 font-sans">Avg</span>
          <span className="text-zinc-100">
            {stats ? `${stats.avgSatPct}%` : '—'}
          </span>
        </div>
        <div className="flex flex-col text-center">
          <span className="text-[8px] text-zinc-400 font-sans">Skin</span>
          <span className="text-amber-400">
            {stats && showSkinLine ? `${stats.skinToneRatioPct}%` : '—'}
          </span>
        </div>
        <div className="flex flex-col text-right">
          <span className="text-[8px] text-zinc-400 font-sans">Hue</span>
          <span className="text-zinc-100" data-testid="vectorscope-overlay-hue">
            {stats && stats.dominantHueDeg !== null ? `${stats.dominantHueDeg}°` : '—'}
          </span>
        </div>
      </div>

      {/* Compact Controls Strip */}
      <div className="flex items-center justify-between gap-1 pt-0.5 text-[9px] font-mono-tabular">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            data-testid="vectorscope-overlay-wheel-toggle"
            aria-pressed={showColorWheel}
            onClick={() => setShowColorWheel((v) => !v)}
            title="Toggle calibrated Rec.709 color wheel ring"
            className={`px-1 py-0.5 rounded border transition-colors ${
              showColorWheel
                ? 'border-amber-500/70 bg-amber-500/15 text-amber-400'
                : 'border-white/10 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Wheel
          </button>
          <button
            type="button"
            data-testid="vectorscope-overlay-skin-toggle"
            aria-pressed={showSkinLine}
            onClick={() => setShowSkinLine((v) => !v)}
            title="Toggle skin-tone I-line (~123°)"
            className={`px-1 py-0.5 rounded border transition-colors ${
              showSkinLine
                ? 'border-amber-500/70 bg-amber-500/15 text-amber-400'
                : 'border-white/10 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Skin
          </button>
          <button
            type="button"
            data-testid="vectorscope-overlay-zoom-toggle"
            aria-pressed={zoom2x}
            onClick={() => setZoom2x((v) => !v)}
            title="Toggle 2x center zoom"
            className={`px-1 py-0.5 rounded border transition-colors flex items-center gap-0.5 ${
              zoom2x
                ? 'border-amber-500/70 bg-amber-500/15 text-amber-400'
                : 'border-white/10 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ZoomIn className="w-2.5 h-2.5" />
            <span>{zoom2x ? '2x' : '1x'}</span>
          </button>
          <button
            type="button"
            data-testid="vectorscope-overlay-source-toggle"
            onClick={() => setSourceMode((m) => (m === 'after' ? 'before' : 'after'))}
            title="Switch between Graded (B) and Original Raw (A) signal"
            className={`px-1 py-0.5 rounded border transition-colors ${
              sourceMode === 'before'
                ? 'border-sky-400/70 bg-sky-500/15 text-sky-300'
                : 'border-white/10 text-zinc-300 hover:text-white'
            }`}
          >
            {sourceMode === 'before' ? 'A' : 'B'}
          </button>
        </div>

        <input
          type="range"
          min={35}
          max={100}
          step={5}
          value={opacityPct}
          aria-label="Vectorscope overlay opacity"
          title={`Overlay opacity: ${opacityPct}%`}
          onChange={(e) => setOpacityPct(Number(e.target.value))}
          className="w-11 accent-amber-500 cursor-pointer"
        />
      </div>
    </div>
  );
};
