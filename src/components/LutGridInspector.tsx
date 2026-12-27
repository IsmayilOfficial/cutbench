import React from 'react';
import { Check, Columns2, Eye, Grid, LayoutGrid, Palette, Sliders, Sparkles, SplitSquareVertical, Upload, X } from 'lucide-react';
import { BUILTIN_LUTS, SAMPLE_IMAGES } from '../core/defaults';
import { parseCubeLut } from '../core/timeline';
import type { CutbenchProject, TimelineClip } from '../core/types';

interface LutGridInspectorProps {
  project: CutbenchProject;
  selectedClip: TimelineClip;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onShowNotice: (msg: string) => void;
}

const LUT_CSS_FILTERS: Record<string, string> = {
  lut_teal_amber: 'contrast(1.15) saturate(1.1) sepia(0.25) hue-rotate(-15deg)',
  lut_filmic_matte: 'contrast(1.2) saturate(0.9) brightness(0.96) sepia(0.12)',
  lut_crisp_day: 'contrast(1.1) saturate(1.15) brightness(1.04)',
  lut_silver_mono: 'grayscale(1) contrast(1.25) brightness(1.02)',
};

const LUT_GRADIENTS: Record<string, string> = {
  lut_teal_amber: 'linear-gradient(135deg, #0e7490 0%, #1e3a8a 50%, #78350f 100%)',
  lut_filmic_matte: 'linear-gradient(135deg, #3f3f46 0%, #27272a 50%, #18181b 100%)',
  lut_crisp_day: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 50%, #fef08a 100%)',
  lut_silver_mono: 'linear-gradient(135deg, #71717a 0%, #3f3f46 50%, #27272a 100%)',
};

