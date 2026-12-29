import React from 'react';
import { RotateCcw, TrendingUp } from 'lucide-react';
import {
  areToneCurvesNeutral,
  cloneToneCurves,
  createDefaultToneCurves,
  evaluateMonotoneCurve,
  isCurveNeutral,
  normalizeCurvePoints,
  TONE_CURVE_PRESETS,
} from '../core/colorGrade';
import type {
  TimelineClip,
  ToneCurveChannel,
  ToneCurvePoint,
} from '../core/types';
import { computeScopesFromCanvas } from '../engine/scopes';

interface ToneCurvesInspectorProps {
  selectedClip: TimelineClip;
  previewCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  previewFrameTick?: number;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}

const CHANNEL_META: Array<{
  key: ToneCurveChannel;
  label: string;
  stroke: string;
  fill: string;
  dot: string;
  activeClass: string;
}> = [
  {
    key: 'luma',
    label: 'Luma',
    stroke: '#f4f4f5',
    fill: 'rgba(244, 244, 245, 0.08)',
    dot: 'bg-zinc-200',
    activeClass: 'border-zinc-300/80 bg-zinc-200/15 text-zinc-900 dark:text-zinc-100 font-semibold',
  },
  {
    key: 'r',
    label: 'Red',
    stroke: '#fb7185',
    fill: 'rgba(251, 113, 133, 0.1)',
    dot: 'bg-rose-400',
    activeClass: 'border-rose-500/70 bg-rose-500/15 text-rose-600 dark:text-rose-300 font-semibold',
  },
  {
    key: 'g',
    label: 'Green',
    stroke: '#34d399',
    fill: 'rgba(52, 211, 153, 0.1)',
    dot: 'bg-emerald-400',
    activeClass: 'border-emerald-500/70 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold',
  },
  {
    key: 'b',
    label: 'Blue',
    stroke: '#38bdf8',
    fill: 'rgba(56, 189, 248, 0.1)',
    dot: 'bg-sky-400',
    activeClass: 'border-sky-500/70 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold',
  },
];

const SVG_W = 240;
const SVG_H = 164;
const PAD = 8;
const PLOT_W = SVG_W - PAD * 2;
const PLOT_H = SVG_H - PAD * 2;
const MAX_POINTS = 10;

function toSvgX(normX: number): number {
  return PAD + normX * PLOT_W;
}

function toSvgY(normY: number): number {
  return PAD + (1 - normY) * PLOT_H;
}

function buildCurvePath(points: ToneCurvePoint[], closeFill = false): string {
  const steps = 64;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const y = evaluateMonotoneCurve(points, x);
    const sx = toSvgX(x).toFixed(2);
    const sy = toSvgY(y).toFixed(2);
    d += i === 0 ? `M ${sx} ${sy}` : ` L ${sx} ${sy}`;
  }
  if (closeFill) {
    d += ` L ${toSvgX(1).toFixed(2)} ${toSvgY(0).toFixed(2)} L ${toSvgX(0).toFixed(2)} ${toSvgY(0).toFixed(2)} Z`;
  }
  return d;
}

function buildHistogramPath(bins: Uint32Array | null): string {
  if (!bins || bins.length < 2) return '';
  let maxVal = 1;
  for (let i = 0; i < bins.length; i++) {
    if (bins[i] > maxVal) maxVal = bins[i];
  }
  let d = `M ${toSvgX(0).toFixed(2)} ${toSvgY(0).toFixed(2)}`;
  for (let i = 0; i < bins.length; i++) {
    const x = i / (bins.length - 1);
    const h = Math.min(1, bins[i] / maxVal) * 0.85;
    d += ` L ${toSvgX(x).toFixed(2)} ${toSvgY(h).toFixed(2)}`;
  }
  d += ` L ${toSvgX(1).toFixed(2)} ${toSvgY(0).toFixed(2)} Z`;
  return d;
}

