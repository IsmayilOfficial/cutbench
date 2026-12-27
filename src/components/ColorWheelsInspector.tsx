import React from 'react';
import { RotateCcw } from 'lucide-react';
import { DEFAULT_COLOR_WHEEL, isColorWheelNeutral } from '../core/colorGrade';
import type { ColorWheelBalance, TimelineClip } from '../core/types';

interface ColorWheelsInspectorProps {
  selectedClip: TimelineClip;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}

type WheelKey = 'lift' | 'gamma' | 'gain';

const WHEEL_META: Array<{ key: WheelKey; label: string; hint: string }> = [
  { key: 'lift', label: 'Lift', hint: 'Shadows' },
  { key: 'gamma', label: 'Gamma', hint: 'Midtones' },
  { key: 'gain', label: 'Gain', hint: 'Highlights' },
];

/**
 * Converts normalized wheel puck position (dx, dy in unit circle)
 * to zero-sum balanced RGB offsets matching standard grading wheel angles:
 * R at top-left (-120° / 30° standard CSS conic), G at lower-left, B at right.
 */
function puckToRgb(dx: number, dy: number): { r: number; g: number; b: number } {
  const dist = Math.min(1, Math.hypot(dx, dy));
  if (dist < 0.005) return { r: 0, g: 0, b: 0 };
  const angle = Math.atan2(dy, dx); // 0=right, -PI/2=top
  // Standard color wheel alignment matching our CSS conic gradient:
  // top (-PI/2): red, lower-right (PI/6): green, lower-left (5*PI/6): blue
  const r = Math.cos(angle + Math.PI / 2) * dist;
  const g = Math.cos(angle - Math.PI / 6) * dist;
  const b = Math.cos(angle - (5 * Math.PI) / 6) * dist;
  return {
    r: Number(r.toFixed(3)),
    g: Number(g.toFixed(3)),
    b: Number(b.toFixed(3)),
  };
}

/**
 * Inverts balanced RGB offsets back to normalized puck position (dx, dy) in unit circle.
 */
function rgbToPuck(r: number, g: number, b: number): { dx: number; dy: number } {
  const dx = (2 / 3) * (g * Math.cos(Math.PI / 6) + b * Math.cos((5 * Math.PI) / 6));
  const dy = (2 / 3) * (-r + g * Math.sin(Math.PI / 6) + b * Math.sin((5 * Math.PI) / 6));
  const dist = Math.hypot(dx, dy);
  if (dist > 1) {
    return { dx: dx / dist, dy: dy / dist };
  }
  return { dx, dy };
}

interface SingleWheelProps {
  wheelKey: WheelKey;
  label: string;
  hint: string;
  value: ColorWheelBalance;
  onChange: (next: ColorWheelBalance) => void;
  onReset: () => void;
}

