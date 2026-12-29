import React from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, Trash2, X } from 'lucide-react';
import {
  buildVolumeAutomationGeometry,
  clampVolumeBezier,
  formatVolumeDb,
  formatVolumeEasingLabel,
  getVolumeEasingBezier,
  removeVolumeKeyframe,
  setAllVolumeKeyframesEasing,
  setVolumeKeyframeEasing,
  VOLUME_EASING_PRESETS,
} from '../core/audioMix';
import { applyEasing } from '../core/keyframes';
import type { EasingType, TimelineClip, TrackKind } from '../core/types';

interface VolumeCurvePopoverProps {
  clip: TimelineClip;
  trackKind: TrackKind;
  nodeId: string;
  anchorX: number;
  anchorY: number;
  onSelectNode: (nodeId: string) => void;
  onPreviewClipVolume: (clipId: string, nextClip: TimelineClip) => void;
  onCommitClipVolume: (clipId: string, label?: string) => void;
  onMutateClipVolume: (clipId: string, nextClip: TimelineClip, label: string) => void;
  onClose: () => void;
}

const SVG_W = 224;
const SVG_H = 128;
const PAD_X = 20;
const PAD_Y = 16;
const INNER_W = SVG_W - PAD_X * 2;
const INNER_H = SVG_H - PAD_Y * 2;

const toX = (u: number) => PAD_X + u * INNER_W;
const toY = (v: number) => PAD_Y + (1 - v) * INNER_H;
const fromX = (px: number) => Math.max(0, Math.min(1, (px - PAD_X) / INNER_W));
const fromY = (py: number) => Math.max(0, Math.min(1, 1 - (py - PAD_Y) / INNER_H));

