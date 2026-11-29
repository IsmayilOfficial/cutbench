import React from 'react';
import {
  Download,
  Keyboard,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Moon,
  Undo2,
  FolderOpen,
  Save,
} from 'lucide-react';
import type {
  AspectPreset,
  ThemeMode,
  WorkspaceMode,
} from '../core/types';

interface TopBarProps {
  projectName: string;
  onRenameProject: (name: string) => void;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  aspectPreset: AspectPreset;
  onChangeAspect: (preset: AspectPreset) => void;
  fps: 24 | 30 | 60;
  onChangeFps: (fps: 24 | 30 | 60) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  theme: ThemeMode;
  onCycleTheme: () => void;
  lastSavedLabel: string;
  onSaveProjectFile: () => void;
  onLoadProjectFile: (file: File) => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  onRenameProject,
  workspaceMode,
  onChangeWorkspaceMode,
  aspectPreset,
  onChangeAspect,
  fps,
  onChangeFps,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  theme,
  onCycleTheme,
  lastSavedLabel,
  onSaveProjectFile,
  onLoadProjectFile,
  onOpenShortcuts,
  onOpenExport,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  return (
    <header className="h-12 px-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between gap-4 shrink-0 hc-surface hc-border">
      {/* Zone 1: Brand + Editable Project Title */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="font-display text-sm font-bold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap shrink-0">
          Cutbench
        </span>
        <span className="text-zinc-300 dark:text-zinc-700 shrink-0" aria-hidden="true">
          /
        </span>
        <input
          type="text"
          aria-label="Project name"
          value={projectName}
          onChange={(e) => onRenameProject(e.target.value)}
          className="bg-transparent text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-transparent hover:border-zinc-300 dark:hover:border-zinc-700 focus:border-amber-500 rounded px-2 py-1 outline-none w-44 truncate"
        />
        <span className="hidden xl:inline text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap font-mono-tabular">
          {lastSavedLabel}
        </span>
      </div>

      {/* Zone 2: Mode Switch, Aspect Ratio, Undo/Redo */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          role="group"
          aria-label="Workspace mode"
          className="flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
        >
          <button
            type="button"
            onClick={() => onChangeWorkspaceMode('beginner')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              workspaceMode === 'beginner'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Beginner
          </button>
          <button
            type="button"
            onClick={() => onChangeWorkspaceMode('advanced')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              workspaceMode === 'advanced'
                ? 'bg-white dark:bg-zinc-800 text-amber-600 dark:text-amber-400 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Advanced</span>
          </button>
        </div>

        <select
          aria-label="Aspect ratio preset"
          value={aspectPreset}
          onChange={(e) => onChangeAspect(e.target.value as AspectPreset)}
          className="h-7 px-2 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 outline-none focus:border-amber-500"
        >
          <option value="16:9">16:9 Landscape</option>
          <option value="9:16">9:16 Vertical</option>
          <option value="1:1">1:1 Square</option>
          <option value="4:5">4:5 Portrait</option>
          <option value="custom">Custom</option>
        </select>

        <select
          aria-label="Timeline frame rate"
          value={fps}
          onChange={(e) => onChangeFps(Number(e.target.value) as 24 | 30 | 60)}
          className="h-7 px-2 text-xs rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 outline-none focus:border-amber-500 font-mono-tabular"
        >
          <option value={24}>24 fps</option>
          <option value={30}>30 fps</option>
          <option value={60}>60 fps</option>
        </select>

        <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-800 mx-1" />

        <button
          type="button"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={!canUndo}
          onClick={onUndo}
          className="p-1.5 rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:pointer-events-none"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          disabled={!canRedo}
          onClick={onRedo}
          className="p-1.5 rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:pointer-events-none"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Zone 3: Project IO, Theme, Shortcuts, Primary Export CTA */}
      <div className="flex items-center gap-1.5 shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.cutbench.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onLoadProjectFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          aria-label="Open project file"
          title="Open .cutbench.json"
          onClick={() => fileInputRef.current?.click()}
          className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <FolderOpen className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Download project JSON"
          title="Save .cutbench.json"
          onClick={onSaveProjectFile}
          className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <Save className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label={`Switch theme (current: ${theme})`}
          title={`Theme: ${theme}`}
          onClick={onCycleTheme}
          className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          {theme === 'light' ? (
            <Sun className="w-3.5 h-3.5" />
          ) : theme === 'high-contrast' ? (
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5" />
          )}
        </button>
        <button
          type="button"
          aria-label="Keyboard shortcuts and settings"
          title="Shortcuts & Preferences"
          onClick={onOpenShortcuts}
          className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="ml-1 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
