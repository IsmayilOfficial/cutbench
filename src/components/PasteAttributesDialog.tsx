import React from 'react';
import {
  CheckSquare,
  ClipboardPaste,
  Gauge,
  Palette,
  Sliders,
  Sparkles,
  Square,
  Type,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ClipAttributeCategory,
  ClipAttributeSelection,
  CopiedClipAttributes,
  TimelineClip,
} from '../core/types';

interface PasteAttributesDialogProps {
  isOpen: boolean;
  copied: CopiedClipAttributes | null;
  targetClips: TimelineClip[];
  initialSelection?: ClipAttributeSelection;
  onApply: (selection: ClipAttributeSelection) => void;
  onClose: () => void;
}

const ATTRIBUTE_OPTIONS: Array<{
  key: ClipAttributeCategory;
  label: string;
  hint: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  {
    key: 'transform',
    label: 'Transform, Crop & Mask',
    hint: 'Position, scale, rotation, opacity, blend mode & mask path',
    Icon: Sliders,
  },
  {
    key: 'color',
    label: 'Color Grade & LUT',
    hint: 'Exposure, contrast, temperature, wheels & active LUT',
    Icon: Palette,
  },
  {
    key: 'effects',
    label: 'Effects Stack',
    hint: 'Blur, glow, vignette, grain, glitch & motion blur chain',
    Icon: Sparkles,
  },
  {
    key: 'keying',
    label: 'Chroma Key & Matte',
    hint: 'Keying mode, chroma color, tolerance & edge feather',
    Icon: Wand2,
  },
  {
    key: 'audio',
    label: 'Audio Gain, Fades & Speech',
    hint: 'Clip dB gain, fade in/out, noise reduction & Enhance Speech',
    Icon: Volume2,
  },
  {
    key: 'speed',
    label: 'Speed & Ramp Curve',
    hint: 'Playback rate, pitch correction & custom speed ramp points',
    Icon: Gauge,
  },
  {
    key: 'text',
    label: 'Title & Karaoke Style',
    hint: 'Font, colors, gradient, glow, entrance animation & karaoke look',
    Icon: Type,
  },
];

export const PasteAttributesDialog: React.FC<PasteAttributesDialogProps> = ({
  isOpen,
  copied,
  targetClips,
  initialSelection,
  onApply,
  onClose,
}) => {
  const hasTextTarget = Boolean(copied?.textStyle) && targetClips.some((c) => Boolean(c.text));

  const [selection, setSelection] = React.useState<ClipAttributeSelection>({
    transform: true,
    color: true,
    effects: true,
    keying: true,
    audio: false,
    speed: false,
    text: hasTextTarget,
  });

  React.useEffect(() => {
    if (!isOpen) return;
    setSelection({
      transform: initialSelection?.transform ?? true,
      color: initialSelection?.color ?? true,
      effects: initialSelection?.effects ?? true,
      keying: initialSelection?.keying ?? true,
      audio: initialSelection?.audio ?? false,
      speed: initialSelection?.speed ?? false,
      text: initialSelection?.text ?? hasTextTarget,
    });
  }, [isOpen, initialSelection, hasTextTarget]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !copied || targetClips.length === 0) return null;

  const selectedCount = ATTRIBUTE_OPTIONS.filter(
    (opt) => (opt.key !== 'text' || hasTextTarget) && Boolean(selection[opt.key])
  ).length;

  const toggleKey = (key: ClipAttributeCategory) => {
    setSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyPreset = (mode: 'all' | 'visual' | 'audio') => {
    if (mode === 'all') {
      setSelection({
        transform: true,
        color: true,
        effects: true,
        keying: true,
        audio: true,
        speed: true,
        text: hasTextTarget,
      });
    } else if (mode === 'visual') {
      setSelection({
        transform: true,
        color: true,
        effects: true,
        keying: true,
        audio: false,
        speed: false,
        text: hasTextTarget,
      });
    } else {
      setSelection({
        transform: false,
        color: false,
        effects: false,
        keying: false,
        audio: true,
        speed: false,
        text: false,
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-attributes-title"
      data-testid="paste-attributes-dialog"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="cb-panel-fade-in w-full max-w-md rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden hc-surface hc-border">
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="paste-attributes-title"
              className="font-display text-xs font-bold flex items-center gap-1.5"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-amber-500" />
              <span>Paste Attributes</span>
            </h2>
            <p className="text-[11px] text-zinc-500 truncate mt-0.5">
              From <span className="text-zinc-800 dark:text-zinc-200 font-medium">"{copied.sourceLabel}"</span> →{' '}
              <span className="text-amber-500 font-medium">
                {targetClips.length === 1
                  ? `"${targetClips[0].label}"`
                  : `${targetClips.length} selected clips`}
              </span>
            </p>
          </div>
          <button
            type="button"
            aria-label="Close paste attributes dialog"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Choose Categories
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => applyPreset('visual')}
                className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[10px] font-medium"
              >
                Visual
              </button>
              <button
                type="button"
                onClick={() => applyPreset('audio')}
                className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[10px] font-medium"
              >
                Audio Only
              </button>
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[10px] font-medium"
              >
                Select All
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
            {ATTRIBUTE_OPTIONS.map((opt) => {
              if (opt.key === 'text' && !hasTextTarget) return null;
              const checked = Boolean(selection[opt.key]);
              const Icon = opt.Icon;
              const badge =
                opt.key === 'effects'
                  ? `${copied.effects.length} FX`
                  : opt.key === 'color' && copied.color.lutId
                  ? 'LUT'
                  : opt.key === 'speed'
                  ? copied.speed.curvePoints.length >= 2
                    ? 'Ramp'
                    : `${copied.speed.rate}x`
                  : null;

              return (
                <button
                  key={opt.key}
                  type="button"
                  data-testid={`paste-attr-opt-${opt.key}`}
                  aria-pressed={checked}
                  onClick={() => toggleKey(opt.key)}
                  className={`w-full px-2.5 py-2 rounded border text-left flex items-start gap-2.5 transition-colors ${
                    checked
                      ? 'border-amber-500/80 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  <span className="mt-0.5 shrink-0 text-amber-500">
                    {checked ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-zinc-400" />
                    )}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium flex items-center gap-1.5">
                        <Icon className="w-3 h-3 text-zinc-400" />
                        <span>{opt.label}</span>
                      </span>
                      {badge && (
                        <span className="text-[10px] font-mono-tabular text-amber-500">
                          {badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-500 mt-0.5">{opt.hint}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono-tabular text-zinc-500">
            {selectedCount} categor{selectedCount === 1 ? 'y' : 'ies'} selected
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="paste-attr-apply-btn"
              disabled={selectedCount === 0}
              onClick={() => {
                onApply(selection);
                onClose();
              }}
              className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-[11px] font-semibold"
            >
              Apply to {targetClips.length === 1 ? 'Clip' : `${targetClips.length} Clips`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