export const LutGridInspector: React.FC<LutGridInspectorProps> = ({
  project,
  selectedClip,
  onUpdateClip,
  onShowNotice,
}) => {
  const [hoveredLutId, setHoveredLutId] = React.useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [compareMode, setCompareMode] = React.useState<'off' | 'side-by-side' | 'split'>('off');
  const [splitPosPct, setSplitPosPct] = React.useState(50);
  const cubeInputRef = React.useRef<HTMLInputElement>(null);

  const activeLutId = selectedClip.color.lutId;
  const activeIntensity = selectedClip.color.lutIntensity ?? 0.85;

  // Find sample image for preview thumbnail
  const sampleThumb =
    project.mediaBin.find((m) => m.thumbnailUrl || m.sourceUrl)?.thumbnailUrl ||
    project.mediaBin.find((m) => m.thumbnailUrl || m.sourceUrl)?.sourceUrl ||
    SAMPLE_IMAGES.city;

  const activeLut = BUILTIN_LUTS.find((l) => l.id === activeLutId);
  const activeCssFilter = activeLutId ? (LUT_CSS_FILTERS[activeLutId] ?? 'none') : 'none';

  return (
    <div className="space-y-3" data-testid="lut-grid-inspector">
      {/* Header + Modal Toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Palette className="w-3.5 h-3.5 text-amber-500" />
          <span className="font-semibold text-xs text-zinc-800 dark:text-zinc-200">
            3D LUT Color Grades
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            data-testid="open-lut-grid-modal-btn"
            className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[10px] font-medium flex items-center gap-1 text-zinc-600 dark:text-zinc-300 transition-colors"
          >
            <LayoutGrid className="w-3 h-3 text-amber-500" />
            <span>Interactive Grid Overlay</span>
          </button>
          <input
            ref={cubeInputRef}
            type="file"
            accept=".cube"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const text = await file.text();
                const parsed = parseCubeLut(text);
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  color: {
                    ...c.color,
                    customLutName: parsed.title,
                    customLutTint: parsed.tint,
                  },
                }));
                onShowNotice(`Loaded .cube LUT: ${parsed.title}`);
              } catch {
                onShowNotice('Failed to parse .cube LUT file.');
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => cubeInputRef.current?.click()}
            title="Import external .cube 3D LUT"
            className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <Upload className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Comparison Mode Toolbar for Active LUT */}
      {activeLutId && (
        <div className="p-2 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
              <Columns2 className="w-3.5 h-3.5 text-amber-500" />
              <span>Before / After Preview</span>
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  ['off', 'Off'],
                  ['side-by-side', 'Side-by-Side'],
                  ['split', 'Split Swipe'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCompareMode(mode)}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                    compareMode === mode
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {compareMode === 'side-by-side' && (
            <div className="grid grid-cols-2 gap-2 pt-1" data-testid="compare-side-by-side-view">
              <div className="space-y-1">
                <div className="h-24 rounded overflow-hidden relative border border-zinc-200 dark:border-zinc-800 bg-black">
                  <img
                    src={sampleThumb}
                    alt="Before grading"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded bg-black/75 text-[9px] font-mono-tabular text-zinc-300">
                    Before (Raw)
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <div className="h-24 rounded overflow-hidden relative border border-amber-500/50 bg-black">
                  <img
                    src={sampleThumb}
                    alt="After grading"
                    referrerPolicy="no-referrer"
                    style={{ filter: activeCssFilter }}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded bg-amber-500/90 text-[9px] font-mono-tabular text-zinc-950 font-bold">
                    After ({activeLut?.name ?? 'LUT'})
                  </span>
                </div>
              </div>
            </div>
          )}

          {compareMode === 'split' && (
            <div className="space-y-1.5 pt-1" data-testid="compare-split-view">
              <div className="h-28 rounded-md overflow-hidden relative border border-amber-500/50 bg-black select-none">
                {/* After (Graded) Background */}
                <div className="absolute inset-0">
                  <img
                    src={sampleThumb}
                    alt="After"
                    referrerPolicy="no-referrer"
                    style={{ filter: activeCssFilter }}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-1 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono-tabular text-amber-400">
                    After
                  </span>
                </div>

                {/* Before (Raw) Foreground with Clip Path */}
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: `${splitPosPct}%` }}
                >
                  <img
                    src={sampleThumb}
                    alt="Before"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    style={{ width: '100%', maxWidth: 'none' }}
                  />
                  <span className="absolute top-1 left-2 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono-tabular text-zinc-300">
                    Before
                  </span>
                </div>

                {/* Vertical Divider Handle */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400 cursor-ew-resize shadow"
                  style={{ left: `${splitPosPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={splitPosPct}
                onChange={(e) => setSplitPosPct(Number(e.target.value))}
                aria-label="Split screen comparison position"
                className="w-full accent-amber-500 h-1"
              />
            </div>
          )}
        </div>
      )}

      {/* Interactive Grid View directly inside Inspector */}
      <div className="grid grid-cols-2 gap-2">
        {/* 'None' Card */}
        <div
          role="button"
          tabIndex={0}
          data-testid="lut-card-none"
          onClick={() =>
            onUpdateClip(selectedClip.id, (c) => ({
              ...c,
              color: { ...c.color, lutId: null },
            }))
          }
          className={`group relative rounded-md border p-1.5 cursor-pointer transition-all flex flex-col gap-1.5 ${
            !activeLutId
              ? 'border-amber-500 bg-amber-500/10 shadow-xs'
              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-zinc-700'
          }`}
        >
          <div className="h-16 rounded bg-zinc-200 dark:bg-zinc-950 flex items-center justify-center text-zinc-400 text-[10px] font-medium">
            No LUT
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium">Raw / None</span>
            {!activeLutId && <Check className="w-3 h-3 text-amber-500" />}
          </div>
        </div>

        {BUILTIN_LUTS.map((lut) => {
          const isSelected = activeLutId === lut.id;
          const isHovered = hoveredLutId === lut.id;
          const cssFilter = LUT_CSS_FILTERS[lut.id] ?? 'none';
          const swatchGradient = LUT_GRADIENTS[lut.id] ?? 'linear-gradient(#333, #111)';

          return (
            <div
              key={lut.id}
              role="button"
              tabIndex={0}
              data-testid={`lut-card-${lut.id}`}
              onMouseEnter={() => setHoveredLutId(lut.id)}
              onMouseLeave={() => setHoveredLutId(null)}
              onClick={() => {
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  color: { ...c.color, lutId: lut.id },
                }));
                onShowNotice(`Applied LUT: ${lut.name}`);
              }}
              className={`group relative rounded-md border p-1.5 cursor-pointer transition-all flex flex-col gap-1.5 ${
                isSelected
                  ? 'border-amber-500 bg-amber-500/10 shadow-xs'
                  : isHovered
                  ? 'border-amber-500/70 bg-zinc-50 dark:bg-zinc-900'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-zinc-700'
              }`}
            >
              {/* Thumbnail Preview with Live Hover Filter Effect */}
              <div
                className="h-16 rounded overflow-hidden relative bg-black shadow-inner"
                style={{ background: swatchGradient }}
              >
                <img
                  src={sampleThumb}
                  alt={lut.name}
                  referrerPolicy="no-referrer"
                  style={{
                    filter: isHovered || isSelected ? cssFilter : 'none',
                    transform: isHovered ? 'scale(1.06)' : 'scale(1)',
                  }}
                  className="w-full h-full object-cover transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
                <span className="absolute bottom-1 left-1.5 px-1.5 py-0.2 rounded bg-black/70 text-[9px] font-mono-tabular text-zinc-200">
                  {lut.category}
                </span>
                {isSelected && (
                  <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-500 text-zinc-950 flex items-center justify-center shadow">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </div>
                )}
                {isHovered && !isSelected && (
                  <div className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-medium text-amber-400 flex items-center gap-0.5">
                    <Eye className="w-2.5 h-2.5" />
                    <span>Preview</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium truncate" title={lut.name}>
                  {lut.name}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono-tabular shrink-0">
                  {Math.round(lut.contrastBoost * 10)}% c
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Intensity Slider Directly Below LUT Grid Overlay */}
      <label className="block space-y-1 pt-1">
        <div className="flex justify-between text-[11px] text-zinc-500">
          <span>LUT Intensity</span>
          <span className="font-mono-tabular">{Math.round(activeIntensity * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(activeIntensity * 100)}
          onChange={(e) =>
            onUpdateClip(selectedClip.id, (c) => ({
              ...c,
              color: { ...c.color, lutIntensity: Number(e.target.value) / 100 },
            }))
          }
          className="w-full accent-amber-500"
        />
      </label>

      {selectedClip.color.customLutName && (
        <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-xs">
          <span className="font-medium text-amber-600 dark:text-amber-400">
            Custom .cube: {selectedClip.color.customLutName}
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdateClip(selectedClip.id, (c) => ({
                ...c,
                color: { ...c.color, customLutName: null, customLutTint: null },
              }))
            }
            className="text-[11px] text-zinc-500 hover:text-red-400"
          >
            Clear
          </button>
        </div>
      )}

      {/* Full Interactive Grid Overlay Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lut-grid-modal-title"
          data-testid="lut-grid-overlay-modal"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <div className="w-full max-w-3xl rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <h2 id="lut-grid-modal-title" className="font-display font-bold text-sm">
                  Interactive LUT Grading Grid &amp; Live Preview Overlay
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close LUT grid overlay"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-500">
                  Hover over any LUT card to inspect live preview filtering. Click to apply instantly to &ldquo;{selectedClip.label}&rdquo;.
                </p>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-zinc-500 font-mono-tabular">
                    Intensity: {Math.round(activeIntensity * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(activeIntensity * 100)}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        color: { ...c.color, lutIntensity: Number(e.target.value) / 100 },
                      }))
                    }
                    className="w-32 accent-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                {/* None Card */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, lutId: null },
                    }));
                    onShowNotice('Removed LUT grade');
                  }}
                  className={`group relative rounded-lg border p-3 cursor-pointer transition-all flex flex-col gap-3 ${
                    !activeLutId
                      ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 hover:border-zinc-400 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="h-32 rounded-md bg-zinc-200 dark:bg-zinc-900 flex items-center justify-center text-zinc-400 font-medium text-xs">
                    Original Source (No LUT)
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-sm">Raw / No LUT</p>
                      <p className="text-xs text-zinc-500">Unprocessed color space</p>
                    </div>
                    {!activeLutId && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-xs font-semibold">
                        Active
                      </span>
                    )}
                  </div>
                </div>

                {BUILTIN_LUTS.map((lut) => {
                  const isSelected = activeLutId === lut.id;
                  const cssFilter = LUT_CSS_FILTERS[lut.id] ?? 'none';
                  const swatchGradient = LUT_GRADIENTS[lut.id] ?? 'linear-gradient(#333, #111)';

                  return (
                    <div
                      key={lut.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          color: { ...c.color, lutId: lut.id },
                        }));
                        onShowNotice(`Applied LUT: ${lut.name}`);
                      }}
                      className={`group relative rounded-lg border p-3 cursor-pointer transition-all flex flex-col gap-3 ${
                        isSelected
                          ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 hover:border-amber-500/60'
                      }`}
                    >
                      <div
                        className="h-32 rounded-md overflow-hidden relative shadow-md"
                        style={{ background: swatchGradient }}
                      >
                        <img
                          src={sampleThumb}
                          alt={lut.name}
                          referrerPolicy="no-referrer"
                          style={{ filter: cssFilter }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent pointer-events-none" />
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-mono-tabular text-zinc-200 border border-white/10">
                          {lut.category}
                        </span>
                        {isSelected && (
                          <div className="absolute top-2 right-2 px-2.5 py-0.5 rounded bg-amber-500 text-zinc-950 text-xs font-bold shadow flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            <span>Applied</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-semibold text-sm">{lut.name}</p>
                          <p className="text-xs text-zinc-500 font-mono-tabular">
                            Contrast +{lut.contrastBoost}% · Sat {lut.saturationBoost > 0 ? `+${lut.saturationBoost}` : lut.saturationBoost}%
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-6 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex justify-end">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold shadow"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
