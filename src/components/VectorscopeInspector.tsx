import React from 'react';
import { Activity, LayoutGrid, Maximize2, X, ZoomIn } from 'lucide-react';
import {
  computeScopesFromCanvas,
  drawScopeCanvas,
  type ScopeFrameData,
  type ScopeViewMode,
} from '../engine/scopes';

type InlineScopeTab = 'vectorscope' | 'parade' | 'waveform' | 'histogram';

interface VectorscopeInspectorProps {
  previewCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  rawCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  previewFrameTick?: number;
}

const SCOPE_LABELS: Record<InlineScopeTab | 'quad', string> = {
  vectorscope: 'Rec.709 Vectorscope',
  parade: 'RGB Parade (IRE)',
  waveform: 'Luma Waveform (IRE)',
  histogram: 'RGB Histogram',
  quad: 'Quad Scope Suite',
};

export const VectorscopeInspector: React.FC<VectorscopeInspectorProps> = ({
  previewCanvasRef,
  rawCanvasRef,
  previewFrameTick = 0,
}) => {
  const inlineCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const modalCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const [scopeTab, setScopeTab] = React.useState<InlineScopeTab>('vectorscope');
  const [sourceMode, setSourceMode] = React.useState<'after' | 'before'>('after');
  const [showSkinLine, setShowSkinLine] = React.useState(true);
  const [zoomMode, setZoomMode] = React.useState(false);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const [modalQuad, setModalQuad] = React.useState(false);
  const [stats, setStats] = React.useState<{
    avgLumaPct: number;
    peakSatPct: number;
    skinToneRatioPct: number;
    shadowCrushPct: number;
    highlightClipPct: number;
    peakRPct: number;
    peakGPct: number;
    peakBPct: number;
  } | null>(null);
  const scopeDataRef = React.useRef<ScopeFrameData | null>(null);

  const activeModalMode: ScopeViewMode = modalQuad ? 'quad' : scopeTab;

  const renderTargets = React.useCallback(
    (data: ScopeFrameData) => {
      const opts = { showSkinLine, zoom: zoomMode ? 2 : 1 };
      const inline = inlineCanvasRef.current;
      if (inline) {
        const iw = scopeTab === 'vectorscope' ? 240 : 260;
        const ih = scopeTab === 'vectorscope' ? 240 : 150;
        if (inline.width !== iw || inline.height !== ih) {
          inline.width = iw;
          inline.height = ih;
        }
        drawScopeCanvas(inline, data, scopeTab, opts);
      }
      const modal = modalCanvasRef.current;
      if (modal && isExpanded) {
        const mw = modalQuad ? 560 : scopeTab === 'vectorscope' ? 360 : 520;
        const mh = modalQuad ? 380 : scopeTab === 'vectorscope' ? 360 : 300;
        if (modal.width !== mw || modal.height !== mh) {
          modal.width = mw;
          modal.height = mh;
        }
        drawScopeCanvas(modal, data, activeModalMode, opts);
      }
    },
    [scopeTab, showSkinLine, zoomMode, isExpanded, modalQuad, activeModalMode]
  );

  // Sample directly from the selected live canvas (After graded or Before raw)
  React.useEffect(() => {
    const src =
      sourceMode === 'before' &&
      rawCanvasRef?.current &&
      rawCanvasRef.current.width > 0 &&
      rawCanvasRef.current.height > 0
        ? rawCanvasRef.current
        : previewCanvasRef?.current;
    if (!src || src.width === 0 || src.height === 0) return;
    try {
      const data = computeScopesFromCanvas(src);
      if (!data) return;
      scopeDataRef.current = data;
      setStats({
        avgLumaPct: data.avgLumaPct,
        peakSatPct: data.peakSatPct,
        skinToneRatioPct: data.skinToneRatioPct,
        shadowCrushPct: data.shadowCrushPct,
        highlightClipPct: data.highlightClipPct,
        peakRPct: data.peakRPct,
        peakGPct: data.peakGPct,
        peakBPct: data.peakBPct,
      });
      renderTargets(data);
    } catch {
      // Ignore transient canvas read failures
    }
  }, [previewCanvasRef, rawCanvasRef, previewFrameTick, sourceMode, renderTargets]);

  // Immediately redraw cached scope data when toggling options or tabs
  React.useEffect(() => {
    if (scopeDataRef.current) {
      renderTargets(scopeDataRef.current);
    }
  }, [scopeTab, showSkinLine, zoomMode, isExpanded, modalQuad, renderTargets]);

  const showVectorControls = scopeTab === 'vectorscope';

  return (
    <div
      className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-2 hc-surface hc-border"
      data-testid="vectorscope-inspector"
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="font-semibold text-xs text-zinc-800 dark:text-zinc-200 truncate">
            {SCOPE_LABELS[scopeTab]}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {rawCanvasRef && (
            <div className="inline-flex rounded border border-zinc-200 dark:border-zinc-800 overflow-hidden text-[9px]">
              <button
                type="button"
                data-testid="inspector-scope-after"
                aria-pressed={sourceMode === 'after'}
                onClick={() => setSourceMode('after')}
                className={`px-1 py-0.5 font-medium transition-colors ${
                  sourceMode === 'after'
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                A
              </button>
              <button
                type="button"
                data-testid="inspector-scope-before"
                aria-pressed={sourceMode === 'before'}
                onClick={() => setSourceMode('before')}
                title="Inspect raw ungraded signal"
                className={`px-1 py-0.5 font-medium transition-colors ${
                  sourceMode === 'before'
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                B
              </button>
            </div>
          )}
          <button
            type="button"
            data-testid="inspector-scope-quad-btn"
            onClick={() => {
              setModalQuad(true);
              setIsExpanded(true);
            }}
            title="Open 2x2 Quad Scope Suite"
            aria-label="Open 2x2 Quad Scope Suite"
            className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
          >
            <LayoutGrid className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              setModalQuad(false);
              setIsExpanded(true);
            }}
            title="Expand scope monitor"
            aria-label="Expand scope monitor"
            className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Scope Mode Switcher */}
      <div className="flex items-center gap-0.5 rounded-md bg-zinc-200/70 dark:bg-zinc-950/70 p-0.5 border border-zinc-200 dark:border-zinc-800">
        {(
          [
            ['vectorscope', 'Vector'],
            ['parade', 'Parade'],
            ['waveform', 'Wave'],
            ['histogram', 'Hist'],
          ] as const
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            data-testid={`inspector-scope-tab-${tab}`}
            aria-pressed={scopeTab === tab}
            onClick={() => setScopeTab(tab)}
            className={`flex-1 py-0.5 text-[10px] font-medium rounded transition-colors ${
              scopeTab === tab
                ? 'bg-amber-500 text-zinc-950 font-semibold shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {showVectorControls && (
        <div className="flex items-center justify-end gap-1">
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
        </div>
      )}

      <div className="flex items-center justify-center p-1.5 rounded-md bg-zinc-950 border border-zinc-800 relative">
        <canvas
          ref={inlineCanvasRef}
          width={scopeTab === 'vectorscope' ? 240 : 260}
          height={scopeTab === 'vectorscope' ? 240 : 150}
          data-testid="vectorscope-canvas"
          className={
            scopeTab === 'vectorscope'
              ? 'w-44 h-44 rounded-full block object-contain'
              : 'w-full h-36 rounded block object-contain'
          }
        />
        {rawCanvasRef && sourceMode === 'before' && (
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[9px] font-mono-tabular text-zinc-300 pointer-events-none">
            RAW
          </span>
        )}
      </div>

      {/* Real Measured Readouts */}
      {scopeTab === 'vectorscope' ? (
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
      ) : (
        <div className="space-y-1">
          <div className="grid grid-cols-3 gap-1 text-[10px] font-mono-tabular px-0.5">
            <div className="flex flex-col">
              <span className="text-[9px] text-zinc-500 font-sans">Avg Luma</span>
              <span className="text-zinc-800 dark:text-zinc-200" data-testid="vectorscope-luma">
                {stats ? `${stats.avgLumaPct}%` : '—'}
              </span>
            </div>
            <div className="flex flex-col text-center">
              <span className="text-[9px] text-zinc-500 font-sans">Shadows</span>
              <span
                className={
                  stats && stats.shadowCrushPct > 1
                    ? 'text-amber-500 font-semibold'
                    : 'text-zinc-800 dark:text-zinc-200'
                }
              >
                {stats ? `${stats.shadowCrushPct}%` : '—'}
              </span>
            </div>
            <div className="flex flex-col text-right">
              <span className="text-[9px] text-zinc-500 font-sans">Highlights</span>
              <span
                className={
                  stats && stats.highlightClipPct > 1
                    ? 'text-rose-500 font-semibold'
                    : 'text-zinc-800 dark:text-zinc-200'
                }
              >
                {stats ? `${stats.highlightClipPct}%` : '—'}
              </span>
            </div>
          </div>
          {scopeTab === 'parade' && stats && (
            <div className="flex items-center justify-between text-[9px] font-mono-tabular px-0.5 border-t border-zinc-200/70 dark:border-zinc-800/80 pt-1">
              <span className="text-rose-500 dark:text-rose-400">R {stats.peakRPct}%</span>
              <span className="text-emerald-600 dark:text-emerald-400">G {stats.peakGPct}%</span>
              <span className="text-sky-600 dark:text-sky-400">B {stats.peakBPct}%</span>
            </div>
          )}
        </div>
      )}

      {/* Expanded Modal Scope Monitor (Focused or Quad 2x2) */}
      {isExpanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Expanded ${SCOPE_LABELS[modalQuad ? 'quad' : scopeTab]}`}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 p-5 space-y-4 shadow-2xl cb-panel-fade-in">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Activity className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="font-display font-bold text-sm truncate">
                  {SCOPE_LABELS[modalQuad ? 'quad' : scopeTab]}
                </h3>
                {rawCanvasRef && sourceMode === 'before' && (
                  <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] font-mono-tabular text-zinc-300">
                    Before (Raw)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-pressed={!modalQuad}
                  onClick={() => setModalQuad(false)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                    !modalQuad
                      ? 'border-amber-500/70 bg-amber-500/10 text-amber-400'
                      : 'border-zinc-700 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Single
                </button>
                <button
                  type="button"
                  aria-pressed={modalQuad}
                  onClick={() => setModalQuad(true)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium border flex items-center gap-1 ${
                    modalQuad
                      ? 'border-amber-500/70 bg-amber-500/10 text-amber-400'
                      : 'border-zinc-700 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>Quad</span>
                </button>
                {(modalQuad || scopeTab === 'vectorscope') && (
                  <>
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
                  </>
                )}
                <button
                  type="button"
                  aria-label="Close expanded scope monitor"
                  onClick={() => setIsExpanded(false)}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-center p-4 bg-black rounded-lg border border-zinc-800">
              <canvas
                ref={modalCanvasRef}
                width={modalQuad ? 560 : scopeTab === 'vectorscope' ? 360 : 520}
                height={modalQuad ? 380 : scopeTab === 'vectorscope' ? 360 : 300}
                className={
                  modalQuad
                    ? 'w-full max-w-[560px] h-auto rounded block object-contain'
                    : scopeTab === 'vectorscope'
                      ? 'w-80 h-80 rounded-full block object-contain'
                      : 'w-full max-w-[520px] h-auto rounded block object-contain'
                }
              />
            </div>

            <div className="grid grid-cols-5 gap-2 text-xs font-mono-tabular border-t border-zinc-800 pt-3">
              <div>
                <span className="text-[10px] text-zinc-500 font-sans block">Avg Luma</span>
                <span>{stats ? `${stats.avgLumaPct}%` : '—'}</span>
              </div>
              <div className="text-center">
                <span className="text-[10px] text-zinc-500 font-sans block">Shadows</span>
                <span className={stats && stats.shadowCrushPct > 1 ? 'text-amber-400' : ''}>
                  {stats ? `${stats.shadowCrushPct}%` : '—'}
                </span>
              </div>
              <div className="text-center">
                <span className="text-[10px] text-zinc-500 font-sans block">Highlights</span>
                <span className={stats && stats.highlightClipPct > 1 ? 'text-rose-400' : ''}>
                  {stats ? `${stats.highlightClipPct}%` : '—'}
                </span>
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
