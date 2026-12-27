import React from 'react';
import { Gauge, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  computeEffectiveAverageSpeed,
  deleteSpeedCurvePoint,
  evaluateSpeedAtNorm,
  insertSpeedCurvePoint,
  moveSpeedCurvePoint,
  normalizeSpeedCurvePoints,
  SPEED_CURVE_PRESETS,
  SPEED_MAX_RATE,
  SPEED_MIN_RATE,
} from '../core/keyframes';
import type { SpeedCurvePoint, TimelineClip } from '../core/types';

interface SpeedRampEditorProps {
  clip: TimelineClip;
  playheadMs: number;
  onJumpToTime: (ms: number) => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onShowNotice?: (msg: string) => void;
}

const SVG_W = 260;
const SVG_H = 128;
const PAD_L = 28;
const PAD_R = 10;
const PAD_T = 12;
const PAD_B = 18;
const INNER_W = SVG_W - PAD_L - PAD_R;
const INNER_H = SVG_H - PAD_T - PAD_B;

const LOG_MIN = Math.log2(SPEED_MIN_RATE); // -2
const LOG_MAX = Math.log2(SPEED_MAX_RATE); // +2

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function tToX(tNorm: number): number {
  return PAD_L + clamp(tNorm, 0, 1) * INNER_W;
}

function xToT(px: number): number {
  return clamp((px - PAD_L) / INNER_W, 0, 1);
}

function rateToY(rate: number): number {
  const r = clamp(rate, SPEED_MIN_RATE, SPEED_MAX_RATE);
  const norm = (Math.log2(r) - LOG_MIN) / (LOG_MAX - LOG_MIN); // 0..1
  return PAD_T + (1 - norm) * INNER_H;
}

function yToRate(py: number, fineSnap = false): number {
  const norm = clamp(1 - (py - PAD_T) / INNER_H, 0, 1);
  let rate = Math.pow(2, LOG_MIN + norm * (LOG_MAX - LOG_MIN));
  if (Math.abs(rate - 1) <= 0.06) {
    rate = 1;
  } else if (fineSnap) {
    rate = Math.round(rate * 4) / 4;
  } else {
    rate = Math.round(rate * 20) / 20;
  }
  return Number(clamp(rate, SPEED_MIN_RATE, SPEED_MAX_RATE).toFixed(2));
}

const Y_TICKS = [4, 2, 1, 0.5, 0.25];

