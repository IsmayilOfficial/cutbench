import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Blend,
  Search,
  Sparkles,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { formatTimecode } from '../core/timeline';
import {
  findAdjacentClipPairs,
  TRANSITION_PRESETS,
  type TransitionCategory,
  type TransitionPreset,
} from '../core/transitions';
import type { CutbenchProject, TransitionKind } from '../core/types';

interface TransitionsPanelProps {
  project: CutbenchProject;
  selectedClipId: string | null;
  onApplyTransition: (kind: TransitionKind, durationMs?: number) => void;
  onApplyTransitionBetweenClips: (
    fromClipId: string,
    toClipId: string,
    kind: TransitionKind,
    durationMs?: number
  ) => void;
  onJumpToCut: (toClipId: string, timeMs: number) => void;
}

const CATEGORIES: Array<{ id: TransitionCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'dissolve', label: 'Dissolve' },
  { id: 'wipe', label: 'Wipe' },
  { id: 'slide', label: 'Slide' },
  { id: 'dynamic', label: 'Dynamic' },
];

const DURATION_OPTIONS = [
  { label: '0.3s', ms: 300 },
  { label: '0.6s', ms: 600 },
  { label: '1.0s', ms: 1000 },
  { label: '1.5s', ms: 1500 },
];

function renderPresetIcon(kind: TransitionPreset['kind']) {
  switch (kind) {
    case 'cross-dissolve':
    case 'fade-black':
      return <Blend className="w-3.5 h-3.5 text-amber-400" />;
    case 'wipe-left':
      return <ArrowRight className="w-3.5 h-3.5 text-sky-400" />;
    case 'wipe-right':
      return <ArrowLeft className="w-3.5 h-3.5 text-sky-400" />;
    case 'wipe-up':
      return <ArrowUp className="w-3.5 h-3.5 text-sky-400" />;
    case 'slide-left':
      return <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />;
    case 'slide-right':
      return <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />;
    case 'whip-pan':
      return <Zap className="w-3.5 h-3.5 text-violet-400" />;
    case 'zoom-cut':
      return <ZoomIn className="w-3.5 h-3.5 text-rose-400" />;
  }
}