function buildMiniPresetPath(easing: EasingType, bezier?: [number, number, number, number]): string {
  if (easing === 'hold') return 'M 1 11 L 11 11 L 11 1 L 15 1';
  const pts: string[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const v = applyEasing(t, easing, bezier);
    const x = 1 + t * 14;
    const y = 11 - v * 10;
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export const VolumeCurvePopover: React.FC<VolumeCurvePopoverProps> = ({
  clip,
  trackKind,
  nodeId,
  anchorX,
  anchorY,
  onSelectNode,
  onPreviewClipVolume,
  onCommitClipVolume,
  onMutateClipVolume,
  onClose,
}) => {
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const svgRef = React.useRef<SVGSVGElement>(null);
  const dragHandleRef = React.useRef<'p1' | 'p2' | null>(null);

  const geom = React.useMemo(() => buildVolumeAutomationGeometry(clip), [clip]);
  const nodeIdx = geom.nodes.findIndex((n) => n.id === nodeId);
  const node = nodeIdx >= 0 ? geom.nodes[nodeIdx] : null;
  const nextNode = nodeIdx >= 0 && nodeIdx < geom.nodes.length - 1 ? geom.nodes[nodeIdx + 1] : null;

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDownOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement | null;
        if (target?.closest(`[data-testid^="clip-vol-node-${clip.id}"]`)) return;
        if (target?.closest(`[data-testid^="clip-vol-curve-btn-${clip.id}"]`)) return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDownOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDownOutside);
    };
  }, [clip.id, onClose]);

  const isAudio = trackKind === 'audio';
  const accentHex = isAudio ? '#34d399' : '#fbbf24';
  const accentBg = isAudio ? 'rgba(52, 211, 153, 0.14)' : 'rgba(251, 191, 36, 0.14)';
  const activeEasing = node?.easing ?? 'linear';
  const bezier = React.useMemo(
    () => getVolumeEasingBezier(activeEasing, node?.bezier),
    [activeEasing, node?.bezier]
  );

  const curvePath = React.useMemo(() => {
    if (activeEasing === 'hold') {
      return `M ${toX(0)} ${toY(0)} L ${toX(1)} ${toY(0)} L ${toX(1)} ${toY(1)}`;
    }
    const parts: string[] = [];
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const v = applyEasing(t, activeEasing, bezier);
      parts.push(`${i === 0 ? 'M' : 'L'} ${toX(t).toFixed(2)} ${toY(v).toFixed(2)}`);
    }
    return parts.join(' ');
  }, [activeEasing, bezier]);

  if (!node) return null;

  const fillPath = `${curvePath} L ${toX(1).toFixed(2)} ${toY(0).toFixed(2)} Z`;

  const applyBezierFromPointer = (clientX: number, clientY: number, handle: 'p1' | 'p2') => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scaleX = SVG_W / Math.max(1, rect.width);
    const scaleY = SVG_H / Math.max(1, rect.height);
    const svgX = (clientX - rect.left) * scaleX;
    const svgY = (clientY - rect.top) * scaleY;
    const nx = fromX(svgX);
    const ny = fromY(svgY);
    const nextBezier: [number, number, number, number] =
      handle === 'p1'
        ? clampVolumeBezier([nx, ny, bezier[2], bezier[3]])
        : clampVolumeBezier([bezier[0], bezier[1], nx, ny]);
    onPreviewClipVolume(
      clip.id,
      setVolumeKeyframeEasing(clip, node.id, 'bezier', nextBezier)
    );
  };

  const handleNudge = (handle: 'p1' | 'p2', dx: number, dy: number) => {
    const nextBezier: [number, number, number, number] =
      handle === 'p1'
        ? clampVolumeBezier([bezier[0] + dx, bezier[1] + dy, bezier[2], bezier[3]])
        : clampVolumeBezier([bezier[0], bezier[1], bezier[2] + dx, bezier[3] + dy]);
    onMutateClipVolume(
      clip.id,
      setVolumeKeyframeEasing(clip, node.id, 'bezier', nextBezier),
      'Adjust Volume Bezier Handle'
    );
  };

  const popW = 256;
  const popH = 332;
  const left = Math.max(
    8,
    Math.min(
      (typeof window !== 'undefined' ? window.innerWidth : 1280) - popW - 8,
      anchorX - popW / 2
    )
  );
  const preferAbove = anchorY - popH - 14 >= 8;
  const top = preferAbove
    ? anchorY - popH - 14
    : Math.max(
        8,
        Math.min(
          (typeof window !== 'undefined' ? window.innerHeight : 800) - popH - 8,
          anchorY + 14
        )
      );

  const isPresetActive = (presetEasing: EasingType, presetBezier?: [number, number, number, number]) => {
    if (node.easing !== presetEasing) return false;
    if (presetEasing !== 'bezier') return true;
    return Boolean(
      presetBezier && presetBezier.every((v, i) => Math.abs(v - bezier[i]) < 0.025)
    );
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Volume keyframe curve editor"
      data-testid="volume-curve-popover"
      style={{ left: `${left}px`, top: `${top}px`, width: `${popW}px` }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-50 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl p-2.5 text-[11px] text-zinc-800 dark:text-zinc-200 select-none hc-surface hc-border"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: accentHex }}
          />
          <span className="font-semibold text-[11px] truncate">Volume Curve</span>
          <span className="text-[9px] font-mono-tabular px-1 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
            {nodeIdx + 1}/{geom.nodes.length}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            aria-label="Previous volume node"
            disabled={nodeIdx <= 0}
            onClick={() => nodeIdx > 0 && onSelectNode(geom.nodes[nodeIdx - 1].id)}
            className="p-0.5 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Next volume node"
            disabled={nodeIdx >= geom.nodes.length - 1}
            onClick={() =>
              nodeIdx < geom.nodes.length - 1 && onSelectNode(geom.nodes[nodeIdx + 1].id)
            }
            className="p-0.5 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Close volume curve editor"
            data-testid="volume-curve-close-btn"
            onClick={onClose}
            className="p-0.5 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Segment info strip */}
      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 mb-2 px-0.5">
        <span className="truncate">
          {nextNode
            ? `${formatVolumeDb(node.db)} → ${formatVolumeDb(nextNode.db)}`
            : `${formatVolumeDb(node.db)} · End Node`}
        </span>
        <span className="shrink-0">
          {nextNode
            ? `${((nextNode.timeMs - node.timeMs) / 1000).toFixed(2)}s`
            : `@ ${(node.timeMs / 1000).toFixed(2)}s`}
        </span>
      </div>

      {/* Interactive Cubic Bezier SVG Editor */}
      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-950 p-1 mb-2">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          data-testid="volume-bezier-svg"
          className="w-full h-[128px] touch-none"
          onDoubleClick={() =>
            onMutateClipVolume(
              clip.id,
              setVolumeKeyframeEasing(clip, node.id, 'linear'),
              'Reset Volume Curve to Linear'
            )
          }
          onPointerMove={(e) => {
            if (!dragHandleRef.current) return;
            applyBezierFromPointer(e.clientX, e.clientY, dragHandleRef.current);
          }}
          onPointerUp={(e) => {
            if (!dragHandleRef.current) return;
            e.currentTarget.releasePointerCapture(e.pointerId);
            dragHandleRef.current = null;
            onCommitClipVolume(clip.id, 'Edit Volume Bezier Curve');
          }}
        >
          {/* Outer frame */}
          <rect
            x={PAD_X}
            y={PAD_Y}
            width={INNER_W}
            height={INNER_H}
            fill="rgba(255,255,255,0.02)"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
            rx="2"
          />
          {/* Subtle grid */}
          {[0.25, 0.5, 0.75].map((f) => (
            <React.Fragment key={f}>
              <line
                x1={toX(f)}
                y1={PAD_Y}
                x2={toX(f)}
                y2={PAD_Y + INNER_H}
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />
              <line
                x1={PAD_X}
                y1={toY(f)}
                x2={PAD_X + INNER_W}
                y2={toY(f)}
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />
            </React.Fragment>
          ))}
          {/* Linear guide */}
          <line
            x1={toX(0)}
            y1={toY(0)}
            x2={toX(1)}
            y2={toY(1)}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          {/* Filled curve area */}
          {node.easing !== 'hold' && <path d={fillPath} fill={accentBg} />}
          {/* Curve stroke */}
          <path
            d={curvePath}
            fill="none"
            stroke={accentHex}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Tangent arms & draggable P1/P2 handles */}
          {node.easing !== 'hold' && (
            <>
              <line
                x1={toX(0)}
                y1={toY(0)}
                x2={toX(bezier[0])}
                y2={toY(bezier[1])}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <line
                x1={toX(1)}
                y1={toY(1)}
                x2={toX(bezier[2])}
                y2={toY(bezier[3])}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              {/* Start & End Anchor Dots */}
              <circle
                cx={toX(0)}
                cy={toY(0)}
                r="3.2"
                fill="#09090b"
                stroke={accentHex}
                strokeWidth="1.5"
              />
              <circle
                cx={toX(1)}
                cy={toY(1)}
                r="3.2"
                fill="#09090b"
                stroke={accentHex}
                strokeWidth="1.5"
              />
              {/* Draggable P1 (Out Tangent) */}
              <circle
                data-testid="volume-bezier-p1"
                role="slider"
                tabIndex={0}
                aria-label="Bezier ease-out handle P1"
                aria-valuetext={`${bezier[0].toFixed(2)}, ${bezier[1].toFixed(2)}`}
                cx={toX(bezier[0])}
                cy={toY(bezier[1])}
                r="5.5"
                fill={accentHex}
                stroke="#09090b"
                strokeWidth="1.6"
                style={{ cursor: 'grab' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragHandleRef.current = 'p1';
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 0.1 : 0.02;
                  if (e.key === 'ArrowLeft') { e.preventDefault(); handleNudge('p1', -step, 0); }
                  else if (e.key === 'ArrowRight') { e.preventDefault(); handleNudge('p1', step, 0); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); handleNudge('p1', 0, step); }
                  else if (e.key === 'ArrowDown') { e.preventDefault(); handleNudge('p1', 0, -step); }
                }}
              />
              {/* Draggable P2 (In Tangent) */}
              <circle
                data-testid="volume-bezier-p2"
                role="slider"
                tabIndex={0}
                aria-label="Bezier ease-in handle P2"
                aria-valuetext={`${bezier[2].toFixed(2)}, ${bezier[3].toFixed(2)}`}
                cx={toX(bezier[2])}
                cy={toY(bezier[3])}
                r="5.5"
                fill="#ffffff"
                stroke="#09090b"
                strokeWidth="1.6"
                style={{ cursor: 'grab' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragHandleRef.current = 'p2';
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 0.1 : 0.02;
                  if (e.key === 'ArrowLeft') { e.preventDefault(); handleNudge('p2', -step, 0); }
                  else if (e.key === 'ArrowRight') { e.preventDefault(); handleNudge('p2', step, 0); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); handleNudge('p2', 0, step); }
                  else if (e.key === 'ArrowDown') { e.preventDefault(); handleNudge('p2', 0, -step); }
                }}
              />
            </>
          )}

          {/* Axis micro-labels */}
          <text x={PAD_X} y={SVG_H - 3} fontSize="8" fill="rgba(255,255,255,0.4)">
            Start
          </text>
          <text
            x={PAD_X + INNER_W}
            y={SVG_H - 3}
            textAnchor="end"
            fontSize="8"
            fill="rgba(255,255,255,0.4)"
          >
            End
          </text>
          <text
            x={PAD_X + INNER_W}
            y={10}
            textAnchor="end"
            fontSize="8"
            fill="rgba(255,255,255,0.45)"
          >
            {formatVolumeEasingLabel(node.easing)}
          </text>
        </svg>
      </div>

      {/* Bezier tuple readout */}
      <div className="flex items-center justify-between text-[9px] font-mono-tabular text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-950/70 rounded px-1.5 py-1 mb-2 border border-zinc-200 dark:border-zinc-800">
        <span>
          {node.easing === 'hold'
            ? 'Step Hold (instant jump)'
            : `bezier(${bezier[0].toFixed(2)}, ${bezier[1].toFixed(2)}, ${bezier[2].toFixed(2)}, ${bezier[3].toFixed(2)})`}
        </span>
      </div>

      {/* Preset Grid */}
      <div className="grid grid-cols-4 gap-1 mb-2">
        {VOLUME_EASING_PRESETS.map((preset) => {
          const active = isPresetActive(preset.easing, preset.bezier);
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`volume-preset-${preset.id}`}
              onClick={() =>
                onMutateClipVolume(
                  clip.id,
                  setVolumeKeyframeEasing(clip, node.id, preset.easing, preset.bezier),
                  `Set Volume Curve (${preset.label})`
                )
              }
              className={`flex flex-col items-center justify-center gap-0.5 py-1 px-0.5 rounded border text-[9px] font-medium transition-colors ${
                active
                  ? isAudio
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                    : 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
                <path
                  d={buildMiniPresetPath(preset.easing, preset.bezier)}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="leading-none truncate max-w-full">{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          data-testid="volume-curve-apply-all-btn"
          onClick={() =>
            onMutateClipVolume(
              clip.id,
              setAllVolumeKeyframesEasing(
                clip,
                node.easing,
                node.easing === 'bezier' ? bezier : undefined
              ),
              'Apply Volume Curve to All Nodes'
            )
          }
          className="px-1.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[10px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Apply All
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Reset curve to Linear"
            onClick={() =>
              onMutateClipVolume(
                clip.id,
                setVolumeKeyframeEasing(clip, node.id, 'linear'),
                'Reset Volume Curve to Linear'
              )
            }
            className="p-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          <button
            type="button"
            data-testid="volume-curve-delete-node-btn"
            title="Delete this volume automation node"
            onClick={() => {
              onMutateClipVolume(
                clip.id,
                removeVolumeKeyframe(clip, node.id),
                'Remove Volume Keyframe'
              );
              onClose();
            }}
            className="p-1 rounded border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