export const SpeedRampEditor: React.FC<SpeedRampEditorProps> = ({
  clip,
  playheadMs,
  onJumpToTime,
  onUpdateClip,
  onShowNotice,
}) => {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const [selectedIdx, setSelectedIdx] = React.useState<number | null>(null);
  const [draftPoints, setDraftPoints] = React.useState<SpeedCurvePoint[] | null>(null);
  const dragRef = React.useRef<{
    index: number;
    points: SpeedCurvePoint[];
    moved: boolean;
  } | null>(null);
  const draftRef = React.useRef<SpeedCurvePoint[] | null>(null);
  draftRef.current = draftPoints;

  React.useEffect(() => {
    setSelectedIdx(null);
    setDraftPoints(null);
    dragRef.current = null;
  }, [clip.id]);

  const activePoints = React.useMemo(() => {
    if (draftPoints) return draftPoints;
    return normalizeSpeedCurvePoints(clip.speed.curvePoints ?? []);
  }, [draftPoints, clip.speed.curvePoints]);

  const hasRamp = activePoints.length >= 2;
  const effectiveSpeedConfig = React.useMemo(
    () => ({ ...clip.speed, curvePoints: activePoints }),
    [clip.speed, activePoints]
  );

  const clipDuration = Math.max(1, clip.durationMs);
  const insidePlayhead =
    playheadMs >= clip.startMs && playheadMs <= clip.startMs + clip.durationMs;
  const playheadNorm = clamp((playheadMs - clip.startMs) / clipDuration, 0, 1);
  const liveRateAtPlayhead = evaluateSpeedAtNorm(effectiveSpeedConfig, playheadNorm);
  const avgRate = computeEffectiveAverageSpeed(effectiveSpeedConfig);

  const commitPoints = React.useCallback(
    (nextPts: SpeedCurvePoint[]) => {
      onUpdateClip(clip.id, (c) => ({
        ...c,
        speed: {
          ...c.speed,
          curvePoints: nextPts,
        },
      }));
    },
    [clip.id, onUpdateClip]
  );

  const getSvgCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    const el = svgRef.current;
    if (!el) return { x: PAD_L, y: PAD_T + INNER_H * 0.5 };
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * SVG_W,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * SVG_H,
    };
  };

  React.useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const { x, y } = getSvgCoords(e.clientX, e.clientY);
      const nextT = xToT(x);
      const nextR = yToRate(y, e.shiftKey);
      const nextPts = moveSpeedCurvePoint(st.points, st.index, nextT, nextR);
      st.points = nextPts;
      st.moved = true;
      setDraftPoints(nextPts);
    };

    const onMouseUp = () => {
      const st = dragRef.current;
      if (!st) return;
      dragRef.current = null;
      const committed = draftRef.current;
      setDraftPoints(null);
      if (st.moved && committed) {
        commitPoints(committed);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [commitPoints]);

  // Sample smooth speed curve polyline & fill area relative to 1.0x baseline
  const baselineY = rateToY(1);
  const curveSamples = 56;
  const curveCoords: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= curveSamples; i++) {
    const t = i / curveSamples;
    const rate = evaluateSpeedAtNorm(effectiveSpeedConfig, t);
    curveCoords.push({ x: tToX(t), y: rateToY(rate) });
  }
  const curvePath = curveCoords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${curvePath} L${tToX(1).toFixed(1)},${baselineY.toFixed(1)} L${tToX(0).toFixed(
    1
  )},${baselineY.toFixed(1)} Z`;

  const displayPoints: SpeedCurvePoint[] = hasRamp
    ? activePoints
    : [
        { tNorm: 0, rate: clamp(clip.speed.rate, SPEED_MIN_RATE, SPEED_MAX_RATE) },
        { tNorm: 1, rate: clamp(clip.speed.rate, SPEED_MIN_RATE, SPEED_MAX_RATE) },
      ];

  const validSelIdx =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < activePoints.length
      ? selectedIdx
      : null;
  const selectedPoint = validSelIdx !== null ? activePoints[validSelIdx] : null;
  const canDeleteSelected =
    validSelIdx !== null &&
    activePoints.length > 2 &&
    validSelIdx > 0 &&
    validSelIdx < activePoints.length - 1;

  const handleInsertAt = (tNorm: number, rate: number) => {
    const { points, activeIndex } = insertSpeedCurvePoint(effectiveSpeedConfig, tNorm, rate);
    commitPoints(points);
    setSelectedIdx(activeIndex);
  };

  const isModified =
    hasRamp || Math.abs(clip.speed.rate - 1) > 0.01;

  return (
    <div
      className="space-y-2 p-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/70"
      data-testid="speed-ramp-editor"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Gauge className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="text-[11px] font-semibold truncate">Speed Ramp</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="speed-ramp-readout"
            className="text-[10px] font-mono-tabular text-amber-500 font-semibold"
          >
            {insidePlayhead
              ? `${liveRateAtPlayhead.toFixed(2)}x`
              : hasRamp
              ? `Avg ${avgRate.toFixed(2)}x`
              : `${clip.speed.rate.toFixed(2)}x`}
          </span>
          {isModified && (
            <button
              type="button"
              data-testid="speed-ramp-reset-btn"
              title="Reset speed to constant 1.00x"
              onClick={() => {
                setSelectedIdx(null);
                onUpdateClip(clip.id, (c) => ({
                  ...c,
                  speed: { ...c.speed, rate: 1, curvePoints: [] },
                }));
              }}
              className="p-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500 hover:text-amber-500"
            >
              <RotateCcw className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive SVG Curve Canvas */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        data-testid="speed-ramp-svg"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          const { x } = getSvgCoords(e.clientX, e.clientY);
          const t = xToT(x);
          onJumpToTime(Math.round(clip.startMs + t * clipDuration));
        }}
        onDoubleClick={(e) => {
          const { x, y } = getSvgCoords(e.clientX, e.clientY);
          handleInsertAt(xToT(x), yToRate(y, e.shiftKey));
        }}
        className="w-full h-32 rounded bg-zinc-100 dark:bg-zinc-900/95 border border-zinc-200/80 dark:border-zinc-800 cursor-crosshair select-none"
        aria-label="Interactive speed ramp curve editor"
      >
        <defs>
          <linearGradient id={`srFill-${clip.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.2" />
          </linearGradient>
        </defs>

        {/* Horizontal speed gridlines */}
        {Y_TICKS.map((tick) => {
          const y = rateToY(tick);
          const isOne = tick === 1;
          return (
            <g key={tick}>
              <line
                x1={PAD_L}
                y1={y}
                x2={SVG_W - PAD_R}
                y2={y}
                stroke="currentColor"
                strokeOpacity={isOne ? 0.35 : 0.12}
                strokeDasharray={isOne ? '3 2' : undefined}
              />
              <text
                x={PAD_L - 4}
                y={y + 3}
                textAnchor="end"
                fontSize="8"
                className={`fill-zinc-500 font-mono-tabular ${isOne ? 'font-bold' : ''}`}
              >
                {tick === 0.25 ? '.25' : tick === 0.5 ? '.5x' : `${tick}x`}
              </text>
            </g>
          );
        })}

        {/* Vertical time ticks */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const x = tToX(t);
          return (
            <g key={t}>
              <line
                x1={x}
                y1={PAD_T}
                x2={x}
                y2={SVG_H - PAD_B}
                stroke="currentColor"
                strokeOpacity={0.08}
              />
              <text
                x={x}
                y={SVG_H - 5}
                textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}
                fontSize="7.5"
                className="fill-zinc-400 font-mono-tabular"
              >
                {Math.round(t * 100)}%
              </text>
            </g>
          );
        })}

        {/* Shaded Area + Speed Curve */}
        <path d={areaPath} fill={`url(#srFill-${clip.id})`} />
        <path
          d={curvePath}
          fill="none"
          stroke={hasRamp ? '#f59e0b' : '#38bdf8'}
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Live Playhead Indicator */}
        {insidePlayhead && (
          <g className="pointer-events-none">
            <line
              x1={tToX(playheadNorm)}
              y1={PAD_T - 2}
              x2={tToX(playheadNorm)}
              y2={SVG_H - PAD_B}
              stroke="#fbbf24"
              strokeWidth={1.25}
              strokeDasharray="2 2"
            />
            <circle
              cx={tToX(playheadNorm)}
              cy={rateToY(liveRateAtPlayhead)}
              r={3}
              fill="#fbbf24"
              stroke="#09090b"
              strokeWidth={1}
            />
          </g>
        )}

        {/* Draggable Speed Control Points */}
        {displayPoints.map((pt, idx) => {
          const cx = tToX(pt.tNorm);
          const cy = rateToY(pt.rate);
          const isSel = hasRamp && validSelIdx === idx;
          return (
            <g
              key={`${idx}-${pt.tNorm}`}
              data-testid={`speed-ramp-pt-${idx}`}
              onMouseDown={(e) => {
                e.stopPropagation();
                if (e.button !== 0) return;
                const seeded = hasRamp
                  ? [...activePoints]
                  : [
                      { tNorm: 0, rate: clamp(clip.speed.rate, SPEED_MIN_RATE, SPEED_MAX_RATE) },
                      { tNorm: 1, rate: clamp(clip.speed.rate, SPEED_MIN_RATE, SPEED_MAX_RATE) },
                    ];
                setSelectedIdx(idx);
                setDraftPoints(seeded);
                dragRef.current = { index: idx, points: seeded, moved: false };
                onJumpToTime(Math.round(clip.startMs + pt.tNorm * clipDuration));
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (!hasRamp) return;
                const nextPts = moveSpeedCurvePoint(activePoints, idx, pt.tNorm, 1);
                commitPoints(nextPts);
                setSelectedIdx(idx);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (hasRamp && activePoints.length > 2 && idx > 0 && idx < activePoints.length - 1) {
                  commitPoints(deleteSpeedCurvePoint(activePoints, idx));
                  setSelectedIdx(null);
                  onShowNotice?.('Removed speed ramp point');
                }
              }}
              className="cursor-grab active:cursor-grabbing"
            >
              <circle cx={cx} cy={cy} r={8} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={isSel ? 5 : 4}
                fill={isSel ? '#ffffff' : hasRamp ? '#f59e0b' : '#38bdf8'}
                stroke={isSel ? '#f59e0b' : '#09090b'}
                strokeWidth={1.5}
              />
            </g>
          );
        })}
      </svg>

      {/* Toolbar: Add Point / Selected Point Controls */}
      <div className="flex items-center justify-between gap-1.5 text-[10px]">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            data-testid="speed-ramp-add-pt-btn"
            onClick={() => {
              const t = insidePlayhead ? playheadNorm : 0.5;
              const rate = evaluateSpeedAtNorm(effectiveSpeedConfig, t);
              handleInsertAt(t, rate);
            }}
            className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 flex items-center gap-1 font-medium shrink-0"
          >
            <Plus className="w-2.5 h-2.5 text-amber-500" />
            <span>{insidePlayhead ? 'Pt @ Playhead' : '+ Point'}</span>
          </button>

          {selectedPoint && validSelIdx !== null ? (
            <span className="font-mono-tabular text-zinc-500 truncate">
              #{validSelIdx + 1} · {Math.round(selectedPoint.tNorm * 100)}% ·{' '}
              <strong className="text-amber-500">{selectedPoint.rate.toFixed(2)}x</strong>
            </span>
          ) : (
            <span className="text-[9px] text-zinc-400 truncate">
              Double-click curve to add pt
            </span>
          )}
        </div>

        {selectedPoint && validSelIdx !== null && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextPts = moveSpeedCurvePoint(
                  activePoints,
                  validSelIdx,
                  selectedPoint.tNorm,
                  1
                );
                commitPoints(nextPts);
              }}
              className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 font-mono-tabular"
            >
              1x
            </button>
            <button
              type="button"
              data-testid="speed-ramp-del-pt-btn"
              disabled={!canDeleteSelected}
              onClick={() => {
                if (!canDeleteSelected) return;
                commitPoints(deleteSpeedCurvePoint(activePoints, validSelIdx));
                setSelectedIdx(null);
              }}
              title={canDeleteSelected ? 'Remove selected control point' : 'Endpoints stay pinned'}
              className="p-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-red-500 text-zinc-500 hover:text-red-500 disabled:opacity-35"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          </div>
        )}
      </div>

      {/* Compact Presets Grid */}
      <div className="grid grid-cols-3 gap-1">
        {SPEED_CURVE_PRESETS.map((preset) => {
          const isFlatActive = preset.pts.length === 0 && !hasRamp;
          const isRampMatch =
            preset.pts.length > 0 &&
            preset.pts.length === activePoints.length &&
            preset.pts.every(
              (pt, idx) =>
                Math.abs(pt.tNorm - activePoints[idx].tNorm) < 0.02 &&
                Math.abs(pt.rate - activePoints[idx].rate) < 0.05
            );
          const isActive = isFlatActive || isRampMatch;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`speed-preset-${preset.id}`}
              onClick={() => {
                setSelectedIdx(null);
                onUpdateClip(clip.id, (c) => ({
                  ...c,
                  speed: {
                    ...c.speed,
                    rate: preset.pts.length === 0 ? 1 : c.speed.rate,
                    curvePoints: preset.pts.map((p) => ({ ...p })),
                  },
                }));
              }}
              className={`px-1.5 py-1 rounded border text-[10px] font-medium truncate transition-colors ${
                isActive
                  ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-amber-500'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
