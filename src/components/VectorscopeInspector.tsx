import React from 'react';
import { Activity, Maximize2, X, ZoomIn } from 'lucide-react';
import {
  computeScopesFromCanvas,
  drawScopeCanvas,
  type ScopeFrameData,
} from '../engine/scopes';

interface VectorscopeInspectorProps {
  previewCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  previewFrameTick?: number;
}

export const VectorscopeInspector: React.FC<VectorscopeInspectorProps> = ({
  previewCanvasRef,
  previewFrameTick = 0,
}) => {
  const inlineCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const modalCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const [showSkinLine, setShowSkinLine] = React.useState(true);
  const [zoomMode, setZoomMode] = React.useState(false);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const [stats, setStats] = React.useState<{
    avgLumaPct: number;
    peakSatPct: number;
    skinToneRatioPct: number;
  } | null>(null);
  const scopeDataRef = React.useRef<ScopeFrameData | null>(null);

  const renderTargets = React.useCallback(
    (data: ScopeFrameData) => {
      const opts = { showSkinLine, zoom: zoomMode ? 2 : 1 };
      const inline = inlineCanvasRef.current;
      if (inline) {
        if (inline.width !== 240 || inline.height !== 240) {
          inline.width = 240;
          inline.height = 240;
        }
        drawScopeCanvas(inline, data, 'vectorscope', opts);
      }
      const modal = modalCanvasRef.current;
      if (modal && isExpanded) {
        if (modal.width !== 340 || modal.height !== 340) {
          modal.width = 340;
          modal.height = 340;
        }
        drawScopeCanvas(modal, data, 'vectorscope', opts);
      }
    },
    [showSkinLine, zoomMode, isExpanded]
  );

  // Sample directly from the active live preview canvas whenever it updates
  React.useEffect(() => {
    const src = previewCanvasRef?.current;
    if (!src || src.width === 0 || src.height === 0) return;
    try {
      const data = computeScopesFromCanvas(src);
      if (!data) return;
      scopeDataRef.current = data;
      setStats({
        avgLumaPct: data.avgLumaPct,
        peakSatPct: data.peakSatPct,
        skinToneRatioPct: data.skinToneRatioPct,
      });
      renderTargets(data);
    } catch {
      // Ignore transient canvas read failures
    }
  }, [previewCanvasRef, previewFrameTick, renderTargets]);

  // Immediately redraw cached scope data when toggling Skin Tone, Zoom, or Expanded modal
  React.useEffect(() => {
    if (scopeDataRef.current) {
      renderTargets(scopeDataRef.current);
    }
  }, [showSkinLine, zoomMode, isExpanded, renderTargets]);

  return (
    <div
      className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-2"
      data-testid="vectorscope-inspector"
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="font-semibold text-xs text-zinc-800 dark:text-zinc-200 truncate">
            Rec.709 Vectorscope
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="vectorscope-skin-toggle"
            aria-pressed={showSkinLine}
            onClick={() => setShowSkinLine((v) => !v)}
            title="Toggle Skin-Tone I-Line (~123°)"
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${
              showSkinLine
                ? 'border-amber-500/70 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Skin Line
          </button>
          <button
            type="button"
            data-testid="vectorscope-zoom-toggle"
            aria-pressed={zoomMode}
            onClick={() => setZoomMode((v) => !v)}
            title="Toggle 2x center zoom"
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-medium border transition-colors flex items-center gap-0.5 ${
              zoomMode
                ? 'border-amber-500/70 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <ZoomIn className="w-2.5 h-2.5" />
            <span>{zoomMode ? '2x' : '1x'}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            title="Expand vectorscope monitor"
            aria-label="Expand vectorscope monitor"
            className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-center p-2 rounded-md bg-zinc-950 border border-zinc-800 relative">
        <canvas
          ref={inlineCanvasRef}
          width={240}
          height={240}
          data-testid="vectorscope-canvas"
          className="w-44 h-44 rounded-full block object-contain"
        />
      </div>

      {/* Real Measured Readouts */}
      <div className="grid grid-cols-3 gap-1 text-[10px] font-mono-tabular px-0.5">
        <div className="flex flex-col">
          <span className="text-[9px] text-zinc-500 font-sans">Avg Luma</span>
          <span className="text-zinc-800 dark:text-zinc-200" data-testid="vectorscope-luma">
            {stats ? `${stats.avgLumaPct}%` : '—'}
          </span>
        </div>
        <div className="flex flex-col text-center">
          <span className="text-[9px] text-zinc-500 font-sans">Peak Sat</span>
          <span className="text-zinc-800 dark:text-zinc-200" data-testid="vectorscope-sat">
            {stats ? `${stats.peakSatPct}%` : '—'}
          </span>
        </div>
        <div className="flex flex-col text-right">
          <span className="text-[9px] text-zinc-500 font-sans">Skin Axis</span>
          <span className="text-zinc-800 dark:text-zinc-200" data-testid="vectorscope-skin-pct">
            {stats && showSkinLine ? `${stats.skinToneRatioPct}%` : '—'}
          </span>
        </div>
      </div>

      {/* Expanded Modal Vectorscope View */}
      {isExpanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Rec.709 Vectorscope"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-amber-500" />
                <h3 className="font-display font-bold text-sm">Rec.709 Vectorscope</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={showSkinLine}
                  onClick={() => setShowSkinLine((v) => !v)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                    showSkinLine
                      ? 'border-amber-500/70 bg-amber-500/10 text-amber-400'
                      : 'border-zinc-700 text-zinc-400'
                  }`}
                >
                  Skin Line
                </button>
                <button
                  type="button"
                  aria-pressed={zoomMode}
                  onClick={() => setZoomMode((v) => !v)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular font-medium border ${
                    zoomMode
                      ? 'border-amber-500/70 bg-amber-500/10 text-amber-400'
                      : 'border-zinc-700 text-zinc-400'
                  }`}
                >
                  {zoomMode ? '2x' : '1x'}
                </button>
                <button
                  type="button"
                  aria-label="Close expanded vectorscope"
                  onClick={() => setIsExpanded(false)}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-center p-5 bg-black rounded-lg border border-zinc-800">
              <canvas
                ref={modalCanvasRef}
                width={340}
                height={340}
                className="w-72 h-72 rounded-full block object-contain"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono-tabular border-t border-zinc-800 pt-3">
              <div>
                <span className="text-[10px] text-zinc-500 font-sans block">Avg Luma</span>
                <span>{stats ? `${stats.avgLumaPct}%` : '—'}</span>
              </div>
              <div className="text-center">
                <span className="text-[10px] text-zinc-500 font-sans block">Peak Sat</span>
                <span>{stats ? `${stats.peakSatPct}%` : '—'}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-zinc-500 font-sans block">Skin Axis (±14°)</span>
                <span>{stats && showSkinLine ? `${stats.skinToneRatioPct}%` : '—'}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
