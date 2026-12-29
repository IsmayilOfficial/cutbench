import React from 'react';
import {
  Activity,
  Eye,
  EyeOff,
  Magnet,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { BeatGridState } from '../core/beatDetect';
import type { MediaAsset, TimelineClip, Track } from '../core/types';

interface BeatSyncPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  beatGrid: BeatGridState;
  tracks: Track[];
  clips: TimelineClip[];
  mediaBin: MediaAsset[];
  beatMarkerCount: number;
  durationMs: number;
  onUpdateBeatGrid: (patch: Partial<BeatGridState>) => void;
  onDetectBeats: (options?: { sourceTrackId?: string | null; sensitivity?: number }) => void;
  onSyncBeatMarkers: (mode: 'all' | 'downbeats' | 'grid') => void;
  onClearBeatMarkers: () => void;
}

export const BeatSyncPopover: React.FC<BeatSyncPopoverProps> = ({
  isOpen,
  onClose,
  beatGrid,
  tracks,
  clips,
  mediaBin,
  beatMarkerCount,
  durationMs,
  onUpdateBeatGrid,
  onDetectBeats,
  onSyncBeatMarkers,
  onClearBeatMarkers,
}) => {
  const popoverRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!popoverRef.current) return;
      const target = e.target as HTMLElement | null;
      if (popoverRef.current.contains(target)) return;
      if (target?.closest('[data-testid="beat-sync-toggle"]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Identify tracks that actually contain audio clips with waveform peaks
  const assetById = new Map<string, MediaAsset>();
  mediaBin.forEach((m) => assetById.set(m.id, m));

  const audioCapableTracks = [...tracks]
    .sort((a, b) => a.order - b.order)
    .filter((tr) =>
      clips.some((c) => {
        if (c.trackId !== tr.id) return false;
        const asset = assetById.get(c.mediaId);
        return Boolean(asset && asset.waveformPeaks.length > 0 && (tr.kind === 'audio' || asset.hasAudio));
      })
    );

  // Downsample energy envelope for compact mini-preview bar
  const previewBarCount = 64;
  const previewBars: number[] = [];
  if (beatGrid.envelope.length > 0) {
    const stride = beatGrid.envelope.length / previewBarCount;
    for (let i = 0; i < previewBarCount; i++) {
      const start = Math.floor(i * stride);
      const end = Math.max(start + 1, Math.min(beatGrid.envelope.length, Math.floor((i + 1) * stride)));
      let peak = 0;
      for (let j = start; j < end; j++) {
        if (beatGrid.envelope[j] > peak) peak = beatGrid.envelope[j];
      }
      previewBars.push(peak);
    }
  }

  const periodMs = 60000 / Math.max(40, beatGrid.bpm);
  const safeDuration = Math.max(1000, durationMs);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Audio Beat Detection and Grid Sync"
      data-testid="beat-sync-popover"
      className="cb-panel-fade-in absolute right-3 bottom-[calc(100%+6px)] z-50 w-80 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden hc-surface hc-border"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold truncate">Beat Sync &amp; Grid</span>
          {beatGrid.hasDetected && (
            <span
              data-testid="beat-sync-bpm-badge"
              className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30 text-[9.5px] font-mono-tabular font-semibold shrink-0"
            >
              {beatGrid.bpm} BPM
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label="Close beat sync popover"
          onClick={onClose}
          className="p-0.5 rounded text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="p-3 space-y-3 text-[11px]">
        {/* Source Track + One-click Detect */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="beat-source-track" className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Audio Source
            </label>
            {beatGrid.hasDetected && (
              <span className="text-[10px] font-mono-tabular text-zinc-400">
                {beatGrid.detectedBeats.length} beats · {Math.round(beatGrid.confidence * 100)}% conf
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <select
              id="beat-source-track"
              data-testid="beat-source-select"
              value={beatGrid.sourceTrackId ?? ''}
              onChange={(e) => {
                const nextSource = e.target.value || null;
                onUpdateBeatGrid({ sourceTrackId: nextSource });
                if (beatGrid.hasDetected) {
                  onDetectBeats({ sourceTrackId: nextSource });
                }
              }}
              className="flex-1 min-w-0 h-7 px-2 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[11px]"
            >
              <option value="">Auto Mix (All Audio)</option>
              {audioCapableTracks.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="beat-detect-btn"
              onClick={() =>
                onDetectBeats({
                  sourceTrackId: beatGrid.sourceTrackId,
                  sensitivity: beatGrid.sensitivity,
                })
              }
              className="h-7 px-2.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold flex items-center gap-1 shrink-0 transition-colors"
            >
              <Sparkles className="w-3 h-3" />
              <span>Detect</span>
            </button>
          </div>
        </div>

        {/* Energy Envelope & Beat Tick Preview */}
        {previewBars.length > 0 && (
          <div
            data-testid="beat-envelope-preview"
            className="relative h-10 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-950/90 px-1 py-1 flex items-end gap-[1px] overflow-hidden"
          >
            {previewBars.map((val, i) => (
              <div
                key={i}
                style={{ height: `${Math.max(6, val * 100).toFixed(0)}%` }}
                className="flex-1 rounded-t-[0.5px] bg-zinc-600/75"
              />
            ))}
            {beatGrid.detectedBeats.map((b) => {
              const pct = Math.max(0, Math.min(100, (b.timeMs / safeDuration) * 100));
              return (
                <div
                  key={b.index}
                  style={{ left: `${pct}%` }}
                  className={`pointer-events-none absolute top-0 bottom-0 w-px ${
                    b.isDownbeat ? 'bg-sky-300' : 'bg-sky-500/65'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Overlay & Snap Toggles */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="beat-grid-overlay-toggle"
            aria-pressed={beatGrid.showOverlay}
            onClick={() => onUpdateBeatGrid({ showOverlay: !beatGrid.showOverlay })}
            className={`h-7 px-2 rounded border text-[10.5px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
              beatGrid.showOverlay
                ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:border-sky-500/60'
            }`}
          >
            {beatGrid.showOverlay ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>{beatGrid.showOverlay ? 'Grid Visible' : 'Show Grid'}</span>
          </button>
          <button
            type="button"
            data-testid="beat-grid-snap-toggle"
            aria-pressed={beatGrid.snapToGrid}
            onClick={() => onUpdateBeatGrid({ snapToGrid: !beatGrid.snapToGrid })}
            className={`h-7 px-2 rounded border text-[10.5px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
              beatGrid.snapToGrid
                ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:border-amber-500/60'
            }`}
          >
            <Magnet className="w-3 h-3" />
            <span>Snap to Beat</span>
          </button>
        </div>

        {/* Sensitivity Slider */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-zinc-500 font-medium">Transient Sensitivity</span>
            <span className="font-mono-tabular text-zinc-400">
              {Math.round(beatGrid.sensitivity * 100)}%
            </span>
          </div>
          <input
            type="range"
            data-testid="beat-sensitivity-slider"
            aria-label="Beat detection sensitivity"
            min={0.15}
            max={1}
            step={0.05}
            value={beatGrid.sensitivity}
            onChange={(e) => {
              const nextSens = Number(e.target.value);
              onUpdateBeatGrid({ sensitivity: nextSens });
              if (beatGrid.hasDetected) {
                onDetectBeats({
                  sourceTrackId: beatGrid.sourceTrackId,
                  sensitivity: nextSens,
                });
              }
            }}
            className="w-full accent-sky-400 cursor-pointer"
          />
        </div>

        {/* BPM & Phase Offset Fine-Tuning */}
        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Grid Fine-Tune
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Halve tempo"
                onClick={() =>
                  onUpdateBeatGrid({
                    bpm: Math.max(40, Math.round(beatGrid.bpm / 2)),
                    showOverlay: true,
                  })
                }
                className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-sky-400 text-[9.5px] font-mono-tabular"
              >
                ½×
              </button>
              <input
                type="number"
                data-testid="beat-bpm-input"
                aria-label="Grid BPM"
                min={40}
                max={240}
                value={beatGrid.bpm}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) {
                    onUpdateBeatGrid({
                      bpm: Math.max(40, Math.min(240, Math.round(n))),
                      showOverlay: true,
                    });
                  }
                }}
                className="w-12 h-6 px-1 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-center font-mono-tabular text-[11px]"
              />
              <button
                type="button"
                title="Double tempo"
                onClick={() =>
                  onUpdateBeatGrid({
                    bpm: Math.min(240, Math.round(beatGrid.bpm * 2)),
                    showOverlay: true,
                  })
                }
                className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-sky-400 text-[9.5px] font-mono-tabular"
              >
                2×
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-500">Phase Offset</span>
              <span className="font-mono-tabular text-zinc-400">
                {beatGrid.offsetMs}ms ({Math.round(periodMs)}ms / beat)
              </span>
            </div>
            <input
              type="range"
              data-testid="beat-offset-slider"
              aria-label="Beat grid offset in milliseconds"
              min={0}
              max={Math.round(periodMs)}
              step={10}
              value={Math.max(0, Math.min(Math.round(periodMs), beatGrid.offsetMs))}
              onDoubleClick={() => onUpdateBeatGrid({ offsetMs: 0 })}
              onChange={(e) =>
                onUpdateBeatGrid({ offsetMs: Number(e.target.value), showOverlay: true })
              }
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>
        </div>

        {/* Apply to Timeline Markers */}
        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Sync to Markers
            </span>
            <span className="text-[10px] font-mono-tabular text-zinc-400">
              {beatMarkerCount} on timeline
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              data-testid="beat-sync-all-btn"
              disabled={!beatGrid.hasDetected || beatGrid.detectedBeats.length === 0}
              onClick={() => onSyncBeatMarkers('all')}
              className="h-7 px-1.5 rounded border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 disabled:opacity-40 text-[10px] font-semibold transition-colors"
            >
              All Beats
            </button>
            <button
              type="button"
              data-testid="beat-sync-downbeats-btn"
              disabled={!beatGrid.hasDetected || beatGrid.detectedBeats.length === 0}
              onClick={() => onSyncBeatMarkers('downbeats')}
              className="h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-sky-400 disabled:opacity-40 text-[10px] font-medium transition-colors"
            >
              Downbeats
            </button>
            <button
              type="button"
              data-testid="beat-sync-grid-btn"
              onClick={() => onSyncBeatMarkers('grid')}
              className="h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-sky-400 text-[10px] font-medium transition-colors"
            >
              Uniform Grid
            </button>
          </div>
          {beatMarkerCount > 0 && (
            <button
              type="button"
              data-testid="beat-clear-markers-btn"
              onClick={onClearBeatMarkers}
              className="w-full h-6 rounded border border-zinc-200 dark:border-zinc-800 hover:border-red-500/60 hover:text-red-400 text-zinc-500 text-[10px] flex items-center justify-center gap-1 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear Beat Markers</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
