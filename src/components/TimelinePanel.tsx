import React from 'react';
import {
  Bookmark,
  ClipboardPaste,
  Copy,
  FlipHorizontal,
  Layers,
  Lock,
  Magnet,
  MousePointer,
  Scissors,
  SlidersHorizontal,
  Snowflake,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatTimecode, getProjectDurationMs } from '../core/timeline';
import {
  findAdjacentClipPairs,
  findNearestAdjacentPairAtTime,
  TRANSITION_PRESETS,
} from '../core/transitions';
import type {
  CutbenchProject,
  EditTool,
  TimelineClip,
  TrackKind,
  TransitionKind,
  WorkspaceMode,
} from '../core/types';

interface TimelinePanelProps {
  project: CutbenchProject;
  playheadMs: number;
  selectedClipIds: string[];
  editTool: EditTool;
  zoomPxPerSec: number;
  workspaceMode: WorkspaceMode;
  hasCopiedClip: boolean;
  onSelectTool: (tool: EditTool) => void;
  onChangeZoom: (pxPerSec: number) => void;
  onSeek: (ms: number) => void;
  onSelectClip: (clipId: string, multi: boolean) => void;
  onSplitAtPlayhead: () => void;
  onCopySelectedClip: () => void;
  onPasteClipAtPlayhead: () => void;
  onDeleteSelected: (ripple: boolean) => void;
  onDeleteGaps: () => void;
  onFreezeFrame: () => void;
  onToggleReverse: () => void;
  onCompoundSelected: () => void;
  onUnnestSelected: () => void;
  onAddMarker: () => void;
  onToggleSnap: () => void;
  showAudioMixer?: boolean;
  onToggleAudioMixer?: () => void;
  onToggleTrackFlag: (trackId: string, flag: 'muted' | 'solo' | 'locked') => void;
  onCycleTrackHeight: (trackId: string) => void;
  onAddTrack: (kind: TrackKind) => void;
  onMoveClip: (clipId: string, nextStartMs: number, nextTrackId: string) => void;
  onCommitClipMove: (clipId: string, origStartMs: number, origTrackId: string) => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', deltaMs: number) => void;
  onSlipOrSlideClip: (clipId: string, deltaMs: number) => void;
  onDropAssetOnTrack: (assetId: string, trackId: string, timeMs: number) => void;
  onDropEffectOnClip: (
    clipId: string,
    payload:
      | { kind: 'chain'; presetId: string; mode: 'replace' | 'append' }
      | { kind: 'single'; effect: { kind: TimelineClip['effects'][number]['kind']; label: string; defaultIntensity: number } }
      | { kind: 'lut'; lutId: string }
  ) => void;
  onDropTransitionBetweenClips: (
    fromClipId: string,
    toClipId: string,
    kind: TransitionKind,
    durationMs?: number
  ) => void;
  onSelectTransitionCut: (toClipId: string, seekTimeMs: number) => void;
  onSplitClipDirect: (clipId: string, splitMs: number) => void;
}

