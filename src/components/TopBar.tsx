import React from 'react';
import {
  Cpu,
  Download,
  ExternalLink,
  FilePlus2,
  Keyboard,
  Loader2,
  PanelRight,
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
  ProjectSettings,
  ProxyJob,
  ThemeMode,
  WorkspaceMode,
} from '../core/types';
import { ProxyTasksPopover } from './ProxyTasksPopover';

interface TopBarProps {
  projectName: string;
  onRenameProject: (name: string) => void;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  aspectPreset: AspectPreset;
  canvasWidth: number;
  canvasHeight: number;
  onChangeAspect: (preset: AspectPreset) => void;
  onChangeCustomDimensions: (width: number, height: number) => void;
  fps: 24 | 30 | 60;
  onChangeFps: (fps: 24 | 30 | 60) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  theme: ThemeMode;
  onCycleTheme: () => void;
  lastSavedLabel: string;
  onNewProject: () => void;
  onSaveProjectFile: () => void;
  onOpenProjectsModal: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
  proxyJobs: ProxyJob[];
  proxyMode: ProjectSettings['proxyMode'];
  onChangeProxyMode: (mode: ProjectSettings['proxyMode']) => void;
  onCancelProxyJob: (jobId: string) => void;
  onRetryProxyJob: (mediaId: string) => void;
  onClearFinishedProxyJobs: () => void;
  showInspector?: boolean;
  onToggleInspector?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  onRenameProject,
  workspaceMode,
  onChangeWorkspaceMode,
  aspectPreset,
  canvasWidth,
  canvasHeight,
  onChangeAspect,
  onChangeCustomDimensions,
  fps,
  onChangeFps,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  theme,
  onCycleTheme,
  lastSavedLabel,
  onNewProject,
  onSaveProjectFile,
  onOpenProjectsModal,
  onOpenShortcuts,
  onOpenExport,
  proxyJobs,
  proxyMode,
  onChangeProxyMode,
  onCancelProxyJob,
  onRetryProxyJob,
  onClearFinishedProxyJobs,
  showInspector = true,
  onToggleInspector,
}) => {
  const [proxyPopoverOpen, setProxyPopoverOpen] = React.useState(false);
  const activeProxyJob = proxyJobs.find((j) => j.status === 'generating');
  const queuedProxyCount = proxyJobs.filter(
    (j) => j.status === 'queued' || j.status === 'generating'
  ).length;
  const completedProxyCount = proxyJobs.filter((j) => j.status === 'completed').length;

  return (
    <header className="h-12 px-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between gap-4 shrink-0 hc-surface hc-border">
      {/* Zone 1: Brand + Editable Project Title */}
      <div className="flex items-center gap-3 min-w-0">
        <a
          href="https://cutbench.ai.studio"
          target="_blank"
          rel="noopener noreferrer"
          title="Open Cutbench Live (https://cutbench.ai.studio)"
          className="font-display text-sm font-bold tracking-tight text-zinc-950 dark:text-zinc-50 hover:text-amber-500 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1"
        >
          <span>Cutbench</span>
          <ExternalLink className="w-3 h-3 opacity-60" aria-hidden="true" />
        </a>
        <span className="text-zinc-300 dark:text-zinc-700 shrink-0" aria-hidden="true">
          /
        </span>
        <input
          type="text"
          aria-label="Project name"
          value={projectName}
          onChange={(e) => onRenameProject(e.target.value)}
          className="bg-transparent text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-transparent hover:border-zinc-300 dark:hover:border-zinc-700 focus:border-amber-500 rounded px-2 py-1 outline-none w-40 truncate"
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

        {aspectPreset === 'custom' && (
          <div className="flex items-center gap-1">
            <input
              type="number"
              aria-label="Custom canvas width"
              min={256}
              max={3840}
              step={2}
              value={canvasWidth}
              onChange={(e) => onChangeCustomDimensions(Number(e.target.value), canvasHeight)}
              className="w-14 h-7 px-1.5 text-[11px] rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono-tabular outline-none focus:border-amber-500"
            />
            <span className="text-[10px] text-zinc-500">×</span>
            <input
              type="number"
              aria-label="Custom canvas height"
              min={256}
              max={3840}
              step={2}
              value={canvasHeight}
              onChange={(e) => onChangeCustomDimensions(canvasWidth, Number(e.target.value))}
              className="w-14 h-7 px-1.5 text-[11px] rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono-tabular outline-none focus:border-amber-500"
            />
          </div>
        )}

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
          title="Redo (Ctrl+Y)"
          disabled={!canRedo}
          onClick={onRedo}
          className="p-1.5 rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:pointer-events-none"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Zone 3: Project IO, Theme, Shortcuts, Primary Export CTA */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          aria-label="New blank project"
          title="New Project"
          onClick={onNewProject}
          className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Open project manager"
          title="Open Saved Project (IndexedDB / JSON)"
          onClick={onOpenProjectsModal}
          className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          <FolderOpen className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Save project to IndexedDB"
          title="Save Project (IndexedDB)"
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

        {onToggleInspector && (
          <button
            type="button"
            data-testid="toggle-inspector-btn"
            aria-label="Toggle inspector panel"
            aria-pressed={showInspector}
            title={showInspector ? 'Hide Inspector Panel' : 'Show Inspector Panel'}
            onClick={onToggleInspector}
            className={`p-1.5 rounded-md border transition-colors ${
              showInspector
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-500'
                : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="relative">
          <button
            type="button"
            aria-label="Background proxy tasks"
            data-testid="proxy-queue-button"
            title="Background 4K Proxy Queue"
            onClick={() => setProxyPopoverOpen((v) => !v)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
              queuedProxyCount > 0
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-400'
                : completedProxyCount > 0
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            {queuedProxyCount > 0 ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="font-mono-tabular">
                  Proxies {activeProxyJob ? `${activeProxyJob.progress}%` : queuedProxyCount}
                </span>
              </>
            ) : (
              <>
                <Cpu className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">
                  {completedProxyCount > 0 ? `Proxies (${completedProxyCount})` : 'Proxies'}
                </span>
              </>
            )}
          </button>

          <ProxyTasksPopover
            isOpen={proxyPopoverOpen}
            onClose={() => setProxyPopoverOpen(false)}
            jobs={proxyJobs}
            proxyMode={proxyMode}
            onChangeProxyMode={onChangeProxyMode}
            onCancelJob={onCancelProxyJob}
            onRetryJob={onRetryProxyJob}
            onClearFinished={onClearFinishedProxyJobs}
          />
        </div>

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
