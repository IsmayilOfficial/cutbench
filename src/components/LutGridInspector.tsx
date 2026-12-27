import React from 'react';
import {
  Check,
  Columns2,
  Eye,
  LayoutGrid,
  Palette,
  SplitSquareVertical,
  Upload,
  X,
} from 'lucide-react';
import { applyPixelColorGrade } from '../core/colorGrade';
import { BUILTIN_LUTS, SAMPLE_IMAGES } from '../core/defaults';
import { parseCubeLut } from '../core/timeline';
import type {
  ClipColorGrade,
  CubeLutTable,
  CutbenchProject,
  TimelineClip,
} from '../core/types';

interface LutGridInspectorProps {
  project: CutbenchProject;
  selectedClip: TimelineClip;
  rawCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  previewCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  previewFrameTick?: number;
  stageCompareEnabled?: boolean;
  onToggleStageCompare?: () => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onShowNotice: (msg: string) => void;
}

const THUMB_W = 192;
const THUMB_H = 108;

interface GradedFrameThumbProps {
  sourceImageData: ImageData | null;
  lutId: string | null;
  customTable?: CubeLutTable | null;
  customTint?: [number, number, number] | null;
  intensity: number;
  className?: string;
}

const GradedFrameThumb: React.FC<GradedFrameThumbProps> = ({
  sourceImageData,
  lutId,
  customTable,
  customTint,
  intensity,
  className = 'w-full h-full object-cover block',
}) => {
  const ref = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const cvs = ref.current;
    if (!cvs || !sourceImageData) return;
    if (cvs.width !== sourceImageData.width) cvs.width = sourceImageData.width;
    if (cvs.height !== sourceImageData.height) cvs.height = sourceImageData.height;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    const copy = new ImageData(
      new Uint8ClampedArray(sourceImageData.data),
      sourceImageData.width,
      sourceImageData.height
    );
    if ((lutId || customTable || customTint) && intensity > 0.001) {
      const synthetic: ClipColorGrade = {
        exposure: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        tint: 0,
        highlights: 0,
        shadows: 0,
        lutId,
        lutIntensity: intensity,
        customLutTable: customTable ?? null,
        customLutTint: customTint ?? null,
      };
      applyPixelColorGrade(copy.data, synthetic);
    }
    ctx.putImageData(copy, 0, 0);
  }, [sourceImageData, lutId, customTable, customTint, intensity]);

  return <canvas ref={ref} width={THUMB_W} height={THUMB_H} className={className} />;
};