function getTransitionShortCode(kind: TransitionKind): string {
  switch (kind) {
    case 'cross-dissolve':
      return 'DX';
    case 'fade-black':
      return 'FB';
    case 'wipe-left':
      return 'W→';
    case 'wipe-right':
      return '←W';
    case 'wipe-up':
      return 'W↑';
    case 'slide-left':
      return 'S←';
    case 'slide-right':
      return '→S';
    case 'whip-pan':
      return 'WP';
    case 'zoom-cut':
      return 'ZM';
    default:
      return '';
  }
}

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  project,
  playheadMs,
  selectedClipIds,
  editTool,
  zoomPxPerSec,
  workspaceMode,
  hasCopiedClip,
  onSelectTool,
  onChangeZoom,
  onSeek,
  onSelectClip,
  onSplitAtPlayhead,
  onCopySelectedClip,
  onPasteClipAtPlayhead,
  onDeleteSelected,
  onDeleteGaps,
  onFreezeFrame,
  onToggleReverse,
  onCompoundSelected,
  onUnnestSelected,
  onAddMarker,
  onToggleSnap,
  showAudioMixer = false,
  onToggleAudioMixer,
  onToggleTrackFlag,
  onCycleTrackHeight,
  onAddTrack,
  onMoveClip,
  onCommitClipMove,
  onTrimClip,
  onSlipOrSlideClip,
  onDropAssetOnTrack,
  onDropEffectOnClip,
  onDropTransitionBetweenClips,
  onSelectTransitionCut,
  onSplitClipDirect,
}) => {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [dropTargetClipId, setDropTargetClipId] = React.useState<string | null>(null);
  const [dropTargetSeamKey, setDropTargetSeamKey] = React.useState<string | null>(null);
  const durationMs = Math.max(15000, getProjectDurationMs(project.clips) + 4000);
  const timelineWidthPx = Math.max(820, Math.round((durationMs / 1000) * zoomPxPerSec));

  const dragStateRef = React.useRef<{
    kind: 'move' | 'trim-left' | 'trim-right' | 'scrub' | 'slip-slide';
    clipId?: string;
    startX: number;
    origStartMs?: number;
    origTrackId?: string;
    lastAppliedDeltaMs?: number;
  } | null>(null);

  const msToPx = (ms: number) => (ms / 1000) * zoomPxPerSec;
  const pxToMs = (px: number) => Math.max(0, (px / zoomPxPerSec) * 1000);

  React.useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const st = dragStateRef.current;
      if (!st) return;

      if (st.kind === 'scrub' && scrollRef.current) {
        const rect = scrollRef.current.getBoundingClientRect();
        const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
        onSeek(pxToMs(relX));
        return;
      }

      const dx = e.clientX - st.startX;
      const deltaMs = (dx / zoomPxPerSec) * 1000;

      if (st.kind === 'move' && st.clipId && st.origStartMs !== undefined && st.origTrackId) {
        onMoveClip(st.clipId, Math.max(0, st.origStartMs + deltaMs), st.origTrackId);
      } else if (
        (st.kind === 'trim-left' || st.kind === 'trim-right') &&
        st.clipId
      ) {
        const prevDelta = st.lastAppliedDeltaMs ?? 0;
        const stepDelta = deltaMs - prevDelta;
        if (Math.abs(stepDelta) >= 20) {
          onTrimClip(st.clipId, st.kind === 'trim-left' ? 'left' : 'right', stepDelta);
          st.lastAppliedDeltaMs = deltaMs;
        }
      } else if (st.kind === 'slip-slide' && st.clipId) {
        const prevDelta = st.lastAppliedDeltaMs ?? 0;
        const stepDelta = deltaMs - prevDelta;
        if (Math.abs(stepDelta) >= 25) {
          onSlipOrSlideClip(st.clipId, stepDelta);
          st.lastAppliedDeltaMs = deltaMs;
        }
      }
    };

    const onMouseUp = () => {
      const st = dragStateRef.current;
      if (st?.kind === 'move' && st.clipId && st.origStartMs !== undefined && st.origTrackId) {
        onCommitClipMove(st.clipId, st.origStartMs, st.origTrackId);
      }
      dragStateRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [zoomPxPerSec, onSeek, onMoveClip, onCommitClipMove, onTrimClip, onSlipOrSlideClip]);

  const orderedTracks = [...project.tracks].sort((a, b) => a.order - b.order);

  const selectedCompound =
    selectedClipIds.length === 1 &&
    project.mediaBin.find(
      (m) =>
        m.id ===
        project.clips.find((c) => c.id === selectedClipIds[0])?.mediaId
    )?.kind === 'compound';

  const rulerStepSec = zoomPxPerSec >= 90 ? 1 : zoomPxPerSec >= 45 ? 2 : 5;
  const rulerTicks: number[] = [];
  for (let s = 0; s <= Math.ceil(durationMs / 1000); s += rulerStepSec) {
    rulerTicks.push(s);
  }

  const getTrackHeightPx = (mode: 'compact' | 'standard' | 'expanded') =>
    mode === 'compact' ? 38 : mode === 'expanded' ? 76 : 54;

  const tools: Array<{ id: EditTool; label: string; proOnly?: boolean }> = [
    { id: 'select', label: 'Select' },
    { id: 'razor', label: 'Razor' },
    { id: 'ripple', label: 'Ripple' },
    { id: 'roll', label: 'Roll', proOnly: true },
    { id: 'slip', label: 'Slip', proOnly: true },
    { id: 'slide', label: 'Slide', proOnly: true },
  ];

  const getClipColorClasses = (kind: TrackKind, isSelected: boolean) => {
    if (isSelected) {
      return 'border-amber-400 bg-amber-500/20 text-zinc-950 dark:text-zinc-50 ring-1 ring-amber-400';
    }
    switch (kind) {
      case 'video':
        return 'border-sky-600/50 bg-sky-900/45 text-sky-50';
      case 'audio':
        return 'border-emerald-600/50 bg-emerald-900/45 text-emerald-50';
      case 'text':
        return 'border-violet-500/50 bg-violet-900/45 text-violet-50';
      case 'adjustment':
        return 'border-amber-500/50 bg-amber-900/40 text-amber-50';
      default:
        return 'border-zinc-600 bg-zinc-800 text-zinc-100';
    }
  };

  return (
    <section
      aria-label="Multi-track timeline"
      className="h-72 shrink-0 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex flex-col select-none hc-surface hc-border"
    >
      {/* Timeline Action Toolbar */}
      <div className="h-10 px-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0 overflow-x-auto hc-border">
        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center p-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            {tools
              .filter((t) => workspaceMode === 'advanced' || !t.proOnly)
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTool(t.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                    editTool === t.id
                      ? 'bg-white dark:bg-zinc-800 text-amber-600 dark:text-amber-400 shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {t.id === 'select' && <MousePointer className="w-3 h-3" />}
                  {t.id === 'razor' && <Scissors className="w-3 h-3" />}
                  <span>{t.label}</span>
                </button>
              ))}
          </div>

          <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-800 mx-1" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Split clip at playhead (S)"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Scissors className="w-3 h-3" />
            <span>Split</span>
          </button>

          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={onCopySelectedClip}
            title="Copy selected clip (Ctrl+C)"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Copy className="w-3 h-3" />
            <span>Copy</span>
          </button>

          <button
            type="button"
            disabled={!hasCopiedClip}
            onClick={onPasteClipAtPlayhead}
            title="Paste clip at playhead (Ctrl+V)"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <ClipboardPaste className="w-3 h-3" />
            <span>Paste</span>
          </button>

          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={() => onDeleteSelected(editTool === 'ripple')}
            title="Delete selected clip"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-red-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete</span>
          </button>

          <button
            type="button"
            onClick={onDeleteGaps}
            title="Close gaps on selected track"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[11px] font-medium whitespace-nowrap"
          >
            Close Gaps
          </button>

          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={onFreezeFrame}
            title="Insert 2s freeze frame at playhead"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Snowflake className="w-3 h-3" />
            <span>Freeze</span>
          </button>

          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={onToggleReverse}
            title="Reverse clip playback"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <FlipHorizontal className="w-3 h-3" />
            <span>Reverse</span>
          </button>

          {workspaceMode === 'advanced' && (
            <>
              <button
                type="button"
                disabled={selectedClipIds.length < 2 && !selectedCompound}
                onClick={selectedCompound ? onUnnestSelected : onCompoundSelected}
                className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
              >
                <Layers className="w-3 h-3" />
                <span>{selectedCompound ? 'Unnest' : 'Compound'}</span>
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onAddMarker}
            title="Add marker at playhead (M)"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Bookmark className="w-3 h-3 text-amber-500" />
            <span>Marker</span>
          </button>

          <button
            type="button"
            aria-label="Toggle magnetic snapping"
            onClick={onToggleSnap}
            className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
              project.settings.snapEnabled
                ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
            }`}
          >
            <Magnet className="w-3 h-3" />
            <span>Snap</span>
          </button>

          {onToggleAudioMixer && (
            <button
              type="button"
              data-testid="toggle-audio-mixer-btn"
              aria-label="Toggle audio mixer panel"
              aria-pressed={showAudioMixer}
              onClick={onToggleAudioMixer}
              className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                showAudioMixer
                  ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Mixer</span>
            </button>
          )}

          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              aria-label="Zoom out timeline"
              onClick={() => onChangeZoom(Math.max(20, zoomPxPerSec - 15))}
              className="p-1 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              aria-label="Timeline zoom"
              min={20}
              max={180}
              value={zoomPxPerSec}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="w-20 accent-amber-500"
            />
            <button
              type="button"
              aria-label="Zoom in timeline"
              onClick={() => onChangeZoom(Math.min(180, zoomPxPerSec + 15))}
              className="p-1 rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <select
            aria-label="Add track"
            value=""
            onChange={(e) => {
              if (e.target.value) {
                onAddTrack(e.target.value as TrackKind);
                e.target.value = '';
              }
            }}
            className="h-6 px-2 text-[11px] rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
          >
            <option value="">+ Track</option>
            <option value="video">Video Track</option>
            <option value="audio">Audio Track</option>
            <option value="text">Text Track</option>
            <option value="adjustment">Adjustment Layer</option>
          </select>
        </div>
      </div>

      {/* Track Headers + Scrollable Lanes */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Track Headers Column */}
        <div className="w-44 shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex flex-col overflow-y-auto">
          <div className="h-7 border-b border-zinc-200 dark:border-zinc-800 px-2.5 flex items-center text-[11px] font-medium text-zinc-500 shrink-0">
            Tracks ({orderedTracks.length})
          </div>
          {orderedTracks.map((track) => (
            <div
              key={track.id}
              style={{ height: `${getTrackHeightPx(track.heightMode)}px` }}
              className="px-2 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-1 shrink-0"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                  {track.name}
                </p>
                <button
                  type="button"
                  onClick={() => onCycleTrackHeight(track.id)}
                  className="text-[10px] text-zinc-500 hover:text-amber-500"
                >
                  {track.heightMode}
                </button>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  aria-label={`Mute ${track.name}`}
                  onClick={() => onToggleTrackFlag(track.id, 'muted')}
                  className={`p-1 rounded ${
                    track.muted ? 'text-red-500 bg-red-500/10' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  aria-label={`Solo ${track.name}`}
                  onClick={() => onToggleTrackFlag(track.id, 'solo')}
                  className={`px-1 py-0.5 rounded text-[10px] font-bold ${
                    track.solo ? 'text-amber-400 bg-amber-500/20' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  S
                </button>
                <button
                  type="button"
                  aria-label={`Lock ${track.name}`}
                  onClick={() => onToggleTrackFlag(track.id, 'locked')}
                  className={`p-1 rounded ${
                    track.locked ? 'text-amber-500' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Right Scrollable Ruler & Lanes */}
        <div ref={scrollRef} className="flex-1 overflow-auto relative bg-zinc-950/95">
          <div style={{ width: `${timelineWidthPx}px` }} className="relative min-h-full">
            {/* Timecode Ruler + Markers */}
            <div
              role="slider"
              aria-label="Timeline scrub ruler"
              aria-valuemin={0}
              aria-valuemax={durationMs}
              aria-valuenow={Math.round(playheadMs)}
              tabIndex={0}
              onMouseDown={(e) => {
                if (!scrollRef.current) return;
                const rect = scrollRef.current.getBoundingClientRect();
                const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                onSeek(pxToMs(relX));
                dragStateRef.current = { kind: 'scrub', startX: e.clientX };
              }}
              className="h-7 border-b border-zinc-800 bg-zinc-900 relative cursor-ew-resize"
            >
              {rulerTicks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${msToPx(sec * 1000)}px` }}
                  className="absolute top-0 bottom-0 border-l border-zinc-700/70 pl-1 text-[10px] text-zinc-400 font-mono-tabular flex items-center"
                >
                  {formatTimecode(sec * 1000, project.settings.fps).slice(3, 8)}
                </div>
              ))}
              {project.markers.map((mk) => (
                <button
                  key={mk.id}
                  type="button"
                  title={`${mk.label} (${formatTimecode(mk.timeMs, project.settings.fps)})`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(mk.timeMs);
                  }}
                  style={{ left: `${msToPx(mk.timeMs)}px`, backgroundColor: mk.color }}
                  className="absolute bottom-0.5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 rounded-[1px]"
                />
              ))}
            </div>

            {/* Track Lanes */}
            {orderedTracks.map((track) => {
              const trackClips = project.clips.filter((c) => c.trackId === track.id);
              const adjacentPairs =
                track.kind !== 'audio' ? findAdjacentClipPairs(trackClips, track.id) : [];
              const hPx = getTrackHeightPx(track.heightMode);

              const parseTransitionDrop = (
                dt: DataTransfer
              ): { kind: TransitionKind; durationMs?: number } | null => {
                const raw = dt.getData('application/x-cutbench-transition');
                if (raw) {
                  try {
                    return JSON.parse(raw) as {
                      kind: TransitionKind;
                      durationMs?: number;
                    };
                  } catch {
                    return null;
                  }
                }
                const plain = dt.getData('text/plain') as TransitionKind;
                if (TRANSITION_PRESETS.some((p) => p.kind === plain)) {
                  return { kind: plain };
                }
                return null;
              };

              return (
                <div
                  key={track.id}
                  data-testid={`track-lane-${track.id}`}
                  style={{ height: `${hPx}px` }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (
                      !track.locked &&
                      track.kind !== 'audio' &&
                      e.dataTransfer.types.includes('application/x-cutbench-transition') &&
                      scrollRef.current
                    ) {
                      const rect = scrollRef.current.getBoundingClientRect();
                      const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                      const pair = findNearestAdjacentPairAtTime(
                        trackClips,
                        track.id,
                        pxToMs(relX),
                        1200
                      );
                      setDropTargetSeamKey(
                        pair ? `${pair.fromClip.id}-${pair.toClip.id}` : null
                      );
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDropTargetSeamKey(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (
                      !track.locked &&
                      track.kind !== 'audio' &&
                      e.dataTransfer.types.includes('application/x-cutbench-transition') &&
                      scrollRef.current
                    ) {
                      const parsed = parseTransitionDrop(e.dataTransfer);
                      setDropTargetSeamKey(null);
                      if (parsed) {
                        const rect = scrollRef.current.getBoundingClientRect();
                        const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                        const pair = findNearestAdjacentPairAtTime(
                          trackClips,
                          track.id,
                          pxToMs(relX),
                          1200
                        );
                        if (pair) {
                          onDropTransitionBetweenClips(
                            pair.fromClip.id,
                            pair.toClip.id,
                            parsed.kind,
                            parsed.durationMs
                          );
                          return;
                        }
                      }
                    }

                    const assetId = e.dataTransfer.getData('application/x-cutbench-asset');
                    if (!assetId || !scrollRef.current) return;
                    const rect = scrollRef.current.getBoundingClientRect();
                    const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                    onDropAssetOnTrack(assetId, track.id, pxToMs(relX));
                  }}
                  className={`relative border-b border-zinc-800/80 ${
                    track.locked ? 'opacity-60' : ''
                  }`}
                >
                  {trackClips.map((clip: TimelineClip) => {
                    const isSelected = selectedClipIds.includes(clip.id);
                    const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
                    const kfCount = Object.values(clip.keyframes).reduce(
                      (sum, arr) => sum + (arr?.length ?? 0),
                      0
                    );
                    const leftPx = msToPx(clip.startMs);
                    const widthPx = Math.max(26, msToPx(clip.durationMs));
                    const isFxDropTarget = dropTargetClipId === clip.id;
                    const activeFxCount = clip.effects.filter((fx) => fx.enabled).length;
                    const hasLut = Boolean(clip.color.lutId);

                    const hasEffectPayload = (dt: DataTransfer) =>
                      dt.types.includes('application/x-cutbench-effect-chain') ||
                      dt.types.includes('application/x-cutbench-single-effect') ||
                      dt.types.includes('application/x-cutbench-lut');

                    return (
                      <div
                        key={clip.id}
                        data-testid={`timeline-clip-${clip.id}`}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        onDragOver={(e) => {
                          if (track.locked || track.kind === 'audio') return;
                          if (hasEffectPayload(e.dataTransfer)) {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            if (dropTargetClipId !== clip.id) {
                              setDropTargetClipId(clip.id);
                            }
                            return;
                          }
                          if (
                            e.dataTransfer.types.includes('application/x-cutbench-transition') &&
                            scrollRef.current
                          ) {
                            const rect = scrollRef.current.getBoundingClientRect();
                            const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                            const pair = findNearestAdjacentPairAtTime(
                              trackClips,
                              track.id,
                              pxToMs(relX),
                              1200
                            );
                            if (pair) {
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = 'copy';
                              setDropTargetSeamKey(`${pair.fromClip.id}-${pair.toClip.id}`);
                            }
                          }
                        }}
                        onDragLeave={(e) => {
                          if (
                            dropTargetClipId === clip.id &&
                            !e.currentTarget.contains(e.relatedTarget as Node | null)
                          ) {
                            setDropTargetClipId(null);
                          }
                        }}
                        onDrop={(e) => {
                          if (track.locked || track.kind === 'audio') return;

                          if (
                            e.dataTransfer.types.includes('application/x-cutbench-transition') &&
                            scrollRef.current
                          ) {
                            const parsed = parseTransitionDrop(e.dataTransfer);
                            setDropTargetSeamKey(null);
                            if (parsed) {
                              const rect = scrollRef.current.getBoundingClientRect();
                              const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                              const pair = findNearestAdjacentPairAtTime(
                                trackClips,
                                track.id,
                                pxToMs(relX),
                                1200
                              );
                              if (pair) {
                                e.preventDefault();
                                e.stopPropagation();
                                onDropTransitionBetweenClips(
                                  pair.fromClip.id,
                                  pair.toClip.id,
                                  parsed.kind,
                                  parsed.durationMs
                                );
                                return;
                              }
                            }
                          }

                          const chainId = e.dataTransfer.getData('application/x-cutbench-effect-chain');
                          const singleRaw = e.dataTransfer.getData('application/x-cutbench-single-effect');
                          const lutId = e.dataTransfer.getData('application/x-cutbench-lut');
                          if (!chainId && !singleRaw && !lutId) return;

                          e.preventDefault();
                          e.stopPropagation();
                          setDropTargetClipId(null);
                          onSelectClip(clip.id, false);

                          if (chainId) {
                            const mode =
                              e.dataTransfer.getData('application/x-cutbench-apply-mode') === 'append'
                                ? 'append'
                                : 'replace';
                            onDropEffectOnClip(clip.id, { kind: 'chain', presetId: chainId, mode });
                          } else if (singleRaw) {
                            try {
                              const effect = JSON.parse(singleRaw);
                              onDropEffectOnClip(clip.id, { kind: 'single', effect });
                            } catch {
                              // Ignore malformed drag payload
                            }
                          } else if (lutId) {
                            onDropEffectOnClip(clip.id, { kind: 'lut', lutId });
                          }
                        }}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          if (track.locked) return;
                          if (editTool === 'razor' && scrollRef.current) {
                            const rect = scrollRef.current.getBoundingClientRect();
                            const relX =
                              e.clientX - rect.left + scrollRef.current.scrollLeft;
                            onSplitClipDirect(clip.id, pxToMs(relX));
                            return;
                          }
                          onSelectClip(clip.id, e.shiftKey);
                          if (editTool === 'slip' || editTool === 'slide') {
                            dragStateRef.current = {
                              kind: 'slip-slide',
                              clipId: clip.id,
                              startX: e.clientX,
                              lastAppliedDeltaMs: 0,
                            };
                          } else {
                            dragStateRef.current = {
                              kind: 'move',
                              clipId: clip.id,
                              startX: e.clientX,
                              origStartMs: clip.startMs,
                              origTrackId: clip.trackId,
                            };
                          }
                        }}
                        className={`absolute top-1 bottom-1 rounded border overflow-hidden cursor-grab active:cursor-grabbing flex flex-col justify-between px-1.5 py-0.5 transition-shadow ${
                          isFxDropTarget
                            ? 'border-amber-400 bg-amber-500/35 ring-2 ring-amber-400 shadow-lg z-10'
                            : getClipColorClasses(track.kind, isSelected)
                        }`}
                      >
                        {/* Left Trim Handle */}
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (track.locked) return;
                            onSelectClip(clip.id, false);
                            dragStateRef.current = {
                              kind: 'trim-left',
                              clipId: clip.id,
                              startX: e.clientX,
                              lastAppliedDeltaMs: 0,
                            };
                          }}
                          className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-amber-400/80 z-10"
                        />

                        {/* Clip Label + Indicators */}
                        <div className="flex items-center justify-between gap-1 text-[11px] font-medium leading-none pointer-events-none">
                          <span className="truncate">
                            {clip.reversed ? '◀ ' : ''}
                            {clip.freezeFrameMs !== null ? '❄ ' : ''}
                            {clip.label}
                          </span>
                          <span className="text-[9px] font-mono-tabular opacity-85 shrink-0 flex items-center gap-1">
                            {isFxDropTarget && (
                              <span className="px-1 py-0.2 rounded bg-amber-500 text-zinc-950 font-bold">
                                Drop FX
                              </span>
                            )}
                            {(activeFxCount > 0 || hasLut) && !isFxDropTarget && (
                              <span className="px-1 rounded bg-black/35 text-amber-300">
                                {hasLut && activeFxCount > 0
                                  ? `LUT+${activeFxCount}`
                                  : hasLut
                                  ? 'LUT'
                                  : `FX·${activeFxCount}`}
                              </span>
                            )}
                            {clip.speed.rate !== 1 ? `${clip.speed.rate}x ` : ''}
                            {kfCount > 0 ? `◆${kfCount}` : ''}
                          </span>
                        </div>

                        {/* Visual Thumbnail Strip / Waveform Preview */}
                        {track.heightMode !== 'compact' && (
                          <div className="h-4 w-full flex items-end gap-[2px] overflow-hidden opacity-60 pointer-events-none">
                            {track.kind === 'audio' && asset && asset.waveformPeaks.length > 0 ? (
                              asset.waveformPeaks.slice(0, 32).map((p, idx) => (
                                <div
                                  key={idx}
                                  style={{ height: `${Math.max(15, p * 100)}%` }}
                                  className="flex-1 bg-emerald-300 rounded-t-[1px]"
                                />
                              ))
                            ) : (asset?.thumbnailUrl || asset?.sourceUrl) && track.kind === 'video' ? (
                              <img
                                src={asset.thumbnailUrl || asset.sourceUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover rounded-[2px] opacity-55"
                              />
                            ) : null}
                          </div>
                        )}

                        {/* Right Trim Handle */}
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (track.locked) return;
                            onSelectClip(clip.id, false);
                            dragStateRef.current = {
                              kind: 'trim-right',
                              clipId: clip.id,
                              startX: e.clientX,
                              lastAppliedDeltaMs: 0,
                            };
                          }}
                          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-amber-400/80 z-10"
                        />
                      </div>
                    );
                  })}
                  {adjacentPairs.map((pair) => {
                    const seamKey = `${pair.fromClip.id}-${pair.toClip.id}`;
                    const isSeamHovered = dropTargetSeamKey === seamKey;
                    const activeKind = pair.toClip.transitionIn;
                    const hasTransition = activeKind !== 'none';
                    const presetMeta = TRANSITION_PRESETS.find((p) => p.kind === activeKind);
                    const trSpanPx = hasTransition
                      ? Math.max(20, msToPx(pair.toClip.transitionDurationMs))
                      : 0;

                    return (
                      <div
                        key={seamKey}
                        data-testid={`transition-seam-${seamKey}`}
                        style={{ left: `${msToPx(pair.cutTimeMs)}px` }}
                        onDragOver={(e) => {
                          if (
                            !track.locked &&
                            e.dataTransfer.types.includes('application/x-cutbench-transition')
                          ) {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            if (dropTargetSeamKey !== seamKey) {
                              setDropTargetSeamKey(seamKey);
                            }
                          }
                        }}
                        onDragLeave={(e) => {
                          if (
                            dropTargetSeamKey === seamKey &&
                            !e.currentTarget.contains(e.relatedTarget as Node | null)
                          ) {
                            setDropTargetSeamKey(null);
                          }
                        }}
                        onDrop={(e) => {
                          if (track.locked) return;
                          const parsed = parseTransitionDrop(e.dataTransfer);
                          setDropTargetSeamKey(null);
                          if (!parsed) return;
                          e.preventDefault();
                          e.stopPropagation();
                          onDropTransitionBetweenClips(
                            pair.fromClip.id,
                            pair.toClip.id,
                            parsed.kind,
                            parsed.durationMs
                          );
                        }}
                        className="absolute top-0 bottom-0 -translate-x-1/2 w-8 flex items-center justify-center z-15 pointer-events-auto"
                      >
                        {hasTransition && (
                          <div
                            style={{
                              width: `${trSpanPx}px`,
                              left: '50%',
                            }}
                            className="absolute top-1 bottom-1 bg-amber-400/20 border-x border-amber-400/45 pointer-events-none"
                          />
                        )}
                        <button
                          type="button"
                          title={
                            hasTransition
                              ? `${presetMeta?.label ?? activeKind} (${pair.toClip.transitionDurationMs}ms) — Click to preview, or drop transition to replace`
                              : `Cut seam: ${pair.fromClip.label} → ${pair.toClip.label} (drop transition here)`
                          }
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTransitionCut(
                              pair.toClip.id,
                              pair.cutTimeMs +
                                Math.round(
                                  (hasTransition ? pair.toClip.transitionDurationMs : 200) * 0.5
                                )
                            );
                          }}
                          className={`relative px-1.5 py-0.5 rounded text-[9px] font-bold transition-all shadow-sm ${
                            isSeamHovered
                              ? 'bg-amber-400 text-zinc-950 ring-2 ring-amber-300 scale-110'
                              : hasTransition
                              ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                              : 'w-2 h-6 px-0 rounded-full bg-zinc-500/40 hover:bg-amber-400/80 text-transparent'
                          }`}
                        >
                          {isSeamHovered
                            ? 'Drop'
                            : hasTransition
                            ? getTransitionShortCode(activeKind)
                            : '·'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Playhead Needle */}
            <div
              style={{ left: `${msToPx(playheadMs)}px` }}
              className="absolute top-0 bottom-0 w-[2px] bg-amber-500 pointer-events-none z-20"
            >
              <div className="w-3 h-3 -ml-[5px] bg-amber-500 rounded-b-sm" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
