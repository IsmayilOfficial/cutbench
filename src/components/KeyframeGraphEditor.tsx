import React from 'react';
import { Diamond, Plus, Trash2, Zap } from 'lucide-react';
import { applyEasing, evaluateKeyframes } from '../core/keyframes';
import { makeId } from '../core/timeline';
import type {
  EasingType,
  Keyframe,
  KeyframeProperty,
  TimelineClip,
} from '../core/types';

interface KeyframeGraphEditorProps {
  selectedClip: TimelineClip;
  playheadMs: number;
  kfProperty: KeyframeProperty;
  onChangeProperty: (prop: KeyframeProperty) => void;
  kfEasing: EasingType;
  onChangeEasing: (easing: EasingType) => void;
  bezierCtrl: [number, number, number, number];
  onChangeBezier: (next: [number, number, number, number]) => void;
  onJumpToTime: (ms: number) => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onShowNotice?: (msg: string) => void;
}

interface PropertyMeta {
  id: KeyframeProperty;
  label: string;
  short: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  starterEndOffset: (startVal: number) => number;
}

const PROPERTY_META: PropertyMeta[] = [
  { id: 'scale', label: 'Scale', short: 'Scale', min: 0.1, max: 3, step: 0.05, unit: '×', starterEndOffset: (v) => Math.min(3, Number((v * 1.25).toFixed(2))) },
  { id: 'opacity', label: 'Opacity', short: 'Opac', min: 0, max: 1, step: 0.05, unit: '', starterEndOffset: (v) => (v > 0.5 ? 0 : 1) },
  { id: 'x', label: 'Position X', short: 'Pos X', min: -1, max: 1, step: 0.02, unit: '', starterEndOffset: (v) => Math.max(-1, Math.min(1, Number((v + 0.2).toFixed(2)))) },
  { id: 'y', label: 'Position Y', short: 'Pos Y', min: -1, max: 1, step: 0.02, unit: '', starterEndOffset: (v) => Math.max(-1, Math.min(1, Number((v - 0.15).toFixed(2)))) },
  { id: 'rotationDeg', label: 'Rotation', short: 'Rot', min: -180, max: 180, step: 1, unit: '°', starterEndOffset: (v) => Math.min(180, Math.round(v + 25)) },
  { id: 'blur', label: 'Blur FX', short: 'Blur', min: 0, max: 20, step: 0.5, unit: 'px', starterEndOffset: (v) => (v > 2 ? 0 : 8) },
];

const EASING_PRESETS: Array<{
  id: string;
  label: string;
  easing: EasingType;
  bezier?: [number, number, number, number];
}> = [
  { id: 'linear', label: 'Linear', easing: 'linear', bezier: [0, 0, 1, 1] },
  { id: 'easeIn', label: 'Ease In', easing: 'easeIn', bezier: [0.42, 0, 1, 1] },
  { id: 'easeOut', label: 'Ease Out', easing: 'easeOut', bezier: [0, 0, 0.58, 1] },
  { id: 'easeInOut', label: 'In-Out', easing: 'easeInOut', bezier: [0.42, 0, 0.58, 1] },
  { id: 'snap', label: 'Snap', easing: 'bezier', bezier: [0.16, 1, 0.3, 1] },
  { id: 'overshoot', label: 'Overshoot', easing: 'bezier', bezier: [0.34, 1.38, 0.64, 1] },
  { id: 'anticipate', label: 'Anticipate', easing: 'bezier', bezier: [0.36, -0.35, 0.66, 1] },
  { id: 'hold', label: 'Hold', easing: 'hold' },
];

function getPresetBezier(easing: EasingType, custom: [number, number, number, number]): [number, number, number, number] {
  switch (easing) {
    case 'linear':
      return [0, 0, 1, 1];
    case 'easeIn':
      return [0.42, 0, 1, 1];
    case 'easeOut':
      return [0, 0, 0.58, 1];
    case 'easeInOut':
      return [0.42, 0, 0.58, 1];
    case 'bezier':
      return custom;
    case 'hold':
      return [1, 0, 1, 0];
  }
}