const SingleColorWheel: React.FC<SingleWheelProps> = ({
  wheelKey,
  label,
  hint,
  value,
  onChange,
  onReset,
}) => {
  const wheelRef = React.useRef<HTMLDivElement>(null);
  const draggingRef = React.useRef(false);
  const neutral = isColorWheelNeutral(value);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.48;
    let dx = (clientX - cx) / Math.max(1, maxR);
    let dy = (clientY - cy) / Math.max(1, maxR);
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    const rgb = puckToRgb(dx, dy);
    onChange({ ...value, ...rgb });
  };

  const { dx, dy } = rgbToPuck(value.r, value.g, value.b);
  const puckLeftPct = 50 + dx * 45;
  const puckTopPct = 50 + dy * 45;

  return (
    <div
      className="flex flex-col items-center gap-1.5"
      data-testid={`color-wheel-${wheelKey}`}
    >
      <div className="w-full flex items-center justify-between px-0.5">
        <div className="leading-tight">
          <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 block">
            {label}
          </span>
          <span className="text-[9px] text-zinc-500 block">{hint}</span>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={neutral}
          title={`Reset ${label} wheel`}
          aria-label={`Reset ${label} wheel`}
          className={`p-0.5 rounded transition-colors ${
            neutral
              ? 'text-zinc-300 dark:text-zinc-700 cursor-default'
              : 'text-zinc-500 hover:text-amber-500'
          }`}
        >
          <RotateCcw className="w-2.5 h-2.5" />
        </button>
      </div>

      {/* Circular Hue/Saturation Trackpad */}
      <div
        ref={wheelRef}
        role="slider"
        tabIndex={0}
        aria-label={`${label} color balance wheel`}
        aria-valuetext={`R ${Math.round(value.r * 100)}, G ${Math.round(value.g * 100)}, B ${Math.round(value.b * 100)}`}
        onDoubleClick={onReset}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (draggingRef.current) {
            draggingRef.current = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore if already released
            }
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.12 : 0.04;
          let ndx = dx;
          let ndy = dy;
          if (e.key === 'ArrowLeft') ndx -= step;
          else if (e.key === 'ArrowRight') ndx += step;
          else if (e.key === 'ArrowUp') ndy -= step;
          else if (e.key === 'ArrowDown') ndy += step;
          else if (e.key === 'Backspace' || e.key === 'Delete') {
            onReset();
            return;
          } else {
            return;
          }
          e.preventDefault();
          const m = Math.hypot(ndx, ndy);
          if (m > 1) {
            ndx /= m;
            ndy /= m;
          }
          onChange({ ...value, ...puckToRgb(ndx, ndy) });
        }}
        className="relative w-20 h-20 rounded-full border border-zinc-300 dark:border-zinc-700 cursor-crosshair touch-none select-none shadow-inner"
        style={{
          background:
            'radial-gradient(circle, rgba(24,24,27,0.88) 0%, rgba(24,24,27,0.35) 52%, rgba(24,24,27,0.08) 100%), conic-gradient(from 0deg, #ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444)',
        }}
      >
        {/* Crosshair */}
        <div className="absolute left-1/2 top-1 bottom-1 w-px -translate-x-1/2 bg-white/15 pointer-events-none" />
        <div className="absolute top-1/2 left-1 right-1 h-px -translate-y-1/2 bg-white/15 pointer-events-none" />

        {/* Center dot */}
        <div className="absolute left-1/2 top-1/2 w-1 h-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40 pointer-events-none" />

        {/* Active offset vector line */}
        {!neutral && (
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <line
              x1="50"
              y1="50"
              x2={puckLeftPct}
              y2={puckTopPct}
              stroke="rgba(245,158,11,0.8)"
              strokeWidth="1.5"
            />
          </svg>
        )}

        {/* Draggable Puck */}
        <div
          className="absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-950 border-2 border-amber-400 shadow pointer-events-none"
          style={{ left: `${puckLeftPct}%`, top: `${puckTopPct}%` }}
        />
      </div>

      {/* Master Luminance Slider */}
      <input
        type="range"
        min={-100}
        max={100}
        value={Math.round(value.luma * 100)}
        onChange={(e) => onChange({ ...value, luma: Number(e.target.value) / 100 })}
        aria-label={`${label} master luminance`}
        className="w-full accent-amber-500 h-1"
      />

      <div className="w-full flex items-center justify-between text-[9px] font-mono-tabular text-zinc-500 px-0.5">
        <span>
          {value.r >= 0 ? `+${Math.round(value.r * 100)}` : Math.round(value.r * 100)}/
          {value.g >= 0 ? `+${Math.round(value.g * 100)}` : Math.round(value.g * 100)}/
          {value.b >= 0 ? `+${Math.round(value.b * 100)}` : Math.round(value.b * 100)}
        </span>
        <span className="text-zinc-400">
          Y {value.luma > 0 ? `+${Math.round(value.luma * 100)}` : Math.round(value.luma * 100)}
        </span>
      </div>
    </div>
  );
};

export const ColorWheelsInspector: React.FC<ColorWheelsInspectorProps> = ({
  selectedClip,
  onUpdateClip,
}) => {
  const anyActive =
    !isColorWheelNeutral(selectedClip.color.lift) ||
    !isColorWheelNeutral(selectedClip.color.gamma) ||
    !isColorWheelNeutral(selectedClip.color.gain);

  return (
    <div
      className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5"
      data-testid="color-wheels-inspector"
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold text-xs text-zinc-800 dark:text-zinc-200">
          Color Wheels
        </span>
        <button
          type="button"
          disabled={!anyActive}
          onClick={() =>
            onUpdateClip(selectedClip.id, (c) => ({
              ...c,
              color: {
                ...c.color,
                lift: { ...DEFAULT_COLOR_WHEEL },
                gamma: { ...DEFAULT_COLOR_WHEEL },
                gain: { ...DEFAULT_COLOR_WHEEL },
              },
            }))
          }
          className={`text-[10px] transition-colors ${
            anyActive
              ? 'text-zinc-500 hover:text-amber-500'
              : 'text-zinc-300 dark:text-zinc-700 cursor-default'
          }`}
        >
          Reset Wheels
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {WHEEL_META.map(({ key, label, hint }) => {
          const val = selectedClip.color[key] ?? DEFAULT_COLOR_WHEEL;
          return (
            <SingleColorWheel
              key={key}
              wheelKey={key}
              label={label}
              hint={hint}
              value={val}
              onChange={(next) =>
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  color: { ...c.color, [key]: next },
                }))
              }
              onReset={() =>
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  color: { ...c.color, [key]: { ...DEFAULT_COLOR_WHEEL } },
                }))
              }
            />
          );
        })}
      </div>
    </div>
  );
};
