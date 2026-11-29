import React from 'react';
import {
  Activity,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from 'lucide-react';
import { formatTimecode } from '../core/timeline';
import type {
  CutbenchProject,
  SafeZonePreset,
  WorkspaceMode,
} from '../core/types';
import {
  type MediaElementCache,
  renderProjectFrame,
} from '../engine/compositor';
import {
  computeScopesFromCanvas,
  drawScopeCanvas,
} from '../engine/scopes';

interface PreviewStageProps {
  project: CutbenchProject;
  playheadMs: number;
  durationMs: number;
  isPlaying: boolean;
  loopEnabled: boolean;
  safeZone: SafeZonePreset;
  workspaceMode: WorkspaceMode;
  mediaCache: MediaElementCache;
  mediaTick: number;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onSeek: (ms: number) => void;
  onChangeSafeZone: (preset: SafeZonePreset) => void;
  onToggleProxyMode: () => void;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  project,
  playheadMs,
  durationMs,
  isPlaying,
  loopEnabled,
  safeZone,
  workspaceMode,
  mediaCache,
  mediaTick,
  onTogglePlay,
  onToggleLoop,
  onSeek,
  onChangeSafeZone,
  onToggleProxyMode,
}) => {
  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const scopeCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const [showScopes, setShowScopes] = React.useState(false);
  const [scopeMode, setScopeMode] = React.useState<'histogram' | 'waveform' | 'vectorscope'>('histogram');
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const proxyScale = project.settings.proxyMode === 'always' ? 0.5 : 1;

  // Render frame onto preview canvas whenever project, playhead, safeZone, or media loads
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Internal logical render size capped for responsive 60fps software/iGPU playback
    const maxDim = project.settings.proxyMode === 'always' ? 640 : 1280;
    const aspect = project.settings.width / project.settings.height;
    const renderW = aspect >= 1 ? maxDim : Math.round(maxDim * aspect);
    const renderH = aspect >= 1 ? Math.round(maxDim / aspect) : maxDim;

    if (canvas.width !== renderW || canvas.height !== renderH) {
      canvas.width = renderW;
      canvas.height = renderH;
    }

    renderProjectFrame(ctx, project, playheadMs, mediaCache, {
      safeZone,
      proxyScale,
    });

    if (workspaceMode === 'advanced' && showScopes && scopeCanvasRef.current) {
      const data = computeScopesFromCanvas(canvas);
      if (data) {
        drawScopeCanvas(scopeCanvasRef.current, data, scopeMode);
      }
    }
  }, [project, playheadMs, safeZone, mediaCache, mediaTick, workspaceMode, showScopes, scopeMode, proxyScale]);

  const handleToggleFullscreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      stageRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  React.useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const frameStepMs = Math.round(1000 / project.settings.fps);

  return (
    <section
      ref={stageRef}
      aria-label="Video preview player"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-zinc-100 dark:bg-zinc-950 hc-surface"
    >
      {/* Preview Toolbar */}
      <div className="h-9 px-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs shrink-0 hc-border">
        <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          <span className="font-mono-tabular">
            {project.settings.width}x{project.settings.height}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{project.settings.fps} fps</span>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Safe zone guide"
            value={safeZone}
            onChange={(e) => onChangeSafeZone(e.target.value as SafeZonePreset)}
            className="h-6 px-2 text-[11px] rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 outline-none"
          >
            <option value="none">Safe Zones: Off</option>
            <option value="tiktok">TikTok Safe Zone</option>
            <option value="reels">Instagram Reels</option>
            <option value="shorts">YouTube Shorts</option>
            <option value="broadcast">16:9 Broadcast</option>
          </select>

          <button
            type="button"
            onClick={onToggleProxyMode}
            title="Toggle lightweight 540p/720p proxy preview for 4 GB RAM PCs"
            className={`h-6 px-2 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
              project.settings.proxyMode === 'always'
                ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Proxy: {project.settings.proxyMode === 'always' ? 'On' : 'Auto'}
          </button>

          {workspaceMode === 'advanced' && (
            <button
              type="button"
              onClick={() => setShowScopes((s) => !s)}
              className={`h-6 px-2 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                showScopes
                  ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Activity className="w-3 h-3" />
              <span>Scopes</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Canvas Stage + Optional Scopes Side-Panel */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 gap-3 overflow-hidden relative">
        <div
          className="relative flex items-center justify-center max-w-full max-h-full rounded-md overflow-hidden border border-zinc-300 dark:border-zinc-800 bg-black shadow-lg"
          style={{
            aspectRatio: `${project.settings.width} / ${project.settings.height}`,
            height: project.settings.width >= project.settings.height ? '100%' : '100%',
            width: project.settings.width >= project.settings.height ? 'auto' : 'auto',
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            className="w-full h-full object-contain block"
          />
        </div>

        {workspaceMode === 'advanced' && showScopes && (
          <div className="w-56 shrink-0 h-full max-h-64 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-1">
              {(['histogram', 'waveform', 'vectorscope'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setScopeMode(mode)}
                  className={`flex-1 py-1 text-[10px] font-medium rounded capitalize ${
                    scopeMode === mode
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {mode === 'vectorscope' ? 'Vector' : mode}
                </button>
              ))}
            </div>
            <canvas
              ref={scopeCanvasRef}
              width={200}
              height={150}
              data-testid="scopes-canvas"
              className="w-full flex-1 rounded bg-zinc-950 border border-zinc-800"
            />
          </div>
        )}
      </div>

      {/* Transport Controls */}
      <div className="h-11 px-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between gap-4 shrink-0 hc-surface hc-border">
        <div className="flex items-center gap-2 font-mono-tabular text-xs">
          <span className="text-amber-500 font-semibold" data-testid="playhead-timecode">
            {formatTimecode(playheadMs, project.settings.fps)}
          </span>
          <span className="text-zinc-400">/</span>
          <span className="text-zinc-500">
            {formatTimecode(durationMs, project.settings.fps)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Jump to start"
            onClick={() => onSeek(0)}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Step back one frame"
            onClick={() => onSeek(Math.max(0, playheadMs - frameStepMs))}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <StepBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause playback' : 'Play timeline'}
            onClick={onTogglePlay}
            className="w-8 h-8 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 flex items-center justify-center transition-colors mx-1"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            type="button"
            aria-label="Step forward one frame"
            onClick={() => onSeek(Math.min(durationMs, playheadMs + frameStepMs))}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Jump to end"
            onClick={() => onSeek(durationMs)}
            className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Toggle loop playback"
            onClick={onToggleLoop}
            className={`p-1.5 rounded transition-colors ${
              loopEnabled
                ? 'text-amber-500 bg-amber-500/10'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Toggle fullscreen preview"
            onClick={handleToggleFullscreen}
            className="p-1.5 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
