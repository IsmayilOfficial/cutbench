import React from 'react';
import { ExternalLink, ShieldCheck, X } from 'lucide-react';
import type {
  ShortcutAction,
  ShortcutMap,
  ShortcutPreset,
  ThemeMode,
} from '../core/types';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  preset: ShortcutPreset;
  shortcuts: ShortcutMap;
  onSelectPreset: (preset: ShortcutPreset) => void;
  onRebindKey: (action: ShortcutAction, combo: string) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
}

const ACTION_LABELS: Record<ShortcutAction, string> = {
  playPause: 'Play / Pause',
  shuttleBack: 'Shuttle Reverse / Slower (J)',
  shuttleStop: 'Shuttle Pause (K)',
  shuttleForward: 'Shuttle Forward / Faster (L)',
  frameBack: 'Step Back 1 Frame',
  frameForward: 'Step Forward 1 Frame',
  split: 'Split Clip at Playhead',
  copyClip: 'Copy Selected Clip',
  pasteClip: 'Paste Clip at Playhead',
  delete: 'Delete Selected Clip',
  rippleDelete: 'Ripple Delete',
  undo: 'Undo',
  redo: 'Redo',
  addMarker: 'Add Timeline Marker',
  toggleSnap: 'Toggle Magnetic Snapping',
  fullscreen: 'Fullscreen Preview',
  export: 'Open Export Dialog',
};

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  isOpen,
  onClose,
  preset,
  shortcuts,
  onSelectPreset,
  onRebindKey,
  theme,
  onChangeTheme,
}) => {
  const [capturingAction, setCapturingAction] = React.useState<ShortcutAction | null>(null);

  React.useEffect(() => {
    if (!capturingAction) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
      if (e.shiftKey) parts.push('Shift');
      if (e.altKey) parts.push('Alt');
      const keyName = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      parts.push(keyName);
      onRebindKey(capturingAction, parts.join('+'));
      setCapturingAction(null);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [capturingAction, onRebindKey]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h2 id="shortcuts-modal-title" className="font-display text-sm font-bold">
            Shortcuts, Appearance & Privacy
          </h2>
          <button
            type="button"
            aria-label="Close settings dialog"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Theme Selection */}
          <div className="space-y-2">
            <h3 className="font-semibold">Interface Theme</h3>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['dark', 'Studio Dark (Default)'],
                  ['light', 'Daylight Light'],
                  ['high-contrast', 'High Contrast'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTheme(id)}
                  className={`py-2 px-2.5 rounded border font-medium ${
                    theme === id
                      ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Shortcut Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Keyboard Preset</h3>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectPreset('capcut')}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                    preset === 'capcut'
                      ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  CapCut-Style
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPreset('premiere')}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                    preset === 'premiere'
                      ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  Premiere-Style
                </button>
              </div>
            </div>

            <div className="border border-zinc-200 dark:border-zinc-800 rounded-md divide-y divide-zinc-200 dark:divide-zinc-800">
              {(Object.keys(ACTION_LABELS) as ShortcutAction[]).map((action) => (
                <div
                  key={action}
                  className="px-3 py-2 flex items-center justify-between"
                >
                  <span>{ACTION_LABELS[action]}</span>
                  <button
                    type="button"
                    onClick={() => setCapturingAction(action)}
                    className={`px-2.5 py-1 rounded font-mono-tabular text-[11px] border ${
                      capturingAction === action
                        ? 'border-amber-500 bg-amber-500/20 text-amber-400'
                        : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950'
                    }`}
                  >
                    {capturingAction === action ? 'Press key...' : shortcuts[action]}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">Local-First Privacy & Licensing</p>
                <a
                  href="https://cutbench.ai.studio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-500 hover:text-amber-400 hover:underline"
                >
                  <span>cutbench.ai.studio</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Edits stay on your machine with 30-second autosave recovery. Desktop distribution uses MIT/Apache-2.0/BSD dependencies and LGPL-linked FFmpeg without GPL contamination or watermarks.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