export const LutGridInspector: React.FC<LutGridInspectorProps> = ({
  project,
  selectedClip,
  rawCanvasRef,
  previewCanvasRef,
  previewFrameTick = 0,
  stageCompareEnabled = false,
  onToggleStageCompare,
  onUpdateClip,
  onShowNotice,
}) => {
  const [hoveredLutId, setHoveredLutId] = React.useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [compareMode, setCompareMode] = React.useState<'off' | 'side-by-side' | 'split'>('off');
  const [splitPosPct, setSplitPosPct] = React.useState(50);
  const [baseFrame, setBaseFrame] = React.useState<ImageData | null>(null);
  const cubeInputRef = React.useRef<HTMLInputElement>(null);
  const splitBoxRef = React.useRef<HTMLDivElement>(null);
  const splitDragRef = React.useRef(false);

  const activeLutId = selectedClip.color.lutId;
  const activeCustomTable = selectedClip.color.customLutTable ?? null;
  const activeCustomName = selectedClip.color.customLutName ?? null;
  const activeCustomTint = selectedClip.color.customLutTint ?? null;
  const activeIntensity = selectedClip.color.lutIntensity ?? 0.85;
  const hasAnyLut = Boolean(activeLutId || activeCustomTable || activeCustomTint);

  const activeLutMeta = BUILTIN_LUTS.find((l) => l.id === activeLutId);
  const activeLutLabel = activeCustomTable
    ? activeCustomTable.title
    : activeCustomName
    ? activeCustomName
    : activeLutMeta?.name ?? 'LUT';

  // Fallback image URL for initial load before first live canvas draw
  const clipAsset = project.mediaBin.find((m) => m.id === selectedClip.mediaId);
  const fallbackThumbUrl =
    clipAsset?.thumbnailUrl ||
    clipAsset?.sourceUrl ||
    project.mediaBin.find((m) => m.thumbnailUrl || m.sourceUrl)?.thumbnailUrl ||
    project.mediaBin.find((m) => m.thumbnailUrl || m.sourceUrl)?.sourceUrl ||
    SAMPLE_IMAGES.city;

  // Capture live ungraded frame snapshot from PreviewStage raw canvas (or fallback preview canvas / image)
  React.useEffect(() => {
    const srcCanvas = rawCanvasRef?.current ?? previewCanvasRef?.current;
    if (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0) {
      try {
        const off = document.createElement('canvas');
        off.width = THUMB_W;
        off.height = THUMB_H;
        const octx = off.getContext('2d', { willReadFrequently: true });
        if (octx) {
          octx.drawImage(srcCanvas, 0, 0, THUMB_W, THUMB_H);
          setBaseFrame(octx.getImageData(0, 0, THUMB_W, THUMB_H));
          return;
        }
      } catch {
        // fall through to image fallback
      }
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      const off = document.createElement('canvas');
      off.width = THUMB_W;
      off.height = THUMB_H;
      const octx = off.getContext('2d', { willReadFrequently: true });
      if (!octx) return;
      const scale = Math.max(THUMB_W / img.naturalWidth, THUMB_H / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      octx.drawImage(img, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);
      setBaseFrame(octx.getImageData(0, 0, THUMB_W, THUMB_H));
    };
    img.src = fallbackThumbUrl;
  }, [rawCanvasRef, previewCanvasRef, previewFrameTick, fallbackThumbUrl]);

  const updateSplitFromClientX = (clientX: number) => {
    const box = splitBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSplitPosPct(Math.round(pct));
  };

  const applyLutSelection = (lutId: string | null, label: string) => {
    onUpdateClip(selectedClip.id, (c) => ({
      ...c,
      color: {
        ...c.color,
        lutId,
        customLutName: null,
        customLutTint: null,
        customLutTable: null,
      },
    }));
    onShowNotice(lutId ? `Applied LUT: ${label}` : 'Removed LUT grade');
  };

  const handleCubeUpload = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseCubeLut(text);
      onUpdateClip(selectedClip.id, (c) => ({
        ...c,
        color: {
          ...c.color,
          lutId: null,
          customLutName: parsed.title,
          customLutTint: parsed.tint,
          customLutTable: parsed.table,
        },
      }));
      if (parsed.table) {
        const sizeLabel =
          parsed.table.originalSize && parsed.table.originalSize !== parsed.table.size
            ? `${parsed.table.originalSize}³ → ${parsed.table.size}³`
            : `${parsed.table.size}³`;
        onShowNotice(`Loaded 3D LUT: ${parsed.title} (${sizeLabel})`);
      } else {
        onShowNotice(`Loaded LUT bias: ${parsed.title}`);
      }
    } catch {
      onShowNotice('Failed to parse .cube LUT file.');
    }
  };

  const lutIntensityPct = Math.round(activeIntensity * 100);

  return (
    <div className="space-y-3" data-testid="lut-grid-inspector">
      {/* Header + Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Palette className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="font-semibold text-xs text-zinc-800 dark:text-zinc-200 truncate">
            3D LUT Grades
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleStageCompare && (
            <button
              type="button"
              data-testid="inspector-stage-compare-btn"
              aria-pressed={stageCompareEnabled}
              onClick={onToggleStageCompare}
              title="Toggle Before / After wipe on main preview stage"
              className={`px-1.5 py-0.5 rounded border text-[10px] font-medium flex items-center gap-1 transition-colors ${
                stageCompareEnabled
                  ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-amber-500'
              }`}
            >
              <SplitSquareVertical className="w-3 h-3" />
              <span>On Stage</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            data-testid="open-lut-grid-modal-btn"
            title="Expand LUT grid overlay"
            className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[10px] font-medium flex items-center gap-1 text-zinc-600 dark:text-zinc-300 transition-colors"
          >
            <LayoutGrid className="w-3 h-3 text-amber-500" />
            <span>Grid</span>
          </button>
          <input
            ref={cubeInputRef}
            type="file"
            accept=".cube"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleCubeUpload(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => cubeInputRef.current?.click()}
            title="Import external .cube 3D LUT"
            aria-label="Import .cube 3D LUT"
            className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <Upload className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Before / After Comparison Mode Toolbar */}
      {hasAnyLut && (
        <div className="p-2 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between text-[11px] gap-1">
            <span className="font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
              <Columns2 className="w-3 h-3 text-amber-500" />
              <span>Compare</span>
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
                      : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {compareMode === 'side-by-side' && (
            <div className="grid grid-cols-2 gap-1.5 pt-0.5" data-testid="compare-side-by-side-view">
              <div className="h-20 rounded overflow-hidden relative border border-zinc-300 dark:border-zinc-800 bg-black">
                <GradedFrameThumb
                  sourceImageData={baseFrame}
                  lutId={null}
                  intensity={0}
                />
                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono-tabular text-zinc-200">
                  Before
                </span>
              </div>
              <div className="h-20 rounded overflow-hidden relative border border-amber-500/60 bg-black">
                <GradedFrameThumb
                  sourceImageData={baseFrame}
                  lutId={activeLutId}
                  customTable={activeCustomTable}
                  customTint={activeCustomTint}
                  intensity={activeIntensity}
                />
                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-amber-500/95 text-[9px] font-mono-tabular text-zinc-950 font-semibold max-w-[90%] truncate">
                  {activeLutLabel}
                </span>
              </div>
            </div>
          )}

          {compareMode === 'split' && (
            <div className="space-y-1.5 pt-0.5" data-testid="compare-split-view">
              <div
                ref={splitBoxRef}
                className="h-28 rounded-md overflow-hidden relative border border-amber-500/50 bg-black select-none cursor-ew-resize touch-none"
                onPointerDown={(e) => {
                  splitDragRef.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateSplitFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (!splitDragRef.current) return;
                  updateSplitFromClientX(e.clientX);
                }}
                onPointerUp={(e) => {
                  if (splitDragRef.current) {
                    splitDragRef.current = false;
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                  }
                }}
                onPointerCancel={() => {
                  splitDragRef.current = false;
                }}
              >
                {/* After (Graded) full layer */}
                <div className="absolute inset-0">
                  <GradedFrameThumb
                    sourceImageData={baseFrame}
                    lutId={activeLutId}
                    customTable={activeCustomTable}
                    customTint={activeCustomTint}
                    intensity={activeIntensity}
                  />
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono-tabular text-amber-400">
                    After ({lutIntensityPct}%)
                  </span>
                </div>

                {/* Before (Raw) clipped cleanly with clip-path (no image squishing) */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPosPct}% 0 0)` }}
                >
                  <GradedFrameThumb
                    sourceImageData={baseFrame}
                    lutId={null}
                    intensity={0}
                  />
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono-tabular text-zinc-200">
                    Before
                  </span>
                </div>

                {/* Vertical Divider Handle */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow pointer-events-none"
                  style={{ left: `${splitPosPct}%` }}
                >
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-sm bg-amber-500 border border-zinc-950 flex items-center justify-center text-[8px] font-bold text-zinc-950 shadow">
                    ↔
                  </div>
                </div>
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

      {/* Interactive Live-Graded LUT Grid */}
      <div className="grid grid-cols-2 gap-2">
        {/* Raw / None Card */}
        <button
          type="button"
          data-testid="lut-card-none"
          onClick={() => applyLutSelection(null, 'None')}
          className={`text-left group relative rounded-md border p-1.5 cursor-pointer transition-colors flex flex-col gap-1.5 ${
            !hasAnyLut
              ? 'border-amber-500 bg-amber-500/10'
              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-zinc-700'
          }`}
        >
          <div className="h-14 rounded overflow-hidden relative bg-black">
            <GradedFrameThumb
              sourceImageData={baseFrame}
              lutId={null}
              intensity={0}
            />
            {!hasAnyLut && (
              <div className="absolute top-1 right-1 w-4 h-4 rounded bg-amber-500 text-zinc-950 flex items-center justify-center shadow">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </div>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium truncate">Raw / None</span>
            <span className="text-[9px] text-zinc-400 font-mono-tabular">0%</span>
          </div>
        </button>

        {BUILTIN_LUTS.map((lut) => {
          const isSelected = activeLutId === lut.id && !activeCustomTable && !activeCustomName;
          const isHovered = hoveredLutId === lut.id;
          // Show selected LUT scaled by active intensity; hovered LUT previews at active intensity (min 0.75 so clearly visible)
          const previewIntensity = isSelected
            ? activeIntensity
            : isHovered
            ? Math.max(0.15, activeIntensity)
            : 0.9;

          return (
            <button
              key={lut.id}
              type="button"
              data-testid={`lut-card-${lut.id}`}
              onMouseEnter={() => setHoveredLutId(lut.id)}
              onMouseLeave={() => setHoveredLutId(null)}
              onClick={() => applyLutSelection(lut.id, lut.name)}
              className={`text-left group relative rounded-md border p-1.5 cursor-pointer transition-colors flex flex-col gap-1.5 ${
                isSelected
                  ? 'border-amber-500 bg-amber-500/10'
                  : isHovered
                  ? 'border-amber-500/70 bg-zinc-50 dark:bg-zinc-900'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-zinc-700'
              }`}
            >
              <div className="h-14 rounded overflow-hidden relative bg-black">
                <GradedFrameThumb
                  sourceImageData={baseFrame}
                  lutId={lut.id}
                  intensity={previewIntensity}
                  className="w-full h-full object-cover block"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent pointer-events-none" />
                <span className="absolute bottom-1 left-1 px-1 rounded bg-black/70 text-[9px] font-mono-tabular text-zinc-200">
                  {lut.category}
                </span>
                {isSelected && (
                  <div className="absolute top-1 right-1 w-4 h-4 rounded bg-amber-500 text-zinc-950 flex items-center justify-center shadow">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </div>
                )}
                {isHovered && !isSelected && (
                  <div className="absolute top-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-medium text-amber-400 flex items-center gap-0.5">
                    <Eye className="w-2.5 h-2.5" />
                    <span>{Math.round(previewIntensity * 100)}%</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] gap-1">
                <span className="font-medium truncate" title={lut.name}>
                  {lut.name}
                </span>
                <span className="text-[9px] text-zinc-400 font-mono-tabular shrink-0">
                  {isSelected ? `${lutIntensityPct}%` : lut.category.slice(0, 4)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Loaded 3D .cube LUT Card */}
      {(activeCustomTable || activeCustomName) && (
        <div
          className="p-2 rounded-md bg-amber-500/10 border border-amber-500/40 flex items-center gap-2 text-xs"
          data-testid="custom-cube-lut-card"
        >
          <div className="w-16 h-10 rounded overflow-hidden shrink-0 border border-amber-500/40 bg-black">
            <GradedFrameThumb
              sourceImageData={baseFrame}
              lutId={null}
              customTable={activeCustomTable}
              customTint={activeCustomTint}
              intensity={activeIntensity}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-amber-600 dark:text-amber-400 truncate text-[11px]">
              {activeCustomTable?.title ?? activeCustomName}
            </p>
            <p className="text-[9px] font-mono-tabular text-zinc-500">
              {activeCustomTable
                ? activeCustomTable.originalSize &&
                  activeCustomTable.originalSize !== activeCustomTable.size
                  ? `3D LUT ${activeCustomTable.originalSize}³ → ${activeCustomTable.size}³`
                  : `3D LUT ${activeCustomTable.size}³`
                : 'Color bias fallback'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateClip(selectedClip.id, (c) => ({
                ...c,
                color: {
                  ...c.color,
                  customLutName: null,
                  customLutTint: null,
                  customLutTable: null,
                },
              }))
            }
            className="text-[11px] text-zinc-500 hover:text-red-400 px-1"
          >
            Clear
          </button>
        </div>
      )}

      {/* Intensity Slider Directly Below LUT Grid */}
      <label className="block space-y-1 pt-0.5">
        <div className="flex justify-between text-[11px] text-zinc-500">
          <span>LUT Intensity</span>
          <span className="font-mono-tabular" data-testid="lut-intensity-value">
            {lutIntensityPct}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={lutIntensityPct}
          onChange={(e) =>
            onUpdateClip(selectedClip.id, (c) => ({
              ...c,
              color: { ...c.color, lutIntensity: Number(e.target.value) / 100 },
            }))
          }
          data-testid="lut-intensity-slider"
          className="w-full accent-amber-500"
        />
      </label>

      {/* Expanded Interactive LUT Grid Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lut-grid-modal-title"
          data-testid="lut-grid-overlay-modal"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-amber-500" />
                <h2 id="lut-grid-modal-title" className="font-display font-bold text-sm">
                  LUT Grading Grid
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close LUT grid overlay"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-zinc-500">
                  Live previews graded from your current frame at{' '}
                  <span className="font-mono-tabular text-zinc-800 dark:text-zinc-200">
                    {lutIntensityPct}%
                  </span>{' '}
                  intensity.
                </p>
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] text-zinc-500">Intensity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={lutIntensityPct}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        color: { ...c.color, lutIntensity: Number(e.target.value) / 100 },
                      }))
                    }
                    className="w-32 accent-amber-500"
                  />
                  <span className="text-[11px] font-mono-tabular w-8 text-right">
                    {lutIntensityPct}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3.5">
                {/* None Card */}
                <button
                  type="button"
                  onClick={() => applyLutSelection(null, 'None')}
                  className={`text-left group relative rounded-lg border p-2.5 cursor-pointer transition-colors flex flex-col gap-2 ${
                    !hasAnyLut
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 hover:border-zinc-400 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="h-28 rounded overflow-hidden relative bg-black">
                    <GradedFrameThumb
                      sourceImageData={baseFrame}
                      lutId={null}
                      intensity={0}
                    />
                    {!hasAnyLut && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 text-[10px] font-semibold">
                        Active
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-xs">Raw / No LUT</p>
                    <p className="text-[10px] text-zinc-500">Unprocessed frame</p>
                  </div>
                </button>

                {BUILTIN_LUTS.map((lut) => {
                  const isSelected = activeLutId === lut.id && !activeCustomTable;
                  return (
                    <button
                      key={lut.id}
                      type="button"
                      onClick={() => applyLutSelection(lut.id, lut.name)}
                      className={`text-left group relative rounded-lg border p-2.5 cursor-pointer transition-colors flex flex-col gap-2 ${
                        isSelected
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 hover:border-amber-500/60'
                      }`}
                    >
                      <div className="h-28 rounded overflow-hidden relative bg-black">
                        <GradedFrameThumb
                          sourceImageData={baseFrame}
                          lutId={lut.id}
                          intensity={activeIntensity}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent pointer-events-none" />
                        <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono-tabular text-zinc-200">
                          {lut.category}
                        </span>
                        {isSelected && (
                          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 text-[10px] font-semibold flex items-center gap-0.5">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                            Applied
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="font-semibold text-xs">{lut.name}</p>
                        <p className="text-[10px] text-zinc-500 font-mono-tabular">
                          Contrast +{lut.contrastBoost}% · Sat{' '}
                          {lut.saturationBoost > 0 ? `+${lut.saturationBoost}` : lut.saturationBoost}%
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex justify-end">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold"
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