export const ToneCurvesInspector: React.FC<ToneCurvesInspectorProps> = ({
  selectedClip,
  previewCanvasRef,
  previewFrameTick = 0,
  onUpdateClip,
}) => {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const draggingIdxRef = React.useRef<number | null>(null);
  const [channel, setChannel] = React.useState<ToneCurveChannel>('luma');
  const [selectedIdx, setSelectedIdx] = React.useState<number | null>(null);
  const [histBins, setHistBins] = React.useState<Record<ToneCurveChannel, Uint32Array> | null>(null);

  const curves = React.useMemo(
    () => cloneToneCurves(selectedClip.color.curves),
    [selectedClip.color.curves]
  );
  const activePoints = normalizeCurvePoints(curves[channel]);
  const activeMeta = CHANNEL_META.find((m) => m.key === channel)!;
  const allNeutral = areToneCurvesNeutral(curves);
  const activeNeutral = isCurveNeutral(activePoints);

  // Sample subtle background histogram from live preview canvas
  React.useEffect(() => {
    const src = previewCanvasRef?.current;
    if (!src || src.width === 0 || src.height === 0) return;
    try {
      const data = computeScopesFromCanvas(src);
      if (!data) return;
      setHistBins({
        luma: data.histogramLuma,
        r: data.histogramR,
        g: data.histogramG,
        b: data.histogramB,
      });
    } catch {
      // ignore transient canvas errors
    }
  }, [previewCanvasRef, previewFrameTick, selectedClip.id]);

  // Clear stale point selection when switching clips or channels
  React.useEffect(() => {
    setSelectedIdx(null);
    draggingIdxRef.current = null;
  }, [selectedClip.id, channel]);

  const commitChannelPoints = React.useCallback(
    (targetChannel: ToneCurveChannel, nextPoints: ToneCurvePoint[]) => {
      const clean = normalizeCurvePoints(nextPoints);
      onUpdateClip(selectedClip.id, (c) => {
        const prevCurves = cloneToneCurves(c.color.curves);
        prevCurves[targetChannel] = clean;
        return {
          ...c,
          color: {
            ...c.color,
            curves: prevCurves,
          },
        };
      });
    },
    [onUpdateClip, selectedClip.id]
  );

  const getPointerNorm = (clientX: number, clientY: number): ToneCurvePoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * SVG_W;
    const sy = ((clientY - rect.top) / rect.height) * SVG_H;
    const x = Math.max(0, Math.min(1, (sx - PAD) / PLOT_W));
    const y = Math.max(0, Math.min(1, 1 - (sy - PAD) / PLOT_H));
    return { x, y };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const norm = getPointerNorm(e.clientX, e.clientY);
    if (!norm) return;

    // Hit-test existing control points first
    const hitRadius = 0.065;
    let nearestIdx = -1;
    let nearestDist = hitRadius;
    activePoints.forEach((pt, idx) => {
      const dist = Math.hypot(pt.x - norm.x, pt.y - norm.y);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestIdx = idx;
      }
    });

    if (nearestIdx >= 0) {
      draggingIdxRef.current = nearestIdx;
      setSelectedIdx(nearestIdx);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // Add a new control point on the curve if under cap
    if (activePoints.length >= MAX_POINTS) return;
    const next = [...activePoints, norm].sort((a, b) => a.x - b.x);
    const addedIdx = next.findIndex((p) => p === norm);
    draggingIdxRef.current = addedIdx >= 0 ? addedIdx : null;
    setSelectedIdx(addedIdx >= 0 ? addedIdx : null);
    commitChannelPoints(channel, next);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const idx = draggingIdxRef.current;
    if (idx === null || idx < 0 || idx >= activePoints.length) return;
    const norm = getPointerNorm(e.clientX, e.clientY);
    if (!norm) return;

    const next = activePoints.map((pt) => ({ ...pt }));
    if (idx === 0) {
      next[0] = { x: 0, y: Number(norm.y.toFixed(3)) };
    } else if (idx === next.length - 1) {
      next[idx] = { x: 1, y: Number(norm.y.toFixed(3)) };
    } else {
      const minX = next[idx - 1].x + 0.02;
      const maxX = next[idx + 1].x - 0.02;
      next[idx] = {
        x: Number(Math.max(minX, Math.min(maxX, norm.x)).toFixed(3)),
        y: Number(norm.y.toFixed(3)),
      };
    }
    commitChannelPoints(channel, next);
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingIdxRef.current !== null) {
      draggingIdxRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleDeletePoint = (idx: number) => {
    if (idx <= 0 || idx >= activePoints.length - 1) return;
    const next = activePoints.filter((_, i) => i !== idx);
    setSelectedIdx(null);
    commitChannelPoints(channel, next);
  };

  const handlePointKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const pt = activePoints[idx];
    if (!pt) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (idx > 0 && idx < activePoints.length - 1) {
        e.preventDefault();
        handleDeletePoint(idx);
      }
      return;
    }

    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowUp') dy = step;
    else if (e.key === 'ArrowDown') dy = -step;
    else if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else return;

    e.preventDefault();
    const next = activePoints.map((p) => ({ ...p }));
    if (idx === 0) {
      next[0] = { x: 0, y: Number(Math.max(0, Math.min(1, pt.y + dy)).toFixed(3)) };
    } else if (idx === next.length - 1) {
      next[idx] = { x: 1, y: Number(Math.max(0, Math.min(1, pt.y + dy)).toFixed(3)) };
    } else {
      const minX = next[idx - 1].x + 0.02;
      const maxX = next[idx + 1].x - 0.02;
      next[idx] = {
        x: Number(Math.max(minX, Math.min(maxX, pt.x + dx)).toFixed(3)),
        y: Number(Math.max(0, Math.min(1, pt.y + dy)).toFixed(3)),
      };
    }
    commitChannelPoints(channel, next);
  };

  const activePoint =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < activePoints.length
      ? activePoints[selectedIdx]
      : null;

  const activeHistPath = histBins ? buildHistogramPath(histBins[channel]) : '';

  return (
    <div
      data-testid="tone-curves-inspector"
      className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-2 hc-surface hc-border"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <TrendingUp className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="font-semibold text-xs text-zinc-800 dark:text-zinc-200 truncate">
            Tone Curves
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="curve-reset-channel-btn"
            disabled={activeNeutral}
            onClick={() => {
              setSelectedIdx(null);
              commitChannelPoints(channel, [
                { x: 0, y: 0 },
                { x: 1, y: 1 },
              ]);
            }}
            title={`Reset ${activeMeta.label} curve`}
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border flex items-center gap-0.5 transition-colors ${
              activeNeutral
                ? 'border-zinc-200/70 dark:border-zinc-800/70 text-zinc-400 opacity-50 cursor-not-allowed'
                : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-500'
            }`}
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>{activeMeta.label}</span>
          </button>
          <button
            type="button"
            data-testid="curve-reset-all-btn"
            disabled={allNeutral}
            onClick={() => {
              setSelectedIdx(null);
              onUpdateClip(selectedClip.id, (c) => ({
                ...c,
                color: {
                  ...c.color,
                  curves: createDefaultToneCurves(),
                },
              }));
            }}
            title="Reset all RGB & Luma tone curves"
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${
              allNeutral
                ? 'border-zinc-200/70 dark:border-zinc-800/70 text-zinc-400 opacity-50 cursor-not-allowed'
                : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-500'
            }`}
          >
            All
          </button>
        </div>
      </div>

      {/* Channel Switcher */}
      <div className="grid grid-cols-4 gap-1">
        {CHANNEL_META.map((m) => {
          const modified = !isCurveNeutral(curves[m.key]);
          const isActive = channel === m.key;
          return (
            <button
              key={m.key}
              type="button"
              data-testid={`curve-channel-${m.key}`}
              aria-pressed={isActive}
              onClick={() => setChannel(m.key)}
              className={`py-1 rounded text-[10px] font-medium border flex items-center justify-center gap-1 transition-colors ${
                isActive
                  ? m.activeClass
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${m.dot} ${modified ? 'opacity-100 ring-1 ring-white/40' : 'opacity-45'}`} />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Curve Graph */}
      <div className="rounded-md bg-zinc-950 border border-zinc-800 overflow-hidden p-1">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          data-testid="curve-svg"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          className="w-full h-auto block touch-none select-none cursor-crosshair"
        >
          {/* Plot Backdrop */}
          <rect
            x={PAD}
            y={PAD}
            width={PLOT_W}
            height={PLOT_H}
            fill="#09090b"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
          />

          {/* 4x4 Exposure Zone Grid */}
          {[0.25, 0.5, 0.75].map((t) => (
            <g key={t}>
              <line
                x1={toSvgX(t)}
                y1={PAD}
                x2={toSvgX(t)}
                y2={PAD + PLOT_H}
                stroke={t === 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)'}
                strokeWidth={1}
              />
              <line
                x1={PAD}
                y1={toSvgY(t)}
                x2={PAD + PLOT_W}
                y2={toSvgY(t)}
                stroke={t === 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)'}
                strokeWidth={1}
              />
            </g>
          ))}

          {/* Live Background Histogram */}
          {activeHistPath && (
            <path
              d={activeHistPath}
              fill={activeMeta.fill}
              className="pointer-events-none"
            />
          )}

          {/* Diagonal Identity Reference */}
          <line
            x1={toSvgX(0)}
            y1={toSvgY(0)}
            x2={toSvgX(1)}
            y2={toSvgY(1)}
            stroke="rgba(255,255,255,0.22)"
            strokeDasharray="3 3"
            strokeWidth={1}
            className="pointer-events-none"
          />

          {/* Ghost Curves for Other Modified Channels */}
          {CHANNEL_META.filter((m) => m.key !== channel && !isCurveNeutral(curves[m.key])).map(
            (m) => (
              <path
                key={m.key}
                d={buildCurvePath(normalizeCurvePoints(curves[m.key]))}
                fill="none"
                stroke={m.stroke}
                strokeOpacity={0.32}
                strokeWidth={1.25}
                className="pointer-events-none"
              />
            )
          )}

          {/* Active Channel Area & Curve */}
          <path
            d={buildCurvePath(activePoints, true)}
            fill={activeMeta.fill}
            className="pointer-events-none"
          />
          <path
            d={buildCurvePath(activePoints)}
            fill="none"
            stroke={activeMeta.stroke}
            strokeWidth={2}
            strokeLinecap="round"
            className="pointer-events-none"
          />

          {/* Draggable Control Points */}
          {activePoints.map((pt, idx) => {
            const isEndpoint = idx === 0 || idx === activePoints.length - 1;
            const isSel = selectedIdx === idx;
            return (
              <circle
                key={`${idx}-${pt.x.toFixed(3)}`}
                cx={toSvgX(pt.x)}
                cy={toSvgY(pt.y)}
                r={isSel ? 5.5 : 4.25}
                role="slider"
                tabIndex={0}
                aria-label={`${activeMeta.label} curve point ${idx + 1}: input ${Math.round(pt.x * 100)}%, output ${Math.round(pt.y * 100)}%`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pt.y * 100)}
                fill={isSel ? '#f59e0b' : '#09090b'}
                stroke={isSel ? '#fafafa' : activeMeta.stroke}
                strokeWidth={isSel ? 2 : 1.75}
                data-testid={`curve-point-${channel}-${idx}`}
                className={`cursor-grab active:cursor-grabbing focus:outline-none ${isEndpoint ? '' : 'hover:scale-110'}`}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  handleDeletePoint(idx);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDeletePoint(idx);
                }}
                onFocus={() => setSelectedIdx(idx)}
                onKeyDown={(e) => handlePointKeyDown(e, idx)}
              />
            );
          })}
        </svg>
      </div>

      {/* Live Point Readout / Interaction Hint */}
      <div className="flex items-center justify-between text-[10px] font-mono-tabular px-0.5 text-zinc-500">
        {activePoint ? (
          <>
            <span>
              In <strong className="text-zinc-800 dark:text-zinc-200">{Math.round(activePoint.x * 100)}%</strong>
              {' → '}
              Out <strong className="text-amber-500">{Math.round(activePoint.y * 100)}%</strong>
            </span>
            {selectedIdx !== null && selectedIdx > 0 && selectedIdx < activePoints.length - 1 ? (
              <button
                type="button"
                onClick={() => handleDeletePoint(selectedIdx)}
                className="text-[9px] font-sans text-rose-500 hover:underline"
              >
                Remove pt
              </button>
            ) : (
              <span className="text-[9px] font-sans">Endpoint</span>
            )}
          </>
        ) : (
          <span className="text-[9px] font-sans">
            Click graph to add point · Drag to sculpt · Double-click to remove
          </span>
        )}
      </div>

      {/* One-Click Tone Curve Presets */}
      <div className="grid grid-cols-6 gap-1 pt-0.5">
        {TONE_CURVE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`curve-preset-${preset.id}`}
            onClick={() => {
              setSelectedIdx(null);
              commitChannelPoints(channel, preset.points);
            }}
            title={`Apply ${preset.label} preset to ${activeMeta.label} curve`}
            className="py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 hover:border-amber-500 hover:text-amber-500 text-[9px] font-medium text-zinc-600 dark:text-zinc-400 transition-colors truncate px-0.5"
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
};