function getCurrentPropBaseValue(clip: TimelineClip, prop: KeyframeProperty): number {
  switch (prop) {
    case 'x':
      return clip.transform.x;
    case 'y':
      return clip.transform.y;
    case 'scale':
      return clip.transform.scale;
    case 'rotationDeg':
      return clip.transform.rotationDeg;
    case 'opacity':
      return clip.transform.opacity;
    case 'blur':
      return clip.effects.find((f) => f.kind === 'blur' && f.enabled)?.intensity ?? 0;
    case 'volumeDb':
      return clip.audio.volumeDb;
    case 'vignette':
      return clip.effects.find((f) => f.kind === 'vignette' && f.enabled)?.intensity ?? 0;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Bezier editor SVG coordinate mapping (allows y in [-0.45, 1.45] for overshoot/anticipation)
const BEZ_W = 240;
const BEZ_H = 160;
const PAD_X = 24;
const PAD_TOP = 32;
const PAD_BOT = 32;
const INNER_W = BEZ_W - PAD_X * 2;
const INNER_H = BEZ_H - PAD_TOP - PAD_BOT;

const toBezX = (x: number) => PAD_X + x * INNER_W;
const toBezY = (y: number) => PAD_TOP + (1 - y) * INNER_H;
const fromBezX = (px: number) => clamp((px - PAD_X) / INNER_W, 0, 1);
const fromBezY = (py: number) => clamp(1 - (py - PAD_TOP) / INNER_H, -0.4, 1.4);

// Value timeline graph SVG coordinate mapping
const VAL_W = 240;
const VAL_H = 92;
const VP_L = 26;
const VP_R = 10;
const VP_T = 10;
const VP_B = 18;
const VW_IN = VAL_W - VP_L - VP_R;
const VH_IN = VAL_H - VP_T - VP_B;

export const KeyframeGraphEditor: React.FC<KeyframeGraphEditorProps> = ({
  selectedClip,
  playheadMs,
  kfProperty,
  onChangeProperty,
  kfEasing,
  onChangeEasing,
  bezierCtrl,
  onChangeBezier,
  onJumpToTime,
  onUpdateClip,
  onShowNotice,
}) => {
  const [selectedKfId, setSelectedKfId] = React.useState<string | null>(null);
  const bezSvgRef = React.useRef<SVGSVGElement>(null);
  const valSvgRef = React.useRef<SVGSVGElement>(null);
  const bezDragRef = React.useRef<'p1' | 'p2' | null>(null);
  const valDragRef = React.useRef<{ kind: 'kf'; id: string } | { kind: 'playhead' } | null>(null);

  const meta = PROPERTY_META.find((p) => p.id === kfProperty) ?? PROPERTY_META[0];
  const sortedKfs = React.useMemo(
    () => [...(selectedClip.keyframes[kfProperty] ?? [])].sort((a, b) => a.timeMs - b.timeMs),
    [selectedClip.keyframes, kfProperty]
  );

  // Sync selected keyframe safely when property or clip changes
  React.useEffect(() => {
    if (sortedKfs.length === 0) {
      setSelectedKfId(null);
      return;
    }
    if (!selectedKfId || !sortedKfs.some((k) => k.id === selectedKfId)) {
      setSelectedKfId(sortedKfs[0].id);
    }
  }, [sortedKfs, selectedKfId]);

  const activeKf = sortedKfs.find((k) => k.id === selectedKfId) ?? sortedKfs[0] ?? null;
  const activeEasing: EasingType = activeKf ? activeKf.easing : kfEasing;
  const activeBezier: [number, number, number, number] =
    activeKf?.easing === 'bezier' && activeKf.bezier
      ? activeKf.bezier
      : getPresetBezier(activeEasing, bezierCtrl);

  const localTimeMs = clamp(playheadMs - selectedClip.startMs, 0, selectedClip.durationMs);
  const baseVal = getCurrentPropBaseValue(selectedClip, kfProperty);
  const evalAtPlayhead = evaluateKeyframes(sortedKfs, localTimeMs, baseVal);

  // Determine active segment progress marker inside the Bezier graph
  const activeSegIndex = activeKf ? sortedKfs.findIndex((k) => k.id === activeKf.id) : -1;
  const nextKf = activeSegIndex >= 0 && activeSegIndex < sortedKfs.length - 1 ? sortedKfs[activeSegIndex + 1] : null;
  const segProgress =
    activeKf && nextKf && localTimeMs >= activeKf.timeMs && localTimeMs <= nextKf.timeMs
      ? clamp((localTimeMs - activeKf.timeMs) / Math.max(1, nextKf.timeMs - activeKf.timeMs), 0, 1)
      : null;

  const updateKfById = (kfId: string, updater: (kf: Keyframe) => Keyframe) => {
    onUpdateClip(selectedClip.id, (c) => ({
      ...c,
      keyframes: {
        ...c.keyframes,
        [kfProperty]: (c.keyframes[kfProperty] ?? [])
          .map((k) => (k.id === kfId ? updater(k) : k))
          .sort((a, b) => a.timeMs - b.timeMs),
      },
    }));
  };

  const applyCurveToActive = (easing: EasingType, bezier?: [number, number, number, number]) => {
    onChangeEasing(easing);
    if (bezier) onChangeBezier(bezier);
    if (activeKf) {
      updateKfById(activeKf.id, (k) => ({
        ...k,
        easing,
        bezier: easing === 'bezier' ? bezier ?? activeBezier : undefined,
      }));
    }
  };

  const addKeyframeAtPlayhead = () => {
    const tMs = Math.round(localTimeMs);
    const val = Number(evalAtPlayhead.toFixed(2));
    const newId = makeId('kf');
    onUpdateClip(selectedClip.id, (c) => {
      const existing = (c.keyframes[kfProperty] ?? []).filter((k) => Math.abs(k.timeMs - tMs) > 25);
      return {
        ...c,
        keyframes: {
          ...c.keyframes,
          [kfProperty]: [
            ...existing,
            {
              id: newId,
              timeMs: tMs,
              value: val,
              easing: kfEasing,
              bezier: kfEasing === 'bezier' ? bezierCtrl : undefined,
            },
          ].sort((a, b) => a.timeMs - b.timeMs),
        },
      };
    });
    setSelectedKfId(newId);
    onShowNotice?.(`Added ${meta.label} keyframe at ${(tMs / 1000).toFixed(2)}s`);
  };

  const createTwoPointStarter = () => {
    const k1Id = makeId('kf');
    const k2Id = makeId('kf');
    const startVal = Number(baseVal.toFixed(2));
    const endVal = meta.starterEndOffset(startVal);
    onUpdateClip(selectedClip.id, (c) => ({
      ...c,
      keyframes: {
        ...c.keyframes,
        [kfProperty]: [
          {
            id: k1Id,
            timeMs: 0,
            value: startVal,
            easing: 'bezier',
            bezier: [0.42, 0, 0.58, 1],
          },
          {
            id: k2Id,
            timeMs: Math.max(400, Math.min(c.durationMs, Math.round(c.durationMs * 0.7))),
            value: endVal,
            easing: 'linear',
          },
        ],
      },
    }));
    onChangeEasing('bezier');
    onChangeBezier([0.42, 0, 0.58, 1]);
    setSelectedKfId(k1Id);
    onShowNotice?.(`Created 2-point ${meta.label} curve`);
  };

  // Build SVG path for the active easing curve (sampled via real applyEasing)
  const easingCurvePath = React.useMemo(() => {
    if (activeEasing === 'hold') {
      return `M ${toBezX(0)} ${toBezY(0)} L ${toBezX(1)} ${toBezY(0)} L ${toBezX(1)} ${toBezY(1)}`;
    }
    if (activeEasing === 'bezier') {
      return `M ${toBezX(0)} ${toBezY(0)} C ${toBezX(activeBezier[0])} ${toBezY(activeBezier[1])}, ${toBezX(activeBezier[2])} ${toBezY(activeBezier[3])}, ${toBezX(1)} ${toBezY(1)}`;
    }
    const pts: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const y = applyEasing(t, activeEasing, activeBezier);
      pts.push(`${i === 0 ? 'M' : 'L'} ${toBezX(t).toFixed(2)} ${toBezY(y).toFixed(2)}`);
    }
    return pts.join(' ');
  }, [activeEasing, activeBezier]);

  // Pointer handlers for Bezier handle dragging
  const handleBezPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const which = bezDragRef.current;
    const svg = bezSvgRef.current;
    if (!which || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * BEZ_W;
    const py = ((e.clientY - rect.top) / rect.height) * BEZ_H;
    const nx = Number(fromBezX(px).toFixed(2));
    const ny = Number(fromBezY(py).toFixed(2));
    const next: [number, number, number, number] =
      which === 'p1'
        ? [nx, ny, activeBezier[2], activeBezier[3]]
        : [activeBezier[0], activeBezier[1], nx, ny];
    applyCurveToActive('bezier', next);
  };

  // Value range for timeline curve plot
  const valMin = sortedKfs.length
    ? Math.min(meta.min, ...sortedKfs.map((k) => k.value))
    : meta.min;
  const valMax = sortedKfs.length
    ? Math.max(meta.max, ...sortedKfs.map((k) => k.value))
    : meta.max;
  const valSpan = Math.max(0.01, valMax - valMin);
  const clipDur = Math.max(100, selectedClip.durationMs);

  const toValX = (ms: number) => VP_L + (clamp(ms, 0, clipDur) / clipDur) * VW_IN;
  const toValY = (v: number) => VP_T + (1 - (v - valMin) / valSpan) * VH_IN;

  const valueCurvePath = React.useMemo(() => {
    const pts: string[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const tMs = (i / steps) * clipDur;
      const v = evaluateKeyframes(sortedKfs, tMs, baseVal);
      pts.push(`${i === 0 ? 'M' : 'L'} ${toValX(tMs).toFixed(2)} ${toValY(v).toFixed(2)}`);
    }
    return pts.join(' ');
  }, [sortedKfs, clipDur, baseVal, valMin, valSpan]);

  const handleValPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = valDragRef.current;
    const svg = valSvgRef.current;
    if (!drag || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * VAL_W;
    const py = ((e.clientY - rect.top) / rect.height) * VAL_H;
    const tMs = Math.round(clamp((px - VP_L) / VW_IN, 0, 1) * clipDur);
    if (drag.kind === 'playhead') {
      onJumpToTime(selectedClip.startMs + tMs);
      return;
    }
    const rawVal = valMin + clamp(1 - (py - VP_T) / VH_IN, 0, 1) * valSpan;
    const snapped = Number((Math.round(rawVal / meta.step) * meta.step).toFixed(2));
    updateKfById(drag.id, (k) => ({ ...k, timeMs: tMs, value: clamp(snapped, meta.min, meta.max) }));
  };

  return (
    <div className="space-y-3" data-testid="keyframe-graph-editor">
      {/* Header + Add Keyframe */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-xs text-zinc-900 dark:text-zinc-100">
          Bezier Keyframe Graph
        </h3>
        <div className="flex items-center gap-1">
          {sortedKfs.length < 2 && (
            <button
              type="button"
              data-testid="kf-starter-btn"
              onClick={createTwoPointStarter}
              title={`Create 2-point ${meta.label} easing curve`}
              className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[10px] font-medium flex items-center gap-0.5 text-zinc-600 dark:text-zinc-300"
            >
              <Zap className="w-2.5 h-2.5 text-amber-500" />
              <span>2-Pt</span>
            </button>
          )}
          <button
            type="button"
            data-testid="kf-add-btn"
            onClick={addKeyframeAtPlayhead}
            className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-[10px] flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            <span>Key</span>
          </button>
        </div>
      </div>

      {/* Property Selector Strip */}
      <div className="grid grid-cols-3 gap-1">
        {PROPERTY_META.map((prop) => {
          const active = prop.id === kfProperty;
          const count = selectedClip.keyframes[prop.id]?.length ?? 0;
          return (
            <button
              key={prop.id}
              type="button"
              data-testid={`kf-prop-${prop.id}`}
              onClick={() => onChangeProperty(prop.id)}
              className={`px-1.5 py-1 rounded border text-[10px] font-medium flex items-center justify-between transition-colors ${
                active
                  ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-700'
              }`}
            >
              <span>{prop.short}</span>
              <span
                className={`text-[9px] font-mono-tabular ${
                  count > 0 ? 'text-amber-500 font-semibold' : 'text-zinc-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Interactive Cubic Bezier Easing Curve Graph */}
      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-950 p-2 space-y-2">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-400 font-medium">
            {activeKf ? `Ease out from ${(activeKf.timeMs / 1000).toFixed(2)}s` : 'Curve Easing'}
          </span>
          <span
            className="font-mono-tabular text-amber-400"
            data-testid="kf-cubic-readout"
          >
            {activeEasing === 'bezier'
              ? `(${activeBezier.map((v) => v.toFixed(2)).join(', ')})`
              : activeEasing}
          </span>
        </div>

        <svg
          ref={bezSvgRef}
          viewBox={`0 0 ${BEZ_W} ${BEZ_H}`}
          data-testid="bezier-curve-svg"
          className="w-full h-40 block touch-none select-none cursor-crosshair"
          onPointerMove={handleBezPointerMove}
          onPointerUp={() => {
            bezDragRef.current = null;
          }}
          onPointerCancel={() => {
            bezDragRef.current = null;
          }}
        >
          {/* Overshoot bands */}
          <rect
            x={PAD_X}
            y={0}
            width={INNER_W}
            height={PAD_TOP}
            fill="rgba(245, 158, 11, 0.04)"
          />
          <rect
            x={PAD_X}
            y={PAD_TOP + INNER_H}
            width={INNER_W}
            height={PAD_BOT}
            fill="rgba(245, 158, 11, 0.04)"
          />

          {/* Normalized 0..1 grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <g key={g}>
              <line
                x1={toBezX(g)}
                y1={PAD_TOP}
                x2={toBezX(g)}
                y2={PAD_TOP + INNER_H}
                stroke={g === 0 || g === 1 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)'}
                strokeWidth="1"
              />
              <line
                x1={PAD_X}
                y1={toBezY(g)}
                x2={PAD_X + INNER_W}
                y2={toBezY(g)}
                stroke={g === 0 || g === 1 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)'}
                strokeWidth="1"
              />
            </g>
          ))}

          {/* Linear diagonal guide */}
          <line
            x1={toBezX(0)}
            y1={toBezY(0)}
            x2={toBezX(1)}
            y2={toBezY(1)}
            stroke="rgba(255,255,255,0.16)"
            strokeDasharray="3 3"
          />

          {/* Axis labels */}
          <text x={PAD_X - 4} y={toBezY(1) + 3} textAnchor="end" fontSize="8" fill="#71717a">
            1
          </text>
          <text x={PAD_X - 4} y={toBezY(0) + 3} textAnchor="end" fontSize="8" fill="#71717a">
            0
          </text>
          <text x={toBezX(0)} y={BEZ_H - 6} textAnchor="middle" fontSize="8" fill="#71717a">
            0%
          </text>
          <text x={toBezX(1)} y={BEZ_H - 6} textAnchor="middle" fontSize="8" fill="#71717a">
            100%
          </text>

          {/* Tangent control arms */}
          {activeEasing !== 'hold' && (
            <>
              <line
                x1={toBezX(0)}
                y1={toBezY(0)}
                x2={toBezX(activeBezier[0])}
                y2={toBezY(activeBezier[1])}
                stroke="rgba(56, 189, 248, 0.65)"
                strokeWidth="1.25"
              />
              <line
                x1={toBezX(1)}
                y1={toBezY(1)}
                x2={toBezX(activeBezier[2])}
                y2={toBezY(activeBezier[3])}
                stroke="rgba(52, 211, 153, 0.65)"
                strokeWidth="1.25"
              />
            </>
          )}

          {/* Easing Curve Path */}
          <path
            d={easingCurvePath}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Live Playhead Dot on Curve */}
          {segProgress !== null && (
            <circle
              cx={toBezX(segProgress)}
              cy={toBezY(applyEasing(segProgress, activeEasing, activeBezier))}
              r="3.5"
              fill="#fef08a"
              stroke="#09090b"
              strokeWidth="1"
            />
          )}

          {/* Start / End Anchor Nodes */}
          <circle cx={toBezX(0)} cy={toBezY(0)} r="3.5" fill="#e4e4e7" stroke="#09090b" strokeWidth="1" />
          <circle cx={toBezX(1)} cy={toBezY(1)} r="3.5" fill="#e4e4e7" stroke="#09090b" strokeWidth="1" />

          {/* Draggable P1 Handle */}
          {activeEasing !== 'hold' && (
            <g
              data-testid="bezier-handle-p1"
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.stopPropagation();
                bezDragRef.current = 'p1';
                bezSvgRef.current?.setPointerCapture(e.pointerId);
              }}
            >
              <circle cx={toBezX(activeBezier[0])} cy={toBezY(activeBezier[1])} r="11" fill="transparent" />
              <circle
                cx={toBezX(activeBezier[0])}
                cy={toBezY(activeBezier[1])}
                r="5"
                fill="#38bdf8"
                stroke="#09090b"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Draggable P2 Handle */}
          {activeEasing !== 'hold' && (
            <g
              data-testid="bezier-handle-p2"
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.stopPropagation();
                bezDragRef.current = 'p2';
                bezSvgRef.current?.setPointerCapture(e.pointerId);
              }}
            >
              <circle cx={toBezX(activeBezier[2])} cy={toBezY(activeBezier[3])} r="11" fill="transparent" />
              <circle
                cx={toBezX(activeBezier[2])}
                cy={toBezY(activeBezier[3])}
                r="5"
                fill="#34d399"
                stroke="#09090b"
                strokeWidth="1.5"
              />
            </g>
          )}
        </svg>

        {/* Numeric P1 / P2 Precision Controls */}
        {activeEasing !== 'hold' && (
          <div className="grid grid-cols-4 gap-1 text-[9px] font-mono-tabular">
            {(
              [
                ['X1', 0, 0, 1, 'text-sky-400'],
                ['Y1', 1, -0.4, 1.4, 'text-sky-400'],
                ['X2', 2, 0, 1, 'text-emerald-400'],
                ['Y2', 3, -0.4, 1.4, 'text-emerald-400'],
              ] as const
            ).map(([label, idx, min, max, color]) => (
              <label key={label} className="space-y-0.5 text-center">
                <span className={`${color} font-semibold block`}>{label}</span>
                <input
                  type="number"
                  min={min}
                  max={max}
                  step={0.05}
                  value={activeBezier[idx]}
                  onChange={(e) => {
                    const val = clamp(Number(e.target.value) || 0, min, max);
                    const next: [number, number, number, number] = [...activeBezier] as [
                      number,
                      number,
                      number,
                      number
                    ];
                    next[idx] = Number(val.toFixed(2));
                    applyCurveToActive('bezier', next);
                  }}
                  aria-label={`Bezier ${label}`}
                  className="w-full px-1 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-100 text-center outline-none focus:border-amber-500"
                />
              </label>
            ))}
          </div>
        )}

        {/* Easing Preset Buttons */}
        <div className="grid grid-cols-4 gap-1 pt-0.5">
          {EASING_PRESETS.map((preset) => {
            const matchesPreset =
              activeEasing === preset.easing &&
              (preset.easing !== 'bezier' ||
                (preset.bezier &&
                  preset.bezier.every((v, i) => Math.abs(v - activeBezier[i]) < 0.02)));
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`kf-preset-${preset.id}`}
                onClick={() => applyCurveToActive(preset.easing, preset.bezier)}
                className={`py-1 rounded text-[9px] font-medium border transition-colors ${
                  matchesPreset
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100 hover:border-zinc-600'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Evaluated Value Over Clip Time Graph */}
      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-950 p-2 space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-400 font-medium">{meta.label} Over Time</span>
          <span className="font-mono-tabular text-zinc-200">
            {evalAtPlayhead.toFixed(2)}
            {meta.unit}
          </span>
        </div>
        <svg
          ref={valSvgRef}
          viewBox={`0 0 ${VAL_W} ${VAL_H}`}
          data-testid="value-curve-svg"
          className="w-full h-24 block touch-none select-none cursor-pointer"
          onPointerDown={(e) => {
            const svg = valSvgRef.current;
            if (!svg) return;
            const rect = svg.getBoundingClientRect();
            const px = ((e.clientX - rect.left) / rect.width) * VAL_W;
            const tMs = Math.round(clamp((px - VP_L) / VW_IN, 0, 1) * clipDur);
            valDragRef.current = { kind: 'playhead' };
            svg.setPointerCapture(e.pointerId);
            onJumpToTime(selectedClip.startMs + tMs);
          }}
          onPointerMove={handleValPointerMove}
          onPointerUp={() => {
            valDragRef.current = null;
          }}
          onPointerCancel={() => {
            valDragRef.current = null;
          }}
        >
          {/* Baseline */}
          <line x1={VP_L} y1={VP_T} x2={VP_L} y2={VP_T + VH_IN} stroke="rgba(255,255,255,0.14)" />
          <line x1={VP_L} y1={VP_T + VH_IN} x2={VP_L + VW_IN} y2={VP_T + VH_IN} stroke="rgba(255,255,255,0.14)" />
          <line
            x1={VP_L}
            y1={VP_T + VH_IN * 0.5}
            x2={VP_L + VW_IN}
            y2={VP_T + VH_IN * 0.5}
            stroke="rgba(255,255,255,0.06)"
            strokeDasharray="2 3"
          />

          <text x={VP_L - 3} y={VP_T + 4} textAnchor="end" fontSize="7.5" fill="#71717a">
            {valMax.toFixed(meta.step < 1 ? 1 : 0)}
          </text>
          <text x={VP_L - 3} y={VP_T + VH_IN + 2} textAnchor="end" fontSize="7.5" fill="#71717a">
            {valMin.toFixed(meta.step < 1 ? 1 : 0)}
          </text>
          <text x={VP_L} y={VAL_H - 4} textAnchor="start" fontSize="7.5" fill="#71717a">
            0s
          </text>
          <text x={VP_L + VW_IN} y={VAL_H - 4} textAnchor="end" fontSize="7.5" fill="#71717a">
            {(clipDur / 1000).toFixed(1)}s
          </text>

          {/* Evaluated Value Path */}
          <path d={valueCurvePath} fill="none" stroke="#38bdf8" strokeWidth="1.75" />

          {/* Vertical Playhead */}
          <line
            x1={toValX(localTimeMs)}
            y1={VP_T - 2}
            x2={toValX(localTimeMs)}
            y2={VP_T + VH_IN + 2}
            stroke="#f59e0b"
            strokeWidth="1.25"
          />

          {/* Draggable Diamond Keyframes */}
          {sortedKfs.map((kf) => {
            const x = toValX(kf.timeMs);
            const y = toValY(kf.value);
            const isSel = kf.id === activeKf?.id;
            return (
              <g
                key={kf.id}
                transform={`translate(${x} ${y})`}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedKfId(kf.id);
                  valDragRef.current = { kind: 'kf', id: kf.id };
                  valSvgRef.current?.setPointerCapture(e.pointerId);
                }}
              >
                <circle r="9" fill="transparent" />
                <rect
                  x={isSel ? -4.5 : -3.5}
                  y={isSel ? -4.5 : -3.5}
                  width={isSel ? 9 : 7}
                  height={isSel ? 9 : 7}
                  transform="rotate(45)"
                  fill={isSel ? '#f59e0b' : '#e4e4e7'}
                  stroke="#09090b"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Editable Keyframe List */}
      <div className="space-y-1">
        {sortedKfs.length === 0 ? (
          <p className="text-[11px] text-zinc-500">
            No keyframes on {meta.label}. Click <strong className="text-zinc-300">+ Key</strong> or{' '}
            <strong className="text-zinc-300">2-Pt</strong> to start easing.
          </p>
        ) : (
          sortedKfs.map((kf) => {
            const isSel = kf.id === activeKf?.id;
            return (
              <div
                key={kf.id}
                onClick={() => setSelectedKfId(kf.id)}
                className={`px-2 py-1.5 rounded border flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                  isSel
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-zinc-400 dark:hover:border-zinc-700'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedKfId(kf.id);
                    onJumpToTime(selectedClip.startMs + kf.timeMs);
                  }}
                  title="Jump playhead to keyframe"
                  className="flex items-center gap-1 font-mono-tabular text-[10px] text-amber-500 hover:underline shrink-0"
                >
                  <Diamond className="w-2.5 h-2.5 fill-current" />
                  <span>{(kf.timeMs / 1000).toFixed(2)}s</span>
                </button>

                <input
                  type="number"
                  min={meta.min}
                  max={meta.max}
                  step={meta.step}
                  value={kf.value}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateKfById(kf.id, (k) => ({
                      ...k,
                      value: clamp(Number(e.target.value) || 0, meta.min, meta.max),
                    }))
                  }
                  aria-label={`${meta.label} value at ${(kf.timeMs / 1000).toFixed(2)}s`}
                  className="w-14 px-1 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-mono-tabular text-[10px] text-center"
                />

                <span className="text-[9px] font-mono-tabular text-zinc-500 truncate flex-1 text-right">
                  {kf.easing}
                </span>

                <button
                  type="button"
                  aria-label="Delete keyframe"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      keyframes: {
                        ...c.keyframes,
                        [kfProperty]: (c.keyframes[kfProperty] ?? []).filter((x) => x.id !== kf.id),
                      },
                    }));
                  }}
                  className="text-zinc-400 hover:text-red-500 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