export const TransitionsPanel: React.FC<TransitionsPanelProps> = ({
  project,
  selectedClipId,
  onApplyTransition,
  onApplyTransitionBetweenClips,
  onJumpToCut,
}) => {
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState<TransitionCategory>('all');
  const [durationMs, setDurationMs] = React.useState(600);
  const [hoverCutKey, setHoverCutKey] = React.useState<string | null>(null);

  const adjacentPairs = React.useMemo(
    () => findAdjacentClipPairs(project.clips),
    [project.clips]
  );

  const selectedClip = React.useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) ?? null,
    [project.clips, selectedClipId]
  );

  const filteredPresets = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return TRANSITION_PRESETS.filter((preset) => {
      if (category !== 'all' && preset.category !== category) return false;
      if (!q) return true;
      return (
        preset.label.toLowerCase().includes(q) ||
        preset.description.toLowerCase().includes(q) ||
        preset.category.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Transitions Library</span>
          </span>
          <span className="text-[10px] text-zinc-500">Drag onto cut seams</span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
          <input
            type="text"
            aria-label="Search transitions"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dissolve, wipe, slide..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                category === cat.id
                  ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-zinc-200 dark:border-zinc-800">
          <span className="text-[10px] text-zinc-500">Duration</span>
          <div className="flex items-center gap-1">
            {DURATION_OPTIONS.map((opt) => (
              <button
                key={opt.ms}
                type="button"
                onClick={() => setDurationMs(opt.ms)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular border ${
                  durationMs === opt.ms
                    ? 'border-amber-500 bg-amber-500 text-zinc-950 font-semibold'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!selectedClip && adjacentPairs.length > 0 && (
        <p className="text-[11px] text-amber-500 bg-amber-500/10 border border-amber-500/25 rounded-md p-2">
          Drag any transition onto a cut seam in the timeline, or click a cut below.
        </p>
      )}

      <div className="space-y-1.5">
        {filteredPresets.map((preset) => {
          const isActiveOnSelected = selectedClip?.transitionIn === preset.kind;
          return (
            <div
              key={preset.kind}
              draggable
              data-testid={`transition-card-${preset.kind}`}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData(
                  'application/x-cutbench-transition',
                  JSON.stringify({ kind: preset.kind, durationMs })
                );
                e.dataTransfer.setData('text/plain', preset.kind);
              }}
              className={`rounded-md border p-2 bg-white dark:bg-zinc-950 transition-colors cursor-grab active:cursor-grabbing ${
                isActiveOnSelected
                  ? 'border-amber-500 bg-amber-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 hover:border-amber-500/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-7 rounded bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                    {renderPresetIcon(preset.kind)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                      {preset.label}
                    </p>
                    <p className="text-[10px] text-zinc-500 capitalize">
                      {preset.category} · {(durationMs / 1000).toFixed(1)}s
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!selectedClip && adjacentPairs.length === 0}
                  onClick={() => {
                    if (selectedClip) {
                      onApplyTransition(preset.kind, durationMs);
                    } else if (adjacentPairs[0]) {
                      onApplyTransitionBetweenClips(
                        adjacentPairs[0].fromClip.id,
                        adjacentPairs[0].toClip.id,
                        preset.kind,
                        durationMs
                      );
                    }
                  }}
                  className="px-2 py-1 rounded bg-zinc-900 dark:bg-zinc-800 hover:bg-amber-500 hover:text-zinc-950 disabled:opacity-40 text-[10px] font-semibold shrink-0 transition-colors"
                >
                  Apply
                </button>
              </div>
              <p className="mt-1.5 text-[10px] text-zinc-500 leading-snug">
                {preset.description}
              </p>
            </div>
          );
        })}
      </div>

      {/* Active Cut Seams List */}
      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
            Timeline Cut Seams ({adjacentPairs.length})
          </h3>
          {selectedClip && selectedClip.transitionIn !== 'none' && (
            <button
              type="button"
              onClick={() => onApplyTransition('none')}
              className="text-[10px] text-zinc-400 hover:text-red-400"
            >
              Clear Selected
            </button>
          )}
        </div>

        {adjacentPairs.length === 0 ? (
          <p className="text-[11px] text-zinc-500">
            Place two clips back-to-back on the same track to create a cut seam.
          </p>
        ) : (
          adjacentPairs.map((pair) => {
            const cutKey = `${pair.fromClip.id}-${pair.toClip.id}`;
            const activeLabel =
              TRANSITION_PRESETS.find((p) => p.kind === pair.toClip.transitionIn)?.label ??
              'Hard Cut';
            const hasTr = pair.toClip.transitionIn !== 'none';
            return (
              <div
                key={cutKey}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/x-cutbench-transition')) {
                    e.preventDefault();
                    setHoverCutKey(cutKey);
                  }
                }}
                onDragLeave={() => setHoverCutKey(null)}
                onDrop={(e) => {
                  const raw = e.dataTransfer.getData('application/x-cutbench-transition');
                  setHoverCutKey(null);
                  if (!raw) return;
                  e.preventDefault();
                  try {
                    const parsed = JSON.parse(raw) as {
                      kind: TransitionKind;
                      durationMs?: number;
                    };
                    onApplyTransitionBetweenClips(
                      pair.fromClip.id,
                      pair.toClip.id,
                      parsed.kind,
                      parsed.durationMs ?? durationMs
                    );
                  } catch {
                    // Ignore malformed payload
                  }
                }}
                className={`rounded border px-2 py-1.5 text-[11px] flex items-center justify-between gap-1.5 transition-colors ${
                  hoverCutKey === cutKey
                    ? 'border-amber-400 bg-amber-500/20'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onJumpToCut(
                      pair.toClip.id,
                      pair.cutTimeMs +
                        Math.round(
                          (hasTr ? pair.toClip.transitionDurationMs : 200) * 0.5
                        )
                    )
                  }
                  className="text-left min-w-0 flex-1"
                >
                  <p className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                    {pair.fromClip.label} → {pair.toClip.label}
                  </p>
                  <p className="text-[10px] text-zinc-500 font-mono-tabular">
                    {formatTimecode(pair.cutTimeMs, project.settings.fps).slice(3)} ·{' '}
                    <span className={hasTr ? 'text-amber-500 font-semibold' : ''}>
                      {activeLabel}
                    </span>
                  </p>
                </button>
                {hasTr && (
                  <button
                    type="button"
                    aria-label={`Remove transition between ${pair.fromClip.label} and ${pair.toClip.label}`}
                    onClick={() =>
                      onApplyTransitionBetweenClips(pair.fromClip.id, pair.toClip.id, 'none')
                    }
                    className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-red-500/10 shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
