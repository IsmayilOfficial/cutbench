import React from 'react';
import {
  Activity,
  AlignLeft,
  AlignRight,
  Bookmark,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Flag,
  FlipHorizontal,
  Gauge,
  Layers,
  List,
  Lock,
  Magnet,
  MousePointer,
  Rows3,
  Scissors,
  Sliders,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PasteAttributesDialog } from './PasteAttributesDialog';
import { VolumeCurvePopover } from './VolumeCurvePopover';
import {
  buildVolumeAutomationGeometry,
  clampClipFades,
  clearClipVolumeAutomation,
  evaluateClipVolumeDbAtMs,
  formatVolumeDb,
  formatVolumeEasingLabel,
  getSegmentBezierHandleFracs,
  hasVolumeAutomation,
  moveVolumeKeyframe,
  normYToVolumeDb,
  removeVolumeKeyframe,
  sampleClipWaveformBars,
  setVolumeKeyframeEasing,
  shiftClipVolumeFromBase,
  updateSegmentBezierFromHandleFrac,
  upsertVolumeKeyframe,
  VOLUME_DB_MAX,
  VOLUME_DB_MIN,
  type VolumeAutomationNode,
  volumeDbToNormY,
} from '../core/audioMix';
import {
  KARAOKE_MODE_LABELS,
  resolveWordTimings,
  TEXT_ANIMATION_IN_LABELS,
} from '../core/kineticText';
import { findAdjacentMarker, formatYouTubeTimestamp } from '../core/markers';
import {
  type BeatGridState,
  buildBeatGridLines,
  DEFAULT_BEAT_GRID_STATE,
} from '../core/beatDetect';
import { BeatSyncPopover } from './BeatSyncPopover';
import { MarkersManagerPopover } from './MarkersManagerPopover';
import {
  computeClampedBatchDeltaMs,
  computeEffectiveAverageSpeed,
  selectItemsInRect,
} from '../core/keyframes';
import {
  clampTrackHeightPx,
  formatTimecode,
  getProjectDurationMs,
  isTrackCompatibleForClip,
  type KeyframeSnapSource,
  MAX_TRACK_HEIGHT_PX,
  MIN_CLIP_DURATION_MS,
  MIN_TRACK_HEIGHT_PX,
  MIN_WORK_AREA_MS,
  normalizeWorkArea,
  resolveTrackHeightPx,
  selectClipsInTimeTrackRect,
  snapClipEdgeOrMoveMs,
  snapKeyframeTimeMs,
  type TimelineSnapGuide,
  type TimelineSnapSource,
  TRACK_HEIGHT_PRESET_PX,
} from '../core/timeline';
import {
  findAdjacentClipPairs,
  findNearestAdjacentPairAtTime,
  TRANSITION_PRESETS,
} from '../core/transitions';
import type { SmartCutRegion } from '../core/smartCut';
import type {
  ClipAttributeSelection,
  CopiedClipAttributes,
  CutbenchProject,
  EditTool,
  Marker,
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
  onSetSelectedClipIds?: (clipIds: string[]) => void;
  onSelectAllClips?: () => void;
  onSplitAtPlayhead: () => void;
  onCopySelectedClip: () => void;
  onPasteClipAtPlayhead: () => void;
  onDeleteSelected: (ripple: boolean) => void;
  onDeleteGaps: () => void;
  onFreezeFrame: () => void;
  onToggleReverse: () => void;
  onCompoundSelected: () => void;
  onUnnestSelected: () => void;
  onAddMarker: (kind?: Marker['kind']) => void;
  onUpdateMarker?: (
    markerId: string,
    patch: Partial<Pick<Marker, 'label' | 'kind' | 'color' | 'timeMs'>>
  ) => void;
  onDeleteMarker?: (markerId: string) => void;
  onDeleteBeatMarkers?: () => void;
  beatGrid?: BeatGridState;
  onUpdateBeatGrid?: (patch: Partial<BeatGridState>) => void;
  onDetectBeats?: (options?: { sourceTrackId?: string | null; sensitivity?: number }) => void;
  onSyncBeatMarkers?: (mode: 'all' | 'downbeats' | 'grid') => void;
  onPreviewMoveMarker?: (markerId: string, nextTimeMs: number) => void;
  onCommitMarkerMove?: (markerId: string) => void;
  onExportMarkersDownload?: (content: string, filename: string, mime: string) => void;
  onNotify?: (msg: string) => void;
  onToggleSnap: () => void;
  showAudioMixer?: boolean;
  onToggleAudioMixer?: () => void;
  onToggleTrackFlag: (trackId: string, flag: 'muted' | 'solo' | 'locked') => void;
  onCycleTrackHeight: (trackId: string) => void;
  onSetTrackHeight?: (trackId: string, heightPx: number) => void;
  onSetTracksHeightByKind?: (target: 'all' | 'video' | 'audio', heightPx: number) => void;
  onAddTrack: (kind: TrackKind) => void;
  onMoveClip: (
    clipId: string,
    nextStartMs: number,
    nextTrackId: string,
    alreadySnapped?: boolean
  ) => void;
  onCommitClipMove: (clipId: string, origStartMs: number, origTrackId: string) => void;
  onMoveClipsBatch?: (
    selectedIds: string[],
    primaryClipId: string,
    deltaMs: number,
    trackDeltaIndex: number,
    snapEnabled: boolean
  ) => void;
  onCommitClipsBatchMove?: () => void;
  onAlignSelectedClips?: (mode: 'starts' | 'ends' | 'playhead' | 'pack') => void;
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
  onPreviewRetimeKeyframe?: (
    clipId: string,
    origTimeMs: number,
    nextTimeMs: number
  ) => void;
  onPreviewBatchRetimeKeyframes?: (
    clipId: string,
    selectedIds: string[],
    deltaMs: number
  ) => void;
  onDeleteKeyframesBatch?: (clipId: string, selectedIds: string[]) => void;
  onCommitKeyframeDrag?: (clipId: string) => void;
  onPreviewClipFade?: (
    clipId: string,
    edge: 'in' | 'out',
    fadeMs: number
  ) => void;
  onCommitClipFade?: (clipId: string) => void;
  onPreviewClipVolume?: (clipId: string, nextClip: TimelineClip) => void;
  onCommitClipVolume?: (clipId: string, label?: string) => void;
  onMutateClipVolume?: (clipId: string, nextClip: TimelineClip, label: string) => void;
  onSetWorkArea?: (inMs: number | null, outMs: number | null) => void;
  onSetWorkAreaAtPlayhead?: (edge: 'in' | 'out') => void;
  onClearWorkArea?: () => void;
  hasCopiedAttributes?: boolean;
  copiedAttributes?: CopiedClipAttributes | null;
  onDuplicateClip?: (clipId: string) => void;
  onDuplicateSelectedClips?: (targetIds: string[]) => void;
  onSetClipSpeedRate?: (clipId: string, rate: number, targetIds?: string[]) => void;
  onToggleReverseBatch?: (targetIds: string[]) => void;
  onEditClipSpeedRamp?: (clipId: string) => void;
  onEditClipText?: (clipId: string) => void;
  onToggleClipKaraoke?: (clipId: string) => void;
  onCopyClipAttributes?: (clipId: string) => void;
  onPasteClipAttributes?: (clipId: string, selection?: ClipAttributeSelection, targetIds?: string[]) => void;
  onResetClipFades?: (clipId: string, targetIds?: string[]) => void;
  smartCutPreviewRegions?: SmartCutRegion[];
  showSmartCutPreview?: boolean;
  onOpenSmartCutForClip?: (clipId: string) => void;
}

const KF_PROPERTY_LABELS: Record<string, string> = {
  x: 'Pos X',
  y: 'Pos Y',
  scale: 'Scale',
  rotationDeg: 'Rotation',
  opacity: 'Opacity',
  volumeDb: 'Volume',
  blur: 'Blur',
  vignette: 'Vignette',
};

interface GroupedKeyframeMarker {
  timeMs: number;
  props: string[];
  count: number;
  ids: string[];
}

function groupClipKeyframes(clip: TimelineClip): GroupedKeyframeMarker[] {
  const flat: Array<{ id: string; timeMs: number; prop: string }> = [];
  for (const [prop, list] of Object.entries(clip.keyframes)) {
    if (!list || list.length === 0) continue;
    for (const kf of list) {
      flat.push({
        id: kf.id,
        timeMs: Math.max(0, Math.min(clip.durationMs, kf.timeMs)),
        prop,
      });
    }
  }
  flat.sort((a, b) => a.timeMs - b.timeMs);
  const groups: GroupedKeyframeMarker[] = [];
  for (const item of flat) {
    const prev = groups[groups.length - 1];
    if (prev && Math.abs(prev.timeMs - item.timeMs) <= 12) {
      const label = KF_PROPERTY_LABELS[item.prop] ?? item.prop;
      if (!prev.props.includes(label)) prev.props.push(label);
      prev.count += 1;
      prev.ids.push(item.id);
    } else {
      groups.push({
        timeMs: item.timeMs,
        props: [KF_PROPERTY_LABELS[item.prop] ?? item.prop],
        count: 1,
        ids: [item.id],
      });
    }
  }
  return groups;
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
  onSetSelectedClipIds,
  onSelectAllClips,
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
  onUpdateMarker,
  onDeleteMarker,
  onDeleteBeatMarkers,
  beatGrid = DEFAULT_BEAT_GRID_STATE,
  onUpdateBeatGrid,
  onDetectBeats,
  onSyncBeatMarkers,
  onPreviewMoveMarker,
  onCommitMarkerMove,
  onExportMarkersDownload,
  onNotify,
  onToggleSnap,
  showAudioMixer = false,
  onToggleAudioMixer,
  onToggleTrackFlag,
  onCycleTrackHeight,
  onSetTrackHeight,
  onSetTracksHeightByKind,
  onAddTrack,
  onMoveClip,
  onCommitClipMove,
  onMoveClipsBatch,
  onCommitClipsBatchMove,
  onAlignSelectedClips,
  onTrimClip,
  onSlipOrSlideClip,
  onDropAssetOnTrack,
  onDropEffectOnClip,
  onDropTransitionBetweenClips,
  onSelectTransitionCut,
  onSplitClipDirect,
  onPreviewRetimeKeyframe,
  onPreviewBatchRetimeKeyframes,
  onDeleteKeyframesBatch,
  onCommitKeyframeDrag,
  onPreviewClipFade,
  onCommitClipFade,
  onPreviewClipVolume,
  onCommitClipVolume,
  onMutateClipVolume,
  onSetWorkArea,
  onSetWorkAreaAtPlayhead,
  onClearWorkArea,
  hasCopiedAttributes = false,
  copiedAttributes = null,
  onDuplicateClip,
  onDuplicateSelectedClips,
  onSetClipSpeedRate,
  onToggleReverseBatch,
  onEditClipSpeedRamp,
  onEditClipText,
  onToggleClipKaraoke,
  onCopyClipAttributes,
  onPasteClipAttributes,
  onResetClipFades,
  smartCutPreviewRegions = [],
  showSmartCutPreview = false,
  onOpenSmartCutForClip,
}) => {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const trackHeadersScrollRef = React.useRef<HTMLDivElement>(null);
  const syncingScrollRef = React.useRef<'headers' | 'lanes' | null>(null);
  const timelineSectionRef = React.useRef<HTMLElement>(null);
  const contextMenuRef = React.useRef<HTMLDivElement>(null);
  const [trackHeightScope, setTrackHeightScope] = React.useState<'all' | 'video' | 'audio'>('all');
  const [resizingTrackId, setResizingTrackId] = React.useState<string | null>(null);
  const [isDraggingHeightSlider, setIsDraggingHeightSlider] = React.useState(false);
  const [showMarkersManager, setShowMarkersManager] = React.useState(false);
  const [showBeatSync, setShowBeatSync] = React.useState(false);
  const [focusedMarkerId, setFocusedMarkerId] = React.useState<string | null>(null);
  const [hoveredMarker, setHoveredMarker] = React.useState<{
    markerId: string;
    anchorX: number;
    anchorY: number;
  } | null>(null);
  const [clipContextMenu, setClipContextMenu] = React.useState<{
    clipId: string;
    x: number;
    y: number;
    clickTimeMs: number;
  } | null>(null);
  const [dropTargetClipId, setDropTargetClipId] = React.useState<string | null>(null);
  const [dropTargetSeamKey, setDropTargetSeamKey] = React.useState<string | null>(null);
  const [dragReadout, setDragReadout] = React.useState<{
    clipId: string;
    label: string;
    snapped?: TimelineSnapSource;
  } | null>(null);
  const [snapGuide, setSnapGuide] = React.useState<
    (TimelineSnapGuide & { context: 'move' | 'trim-left' | 'trim-right' | 'keyframe' | 'work-area' | 'marker' }) | null
  >(null);
  const [activeKfDrag, setActiveKfDrag] = React.useState<{
    clipId: string;
    localTimeMs: number;
    groupIds?: string[];
  } | null>(null);
  const [selectedKfs, setSelectedKfs] = React.useState<{
    clipId: string;
    ids: string[];
  } | null>(null);
  const [kfMarquee, setKfMarquee] = React.useState<{
    clipId: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [dropTargetTrackId, setDropTargetTrackId] = React.useState<string | null>(null);
  const [clipMarquee, setClipMarquee] = React.useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [pasteAttrDialogTargets, setPasteAttrDialogTargets] = React.useState<string[] | null>(null);
  const [showVolumeAutomation, setShowVolumeAutomation] = React.useState<boolean>(true);
  const [activeVolDragClipId, setActiveVolDragClipId] = React.useState<string | null>(null);
  const [selectedVolNode, setSelectedVolNode] = React.useState<{
    clipId: string;
    nodeId: string;
  } | null>(null);
  const [volCurvePopover, setVolCurvePopover] = React.useState<{
    clipId: string;
    nodeId: string;
    anchorX: number;
    anchorY: number;
  } | null>(null);

  const lanesContainerRef = React.useRef<HTMLDivElement>(null);
  const trackLaneRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const projectRef = React.useRef(project);
  projectRef.current = project;
  const playheadRef = React.useRef(playheadMs);
  playheadRef.current = playheadMs;
  const selectedClipIdsRef = React.useRef(selectedClipIds);
  selectedClipIdsRef.current = selectedClipIds;

  // Prune stale selected keyframe IDs if clip/keyframes changed
  React.useEffect(() => {
    if (!selectedKfs) return;
    const clip = project.clips.find((c) => c.id === selectedKfs.clipId);
    if (!clip) {
      setSelectedKfs(null);
      return;
    }
    const existingIds = new Set<string>();
    for (const list of Object.values(clip.keyframes)) {
      if (!list) continue;
      for (const kf of list) existingIds.add(kf.id);
    }
    const filtered = selectedKfs.ids.filter((id) => existingIds.has(id));
    if (filtered.length !== selectedKfs.ids.length) {
      setSelectedKfs(filtered.length > 0 ? { clipId: selectedKfs.clipId, ids: filtered } : null);
    }
  }, [project.clips, selectedKfs]);

  // Dismiss clip context menu on Escape, outside mousedown, or scroll
  React.useEffect(() => {
    if (!clipContextMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(e.target as Node)) {
        return;
      }
      setClipContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setClipContextMenu(null);
      }
    };
    const onScrollOrResize = () => setClipContextMenu(null);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    const scroller = scrollRef.current;
    scroller?.addEventListener('scroll', onScrollOrResize);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      scroller?.removeEventListener('scroll', onScrollOrResize);
    };
  }, [clipContextMenu]);

  // Dismiss Markers Manager popover on Escape or click outside the timeline workspace
  React.useEffect(() => {
    if (!showMarkersManager) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMarkersManager(false);
        setFocusedMarkerId(null);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (
        timelineSectionRef.current &&
        timelineSectionRef.current.contains(e.target as Node)
      ) {
        return;
      }
      setShowMarkersManager(false);
      setFocusedMarkerId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [showMarkersManager]);

  const durationMs = Math.max(15000, getProjectDurationMs(project.clips) + 4000);
  const workArea = normalizeWorkArea(
    project.settings.workAreaInMs,
    project.settings.workAreaOutMs,
    durationMs
  );
  const timelineWidthPx = Math.max(820, Math.round((durationMs / 1000) * zoomPxPerSec));

  const beatGridLines = React.useMemo(
    () =>
      beatGrid.showOverlay || beatGrid.snapToGrid
        ? buildBeatGridLines(beatGrid.bpm, beatGrid.offsetMs, durationMs, beatGrid.beatsPerBar)
        : [],
    [beatGrid.showOverlay, beatGrid.snapToGrid, beatGrid.bpm, beatGrid.offsetMs, beatGrid.beatsPerBar, durationMs]
  );

  const activeBeatSnapTimes = React.useMemo<number[]>(() => {
    if (!beatGrid.snapToGrid || (!beatGrid.showOverlay && !beatGrid.hasDetected)) return [];
    return beatGridLines.map((l) => l.timeMs);
  }, [beatGrid.snapToGrid, beatGrid.showOverlay, beatGrid.hasDetected, beatGridLines]);
  const activeBeatSnapTimesRef = React.useRef<number[]>(activeBeatSnapTimes);
  activeBeatSnapTimesRef.current = activeBeatSnapTimes;

  const dragStateRef = React.useRef<{
    kind:
      | 'move'
      | 'move-batch'
      | 'clip-marquee'
      | 'trim-left'
      | 'trim-right'
      | 'scrub'
      | 'slip-slide'
      | 'keyframe'
      | 'kf-marquee'
      | 'fade-in'
      | 'fade-out'
      | 'vol-line'
      | 'vol-node'
      | 'vol-bezier'
      | 'work-area-in'
      | 'work-area-out'
      | 'work-area-move'
      | 'marker'
      | 'track-resize';
    clipId?: string;
    resizeTrackId?: string;
    origTrackHeightPx?: number;
    batchIds?: string[];
    origTrackIdx?: number;
    marqueeRect?: { left: number; top: number; width: number; height: number };
    markerId?: string;
    origMarkerTimeMs?: number;
    startX: number;
    startY?: number;
    origStartMs?: number;
    origEndMs?: number;
    origTrackId?: string;
    origTrackKind?: TrackKind;
    currentTrackId?: string;
    lastAppliedDeltaMs?: number;
    origKfTimeMs?: number;
    currentKfTimeMs?: number;
    groupIds?: string[];
    clickedGroupIds?: string[];
    origTimesMs?: number[];
    isBatchKfDrag?: boolean;
    clipDurationMs?: number;
    origFadeMs?: number;
    maxFadeMs?: number;
    origClipSnapshot?: TimelineClip;
    volNodeId?: string;
    origVolNodeTimeMs?: number;
    origVolNodeDb?: number;
    volBandHeightPx?: number;
    volBezierHandle?: 'p1' | 'p2';
    volBezierN0?: VolumeAutomationNode;
    volBezierN1?: VolumeAutomationNode;
    volBezierInit?: [number, number, number, number];
    volBandRect?: { left: number; top: number; width: number; height: number };
    origWorkInMs?: number;
    origWorkOutMs?: number;
    moved?: boolean;
    snapClips?: TimelineClip[];
    clipRectLeft?: number;
    clipRectTop?: number;
    clipWidthPx?: number;
    clipHeightPx?: number;
    additive?: boolean;
    baseSelectedIds?: string[];
    kfPoints?: Array<{ id: string; x: number; y: number }>;
  } | null>(null);

  const msToPx = (ms: number) => (ms / 1000) * zoomPxPerSec;
  const pxToMs = (px: number) => Math.max(0, (px / zoomPxPerSec) * 1000);

  React.useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const st = dragStateRef.current;
      if (!st) return;

      if (
        st.kind === 'track-resize' &&
        st.resizeTrackId &&
        st.startY !== undefined &&
        st.origTrackHeightPx !== undefined
      ) {
        const dy = e.clientY - st.startY;
        onSetTrackHeight?.(
          st.resizeTrackId,
          clampTrackHeightPx(st.origTrackHeightPx + dy)
        );
        return;
      }

      if (st.kind === 'scrub' && scrollRef.current) {
        const rect = scrollRef.current.getBoundingClientRect();
        const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
        onSeek(pxToMs(relX));
        return;
      }

      if (
        st.kind === 'clip-marquee' &&
        lanesContainerRef.current &&
        st.startY !== undefined
      ) {
        const containerRect = lanesContainerRef.current.getBoundingClientRect();
        const x1 = Math.max(0, Math.min(containerRect.width, st.startX - containerRect.left));
        const y1 = Math.max(0, Math.min(containerRect.height, st.startY - containerRect.top));
        const x2 = Math.max(0, Math.min(containerRect.width, e.clientX - containerRect.left));
        const y2 = Math.max(0, Math.min(containerRect.height, e.clientY - containerRect.top));
        if (!st.moved && (Math.abs(x2 - x1) > 4 || Math.abs(y2 - y1) > 4)) {
          st.moved = true;
        }
        if (!st.moved) return;

        setClipMarquee({ x1, y1, x2, y2 });

        const minX = Math.min(x1, x2);
        const maxX = Math.max(x1, x2);
        const minY = Math.min(y1, y2);
        const maxY = Math.max(y1, y2);
        const minTimeMs = pxToMs(minX);
        const maxTimeMs = pxToMs(maxX);

        const curProject = projectRef.current;
        const ordered = [...curProject.tracks].sort((a, b) => a.order - b.order);
        let minTrackIdx = ordered.length;
        let maxTrackIdx = -1;
        let accY = 0;
        ordered.forEach((tr, idx) => {
          const h = resolveTrackHeightPx(tr);
          const top = accY;
          const bottom = accY + h;
          accY = bottom;
          if (bottom >= minY && top <= maxY) {
            minTrackIdx = Math.min(minTrackIdx, idx);
            maxTrackIdx = Math.max(maxTrackIdx, idx);
          }
        });

        const hits =
          maxTrackIdx >= minTrackIdx
            ? selectClipsInTimeTrackRect({
                clips: curProject.clips,
                tracks: curProject.tracks,
                minTimeMs,
                maxTimeMs,
                minTrackIdx,
                maxTrackIdx,
              })
            : [];
        const nextIds = st.additive
          ? Array.from(new Set([...(st.baseSelectedIds ?? []), ...hits]))
          : hits;
        onSetSelectedClipIds?.(nextIds);
        return;
      }

      const dx = e.clientX - st.startX;
      const deltaMs = (dx / zoomPxPerSec) * 1000;

      if (
        st.kind === 'move-batch' &&
        st.clipId &&
        st.batchIds &&
        st.batchIds.length >= 2 &&
        onMoveClipsBatch
      ) {
        if (Math.abs(dx) > 2 || Math.abs((st.startY ?? e.clientY) - e.clientY) > 2) {
          st.moved = true;
        }
        const curProject = projectRef.current;
        const snapEnabled = curProject.settings.snapEnabled && !e.shiftKey;
        const ordered = [...curProject.tracks].sort((a, b) => a.order - b.order);
        let trackDelta = 0;
        if (st.origTrackIdx !== undefined) {
          for (let i = 0; i < ordered.length; i++) {
            const laneEl = trackLaneRefs.current[ordered[i].id];
            if (!laneEl) continue;
            const rect = laneEl.getBoundingClientRect();
            if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
              trackDelta = i - st.origTrackIdx;
              break;
            }
          }
        }
        onMoveClipsBatch(st.batchIds, st.clipId, deltaMs, trackDelta, snapEnabled);
        setDragReadout({
          clipId: st.clipId,
          label: `${st.batchIds.length} clips · ${deltaMs >= 0 ? '+' : ''}${(deltaMs / 1000).toFixed(2)}s`,
        });
        return;
      }

      if (
        st.kind === 'move' &&
        st.clipId &&
        st.origStartMs !== undefined &&
        st.origTrackId &&
        st.clipDurationMs !== undefined
      ) {
        const curProject = projectRef.current;
        const snapEnabled = curProject.settings.snapEnabled;
        const bypassSnap = e.shiftKey;
        const rawStartMs = Math.max(0, st.origStartMs + deltaMs);
        let nextStartMs = Math.round(rawStartMs);
        let guide: TimelineSnapGuide | null = null;

        if (snapEnabled && !bypassSnap) {
          const thresholdMs = Math.max(45, Math.min(180, (10 / zoomPxPerSec) * 1000));
          const snapped = snapClipEdgeOrMoveMs({
            mode: 'move',
            candidateStartMs: rawStartMs,
            clipDurationMs: st.clipDurationMs,
            ignoreClipId: st.clipId,
            clips: st.snapClips ?? curProject.clips,
            markers: curProject.markers,
            beatTimesMs: activeBeatSnapTimesRef.current,
            playheadMs: playheadRef.current,
            thresholdMs,
          });
          nextStartMs = snapped.snappedStartMs;
          guide = snapped.guide;
        }

        // Resolve vertical cross-track drop target among compatible unlocked tracks
        let targetTrackId = st.currentTrackId ?? st.origTrackId;
        if (st.origTrackKind) {
          for (const tr of curProject.tracks) {
            if (!isTrackCompatibleForClip(st.origTrackKind, tr)) continue;
            const laneEl = trackLaneRefs.current[tr.id];
            if (!laneEl) continue;
            const rect = laneEl.getBoundingClientRect();
            if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
              targetTrackId = tr.id;
              break;
            }
          }
        }
        st.currentTrackId = targetTrackId;
        setDropTargetTrackId(targetTrackId !== st.origTrackId ? targetTrackId : null);

        onMoveClip(st.clipId, nextStartMs, targetTrackId, true);

        const targetTrackName =
          targetTrackId !== st.origTrackId
            ? curProject.tracks.find((t) => t.id === targetTrackId)?.name
            : undefined;
        const timePart = `${(nextStartMs / 1000).toFixed(2)}s`;
        const trackPart = targetTrackName ? ` → ${targetTrackName}` : '';
        if (guide) {
          setSnapGuide({ ...guide, context: 'move' });
          setDragReadout({
            clipId: st.clipId,
            label: `${timePart}${trackPart} · ${guide.label}`,
            snapped: guide.source,
          });
        } else {
          setSnapGuide(null);
          setDragReadout({
            clipId: st.clipId,
            label: `${timePart}${trackPart}${snapEnabled && bypassSnap ? ' · Free' : ''}`,
          });
        }
      } else if (
        (st.kind === 'trim-left' || st.kind === 'trim-right') &&
        st.clipId &&
        st.origStartMs !== undefined &&
        st.origEndMs !== undefined
      ) {
        const curProject = projectRef.current;
        const snapEnabled = curProject.settings.snapEnabled;
        const bypassSnap = e.shiftKey;
        const prevDelta = st.lastAppliedDeltaMs ?? 0;

        let targetTotalDelta = deltaMs;
        let guide: TimelineSnapGuide | null = null;
        let nextDurMs =
          st.kind === 'trim-left'
            ? st.origEndMs - (st.origStartMs + deltaMs)
            : st.origEndMs + deltaMs - st.origStartMs;

        if (st.kind === 'trim-left') {
          const minDelta = -st.origStartMs;
          const maxDelta = st.origEndMs - st.origStartMs - MIN_CLIP_DURATION_MS;
          const rawStart = st.origStartMs + Math.max(minDelta, Math.min(maxDelta, deltaMs));
          if (snapEnabled && !bypassSnap) {
            const thresholdMs = Math.max(45, Math.min(180, (10 / zoomPxPerSec) * 1000));
            const snapped = snapClipEdgeOrMoveMs({
              mode: 'trim-left',
              candidateStartMs: rawStart,
              clipDurationMs: st.origEndMs - rawStart,
              ignoreClipId: st.clipId,
              clips: st.snapClips ?? curProject.clips,
              markers: curProject.markers,
              beatTimesMs: activeBeatSnapTimesRef.current,
              playheadMs: playheadRef.current,
              thresholdMs,
            });
            const clampedStart = Math.max(
              0,
              Math.min(st.origEndMs - MIN_CLIP_DURATION_MS, snapped.snappedStartMs)
            );
            targetTotalDelta = clampedStart - st.origStartMs;
            if (snapped.guide && Math.abs(clampedStart - snapped.snappedStartMs) <= 1) {
              guide = snapped.guide;
            }
          } else {
            targetTotalDelta = rawStart - st.origStartMs;
          }
          nextDurMs = st.origEndMs - (st.origStartMs + targetTotalDelta);
        } else {
          const minDelta = -(st.origEndMs - st.origStartMs - MIN_CLIP_DURATION_MS);
          const rawEnd = st.origEndMs + Math.max(minDelta, deltaMs);
          if (snapEnabled && !bypassSnap) {
            const thresholdMs = Math.max(45, Math.min(180, (10 / zoomPxPerSec) * 1000));
            const snapped = snapClipEdgeOrMoveMs({
              mode: 'trim-right',
              candidateStartMs: st.origStartMs,
              clipDurationMs: rawEnd - st.origStartMs,
              ignoreClipId: st.clipId,
              clips: st.snapClips ?? curProject.clips,
              markers: curProject.markers,
              beatTimesMs: activeBeatSnapTimesRef.current,
              playheadMs: playheadRef.current,
              thresholdMs,
            });
            const clampedEnd = Math.max(
              st.origStartMs + MIN_CLIP_DURATION_MS,
              snapped.snappedEdgeMs
            );
            targetTotalDelta = clampedEnd - st.origEndMs;
            if (snapped.guide && Math.abs(clampedEnd - snapped.snappedEdgeMs) <= 1) {
              guide = snapped.guide;
            }
          } else {
            targetTotalDelta = rawEnd - st.origEndMs;
          }
          nextDurMs = st.origEndMs + targetTotalDelta - st.origStartMs;
        }

        const stepDelta = targetTotalDelta - prevDelta;
        if (Math.abs(stepDelta) >= (guide ? 1 : 12)) {
          onTrimClip(st.clipId, st.kind === 'trim-left' ? 'left' : 'right', stepDelta);
          st.lastAppliedDeltaMs = targetTotalDelta;
        }

        if (guide) {
          setSnapGuide({ ...guide, context: st.kind });
          setDragReadout({
            clipId: st.clipId,
            label: `Dur ${(Math.max(0, nextDurMs) / 1000).toFixed(2)}s · ${guide.label}`,
            snapped: guide.source,
          });
        } else {
          setSnapGuide(null);
          setDragReadout({
            clipId: st.clipId,
            label: `Dur ${(Math.max(0, nextDurMs) / 1000).toFixed(2)}s${
              snapEnabled && bypassSnap ? ' · Free' : ''
            }`,
          });
        }
      } else if (st.kind === 'slip-slide' && st.clipId) {
        const prevDelta = st.lastAppliedDeltaMs ?? 0;
        const stepDelta = deltaMs - prevDelta;
        if (Math.abs(stepDelta) >= 25) {
          onSlipOrSlideClip(st.clipId, stepDelta);
          st.lastAppliedDeltaMs = deltaMs;
        }
      } else if (
        st.kind === 'kf-marquee' &&
        st.clipId &&
        st.clipRectLeft !== undefined &&
        st.clipRectTop !== undefined &&
        st.clipWidthPx !== undefined &&
        st.clipHeightPx !== undefined &&
        st.startY !== undefined &&
        st.kfPoints
      ) {
        const x1 = Math.max(0, Math.min(st.clipWidthPx, st.startX - st.clipRectLeft));
        const y1 = Math.max(0, Math.min(st.clipHeightPx, st.startY - st.clipRectTop));
        const x2 = Math.max(0, Math.min(st.clipWidthPx, e.clientX - st.clipRectLeft));
        const y2 = Math.max(0, Math.min(st.clipHeightPx, e.clientY - st.clipRectTop));
        if (Math.abs(x2 - x1) > 2 || Math.abs(y2 - y1) > 2) st.moved = true;
        setKfMarquee({ clipId: st.clipId, x1, y1, x2, y2 });
        const hitIds = selectItemsInRect(st.kfPoints, { x1, y1, x2, y2 });
        const nextIds = st.additive
          ? Array.from(new Set([...(st.baseSelectedIds ?? []), ...hitIds]))
          : hitIds;
        setSelectedKfs(nextIds.length > 0 ? { clipId: st.clipId, ids: nextIds } : null);
      } else if (
        st.kind === 'keyframe' &&
        st.clipId &&
        st.origKfTimeMs !== undefined &&
        st.clipDurationMs !== undefined
      ) {
        if (Math.abs(dx) > 2) st.moved = true;
        if (!st.moved) return;

        const rawLocalMs = Math.max(0, Math.min(st.clipDurationMs, st.origKfTimeMs + deltaMs));
        const curProject = projectRef.current;
        const clipStart = st.origStartMs ?? 0;
        const snapEnabled = curProject.settings.snapEnabled;
        const bypassSnap = e.shiftKey;
        let nextLocalMs = Math.round(rawLocalMs);
        let snapTarget: {
          source: KeyframeSnapSource;
          label: string;
          globalTimeMs: number;
        } | null = null;

        if (snapEnabled && !bypassSnap) {
          const thresholdMs = Math.max(40, Math.min(180, (10 / zoomPxPerSec) * 1000));
          const result = snapKeyframeTimeMs({
            candidateLocalMs: rawLocalMs,
            clipId: st.clipId,
            clipStartMs: clipStart,
            clipDurationMs: st.clipDurationMs,
            origKfTimeMs: st.origKfTimeMs,
            clips: st.snapClips ?? curProject.clips,
            markers: curProject.markers,
            playheadMs: playheadRef.current,
            thresholdMs,
          });
          if (result.target) {
            nextLocalMs = result.snappedLocalMs;
            snapTarget = {
              source: result.target.source,
              label: result.target.label,
              globalTimeMs: result.snappedGlobalMs,
            };
          } else {
            nextLocalMs = Math.round(rawLocalMs / 50) * 50;
          }
        }

        if (
          st.isBatchKfDrag &&
          st.groupIds &&
          st.groupIds.length > 0 &&
          st.origTimesMs &&
          st.origTimesMs.length > 0 &&
          onPreviewBatchRetimeKeyframes
        ) {
          const requestedDelta = nextLocalMs - st.origKfTimeMs;
          const clampedDelta = computeClampedBatchDeltaMs(
            st.origTimesMs,
            requestedDelta,
            st.clipDurationMs
          );
          if (clampedDelta !== requestedDelta) {
            snapTarget = null;
          }
          nextLocalMs = st.origKfTimeMs + clampedDelta;
          if (clampedDelta !== st.lastAppliedDeltaMs) {
            st.lastAppliedDeltaMs = clampedDelta;
            onPreviewBatchRetimeKeyframes(st.clipId, st.groupIds, clampedDelta);
            st.currentKfTimeMs = nextLocalMs;
          }
          const deltaLabel = `${clampedDelta >= 0 ? '+' : ''}${(clampedDelta / 1000).toFixed(2)}s`;
          setActiveKfDrag({
            clipId: st.clipId,
            localTimeMs: nextLocalMs,
            groupIds: st.groupIds,
          });
          if (snapTarget) {
            setSnapGuide({
              globalTimeMs: snapTarget.globalTimeMs,
              source: snapTarget.source,
              label: snapTarget.label,
              context: 'keyframe',
            });
            setDragReadout({
              clipId: st.clipId,
              label: `${st.groupIds.length} KFs · ${deltaLabel} · ${snapTarget.label}`,
              snapped: snapTarget.source,
            });
          } else {
            setSnapGuide(null);
            setDragReadout({
              clipId: st.clipId,
              label:
                snapEnabled && bypassSnap
                  ? `${st.groupIds.length} KFs · ${deltaLabel} · Free`
                  : `${st.groupIds.length} KFs · ${deltaLabel}`,
            });
          }
        } else {
          nextLocalMs = Math.max(0, Math.min(st.clipDurationMs, Math.round(nextLocalMs)));
          const prevTarget = st.currentKfTimeMs ?? st.origKfTimeMs;
          if (nextLocalMs !== prevTarget) {
            onPreviewRetimeKeyframe?.(st.clipId, st.origKfTimeMs, nextLocalMs);
            st.currentKfTimeMs = nextLocalMs;
          }

          setActiveKfDrag({
            clipId: st.clipId,
            localTimeMs: nextLocalMs,
            groupIds: st.groupIds,
          });
          if (snapTarget) {
            setSnapGuide({
              globalTimeMs: snapTarget.globalTimeMs,
              source: snapTarget.source,
              label: snapTarget.label,
              context: 'keyframe',
            });
            setDragReadout({
              clipId: st.clipId,
              label: `KF ${(nextLocalMs / 1000).toFixed(2)}s · ${snapTarget.label}`,
              snapped: snapTarget.source,
            });
          } else {
            setSnapGuide(null);
            setDragReadout({
              clipId: st.clipId,
              label:
                snapEnabled && bypassSnap
                  ? `KF ${(nextLocalMs / 1000).toFixed(2)}s · Free`
                  : `KF ${(nextLocalMs / 1000).toFixed(2)}s`,
            });
          }
        }
      } else if (
        (st.kind === 'fade-in' || st.kind === 'fade-out') &&
        st.clipId &&
        st.origFadeMs !== undefined &&
        st.maxFadeMs !== undefined
      ) {
        const signedDelta = st.kind === 'fade-in' ? deltaMs : -deltaMs;
        let nextFadeMs = Math.max(0, Math.min(st.maxFadeMs, st.origFadeMs + signedDelta));
        if (projectRef.current.settings.snapEnabled && !e.shiftKey) {
          nextFadeMs = nextFadeMs < 35 ? 0 : Math.round(nextFadeMs / 25) * 25;
        }
        nextFadeMs = Math.round(nextFadeMs);
        if (nextFadeMs !== st.lastAppliedDeltaMs) {
          st.lastAppliedDeltaMs = nextFadeMs;
          onPreviewClipFade?.(st.clipId, st.kind === 'fade-in' ? 'in' : 'out', nextFadeMs);
          setDragReadout({
            clipId: st.clipId,
            label: `${st.kind === 'fade-in' ? 'Fade In' : 'Fade Out'} ${(nextFadeMs / 1000).toFixed(2)}s`,
          });
        }
      } else if (
        st.kind === 'vol-line' &&
        st.clipId &&
        st.origClipSnapshot &&
        st.startY !== undefined &&
        st.volBandHeightPx !== undefined
      ) {
        const dy = e.clientY - st.startY;
        if (!st.moved && Math.abs(dy) >= 2) st.moved = true;
        const deltaDb =
          (-dy / Math.max(18, st.volBandHeightPx)) * (VOLUME_DB_MAX - VOLUME_DB_MIN);
        const snapToUnity = projectRef.current.settings.snapEnabled && !e.shiftKey;
        const nextClip = shiftClipVolumeFromBase(st.origClipSnapshot, deltaDb, snapToUnity);
        onPreviewClipVolume?.(st.clipId, nextClip);
        const hasNodes = hasVolumeAutomation(st.origClipSnapshot);
        const label = hasNodes
          ? `Vol Shift ${deltaDb >= 0 ? '+' : ''}${deltaDb.toFixed(1)} dB`
          : `Vol ${formatVolumeDb(nextClip.audio.volumeDb)}${
              snapToUnity && Math.abs(nextClip.audio.volumeDb) < 0.05 ? ' · Unity' : ''
            }`;
        setDragReadout({
          clipId: st.clipId,
          label,
        });
      } else if (
        st.kind === 'vol-node' &&
        st.clipId &&
        st.volNodeId &&
        st.origClipSnapshot &&
        st.origVolNodeTimeMs !== undefined &&
        st.origVolNodeDb !== undefined &&
        st.startY !== undefined &&
        st.volBandHeightPx !== undefined &&
        st.clipDurationMs !== undefined
      ) {
        const dx = e.clientX - st.startX;
        const dy = e.clientY - st.startY;
        if (!st.moved && (Math.abs(dx) >= 2 || Math.abs(dy) >= 2)) st.moved = true;
        const snapEnabled = projectRef.current.settings.snapEnabled && !e.shiftKey;
        let nextTimeMs = Math.max(
          0,
          Math.min(st.clipDurationMs, st.origVolNodeTimeMs + deltaMs)
        );
        let snappedSource: TimelineSnapSource | undefined;
        if (snapEnabled && st.origStartMs !== undefined) {
          const thresholdMs = Math.max(40, Math.min(160, (9 / zoomPxPerSec) * 1000));
          const playheadLocal = playheadRef.current - st.origStartMs;
          if (
            playheadLocal >= 0 &&
            playheadLocal <= st.clipDurationMs &&
            Math.abs(nextTimeMs - playheadLocal) <= thresholdMs
          ) {
            nextTimeMs = playheadLocal;
            snappedSource = 'playhead';
          } else {
            const globalTarget = st.origStartMs + nextTimeMs;
            const beats = activeBeatSnapTimesRef.current;
            for (const bt of beats) {
              if (Math.abs(globalTarget - bt) <= thresholdMs) {
                const candidate = bt - st.origStartMs;
                if (candidate >= 0 && candidate <= st.clipDurationMs) {
                  nextTimeMs = candidate;
                  snappedSource = 'beat';
                  break;
                }
              }
            }
          }
        }
        nextTimeMs = Math.round(nextTimeMs);
        const nextNormY = Math.max(
          0,
          Math.min(1, volumeDbToNormY(st.origVolNodeDb) + dy / Math.max(18, st.volBandHeightPx))
        );
        let nextDb = normYToVolumeDb(nextNormY);
        const snappedUnity = snapEnabled && Math.abs(nextDb) <= 0.8;
        if (snappedUnity) nextDb = 0;

        const nextClip = moveVolumeKeyframe(
          st.origClipSnapshot,
          st.volNodeId,
          nextTimeMs,
          nextDb
        );
        onPreviewClipVolume?.(st.clipId, nextClip);
        setDragReadout({
          clipId: st.clipId,
          label: `Vol ${formatVolumeDb(nextDb)}${snappedUnity ? ' · 0dB' : ''} · ${(
            nextTimeMs / 1000
          ).toFixed(2)}s`,
          snapped: snappedSource,
        });
      } else if (
        st.kind === 'vol-bezier' &&
        st.clipId &&
        st.origClipSnapshot &&
        st.volBezierHandle &&
        st.volBezierN0 &&
        st.volBezierN1 &&
        st.volBezierInit &&
        st.volBandRect
      ) {
        if (!st.moved) st.moved = true;
        const dragXFrac = (e.clientX - st.volBandRect.left) / Math.max(1, st.volBandRect.width);
        const dragYFrac = (e.clientY - st.volBandRect.top) / Math.max(1, st.volBandRect.height);
        const nextBezier = updateSegmentBezierFromHandleFrac(
          st.volBezierN0,
          st.volBezierN1,
          st.volBezierInit,
          st.volBezierHandle,
          dragXFrac,
          dragYFrac
        );
        onPreviewClipVolume?.(
          st.clipId,
          setVolumeKeyframeEasing(st.origClipSnapshot, st.volBezierN0.id, 'bezier', nextBezier)
        );
        setDragReadout({
          clipId: st.clipId,
          label: `${st.volBezierHandle.toUpperCase()} (${(
            st.volBezierHandle === 'p1' ? nextBezier[0] : nextBezier[2]
          ).toFixed(2)}, ${(
            st.volBezierHandle === 'p1' ? nextBezier[1] : nextBezier[3]
          ).toFixed(2)}) · Bezier`,
        });
      } else if (
        (st.kind === 'work-area-in' || st.kind === 'work-area-out' || st.kind === 'work-area-move') &&
        st.origWorkInMs !== undefined &&
        st.origWorkOutMs !== undefined &&
        onSetWorkArea
      ) {
        const curProject = projectRef.current;
        const snapEnabled = curProject.settings.snapEnabled;
        const bypassSnap = e.shiftKey;
        const thresholdMs = Math.max(45, Math.min(180, (10 / zoomPxPerSec) * 1000));
        const maxDur = Math.max(15000, getProjectDurationMs(curProject.clips) + 4000);
        let guide: TimelineSnapGuide | null = null;

        if (st.kind === 'work-area-in') {
          let nextIn = Math.max(0, Math.min(st.origWorkOutMs - MIN_WORK_AREA_MS, st.origWorkInMs + deltaMs));
          if (snapEnabled && !bypassSnap) {
            const snapped = snapClipEdgeOrMoveMs({
              mode: 'trim-left',
              candidateStartMs: nextIn,
              clipDurationMs: Math.max(MIN_WORK_AREA_MS, st.origWorkOutMs - nextIn),
              ignoreClipId: '__work_area__',
              clips: curProject.clips,
              markers: curProject.markers,
              playheadMs: playheadRef.current,
              thresholdMs,
            });
            if (snapped.guide) {
              nextIn = Math.max(0, Math.min(st.origWorkOutMs - MIN_WORK_AREA_MS, snapped.snappedEdgeMs));
              guide = snapped.guide;
            }
          }
          onSetWorkArea(Math.round(nextIn), st.origWorkOutMs);
          setSnapGuide(guide ? { ...guide, context: 'work-area' } : null);
        } else if (st.kind === 'work-area-out') {
          let nextOut = Math.max(st.origWorkInMs + MIN_WORK_AREA_MS, Math.min(maxDur, st.origWorkOutMs + deltaMs));
          if (snapEnabled && !bypassSnap) {
            const snapped = snapClipEdgeOrMoveMs({
              mode: 'trim-right',
              candidateStartMs: st.origWorkInMs,
              clipDurationMs: Math.max(MIN_WORK_AREA_MS, nextOut - st.origWorkInMs),
              ignoreClipId: '__work_area__',
              clips: curProject.clips,
              markers: curProject.markers,
              playheadMs: playheadRef.current,
              thresholdMs,
            });
            if (snapped.guide) {
              nextOut = Math.max(st.origWorkInMs + MIN_WORK_AREA_MS, Math.min(maxDur, snapped.snappedEdgeMs));
              guide = snapped.guide;
            }
          }
          onSetWorkArea(st.origWorkInMs, Math.round(nextOut));
          setSnapGuide(guide ? { ...guide, context: 'work-area' } : null);
        } else {
          const span = st.origWorkOutMs - st.origWorkInMs;
          let nextIn = Math.max(0, Math.min(maxDur - span, st.origWorkInMs + deltaMs));
          if (snapEnabled && !bypassSnap) {
            const snapped = snapClipEdgeOrMoveMs({
              mode: 'move',
              candidateStartMs: nextIn,
              clipDurationMs: span,
              ignoreClipId: '__work_area__',
              clips: curProject.clips,
              markers: curProject.markers,
              playheadMs: playheadRef.current,
              thresholdMs,
            });
            if (snapped.guide) {
              nextIn = Math.max(0, Math.min(maxDur - span, snapped.snappedStartMs));
              guide = snapped.guide;
            }
          }
          onSetWorkArea(Math.round(nextIn), Math.round(nextIn + span));
          setSnapGuide(guide ? { ...guide, context: 'work-area' } : null);
        }
      } else if (
        st.kind === 'marker' &&
        st.markerId &&
        st.origMarkerTimeMs !== undefined &&
        onPreviewMoveMarker
      ) {
        if (Math.abs(dx) > 2) st.moved = true;
        if (!st.moved) return;
        const curProject = projectRef.current;
        const maxDur = Math.max(15000, getProjectDurationMs(curProject.clips) + 4000);
        let nextTimeMs = Math.max(0, Math.min(maxDur, st.origMarkerTimeMs + deltaMs));
        let guide: TimelineSnapGuide | null = null;
        if (curProject.settings.snapEnabled && !e.shiftKey) {
          const thresholdMs = Math.max(45, Math.min(180, (10 / zoomPxPerSec) * 1000));
          const snapped = snapClipEdgeOrMoveMs({
            mode: 'trim-left',
            candidateStartMs: nextTimeMs,
            clipDurationMs: 0,
            ignoreClipId: '__marker__',
            clips: curProject.clips,
            markers: curProject.markers.filter((m) => m.id !== st.markerId),
            playheadMs: playheadRef.current,
            thresholdMs,
          });
          if (snapped.guide) {
            nextTimeMs = Math.max(0, Math.min(maxDur, snapped.snappedStartMs));
            guide = snapped.guide;
          }
        }
        onPreviewMoveMarker(st.markerId, Math.round(nextTimeMs));
        setSnapGuide(guide ? { ...guide, context: 'marker' } : null);
      }
    };

    const onMouseUp = () => {
      const st = dragStateRef.current;
      if (st?.kind === 'move' && st.clipId && st.origStartMs !== undefined && st.origTrackId) {
        onCommitClipMove(st.clipId, st.origStartMs, st.origTrackId);
      } else if (st?.kind === 'move-batch') {
        if (st.moved) {
          onCommitClipsBatchMove?.();
        } else if (st.clipId && st.additive) {
          onSelectClip(st.clipId, true);
        } else if (st.clipId && !st.moved && !st.additive && !st.baseSelectedIds) {
          onSelectClip(st.clipId, false);
        }
      } else if (st?.kind === 'clip-marquee') {
        if (!st.moved && !st.additive) {
          onSetSelectedClipIds?.([]);
        }
      } else if (st?.kind === 'keyframe' && st.clipId) {
        if (st.moved) {
          onCommitKeyframeDrag?.(st.clipId);
        } else {
          if (st.clickedGroupIds && st.clickedGroupIds.length > 0) {
            setSelectedKfs({ clipId: st.clipId, ids: st.clickedGroupIds });
          }
          if (st.origStartMs !== undefined && st.origKfTimeMs !== undefined) {
            onSeek(st.origStartMs + st.origKfTimeMs);
          }
        }
      } else if (st?.kind === 'kf-marquee' && st.clipId && !st.moved && !st.additive) {
        setSelectedKfs(null);
      } else if ((st?.kind === 'fade-in' || st?.kind === 'fade-out') && st.clipId) {
        onCommitClipFade?.(st.clipId);
      } else if (
        (st?.kind === 'vol-line' || st?.kind === 'vol-node' || st?.kind === 'vol-bezier') &&
        st.clipId
      ) {
        if (st.moved) {
          onCommitClipVolume?.(
            st.clipId,
            st.kind === 'vol-bezier'
              ? 'Edit Volume Bezier Handle'
              : st.kind === 'vol-node'
              ? 'Edit Volume Automation'
              : 'Adjust Clip Volume'
          );
        } else {
          onCommitClipVolume?.(st.clipId, 'Edit Volume Automation');
        }
      } else if (st?.kind === 'marker' && st.markerId) {
        if (st.moved) {
          onCommitMarkerMove?.(st.markerId);
        } else if (st.origMarkerTimeMs !== undefined) {
          onSeek(st.origMarkerTimeMs);
        }
      }
      dragStateRef.current = null;
      setDragReadout(null);
      setSnapGuide(null);
      setActiveKfDrag(null);
      setActiveVolDragClipId(null);
      setKfMarquee(null);
      setClipMarquee(null);
      setDropTargetTrackId(null);
      setResizingTrackId(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [
    zoomPxPerSec,
    onSeek,
    onSelectClip,
    onSetSelectedClipIds,
    onMoveClip,
    onCommitClipMove,
    onMoveClipsBatch,
    onCommitClipsBatchMove,
    onTrimClip,
    onSlipOrSlideClip,
    onPreviewRetimeKeyframe,
    onPreviewBatchRetimeKeyframes,
    onCommitKeyframeDrag,
    onPreviewClipFade,
    onCommitClipFade,
    onPreviewClipVolume,
    onCommitClipVolume,
    onSetWorkArea,
    onPreviewMoveMarker,
    onCommitMarkerMove,
    onSetTrackHeight,
  ]);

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

  const getTrackHeightPx = (track: (typeof orderedTracks)[number]) =>
    resolveTrackHeightPx(track);

  const scopedTracks = orderedTracks.filter((tr) =>
    trackHeightScope === 'all' ? true : tr.kind === trackHeightScope
  );
  const currentScopedHeightPx =
    scopedTracks.length > 0
      ? Math.round(
          scopedTracks.reduce((sum, tr) => sum + resolveTrackHeightPx(tr), 0) /
            scopedTracks.length
        )
      : TRACK_HEIGHT_PRESET_PX.standard;
  const disableHeightTransition = resizingTrackId !== null || isDraggingHeightSlider;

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

  const prevMarker = findAdjacentMarker(project.markers, playheadMs, 'prev');
  const nextMarker = findAdjacentMarker(project.markers, playheadMs, 'next');

  return (
    <section
      ref={timelineSectionRef}
      aria-label="Multi-track timeline"
      className="h-72 shrink-0 relative border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex flex-col select-none hc-surface hc-border"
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
            title={selectedClipIds.length >= 2 ? `Copy ${selectedClipIds.length} clips (Ctrl+C)` : 'Copy selected clip (Ctrl+C)'}
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <Copy className="w-3 h-3" />
            <span>{selectedClipIds.length >= 2 ? `Copy (${selectedClipIds.length})` : 'Copy'}</span>
          </button>

          <button
            type="button"
            disabled={!hasCopiedClip}
            onClick={onPasteClipAtPlayhead}
            title="Paste clip(s) at playhead (Ctrl+V)"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <ClipboardPaste className="w-3 h-3" />
            <span>Paste</span>
          </button>

          <button
            type="button"
            disabled={selectedClipIds.length === 0}
            onClick={() => onDeleteSelected(editTool === 'ripple')}
            title="Delete selected clip(s)"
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
            onClick={() =>
              selectedClipIds.length >= 2 && onToggleReverseBatch
                ? onToggleReverseBatch(selectedClipIds)
                : onToggleReverse()
            }
            title="Reverse clip playback"
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
          >
            <FlipHorizontal className="w-3 h-3" />
            <span>Reverse</span>
          </button>

          {(workspaceMode === 'advanced' || selectedClipIds.length >= 2 || selectedCompound) && (
            <button
              type="button"
              disabled={selectedClipIds.length < 2 && !selectedCompound}
              onClick={selectedCompound ? onUnnestSelected : onCompoundSelected}
              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Layers className="w-3 h-3" />
              <span>{selectedCompound ? 'Unnest' : 'Compound'}</span>
            </button>
          )}

          {onSelectAllClips && (
            <button
              type="button"
              data-testid="timeline-select-all-btn"
              onClick={onSelectAllClips}
              title="Select all unlocked clips (Ctrl+A)"
              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <CheckSquare className="w-3 h-3" />
              <span>All</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedClipIds.length >= 2 && (
            <div
              data-testid="timeline-batch-bar"
              className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-500/60 bg-amber-500/10 text-[10px] font-medium text-amber-400"
            >
              <span className="font-mono-tabular font-semibold px-1">
                {selectedClipIds.length} sel
              </span>
              {onAlignSelectedClips && (
                <>
                  <button
                    type="button"
                    data-testid="batch-align-starts-btn"
                    title="Align selected clip starts to earliest clip"
                    onClick={() => onAlignSelectedClips('starts')}
                    className="px-1.5 py-0.5 rounded hover:bg-amber-500/20 text-zinc-200 flex items-center gap-0.5 whitespace-nowrap"
                  >
                    <AlignLeft className="w-2.5 h-2.5" />
                    <span>Align L</span>
                  </button>
                  <button
                    type="button"
                    data-testid="batch-align-ends-btn"
                    title="Align selected clip ends to latest clip"
                    onClick={() => onAlignSelectedClips('ends')}
                    className="px-1.5 py-0.5 rounded hover:bg-amber-500/20 text-zinc-200 flex items-center gap-0.5 whitespace-nowrap"
                  >
                    <AlignRight className="w-2.5 h-2.5" />
                    <span>Align R</span>
                  </button>
                  <button
                    type="button"
                    data-testid="batch-pack-btn"
                    title="Pack selected clips consecutively (remove gaps)"
                    onClick={() => onAlignSelectedClips('pack')}
                    className="px-1.5 py-0.5 rounded hover:bg-amber-500/20 text-zinc-200 whitespace-nowrap"
                  >
                    Pack
                  </button>
                </>
              )}
              {hasCopiedAttributes && onPasteClipAttributes && (
                <button
                  type="button"
                  data-testid="batch-paste-attrs-btn"
                  title="Paste copied attributes selectively across selected clips"
                  onClick={() => setPasteAttrDialogTargets(selectedClipIds)}
                  className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 flex items-center gap-0.5 whitespace-nowrap"
                >
                  <Sliders className="w-2.5 h-2.5" />
                  <span>Paste Attrs</span>
                </button>
              )}
              {onSetSelectedClipIds && (
                <button
                  type="button"
                  aria-label="Clear multi-clip selection"
                  title="Clear selection (Esc)"
                  onClick={() => onSetSelectedClipIds([])}
                  className="p-0.5 rounded hover:bg-zinc-700/50 text-zinc-400 hover:text-zinc-100"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
          {selectedKfs && selectedKfs.ids.length > 0 && (
            <div
              data-testid="timeline-kf-selection-bar"
              className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-sky-500/60 bg-sky-500/10 text-[10px] font-mono-tabular text-sky-400"
            >
              <span>{selectedKfs.ids.length} KF{selectedKfs.ids.length === 1 ? '' : 's'}</span>
              {onDeleteKeyframesBatch && (
                <button
                  type="button"
                  data-testid="timeline-kf-delete-selected"
                  onClick={() => {
                    onDeleteKeyframesBatch(selectedKfs.clipId, selectedKfs.ids);
                    setSelectedKfs(null);
                  }}
                  className="px-1 rounded hover:bg-red-500/20 text-red-400 font-sans font-medium"
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedKfs(null)}
                className="px-1 rounded hover:bg-zinc-700/40 text-zinc-400 hover:text-zinc-200 font-sans"
              >
                Clear
              </button>
            </div>
          )}
          {onSetWorkAreaAtPlayhead && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                data-testid="timeline-set-in-btn"
                title="Set Work Area In point at playhead (I)"
                onClick={() => onSetWorkAreaAtPlayhead('in')}
                className={`px-1.5 py-1 rounded border text-[10px] font-mono-tabular font-semibold whitespace-nowrap ${
                  workArea
                    ? 'border-amber-500/60 text-amber-400 bg-amber-500/10'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:border-amber-500 hover:text-amber-400'
                }`}
              >
                I
              </button>
              <button
                type="button"
                data-testid="timeline-set-out-btn"
                title="Set Work Area Out point at playhead (O)"
                onClick={() => onSetWorkAreaAtPlayhead('out')}
                className={`px-1.5 py-1 rounded border text-[10px] font-mono-tabular font-semibold whitespace-nowrap ${
                  workArea
                    ? 'border-amber-500/60 text-amber-400 bg-amber-500/10'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:border-amber-500 hover:text-amber-400'
                }`}
              >
                O
              </button>
              {workArea && onClearWorkArea && (
                <button
                  type="button"
                  data-testid="timeline-clear-work-area-btn"
                  title={`Clear Work Area ${formatTimecode(workArea.inMs, project.settings.fps).slice(3, 8)}–${formatTimecode(workArea.outMs, project.settings.fps).slice(3, 8)} (Alt+X)`}
                  onClick={onClearWorkArea}
                  className="px-1.5 py-1 rounded border border-amber-500/50 bg-amber-500/10 text-[10px] font-mono-tabular text-amber-400 hover:bg-amber-500/20 flex items-center gap-1 whitespace-nowrap"
                >
                  <span>{((workArea.outMs - workArea.inMs) / 1000).toFixed(1)}s</span>
                  <span className="text-zinc-400 hover:text-zinc-100">×</span>
                </button>
              )}
            </div>
          )}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              data-testid="timeline-prev-marker-btn"
              disabled={!prevMarker}
              onClick={() => prevMarker && onSeek(prevMarker.timeMs)}
              title={
                prevMarker
                  ? `Jump to previous marker: ${prevMarker.label} (Shift+Left)`
                  : 'No previous marker (Shift+Left)'
              }
              aria-label="Jump to previous marker"
              className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-35 text-zinc-500 hover:text-amber-500"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onAddMarker('user')}
              title="Add marker at playhead (M) · Shift+M for chapter"
              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Bookmark className="w-3 h-3 text-amber-500" />
              <span>Marker</span>
            </button>
            <button
              type="button"
              data-testid="timeline-next-marker-btn"
              disabled={!nextMarker}
              onClick={() => nextMarker && onSeek(nextMarker.timeMs)}
              title={
                nextMarker
                  ? `Jump to next marker: ${nextMarker.label} (Shift+Right)`
                  : 'No next marker (Shift+Right)'
              }
              aria-label="Jump to next marker"
              className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 disabled:opacity-35 text-zinc-500 hover:text-amber-500"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              data-testid="markers-manager-toggle"
              aria-expanded={showMarkersManager}
              onClick={() => {
                setShowMarkersManager((open) => !open);
                setShowBeatSync(false);
                setFocusedMarkerId(null);
              }}
              title="Manage markers, chapters & YouTube timestamp exports"
              className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                showMarkersManager
                  ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:border-amber-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <List className="w-3 h-3" />
              <span>Chapters</span>
              <span className="font-mono-tabular text-[10px] opacity-80">
                {project.markers.length}
              </span>
            </button>
            <button
              type="button"
              data-testid="beat-sync-toggle"
              aria-expanded={showBeatSync}
              onClick={() => {
                setShowBeatSync((open) => !open);
                setShowMarkersManager(false);
              }}
              title="Detect audio beats, toggle visual beat grid, and sync beat markers"
              className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                showBeatSync || beatGrid.showOverlay
                  ? 'border-sky-500 text-sky-400 bg-sky-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:border-sky-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Activity className="w-3 h-3" />
              <span>{beatGrid.hasDetected ? `${beatGrid.bpm} BPM` : 'Beats'}</span>
            </button>
          </div>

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

          <button
            type="button"
            data-testid="toggle-volume-automation-btn"
            aria-label="Toggle volume rubber-band automation overlay"
            aria-pressed={showVolumeAutomation}
            title="Show/hide volume automation rubber-band lines on clips (drag line for gain, Shift+click or double-click line to add nodes)"
            onClick={() => setShowVolumeAutomation((v) => !v)}
            className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
              showVolumeAutomation
                ? 'border-emerald-500/80 text-emerald-500 bg-emerald-500/10'
                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Activity className="w-3 h-3" />
            <span>Vol Line</span>
          </button>

          {onOpenSmartCutForClip && (
            <button
              type="button"
              data-testid="timeline-autocut-btn"
              aria-label="Open Smart Silence and Filler Auto-Cut"
              aria-pressed={showSmartCutPreview}
              title="Preview & auto-cut silences and filler words across clips"
              onClick={() => {
                const targetId =
                  selectedClipIds[0] ??
                  project.clips.find((c) => {
                    const tr = project.tracks.find((t) => t.id === c.trackId);
                    const ast = project.mediaBin.find((m) => m.id === c.mediaId);
                    return tr?.kind === 'audio' || Boolean(ast?.hasAudio);
                  })?.id ??
                  project.clips[0]?.id;
                if (targetId) onOpenSmartCutForClip(targetId);
              }}
              className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                showSmartCutPreview && smartCutPreviewRegions.some((r) => r.enabled)
                  ? 'border-rose-500/80 text-rose-400 bg-rose-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Scissors className="w-3 h-3 text-rose-400" />
              <span>Auto-Cut</span>
            </button>
          )}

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

          <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-800 mx-0.5 shrink-0" />

          {/* Track Height Zoom Slider (All / Video / Audio) */}
          <div
            data-testid="track-height-zoom-control"
            className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 shrink-0 hc-border"
            title="Expand or collapse track heights (double-click slider to reset)"
          >
            <Rows3 className="w-3 h-3 text-zinc-500 shrink-0" />
            <div className="flex items-center rounded bg-zinc-200/70 dark:bg-zinc-800/80 p-[1px]">
              {(
                [
                  { id: 'all', label: 'All', title: 'Resize all tracks' },
                  { id: 'video', label: 'V', title: 'Resize video tracks' },
                  { id: 'audio', label: 'A', title: 'Resize audio tracks' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`track-height-scope-${opt.id}`}
                  aria-pressed={trackHeightScope === opt.id}
                  title={opt.title}
                  onClick={() => setTrackHeightScope(opt.id)}
                  className={`px-1 py-[1px] rounded-[2px] text-[9.5px] font-semibold leading-none transition-colors ${
                    trackHeightScope === opt.id
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <input
              type="range"
              data-testid="track-height-zoom-slider"
              aria-label={`Track height zoom (${trackHeightScope})`}
              min={MIN_TRACK_HEIGHT_PX}
              max={MAX_TRACK_HEIGHT_PX}
              value={currentScopedHeightPx}
              onPointerDown={() => setIsDraggingHeightSlider(true)}
              onPointerUp={() => setIsDraggingHeightSlider(false)}
              onPointerCancel={() => setIsDraggingHeightSlider(false)}
              onBlur={() => setIsDraggingHeightSlider(false)}
              onDoubleClick={() =>
                onSetTracksHeightByKind?.(
                  trackHeightScope,
                  TRACK_HEIGHT_PRESET_PX.standard
                )
              }
              onChange={(e) =>
                onSetTracksHeightByKind?.(trackHeightScope, Number(e.target.value))
              }
              className="w-16 accent-amber-500 cursor-pointer"
            />
            <span
              data-testid="track-height-zoom-value"
              className="text-[10px] font-mono-tabular text-zinc-500 w-8 text-right"
            >
              {currentScopedHeightPx}px
            </span>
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
        <div
          ref={trackHeadersScrollRef}
          onScroll={(e) => {
            if (syncingScrollRef.current === 'lanes') return;
            syncingScrollRef.current = 'headers';
            if (scrollRef.current) {
              scrollRef.current.scrollTop = e.currentTarget.scrollTop;
            }
            requestAnimationFrame(() => {
              syncingScrollRef.current = null;
            });
          }}
          className="w-48 shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex flex-col overflow-y-auto overflow-x-hidden"
        >
          <div className="sticky top-0 z-20 h-7 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-2.5 flex items-center justify-between text-[11px] font-medium text-zinc-500 shrink-0">
            <span>Tracks ({orderedTracks.length})</span>
            <span className="text-[9.5px] font-mono-tabular text-zinc-400">
              {MIN_TRACK_HEIGHT_PX}–{MAX_TRACK_HEIGHT_PX}px
            </span>
          </div>
          {orderedTracks.map((track) => {
            const trackHeightPx = getTrackHeightPx(track);
            const isCompactRow = trackHeightPx < 48;
            return (
              <div
                key={track.id}
                data-testid={`track-header-${track.id}`}
                style={{ height: `${trackHeightPx}px` }}
                className={`relative px-2 border-b border-zinc-200 dark:border-zinc-800/80 flex flex-col justify-center shrink-0 overflow-hidden ${
                  disableHeightTransition
                    ? ''
                    : 'transition-[height] duration-150 ease-out motion-reduce:transition-none'
                }`}
              >
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <div className="min-w-0 flex items-center gap-1">
                    <p className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                      {track.name}
                    </p>
                    {isCompactRow && (
                      <button
                        type="button"
                        onClick={() => onCycleTrackHeight(track.id)}
                        title="Cycle track height (compact / standard / expanded)"
                        className="text-[9.5px] font-mono-tabular text-zinc-500 hover:text-amber-500 shrink-0"
                      >
                        {trackHeightPx}px
                      </button>
                    )}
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
                {!isCompactRow && (
                  <div className="mt-1 flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onCycleTrackHeight(track.id)}
                      title="Cycle track height (compact / standard / expanded)"
                      className="text-[9.5px] font-mono-tabular text-zinc-500 hover:text-amber-500 shrink-0 w-10 text-left"
                    >
                      {trackHeightPx}px
                    </button>
                    <input
                      type="range"
                      data-testid={`track-height-slider-${track.id}`}
                      aria-label={`${track.name} height`}
                      min={MIN_TRACK_HEIGHT_PX}
                      max={MAX_TRACK_HEIGHT_PX}
                      value={trackHeightPx}
                      onPointerDown={() => setIsDraggingHeightSlider(true)}
                      onPointerUp={() => setIsDraggingHeightSlider(false)}
                      onPointerCancel={() => setIsDraggingHeightSlider(false)}
                      onBlur={() => setIsDraggingHeightSlider(false)}
                      onDoubleClick={() =>
                        onSetTrackHeight?.(track.id, TRACK_HEIGHT_PRESET_PX.standard)
                      }
                      onChange={(e) =>
                        onSetTrackHeight?.(track.id, Number(e.target.value))
                      }
                      className="flex-1 min-w-0 h-1 accent-amber-500 cursor-pointer"
                    />
                  </div>
                )}
                {/* Bottom-edge individual track resize handle */}
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label={`Resize ${track.name} height`}
                  data-testid={`track-resize-handle-${track.id}`}
                  title="Drag to resize track height (double-click to reset)"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setResizingTrackId(track.id);
                    dragStateRef.current = {
                      kind: 'track-resize',
                      resizeTrackId: track.id,
                      origTrackHeightPx: trackHeightPx,
                      startX: e.clientX,
                      startY: e.clientY,
                    };
                  }}
                  onDoubleClick={() =>
                    onSetTrackHeight?.(track.id, TRACK_HEIGHT_PRESET_PX.standard)
                  }
                  className="absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize z-10 hover:bg-amber-500/60 transition-colors"
                />
              </div>
            );
          })}
        </div>

        {/* Right Scrollable Ruler & Lanes */}
        <div
          ref={scrollRef}
          onScroll={(e) => {
            if (hoveredMarker) setHoveredMarker(null);
            if (syncingScrollRef.current === 'headers') return;
            syncingScrollRef.current = 'lanes';
            if (trackHeadersScrollRef.current) {
              trackHeadersScrollRef.current.scrollTop = e.currentTarget.scrollTop;
            }
            requestAnimationFrame(() => {
              syncingScrollRef.current = null;
            });
          }}
          className="flex-1 overflow-auto relative bg-zinc-950/95"
        >
          <div style={{ width: `${timelineWidthPx}px` }} className="relative min-h-full">
            {/* Timecode Ruler + Markers */}
            <div
              role="slider"
              data-testid="timeline-ruler"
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
              className="sticky top-0 z-20 h-7 border-b border-zinc-800 bg-zinc-900 cursor-ew-resize"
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
              {beatGrid.showOverlay && beatGridLines.length > 0 && (
                <div
                  data-testid="timeline-ruler-beat-grid"
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                >
                  {beatGridLines.map((line) => (
                    <div
                      key={line.beatNumber}
                      style={{ left: `${msToPx(line.timeMs)}px` }}
                      className={`absolute bottom-0 w-px ${
                        line.isDownbeat ? 'h-2.5 bg-sky-400/90' : 'h-1.5 bg-sky-400/40'
                      }`}
                    >
                      {line.isDownbeat && zoomPxPerSec >= 35 && (
                        <span className="absolute -top-2.5 left-0.5 text-[8px] leading-none font-mono-tabular text-sky-400/85">
                          {line.barNumber}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {workArea && (
                <div
                  data-testid="work-area-bar"
                  style={{
                    left: `${msToPx(workArea.inMs)}px`,
                    width: `${Math.max(8, msToPx(workArea.outMs - workArea.inMs))}px`,
                  }}
                  title={`Work Area ${formatTimecode(workArea.inMs, project.settings.fps).slice(3, 8)} – ${formatTimecode(workArea.outMs, project.settings.fps).slice(3, 8)} (drag bar to shift, brackets to trim)`}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    if (!onSetWorkArea) return;
                    dragStateRef.current = {
                      kind: 'work-area-move',
                      startX: e.clientX,
                      origWorkInMs: workArea.inMs,
                      origWorkOutMs: workArea.outMs,
                    };
                  }}
                  className="absolute top-0 h-2.5 bg-amber-400/30 border-t-2 border-amber-400 cursor-grab active:cursor-grabbing z-10"
                >
                  <button
                    type="button"
                    data-testid="work-area-in-handle"
                    aria-label="Drag Work Area In point"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      if (!onSetWorkArea) return;
                      dragStateRef.current = {
                        kind: 'work-area-in',
                        startX: e.clientX,
                        origWorkInMs: workArea.inMs,
                        origWorkOutMs: workArea.outMs,
                      };
                    }}
                    className="absolute -left-1 -top-[2px] w-2 h-7 bg-amber-400 hover:bg-amber-300 border border-zinc-950 rounded-l-[2px] cursor-ew-resize flex items-center justify-center z-20"
                  >
                    <span className="w-px h-3 bg-zinc-950/80" />
                  </button>
                  <button
                    type="button"
                    data-testid="work-area-out-handle"
                    aria-label="Drag Work Area Out point"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      if (!onSetWorkArea) return;
                      dragStateRef.current = {
                        kind: 'work-area-out',
                        startX: e.clientX,
                        origWorkInMs: workArea.inMs,
                        origWorkOutMs: workArea.outMs,
                      };
                    }}
                    className="absolute -right-1 -top-[2px] w-2 h-7 bg-amber-400 hover:bg-amber-300 border border-zinc-950 rounded-r-[2px] cursor-ew-resize flex items-center justify-center z-20"
                  >
                    <span className="w-px h-3 bg-zinc-950/80" />
                  </button>
                </div>
              )}
              {project.markers.map((mk) => {
                const isChapter = mk.kind === 'chapter';
                const isBeat = mk.kind === 'beat';
                const showTooltip = (el: HTMLElement) => {
                  if (dragStateRef.current) return;
                  const rect = el.getBoundingClientRect();
                  setHoveredMarker({
                    markerId: mk.id,
                    anchorX: rect.left + rect.width / 2,
                    anchorY: rect.top,
                  });
                };
                return (
                  <React.Fragment key={mk.id}>
                    <button
                      type="button"
                      data-testid={`ruler-marker-${mk.id}`}
                      aria-label={`${isChapter ? 'Chapter' : isBeat ? 'Beat' : 'Marker'}: ${mk.label} at ${formatTimecode(mk.timeMs, project.settings.fps)}`}
                      onMouseEnter={(e) => showTooltip(e.currentTarget)}
                      onMouseLeave={() =>
                        setHoveredMarker((curr) => (curr?.markerId === mk.id ? null : curr))
                      }
                      onFocus={(e) => showTooltip(e.currentTarget)}
                      onBlur={() =>
                        setHoveredMarker((curr) => (curr?.markerId === mk.id ? null : curr))
                      }
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setHoveredMarker(null);
                        dragStateRef.current = {
                          kind: 'marker',
                          markerId: mk.id,
                          origMarkerTimeMs: mk.timeMs,
                          startX: e.clientX,
                          moved: false,
                        };
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setHoveredMarker(null);
                        setFocusedMarkerId(mk.id);
                        setShowMarkersManager(true);
                      }}
                      style={{ left: `${msToPx(mk.timeMs)}px`, backgroundColor: mk.color }}
                      className={
                        isChapter
                          ? 'absolute bottom-0.5 -translate-x-1/2 w-3 h-3.5 rounded-t-[2px] rounded-b-[4px] border border-zinc-950/80 shadow-xs cursor-ew-resize z-20 flex items-center justify-center'
                          : isBeat
                          ? 'absolute bottom-0.5 -translate-x-1/2 w-2 h-2 rotate-45 rounded-[1px] opacity-85 cursor-ew-resize z-15'
                          : 'absolute bottom-0.5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 rounded-[1px] border border-zinc-950/60 cursor-ew-resize z-20'
                      }
                    >
                      {isChapter && <Flag className="w-2 h-2 text-zinc-950" />}
                    </button>
                    {isChapter && (
                      <span
                        style={{ left: `${msToPx(mk.timeMs) + 8}px`, color: mk.color }}
                        className="absolute bottom-0.5 text-[9px] font-semibold leading-none max-w-[88px] truncate pointer-events-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)] z-15"
                      >
                        {mk.label}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Track Lanes (supports marquee box-select across empty lane space) */}
            <div
              ref={lanesContainerRef}
              data-testid="timeline-lanes-container"
              onMouseDown={(e) => {
                if (e.button !== 0 || editTool === 'razor') return;
                if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.testid?.startsWith('track-lane-')) {
                  return;
                }
                setSelectedKfs(null);
                dragStateRef.current = {
                  kind: 'clip-marquee',
                  startX: e.clientX,
                  startY: e.clientY,
                  additive: e.shiftKey,
                  baseSelectedIds: e.shiftKey ? selectedClipIdsRef.current : [],
                  moved: false,
                };
              }}
              className="relative"
            >
              {beatGrid.showOverlay && beatGridLines.length > 0 && (
                <div
                  aria-hidden="true"
                  data-testid="timeline-beat-grid-overlay"
                  className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
                >
                  {beatGridLines.map((line) => (
                    <div
                      key={line.beatNumber}
                      style={{ left: `${msToPx(line.timeMs)}px` }}
                      className={`absolute top-0 bottom-0 ${
                        line.isDownbeat
                          ? 'w-px bg-sky-400/35'
                          : 'w-px bg-sky-400/15 border-l border-dashed border-sky-400/20'
                      }`}
                    />
                  ))}
                </div>
              )}
              {clipMarquee && (
                <div
                  data-testid="timeline-clip-marquee"
                  style={{
                    left: `${Math.min(clipMarquee.x1, clipMarquee.x2)}px`,
                    top: `${Math.min(clipMarquee.y1, clipMarquee.y2)}px`,
                    width: `${Math.abs(clipMarquee.x2 - clipMarquee.x1)}px`,
                    height: `${Math.abs(clipMarquee.y2 - clipMarquee.y1)}px`,
                  }}
                  className="pointer-events-none absolute border border-dashed border-amber-400 bg-amber-400/15 rounded-[2px] z-30"
                />
              )}
            {orderedTracks.map((track) => {
              const trackClips = project.clips.filter((c) => c.trackId === track.id);
              const adjacentPairs =
                track.kind !== 'audio' ? findAdjacentClipPairs(trackClips, track.id) : [];
              const hPx = getTrackHeightPx(track);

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
                  ref={(el) => {
                    trackLaneRefs.current[track.id] = el;
                  }}
                  data-testid={`track-lane-${track.id}`}
                  style={{ height: `${hPx}px` }}
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) {
                      setSelectedKfs(null);
                    }
                  }}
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
                    disableHeightTransition
                      ? 'transition-colors'
                      : 'transition-[height,background-color] duration-150 ease-out motion-reduce:transition-none'
                  } ${
                    track.locked
                      ? 'opacity-60'
                      : dropTargetTrackId === track.id
                      ? 'bg-amber-500/12 ring-1 ring-inset ring-amber-400/70'
                      : ''
                  }`}
                >
                  {beatGrid.showOverlay &&
                    beatGrid.detectedBeats.length > 0 &&
                    (beatGrid.sourceTrackId === track.id ||
                      (!beatGrid.sourceTrackId && track.kind === 'audio')) && (
                      <div
                        aria-hidden="true"
                        data-testid={`track-beat-transients-${track.id}`}
                        className="pointer-events-none absolute inset-x-0 top-0 h-2 z-20 overflow-hidden"
                      >
                        {beatGrid.detectedBeats.map((b) => (
                          <span
                            key={b.index}
                            style={{ left: `${msToPx(b.timeMs)}px` }}
                            className={`absolute top-[2px] -translate-x-1/2 rounded-full ${
                              b.isDownbeat
                                ? 'w-1.5 h-1.5 bg-sky-300 shadow-[0_0_6px_rgba(56,189,248,0.95)]'
                                : 'w-1 h-1 bg-sky-400/80'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  {trackClips.map((clip: TimelineClip) => {
                    const isSelected = selectedClipIds.includes(clip.id);
                    const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
                    const kfCount = Object.values(clip.keyframes).reduce(
                      (sum, arr) => sum + (arr?.length ?? 0),
                      0
                    );
                    const kfGroups = kfCount > 0 ? groupClipKeyframes(clip) : [];
                    const leftPx = msToPx(clip.startMs);
                    const widthPx = Math.max(26, msToPx(clip.durationMs));
                    const isFxDropTarget = dropTargetClipId === clip.id;
                    const activeFxCount = clip.effects.filter((fx) => fx.enabled).length;
                    const hasLut = Boolean(clip.color.lutId);
                    const supportsAudioFade =
                      track.kind === 'audio' || Boolean(asset?.hasAudio);
                    const clampedFades = supportsAudioFade
                      ? clampClipFades(
                          clip.audio.fadeInMs,
                          clip.audio.fadeOutMs,
                          clip.durationMs
                        )
                      : { fadeInMs: 0, fadeOutMs: 0 };
                    const fadeInPct =
                      clip.durationMs > 0
                        ? (clampedFades.fadeInMs / clip.durationMs) * 100
                        : 0;
                    const fadeOutPct =
                      clip.durationMs > 0
                        ? (clampedFades.fadeOutMs / clip.durationMs) * 100
                        : 0;
                    const fadeInPx = (fadeInPct / 100) * widthPx;
                    const fadeOutPx = (fadeOutPct / 100) * widthPx;
                    const volGeom = supportsAudioFade
                      ? buildVolumeAutomationGeometry(clip)
                      : null;
                    const hasNonZeroFlatVol =
                      supportsAudioFade && Math.abs(clip.audio.volumeDb) >= 0.1;
                    const isVolDragging = activeVolDragClipId === clip.id;
                    const activeReadout =
                      dragReadout?.clipId === clip.id ? dragReadout.label : null;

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
                          if (e.altKey && kfGroups.length > 0) {
                            const clipRect = e.currentTarget.getBoundingClientRect();
                            onSelectClip(clip.id, false);
                            const kfPoints: Array<{ id: string; x: number; y: number }> = [];
                            for (const g of kfGroups) {
                              const rawLeft =
                                clip.durationMs > 0
                                  ? (g.timeMs / clip.durationMs) * clipRect.width
                                  : 0;
                              const cx = Math.max(
                                8,
                                Math.min(Math.max(8, clipRect.width - 8), rawLeft)
                              );
                              for (const id of g.ids) {
                                kfPoints.push({ id, x: cx, y: clipRect.height - 6 });
                              }
                            }
                            const baseSelectedIds =
                              e.shiftKey && selectedKfs?.clipId === clip.id
                                ? selectedKfs.ids
                                : [];
                            dragStateRef.current = {
                              kind: 'kf-marquee',
                              clipId: clip.id,
                              startX: e.clientX,
                              startY: e.clientY,
                              clipRectLeft: clipRect.left,
                              clipRectTop: clipRect.top,
                              clipWidthPx: clipRect.width,
                              clipHeightPx: clipRect.height,
                              additive: e.shiftKey,
                              baseSelectedIds,
                              kfPoints,
                              moved: false,
                            };
                            return;
                          }
                          if (selectedKfs && selectedKfs.clipId !== clip.id) {
                            setSelectedKfs(null);
                          }

                          const curSelected = selectedClipIdsRef.current;
                          const alreadySelected = curSelected.includes(clip.id);

                          if (editTool === 'slip' || editTool === 'slide') {
                            onSelectClip(clip.id, e.shiftKey);
                            dragStateRef.current = {
                              kind: 'slip-slide',
                              clipId: clip.id,
                              startX: e.clientX,
                              lastAppliedDeltaMs: 0,
                            };
                            return;
                          }

                          // Preserve multi-selection when dragging one of the selected clips
                          if (!e.shiftKey && alreadySelected && curSelected.length >= 2 && onMoveClipsBatch) {
                            const origTrackIdx = orderedTracks.findIndex((t) => t.id === clip.trackId);
                            dragStateRef.current = {
                              kind: 'move-batch',
                              clipId: clip.id,
                              batchIds: curSelected,
                              origTrackIdx,
                              startX: e.clientX,
                              startY: e.clientY,
                              moved: false,
                            };
                            return;
                          }

                          onSelectClip(clip.id, e.shiftKey);
                          const nextIds = e.shiftKey
                            ? alreadySelected
                              ? curSelected
                              : [...curSelected, clip.id]
                            : [clip.id];

                          if (nextIds.length >= 2 && onMoveClipsBatch) {
                            const origTrackIdx = orderedTracks.findIndex((t) => t.id === clip.trackId);
                            dragStateRef.current = {
                              kind: 'move-batch',
                              clipId: clip.id,
                              batchIds: nextIds,
                              origTrackIdx,
                              startX: e.clientX,
                              startY: e.clientY,
                              additive: e.shiftKey && alreadySelected,
                              moved: false,
                            };
                          } else {
                            dragStateRef.current = {
                              kind: 'move',
                              clipId: clip.id,
                              startX: e.clientX,
                              origStartMs: clip.startMs,
                              origTrackId: clip.trackId,
                              origTrackKind: track.kind,
                              currentTrackId: clip.trackId,
                              clipDurationMs: clip.durationMs,
                              snapClips: projectRef.current.clips,
                            };
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!selectedClipIds.includes(clip.id)) {
                            onSelectClip(clip.id, false);
                          }
                          let clickTimeMs = playheadMs;
                          if (scrollRef.current) {
                            const rect = scrollRef.current.getBoundingClientRect();
                            const relX = e.clientX - rect.left + scrollRef.current.scrollLeft;
                            clickTimeMs = Math.max(
                              clip.startMs + 100,
                              Math.min(clip.startMs + clip.durationMs - 100, pxToMs(relX))
                            );
                          }
                          const menuW = 236;
                          const menuH = 420;
                          const x = Math.max(
                            8,
                            Math.min(window.innerWidth - menuW - 8, e.clientX)
                          );
                          const y = Math.max(
                            8,
                            Math.min(window.innerHeight - menuH - 8, e.clientY)
                          );
                          setClipContextMenu({ clipId: clip.id, x, y, clickTimeMs });
                        }}
                        className={`group/clip absolute top-1 bottom-1 rounded border overflow-visible cursor-grab active:cursor-grabbing flex flex-col justify-between px-1.5 py-0.5 transition-shadow ${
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
                              origStartMs: clip.startMs,
                              origEndMs: clip.startMs + clip.durationMs,
                              clipDurationMs: clip.durationMs,
                              lastAppliedDeltaMs: 0,
                              snapClips: projectRef.current.clips,
                            };
                          }}
                          className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-amber-400/80 z-10"
                        />

                        {/* Inline Smart Silence & Filler Cut-Zone Preview Overlays */}
                        {showSmartCutPreview &&
                          (() => {
                            const clipCutRegions = smartCutPreviewRegions.filter(
                              (r) => r.clipId === clip.id && r.enabled
                            );
                            if (clipCutRegions.length === 0) return null;
                            return (
                              <div
                                data-testid={`clip-smartcut-overlay-${clip.id}`}
                                aria-hidden="true"
                                className="absolute inset-0 pointer-events-none rounded overflow-hidden z-[12]"
                              >
                                {clipCutRegions.map((reg) => {
                                  const leftPct = Math.max(
                                    0,
                                    Math.min(100, (reg.localStartMs / Math.max(1, clip.durationMs)) * 100)
                                  );
                                  const widthPct = Math.max(
                                    1.2,
                                    Math.min(
                                      100 - leftPct,
                                      ((reg.localEndMs - reg.localStartMs) / Math.max(1, clip.durationMs)) *
                                        100
                                    )
                                  );
                                  const isFiller = reg.kind === 'filler';
                                  return (
                                    <div
                                      key={reg.id}
                                      style={{
                                        left: `${leftPct.toFixed(2)}%`,
                                        width: `${widthPct.toFixed(2)}%`,
                                        backgroundImage: isFiller
                                          ? 'repeating-linear-gradient(-45deg, rgba(245,158,11,0.34), rgba(245,158,11,0.34) 3px, rgba(245,158,11,0.12) 3px, rgba(245,158,11,0.12) 6px)'
                                          : 'repeating-linear-gradient(-45deg, rgba(244,63,94,0.36), rgba(244,63,94,0.36) 3px, rgba(244,63,94,0.12) 3px, rgba(244,63,94,0.12) 6px)',
                                      }}
                                      className={`absolute top-0 bottom-0 border-x ${
                                        isFiller
                                          ? 'border-amber-400/80'
                                          : 'border-rose-400/80'
                                      }`}
                                    >
                                      {widthPct * (widthPx / 100) >= 24 && (
                                        <span
                                          className={`inline-block px-0.5 text-[7.5px] font-bold uppercase tracking-tight leading-tight ${
                                            isFiller
                                              ? 'bg-amber-500/90 text-zinc-950'
                                              : 'bg-rose-500/90 text-white'
                                          }`}
                                        >
                                          {isFiller ? 'FILL' : 'CUT'}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })()}

                        {/* Audio Fade Envelope Shading */}
                        {supportsAudioFade && (clampedFades.fadeInMs > 0 || clampedFades.fadeOutMs > 0) && (
                          <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            aria-hidden="true"
                            className="absolute inset-0 w-full h-full pointer-events-none rounded overflow-hidden z-[5]"
                          >
                            {fadeInPct > 0.2 && (
                              <>
                                <polygon
                                  points={`0,0 ${fadeInPct.toFixed(2)},0 0,100`}
                                  fill="rgba(0,0,0,0.44)"
                                />
                                <line
                                  x1="0"
                                  y1="100"
                                  x2={fadeInPct.toFixed(2)}
                                  y2="0"
                                  stroke={track.kind === 'audio' ? '#6ee7b7' : '#fcd34d'}
                                  strokeWidth="1.5"
                                  vectorEffect="non-scaling-stroke"
                                />
                              </>
                            )}
                            {fadeOutPct > 0.2 && (
                              <>
                                <polygon
                                  points={`${(100 - fadeOutPct).toFixed(2)},0 100,0 100,100`}
                                  fill="rgba(0,0,0,0.44)"
                                />
                                <line
                                  x1={(100 - fadeOutPct).toFixed(2)}
                                  y1="0"
                                  x2="100"
                                  y2="100"
                                  stroke={track.kind === 'audio' ? '#6ee7b7' : '#fcd34d'}
                                  strokeWidth="1.5"
                                  vectorEffect="non-scaling-stroke"
                                />
                              </>
                            )}
                          </svg>
                        )}

                        {/* Draggable Audio Fade-In / Fade-Out Corner Handles */}
                        {supportsAudioFade && !track.locked && widthPx >= 42 && (
                          <>
                            <button
                              type="button"
                              aria-label={`Adjust fade in for ${clip.label}`}
                              data-testid={`clip-fade-in-${clip.id}`}
                              title={`Fade in: ${(clampedFades.fadeInMs / 1000).toFixed(2)}s (drag to adjust, double-click to reset)`}
                              style={{
                                left: `${Math.max(7, Math.min(widthPx - 14, fadeInPx))}px`,
                              }}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id, false);
                                dragStateRef.current = {
                                  kind: 'fade-in',
                                  clipId: clip.id,
                                  startX: e.clientX,
                                  origFadeMs: clampedFades.fadeInMs,
                                  maxFadeMs: Math.max(0, clip.durationMs - clampedFades.fadeOutMs),
                                  lastAppliedDeltaMs: clampedFades.fadeInMs,
                                };
                                setDragReadout({
                                  clipId: clip.id,
                                  label: `Fade In ${(clampedFades.fadeInMs / 1000).toFixed(2)}s`,
                                });
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onPreviewClipFade?.(clip.id, 'in', 0);
                                onCommitClipFade?.(clip.id);
                              }}
                              className={`absolute -top-1 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-zinc-950 shadow z-20 cursor-ew-resize transition-opacity ${
                                track.kind === 'audio'
                                  ? 'bg-emerald-300 hover:bg-emerald-200'
                                  : 'bg-amber-300 hover:bg-amber-200'
                              } ${
                                clampedFades.fadeInMs > 0 || isSelected
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover/clip:opacity-100'
                              }`}
                            />
                            <button
                              type="button"
                              aria-label={`Adjust fade out for ${clip.label}`}
                              data-testid={`clip-fade-out-${clip.id}`}
                              title={`Fade out: ${(clampedFades.fadeOutMs / 1000).toFixed(2)}s (drag to adjust, double-click to reset)`}
                              style={{
                                right: `${Math.max(7, Math.min(widthPx - 14, fadeOutPx))}px`,
                              }}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id, false);
                                dragStateRef.current = {
                                  kind: 'fade-out',
                                  clipId: clip.id,
                                  startX: e.clientX,
                                  origFadeMs: clampedFades.fadeOutMs,
                                  maxFadeMs: Math.max(0, clip.durationMs - clampedFades.fadeInMs),
                                  lastAppliedDeltaMs: clampedFades.fadeOutMs,
                                };
                                setDragReadout({
                                  clipId: clip.id,
                                  label: `Fade Out ${(clampedFades.fadeOutMs / 1000).toFixed(2)}s`,
                                });
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onPreviewClipFade?.(clip.id, 'out', 0);
                                onCommitClipFade?.(clip.id);
                              }}
                              className={`absolute -top-1 translate-x-1/2 w-2.5 h-2.5 rounded-full border border-zinc-950 shadow z-20 cursor-ew-resize transition-opacity ${
                                track.kind === 'audio'
                                  ? 'bg-emerald-300 hover:bg-emerald-200'
                                  : 'bg-amber-300 hover:bg-amber-200'
                              } ${
                                clampedFades.fadeOutMs > 0 || isSelected
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover/clip:opacity-100'
                              }`}
                            />
                          </>
                        )}

                        {/* Clip Label + Indicators */}
                        <div className="relative z-10 flex items-center justify-between gap-1 text-[11px] font-medium leading-none pointer-events-none">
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
                            {clip.text && !isFxDropTarget && widthPx >= 76 && (
                              <>
                                {clip.text.karaokeMode && clip.text.karaokeMode !== 'none' && (
                                  <span
                                    data-testid={`clip-karaoke-badge-${clip.id}`}
                                    className="px-1 rounded bg-amber-500/25 text-amber-200 border border-amber-400/30"
                                  >
                                    {KARAOKE_MODE_LABELS[clip.text.karaokeMode]}
                                  </span>
                                )}
                                {clip.text.animationIn !== 'none' && widthPx >= 120 && (
                                  <span className="px-1 rounded bg-black/35 text-zinc-200">
                                    {TEXT_ANIMATION_IN_LABELS[clip.text.animationIn]}
                                  </span>
                                )}
                              </>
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
                            {supportsAudioFade &&
                              !isFxDropTarget &&
                              widthPx >= 76 &&
                              volGeom &&
                              (volGeom.isAutomated || hasNonZeroFlatVol) && (
                                <span
                                  data-testid={`clip-vol-badge-${clip.id}`}
                                  className={`px-1 rounded ${
                                    track.kind === 'audio'
                                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                                      : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                                  }`}
                                >
                                  {volGeom.isAutomated
                                    ? `AUTO·${volGeom.nodes.length}`
                                    : formatVolumeDb(clip.audio.volumeDb).replace(' ', '')}
                                </span>
                              )}
                            {clip.speed.curvePoints.length >= 2 ? (
                              <span className="px-1 rounded bg-amber-500/20 text-amber-300">
                                ⚡{computeEffectiveAverageSpeed(clip.speed).toFixed(1)}x
                              </span>
                            ) : clip.speed.rate !== 1 ? (
                              `${clip.speed.rate}x `
                            ) : (
                              ''
                            )}
                            {kfCount > 0 && widthPx < 48 ? `◆${kfCount}` : ''}
                          </span>
                        </div>

                        {/* Interactive Audio Volume Rubber-Band Automation Overlay */}
                        {supportsAudioFade &&
                          showVolumeAutomation &&
                          volGeom &&
                          widthPx >= 32 &&
                          (() => {
                            const bandTopPx = hPx >= 48 ? 16 : 5;
                            const bandBottomPx = hPx >= 48 ? (kfCount > 0 ? 10 : 4) : 4;
                            const bandHeightPx = Math.max(
                              16,
                              hPx - 8 - bandTopPx - bandBottomPx
                            );
                            const strokeColor =
                              track.kind === 'audio' ? '#34d399' : '#fbbf24';
                            const fillColor =
                              track.kind === 'audio'
                                ? 'rgba(52, 211, 153, 0.14)'
                                : 'rgba(251, 191, 36, 0.12)';
                            const polylineStr = volGeom.polyline
                              .map(
                                (pt) =>
                                  `${(pt.xFrac * 100).toFixed(2)},${(
                                    pt.yFrac * 100
                                  ).toFixed(2)}`
                              )
                              .join(' ');
                            const areaStr = `0,100 ${polylineStr} 100,100`;
                            const unityY = (volumeDbToNormY(0) * 100).toFixed(2);
                            const alwaysVisible =
                              volGeom.isAutomated ||
                              hasNonZeroFlatVol ||
                              isSelected ||
                              isVolDragging;
                            const getLocalFromEvent = (
                              clientX: number,
                              clientY: number,
                              targetEl: Element
                            ) => {
                              const container = targetEl.closest(
                                `[data-testid="clip-vol-band-${clip.id}"]`
                              );
                              const rect = container?.getBoundingClientRect();
                              const safeW = Math.max(1, rect?.width ?? widthPx);
                              const safeH = Math.max(18, rect?.height ?? bandHeightPx);
                              const xFrac = Math.max(
                                0,
                                Math.min(1, (clientX - (rect?.left ?? 0)) / safeW)
                              );
                              const yFrac = Math.max(
                                0,
                                Math.min(1, (clientY - (rect?.top ?? 0)) / safeH)
                              );
                              return {
                                timeMs: Math.round(xFrac * clip.durationMs),
                                db: normYToVolumeDb(yFrac),
                                heightPx: safeH,
                              };
                            };

                            return (
                              <div
                                data-testid={`clip-vol-band-${clip.id}`}
                                style={{
                                  top: `${bandTopPx}px`,
                                  bottom: `${bandBottomPx}px`,
                                }}
                                className={`absolute left-0 right-0 pointer-events-none z-[14] transition-opacity ${
                                  alwaysVisible
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover/clip:opacity-90'
                                }`}
                              >
                                <svg
                                  viewBox="0 0 100 100"
                                  preserveAspectRatio="none"
                                  className="absolute inset-0 w-full h-full overflow-visible"
                                >
                                  {/* Subtle 0 dB Unity Reference Line */}
                                  <line
                                    x1="0"
                                    y1={unityY}
                                    x2="100"
                                    y2={unityY}
                                    stroke="rgba(255,255,255,0.22)"
                                    strokeWidth="1"
                                    strokeDasharray="3 3"
                                    vectorEffect="non-scaling-stroke"
                                    className="pointer-events-none"
                                  />
                                  {/* Translucent Envelope Fill for Automated Clips */}
                                  {volGeom.isAutomated && (
                                    <polygon
                                      points={areaStr}
                                      fill={fillColor}
                                      className="pointer-events-none"
                                    />
                                  )}
                                  {/* Visible Rubber-Band Line */}
                                  <polyline
                                    points={polylineStr}
                                    fill="none"
                                    stroke={strokeColor}
                                    strokeWidth={isVolDragging || volGeom.isAutomated ? 2 : 1.5}
                                    strokeLinejoin="round"
                                    strokeLinecap="round"
                                    vectorEffect="non-scaling-stroke"
                                    className="pointer-events-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]"
                                  />
                                  {/* Wide Interactive Hit Target */}
                                  {!track.locked && (
                                    <polyline
                                      data-testid={`clip-vol-line-${clip.id}`}
                                      points={polylineStr}
                                      fill="none"
                                      stroke="transparent"
                                      strokeWidth="12"
                                      vectorEffect="non-scaling-stroke"
                                      style={{ cursor: 'ns-resize' }}
                                      className="pointer-events-auto"
                                      onMouseDown={(e) => {
                                        e.stopPropagation();
                                        onSelectClip(clip.id, false);
                                        if (e.altKey) {
                                          onMutateClipVolume?.(
                                            clip.id,
                                            clearClipVolumeAutomation(clip, true),
                                            'Reset Volume to 0 dB'
                                          );
                                          return;
                                        }
                                        const pos = getLocalFromEvent(
                                          e.clientX,
                                          e.clientY,
                                          e.currentTarget
                                        );
                                        if (e.shiftKey || e.metaKey || e.ctrlKey) {
                                          const added = upsertVolumeKeyframe(
                                            clip,
                                            pos.timeMs,
                                            pos.db
                                          );
                                          onPreviewClipVolume?.(clip.id, added.clip);
                                          setActiveVolDragClipId(clip.id);
                                          dragStateRef.current = {
                                            kind: 'vol-node',
                                            clipId: clip.id,
                                            volNodeId: added.nodeId,
                                            origClipSnapshot: added.clip,
                                            origStartMs: clip.startMs,
                                            clipDurationMs: clip.durationMs,
                                            origVolNodeTimeMs: pos.timeMs,
                                            origVolNodeDb: pos.db,
                                            volBandHeightPx: pos.heightPx,
                                            startX: e.clientX,
                                            startY: e.clientY,
                                            moved: true,
                                          };
                                          setDragReadout({
                                            clipId: clip.id,
                                            label: `Vol ${formatVolumeDb(pos.db)} · ${(
                                              pos.timeMs / 1000
                                            ).toFixed(2)}s`,
                                          });
                                          return;
                                        }
                                        setActiveVolDragClipId(clip.id);
                                        dragStateRef.current = {
                                          kind: 'vol-line',
                                          clipId: clip.id,
                                          origClipSnapshot: clip,
                                          volBandHeightPx: pos.heightPx,
                                          startX: e.clientX,
                                          startY: e.clientY,
                                          moved: false,
                                        };
                                        setDragReadout({
                                          clipId: clip.id,
                                          label: volGeom.isAutomated
                                            ? `Vol Shift 0.0 dB`
                                            : `Vol ${formatVolumeDb(clip.audio.volumeDb)}`,
                                        });
                                      }}
                                      onDoubleClick={(e) => {
                                        e.stopPropagation();
                                        const pos = getLocalFromEvent(
                                          e.clientX,
                                          e.clientY,
                                          e.currentTarget
                                        );
                                        const added = upsertVolumeKeyframe(
                                          clip,
                                          pos.timeMs,
                                          pos.db
                                        );
                                        onMutateClipVolume?.(
                                          clip.id,
                                          added.clip,
                                          'Add Volume Keyframe'
                                        );
                                      }}
                                    >
                                      <title>
                                        {volGeom.isAutomated
                                          ? 'Drag vertically to shift automation · Double-click or Shift+Click to add node · Alt+Click to reset to 0 dB'
                                          : `Volume ${formatVolumeDb(clip.audio.volumeDb)} · Drag to adjust · Double-click or Shift+Click to add keyframe · Alt+Click to reset`}
                                      </title>
                                    </polyline>
                                  )}
                                  {/* Inline Bezier Tangent Arms for Selected Segment */}
                                  {!track.locked &&
                                    selectedVolNode?.clipId === clip.id &&
                                    (() => {
                                      const selIdx = volGeom.nodes.findIndex(
                                        (n) => n.id === selectedVolNode.nodeId
                                      );
                                      if (selIdx < 0 || selIdx >= volGeom.nodes.length - 1) {
                                        return null;
                                      }
                                      const n0 = volGeom.nodes[selIdx];
                                      const n1 = volGeom.nodes[selIdx + 1];
                                      if (n0.easing === 'hold') return null;
                                      if ((n1.xFrac - n0.xFrac) * widthPx < 26) return null;
                                      const h = getSegmentBezierHandleFracs(n0, n1);
                                      return (
                                        <g className="pointer-events-none">
                                          <line
                                            x1={(n0.xFrac * 100).toFixed(2)}
                                            y1={(n0.yFrac * 100).toFixed(2)}
                                            x2={(h.p1x * 100).toFixed(2)}
                                            y2={(h.p1y * 100).toFixed(2)}
                                            stroke="rgba(255,255,255,0.75)"
                                            strokeWidth="1"
                                            strokeDasharray="2 2"
                                            vectorEffect="non-scaling-stroke"
                                          />
                                          <line
                                            x1={(n1.xFrac * 100).toFixed(2)}
                                            y1={(n1.yFrac * 100).toFixed(2)}
                                            x2={(h.p2x * 100).toFixed(2)}
                                            y2={(h.p2y * 100).toFixed(2)}
                                            stroke="rgba(255,255,255,0.75)"
                                            strokeWidth="1"
                                            strokeDasharray="2 2"
                                            vectorEffect="non-scaling-stroke"
                                          />
                                        </g>
                                      );
                                    })()}
                                </svg>

                                {/* Inline Draggable Bezier Tangent Handles (P1 / P2) */}
                                {!track.locked &&
                                  selectedVolNode?.clipId === clip.id &&
                                  (() => {
                                    const selIdx = volGeom.nodes.findIndex(
                                      (n) => n.id === selectedVolNode.nodeId
                                    );
                                    if (selIdx < 0 || selIdx >= volGeom.nodes.length - 1) {
                                      return null;
                                    }
                                    const n0 = volGeom.nodes[selIdx];
                                    const n1 = volGeom.nodes[selIdx + 1];
                                    if (n0.easing === 'hold') return null;
                                    if ((n1.xFrac - n0.xFrac) * widthPx < 26) return null;
                                    const h = getSegmentBezierHandleFracs(n0, n1);
                                    const startBezierDrag = (
                                      e: React.MouseEvent<HTMLButtonElement>,
                                      handle: 'p1' | 'p2'
                                    ) => {
                                      e.stopPropagation();
                                      const container = e.currentTarget.closest(
                                        `[data-testid="clip-vol-band-${clip.id}"]`
                                      );
                                      const rect = container?.getBoundingClientRect();
                                      if (!rect) return;
                                      setActiveVolDragClipId(clip.id);
                                      dragStateRef.current = {
                                        kind: 'vol-bezier',
                                        clipId: clip.id,
                                        origClipSnapshot: clip,
                                        volBezierHandle: handle,
                                        volBezierN0: n0,
                                        volBezierN1: n1,
                                        volBezierInit: h.bezier,
                                        volBandRect: {
                                          left: rect.left,
                                          top: rect.top,
                                          width: rect.width,
                                          height: rect.height,
                                        },
                                        startX: e.clientX,
                                        startY: e.clientY,
                                        moved: false,
                                      };
                                      setDragReadout({
                                        clipId: clip.id,
                                        label: `${handle.toUpperCase()} (${(
                                          handle === 'p1' ? h.bezier[0] : h.bezier[2]
                                        ).toFixed(2)}, ${(
                                          handle === 'p1' ? h.bezier[1] : h.bezier[3]
                                        ).toFixed(2)}) · Bezier`,
                                      });
                                    };
                                    return (
                                      <>
                                        <button
                                          type="button"
                                          data-testid={`clip-vol-bezier-p1-${clip.id}`}
                                          aria-label="Drag ease-out Bezier handle P1"
                                          title="Drag to shape ease-out Bezier tangent (P1)"
                                          style={{
                                            left: `${(h.p1x * 100).toFixed(2)}%`,
                                            top: `${(h.p1y * 100).toFixed(2)}%`,
                                          }}
                                          onMouseDown={(e) => startBezierDrag(e, 'p1')}
                                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-zinc-950 shadow-md pointer-events-auto cursor-grab active:cursor-grabbing z-[16] transition-transform hover:scale-125 ${
                                            track.kind === 'audio'
                                              ? 'bg-emerald-400'
                                              : 'bg-amber-400'
                                          }`}
                                        />
                                        <button
                                          type="button"
                                          data-testid={`clip-vol-bezier-p2-${clip.id}`}
                                          aria-label="Drag ease-in Bezier handle P2"
                                          title="Drag to shape ease-in Bezier tangent (P2)"
                                          style={{
                                            left: `${(h.p2x * 100).toFixed(2)}%`,
                                            top: `${(h.p2y * 100).toFixed(2)}%`,
                                          }}
                                          onMouseDown={(e) => startBezierDrag(e, 'p2')}
                                          className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border border-zinc-950 shadow-md pointer-events-auto cursor-grab active:cursor-grabbing z-[16] transition-transform hover:scale-125"
                                        />
                                      </>
                                    );
                                  })()}

                                {/* Draggable Volume Automation Keyframe Nodes */}
                                {!track.locked &&
                                  volGeom.nodes.map((node) => {
                                    const isNodeSelected =
                                      selectedVolNode?.clipId === clip.id &&
                                      selectedVolNode.nodeId === node.id;
                                    const shapeClass =
                                      node.easing === 'hold'
                                        ? 'rounded-[2px]'
                                        : node.easing === 'easeIn' ||
                                          node.easing === 'easeOut' ||
                                          node.easing === 'easeInOut'
                                        ? 'rotate-45 rounded-[2px]'
                                        : 'rounded-full';
                                    const openPopoverAtNode = (el: HTMLElement) => {
                                      const rect = el.getBoundingClientRect();
                                      setSelectedVolNode({ clipId: clip.id, nodeId: node.id });
                                      setVolCurvePopover({
                                        clipId: clip.id,
                                        nodeId: node.id,
                                        anchorX: rect.left + rect.width / 2,
                                        anchorY: rect.top + rect.height / 2,
                                      });
                                    };
                                    return (
                                      <React.Fragment key={node.id}>
                                        <button
                                          type="button"
                                          data-testid={`clip-vol-node-${clip.id}-${node.id}`}
                                          aria-label={`Volume keyframe ${formatVolumeDb(
                                            node.db
                                          )} at ${(node.timeMs / 1000).toFixed(2)}s (${formatVolumeEasingLabel(
                                            node.easing
                                          )})`}
                                          title={`${formatVolumeDb(node.db)} @ ${(
                                            node.timeMs / 1000
                                          ).toFixed(2)}s · ${formatVolumeEasingLabel(
                                            node.easing
                                          )} (drag to move, right-click or E for Bezier curve, double-click to remove)`}
                                          style={{
                                            left: `${(node.xFrac * 100).toFixed(2)}%`,
                                            top: `${(node.yFrac * 100).toFixed(2)}%`,
                                          }}
                                          onMouseDown={(e) => {
                                            e.stopPropagation();
                                            if (e.button === 2) return;
                                            onSelectClip(clip.id, false);
                                            setSelectedVolNode({
                                              clipId: clip.id,
                                              nodeId: node.id,
                                            });
                                            const container = e.currentTarget.closest(
                                              `[data-testid="clip-vol-band-${clip.id}"]`
                                            );
                                            const safeH = Math.max(
                                              18,
                                              container?.getBoundingClientRect().height ??
                                                bandHeightPx
                                            );
                                            setActiveVolDragClipId(clip.id);
                                            dragStateRef.current = {
                                              kind: 'vol-node',
                                              clipId: clip.id,
                                              volNodeId: node.id,
                                              origClipSnapshot: clip,
                                              origStartMs: clip.startMs,
                                              clipDurationMs: clip.durationMs,
                                              origVolNodeTimeMs: node.timeMs,
                                              origVolNodeDb: node.db,
                                              volBandHeightPx: safeH,
                                              startX: e.clientX,
                                              startY: e.clientY,
                                              moved: false,
                                            };
                                            setDragReadout({
                                              clipId: clip.id,
                                              label: `Vol ${formatVolumeDb(node.db)} · ${(
                                                node.timeMs / 1000
                                              ).toFixed(2)}s`,
                                            });
                                          }}
                                          onContextMenu={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            openPopoverAtNode(e.currentTarget);
                                          }}
                                          onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            if (
                                              volCurvePopover?.clipId === clip.id &&
                                              volCurvePopover.nodeId === node.id
                                            ) {
                                              setVolCurvePopover(null);
                                            }
                                            if (
                                              selectedVolNode?.clipId === clip.id &&
                                              selectedVolNode.nodeId === node.id
                                            ) {
                                              setSelectedVolNode(null);
                                            }
                                            onMutateClipVolume?.(
                                              clip.id,
                                              removeVolumeKeyframe(clip, node.id),
                                              'Remove Volume Keyframe'
                                            );
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'e' || e.key === 'E') {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              openPopoverAtNode(e.currentTarget);
                                              return;
                                            }
                                            if (e.key === 'Delete' || e.key === 'Backspace') {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setSelectedVolNode(null);
                                              setVolCurvePopover(null);
                                              onMutateClipVolume?.(
                                                clip.id,
                                                removeVolumeKeyframe(clip, node.id),
                                                'Remove Volume Keyframe'
                                              );
                                              return;
                                            }
                                            const dbStep = e.shiftKey ? 2 : 0.5;
                                            const timeStep = e.shiftKey ? 200 : 50;
                                            if (e.key === 'ArrowUp') {
                                              e.preventDefault();
                                              onMutateClipVolume?.(
                                                clip.id,
                                                moveVolumeKeyframe(
                                                  clip,
                                                  node.id,
                                                  node.timeMs,
                                                  node.db + dbStep
                                                ),
                                                'Nudge Volume Keyframe'
                                              );
                                            } else if (e.key === 'ArrowDown') {
                                              e.preventDefault();
                                              onMutateClipVolume?.(
                                                clip.id,
                                                moveVolumeKeyframe(
                                                  clip,
                                                  node.id,
                                                  node.timeMs,
                                                  node.db - dbStep
                                                ),
                                                'Nudge Volume Keyframe'
                                              );
                                            } else if (e.key === 'ArrowLeft') {
                                              e.preventDefault();
                                              onMutateClipVolume?.(
                                                clip.id,
                                                moveVolumeKeyframe(
                                                  clip,
                                                  node.id,
                                                  node.timeMs - timeStep,
                                                  node.db
                                                ),
                                                'Nudge Volume Keyframe'
                                              );
                                            } else if (e.key === 'ArrowRight') {
                                              e.preventDefault();
                                              onMutateClipVolume?.(
                                                clip.id,
                                                moveVolumeKeyframe(
                                                  clip,
                                                  node.id,
                                                  node.timeMs + timeStep,
                                                  node.db
                                                ),
                                                'Nudge Volume Keyframe'
                                              );
                                            } else if (e.key === '0') {
                                              e.preventDefault();
                                              onMutateClipVolume?.(
                                                clip.id,
                                                moveVolumeKeyframe(clip, node.id, node.timeMs, 0),
                                                'Reset Volume Keyframe'
                                              );
                                            }
                                          }}
                                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 border border-zinc-950 shadow-md pointer-events-auto cursor-move z-[15] transition-transform hover:scale-125 focus:scale-125 focus:outline-none focus:ring-2 focus:ring-white ${shapeClass} ${
                                            isNodeSelected
                                              ? 'ring-2 ring-white scale-125'
                                              : node.easing === 'bezier'
                                              ? 'ring-1 ring-white/80'
                                              : ''
                                          } ${
                                            track.kind === 'audio'
                                              ? 'bg-emerald-300 hover:bg-white'
                                              : 'bg-amber-300 hover:bg-white'
                                          }`}
                                        />
                                        {/* Compact curve trigger chip above selected node */}
                                        {isNodeSelected && !activeReadout && (
                                          <button
                                            type="button"
                                            data-testid={`clip-vol-curve-btn-${clip.id}-${node.id}`}
                                            title="Open Bezier curve editor (or press E / right-click node)"
                                            style={{
                                              left: `${Math.max(
                                                12,
                                                Math.min(88, node.xFrac * 100)
                                              ).toFixed(2)}%`,
                                              top: `${(node.yFrac * 100).toFixed(2)}%`,
                                            }}
                                            onMouseDown={(e) => e.stopPropagation()}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              openPopoverAtNode(e.currentTarget);
                                            }}
                                            className={`absolute -translate-x-1/2 -translate-y-[155%] px-1 py-0.5 rounded border bg-zinc-950/95 text-[8px] font-mono-tabular leading-none whitespace-nowrap shadow-lg pointer-events-auto z-[22] hover:brightness-125 ${
                                              track.kind === 'audio'
                                                ? 'border-emerald-400/70 text-emerald-300'
                                                : 'border-amber-400/70 text-amber-300'
                                            }`}
                                          >
                                            {formatVolumeEasingLabel(node.easing)} ▾
                                          </button>
                                        )}
                                      </React.Fragment>
                                    );
                                  })}
                              </div>
                            );
                          })()}

                        {/* Visual Thumbnail Strip / Trimmed, Fade- & Volume-Automation-Shaped Waveform Preview */}
                        {hPx >= 36 && (() => {
                          const stripHeightPx = Math.max(10, Math.min(hPx - 26, 108));
                          const hasWave =
                            supportsAudioFade &&
                            asset &&
                            asset.waveformPeaks.length > 0;
                          const waveBars = hasWave
                            ? sampleClipWaveformBars({
                                peaks: asset.waveformPeaks,
                                assetDurationMs: asset.durationMs,
                                sourceInMs: clip.sourceInMs,
                                sourceOutMs: clip.sourceOutMs,
                                clipDurationMs: clip.durationMs,
                                fadeInMs: clampedFades.fadeInMs,
                                fadeOutMs: clampedFades.fadeOutMs,
                                reversed: clip.reversed,
                                barCount: Math.max(8, Math.min(84, Math.round(widthPx / 4))),
                                volumeDbAtLocalMs:
                                  volGeom?.isAutomated || hasNonZeroFlatVol
                                    ? (ms) => evaluateClipVolumeDbAtMs(clip, ms)
                                    : undefined,
                              })
                            : [];
                          if (track.kind === 'audio' && waveBars.length > 0) {
                            return (
                              <div
                                data-testid={`clip-waveform-${clip.id}`}
                                style={{ height: `${stripHeightPx}px` }}
                                className="w-full flex items-end gap-[1.5px] overflow-hidden opacity-80 pointer-events-none"
                              >
                                {waveBars.map((p, idx) => (
                                  <div
                                    key={idx}
                                    style={{
                                      height: `${Math.max(4, p * 100).toFixed(1)}%`,
                                      opacity: p <= 0.02 ? 0.3 : 1,
                                    }}
                                    className="flex-1 bg-emerald-300 rounded-t-[1px]"
                                  />
                                ))}
                              </div>
                            );
                          }
                          if (track.kind === 'video' && (asset?.thumbnailUrl || asset?.sourceUrl || waveBars.length > 0)) {
                            const overlayWaveHeightPx = Math.max(
                              10,
                              Math.min(Math.round(stripHeightPx * 0.42), 36)
                            );
                            return (
                              <div
                                style={{ height: `${stripHeightPx}px` }}
                                className="relative w-full overflow-hidden rounded-[2px] pointer-events-none"
                              >
                                {(asset?.thumbnailUrl || asset?.sourceUrl) && (
                                  <img
                                    src={asset.thumbnailUrl || asset.sourceUrl}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover opacity-55"
                                  />
                                )}
                                {waveBars.length > 0 && (
                                  <div
                                    data-testid={`clip-waveform-${clip.id}`}
                                    style={{ height: `${overlayWaveHeightPx}px` }}
                                    className="absolute left-0 right-0 bottom-0 px-[1px] flex items-end gap-[1px] bg-gradient-to-t from-zinc-950/75 via-zinc-950/35 to-transparent"
                                  >
                                    {waveBars.map((p, idx) => (
                                      <div
                                        key={idx}
                                        style={{
                                          height: `${Math.max(6, p * 100).toFixed(1)}%`,
                                          opacity: p <= 0.02 ? 0.25 : 0.85,
                                        }}
                                        className="flex-1 bg-sky-300/90 rounded-t-[0.5px]"
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          }
                          if (track.kind === 'text' && clip.text && widthPx >= 64) {
                            const timings = resolveWordTimings(clip.text, clip.durationMs);
                            if (timings.length > 0) {
                              const clipLocalMs = playheadMs - clip.startMs;
                              const playheadInClip =
                                clipLocalMs >= 0 && clipLocalMs <= clip.durationMs;
                              const hasKaraoke =
                                Boolean(clip.text.karaokeMode) &&
                                clip.text.karaokeMode !== 'none';
                              return (
                                <div
                                  data-testid={`clip-karaoke-strip-${clip.id}`}
                                  className="relative h-3.5 w-full rounded-[2px] bg-black/30 overflow-hidden pointer-events-none border border-white/10"
                                >
                                  {timings.map((wt, idx) => {
                                    const leftPct = (wt.startOffsetMs / clip.durationMs) * 100;
                                    const widthPct = Math.max(
                                      2,
                                      ((wt.endOffsetMs - wt.startOffsetMs) / clip.durationMs) * 100
                                    );
                                    const isWordActive =
                                      playheadInClip &&
                                      clipLocalMs >= wt.startOffsetMs &&
                                      clipLocalMs <= wt.endOffsetMs;
                                    const activeChipBg =
                                      clip.text?.karaokeMode === 'pill'
                                        ? clip.text.pillBgColor ?? clip.text.highlightColor ?? '#f59e0b'
                                        : clip.text?.highlightColor ?? '#f59e0b';
                                    return (
                                      <div
                                        key={`${idx}-${wt.text}`}
                                        style={{
                                          left: `${leftPct}%`,
                                          width: `${widthPct}%`,
                                          backgroundColor: isWordActive ? activeChipBg : undefined,
                                          color:
                                            isWordActive && clip.text?.karaokeMode === 'pill'
                                              ? clip.text.highlightTextColor ?? '#09090b'
                                              : undefined,
                                        }}
                                        className={`absolute top-0 bottom-0 border-r border-black/35 px-1 flex items-center text-[8px] font-mono-tabular truncate ${
                                          isWordActive
                                            ? 'text-zinc-950 font-bold'
                                            : hasKaraoke
                                            ? 'bg-amber-400/15 text-amber-100/90'
                                            : 'bg-white/5 text-zinc-200/80'
                                        }`}
                                      >
                                        {wt.text}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            }
                          }
                          return null;
                        })()}

                        {/* Keyframe Marquee Box Overlay */}
                        {kfMarquee && kfMarquee.clipId === clip.id && (
                          <div
                            data-testid={`clip-kf-marquee-${clip.id}`}
                            style={{
                              left: `${Math.min(kfMarquee.x1, kfMarquee.x2)}px`,
                              top: `${Math.min(kfMarquee.y1, kfMarquee.y2)}px`,
                              width: `${Math.abs(kfMarquee.x2 - kfMarquee.x1)}px`,
                              height: `${Math.abs(kfMarquee.y2 - kfMarquee.y1)}px`,
                            }}
                            className="pointer-events-none absolute border border-dashed border-sky-400 bg-sky-400/20 rounded-[1px] z-30"
                          />
                        )}

                        {/* Draggable Keyframe Diamonds + Marquee Strip */}
                        {kfGroups.length > 0 && widthPx >= 36 && (
                          <div
                            data-testid={`clip-kf-strip-${clip.id}`}
                            onMouseDown={(e) => {
                              if (track.locked) return;
                              e.stopPropagation();
                              const clipEl = e.currentTarget.parentElement;
                              if (!clipEl) return;
                              const clipRect = clipEl.getBoundingClientRect();
                              onSelectClip(clip.id, false);
                              const kfPoints: Array<{ id: string; x: number; y: number }> = [];
                              for (const g of kfGroups) {
                                const rawLeft =
                                  clip.durationMs > 0
                                    ? (g.timeMs / clip.durationMs) * clipRect.width
                                    : 0;
                                const cx = Math.max(
                                  8,
                                  Math.min(Math.max(8, clipRect.width - 8), rawLeft)
                                );
                                for (const id of g.ids) {
                                  kfPoints.push({ id, x: cx, y: clipRect.height - 6 });
                                }
                              }
                              const baseSelectedIds =
                                e.shiftKey && selectedKfs?.clipId === clip.id
                                  ? selectedKfs.ids
                                  : [];
                              dragStateRef.current = {
                                kind: 'kf-marquee',
                                clipId: clip.id,
                                startX: e.clientX,
                                startY: e.clientY,
                                clipRectLeft: clipRect.left,
                                clipRectTop: clipRect.top,
                                clipWidthPx: clipRect.width,
                                clipHeightPx: clipRect.height,
                                additive: e.shiftKey,
                                baseSelectedIds,
                                kfPoints,
                                moved: false,
                              };
                            }}
                            title="Drag across strip (or Alt+drag clip) to box-select keyframes"
                            className="absolute left-0 right-0 bottom-0 h-3.5 pointer-events-auto cursor-crosshair z-20"
                          >
                            {kfGroups.map((kf, idx) => {
                              const rawLeft =
                                clip.durationMs > 0
                                  ? (kf.timeMs / clip.durationMs) * widthPx
                                  : 0;
                              const clampedLeft = Math.max(
                                8,
                                Math.min(Math.max(8, widthPx - 8), rawLeft)
                              );
                              const globalKfMs = clip.startMs + kf.timeMs;
                              const atPlayhead = Math.abs(playheadMs - globalKfMs) <= 45;
                              const isKfSelected =
                                selectedKfs?.clipId === clip.id &&
                                kf.ids.some((id) => selectedKfs.ids.includes(id));
                              const isActiveDragged =
                                activeKfDrag?.clipId === clip.id &&
                                (Math.abs(activeKfDrag.localTimeMs - kf.timeMs) <= 12 ||
                                  Boolean(
                                    activeKfDrag.groupIds?.some((id) => kf.ids.includes(id))
                                  ));
                              const isSnapAlignedTarget =
                                Boolean(snapGuide) &&
                                snapGuide?.context === 'keyframe' &&
                                !isActiveDragged &&
                                Math.abs((snapGuide?.globalTimeMs ?? -9999) - globalKfMs) <= 2;
                              const isActiveSnapped =
                                isActiveDragged &&
                                Boolean(snapGuide) &&
                                snapGuide?.context === 'keyframe' &&
                                Math.abs((snapGuide?.globalTimeMs ?? -9999) - globalKfMs) <= 2;
                              const snapRingClass =
                                snapGuide?.source === 'keyframe'
                                  ? 'ring-2 ring-sky-300'
                                  : snapGuide?.source === 'clip-edge'
                                  ? 'ring-2 ring-emerald-300'
                                  : snapGuide?.source === 'marker'
                                  ? 'ring-2 ring-fuchsia-300'
                                  : 'ring-2 ring-amber-200';
                              return (
                                <button
                                  key={`${clip.id}-kf-${idx}-${Math.round(kf.timeMs)}`}
                                  type="button"
                                  data-testid={`clip-kf-${clip.id}-${Math.round(kf.timeMs)}`}
                                  data-selected={isKfSelected ? 'true' : 'false'}
                                  aria-label={`Keyframe at ${(kf.timeMs / 1000).toFixed(2)}s (${kf.props.join(', ')})`}
                                  title={`${(kf.timeMs / 1000).toFixed(2)}s · ${kf.props.join(', ')} (click to jump, Shift+click multi-select, drag to retime)`}
                                  style={{ left: `${clampedLeft}px` }}
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    if (track.locked) return;
                                    onSelectClip(clip.id, false);
                                    const curSel =
                                      selectedKfs?.clipId === clip.id ? selectedKfs.ids : [];
                                    if (e.shiftKey) {
                                      const allPresent = kf.ids.every((id) =>
                                        curSel.includes(id)
                                      );
                                      const nextIds = allPresent
                                        ? curSel.filter((id) => !kf.ids.includes(id))
                                        : Array.from(new Set([...curSel, ...kf.ids]));
                                      setSelectedKfs(
                                        nextIds.length > 0
                                          ? { clipId: clip.id, ids: nextIds }
                                          : null
                                      );
                                      return;
                                    }
                                    const alreadySelectedInGroup =
                                      curSel.length > 0 &&
                                      kf.ids.some((id) => curSel.includes(id));
                                    const activeGroupIds = alreadySelectedInGroup
                                      ? curSel
                                      : kf.ids;
                                    if (!alreadySelectedInGroup) {
                                      setSelectedKfs({ clipId: clip.id, ids: kf.ids });
                                    }
                                    const origTimesMs: number[] = [];
                                    const idSet = new Set(activeGroupIds);
                                    for (const list of Object.values(clip.keyframes)) {
                                      if (!list) continue;
                                      for (const item of list) {
                                        if (idSet.has(item.id)) {
                                          origTimesMs.push(item.timeMs);
                                        }
                                      }
                                    }
                                    const isBatch =
                                      activeGroupIds.length > 1 &&
                                      Boolean(onPreviewBatchRetimeKeyframes);
                                    dragStateRef.current = {
                                      kind: 'keyframe',
                                      clipId: clip.id,
                                      startX: e.clientX,
                                      origStartMs: clip.startMs,
                                      origKfTimeMs: kf.timeMs,
                                      currentKfTimeMs: kf.timeMs,
                                      lastAppliedDeltaMs: 0,
                                      groupIds: activeGroupIds,
                                      clickedGroupIds: kf.ids,
                                      origTimesMs,
                                      isBatchKfDrag: isBatch,
                                      clipDurationMs: clip.durationMs,
                                      moved: false,
                                      snapClips: projectRef.current.clips,
                                    };
                                  }}
                                  className={`pointer-events-auto absolute bottom-[2px] -translate-x-1/2 w-2 h-2 rotate-45 border border-zinc-950 transition-transform cursor-ew-resize hover:scale-125 ${
                                    isActiveSnapped
                                      ? `bg-white ${snapRingClass} scale-125`
                                      : isSnapAlignedTarget
                                      ? `bg-sky-200 ${snapRingClass} scale-125`
                                      : isActiveDragged
                                      ? 'bg-amber-200 ring-2 ring-sky-400 scale-115'
                                      : isKfSelected
                                      ? 'bg-sky-300 ring-2 ring-sky-400 scale-115'
                                      : atPlayhead
                                      ? 'bg-amber-300 ring-1 ring-white scale-110'
                                      : isSelected
                                      ? 'bg-amber-400'
                                      : 'bg-sky-300/80'
                                  }`}
                                />
                              );
                            })}
                          </div>
                        )}

                        {/* Live Drag Readout for Keyframes / Fades */}
                        {activeReadout && (
                          <div
                            data-testid={`clip-drag-readout-${clip.id}`}
                            className={`pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-zinc-950 border text-[9px] font-mono-tabular whitespace-nowrap shadow-md z-30 flex items-center gap-1 ${
                              dragReadout?.snapped === 'keyframe'
                                ? 'border-sky-400 text-sky-300'
                                : dragReadout?.snapped === 'clip-edge'
                                ? 'border-emerald-400 text-emerald-300'
                                : dragReadout?.snapped === 'marker'
                                ? 'border-fuchsia-400 text-fuchsia-300'
                                : 'border-amber-500/80 text-amber-300'
                            }`}
                          >
                            {dragReadout?.snapped && (
                              <span
                                className={`inline-block w-1.5 h-1.5 rotate-45 ${
                                  dragReadout.snapped === 'keyframe'
                                    ? 'bg-sky-400'
                                    : dragReadout.snapped === 'clip-edge'
                                    ? 'bg-emerald-400'
                                    : dragReadout.snapped === 'marker'
                                    ? 'bg-fuchsia-400'
                                    : 'bg-amber-400'
                                }`}
                              />
                            )}
                            <span>{activeReadout}</span>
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
                              origStartMs: clip.startMs,
                              origEndMs: clip.startMs + clip.durationMs,
                              clipDurationMs: clip.durationMs,
                              lastAppliedDeltaMs: 0,
                              snapClips: projectRef.current.clips,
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
            </div>

            {/* Chapter Vertical Hairlines */}
            {project.markers
              .filter((m) => m.kind === 'chapter')
              .map((mk) => (
                <div
                  key={`chapter-line-${mk.id}`}
                  style={{ left: `${msToPx(mk.timeMs)}px`, borderColor: mk.color }}
                  className="absolute top-7 bottom-0 border-l border-dashed opacity-25 pointer-events-none z-5"
                />
              ))}

            {/* Work Area Out-of-Range Dimming Overlays */}
            {workArea && (
              <>
                {workArea.inMs > 0 && (
                  <div
                    data-testid="work-area-dim-left"
                    style={{ left: '0px', width: `${msToPx(workArea.inMs)}px` }}
                    className="absolute top-7 bottom-0 bg-zinc-950/55 border-r border-amber-400/70 pointer-events-none z-10"
                  />
                )}
                {workArea.outMs < durationMs && (
                  <div
                    data-testid="work-area-dim-right"
                    style={{
                      left: `${msToPx(workArea.outMs)}px`,
                      width: `${Math.max(0, timelineWidthPx - msToPx(workArea.outMs))}px`,
                    }}
                    className="absolute top-7 bottom-0 bg-zinc-950/55 border-l border-amber-400/70 pointer-events-none z-10"
                  />
                )}
              </>
            )}

            {/* Shared Magnetic Alignment Guideline & Snap Indicator (Moves, Trims, Keyframes) */}
            {snapGuide && (
              <div
                data-testid="timeline-snap-guideline"
                data-snap-source={snapGuide.source}
                data-snap-context={snapGuide.context}
                style={{ left: `${msToPx(snapGuide.globalTimeMs)}px` }}
                className="absolute top-0 bottom-0 w-px -translate-x-1/2 pointer-events-none z-30"
              >
                <div
                  className={`absolute top-0 bottom-0 left-0 w-[1.5px] ${
                    snapGuide.source === 'keyframe'
                      ? 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]'
                      : snapGuide.source === 'beat'
                      ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.95)]'
                      : snapGuide.source === 'clip-edge'
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : snapGuide.source === 'marker'
                      ? 'bg-fuchsia-400 shadow-[0_0_8px_rgba(232,121,249,0.9)]'
                      : snapGuide.source === 'origin'
                      ? 'bg-zinc-200 shadow-[0_0_6px_rgba(244,244,245,0.85)]'
                      : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]'
                  }`}
                />
                <div
                  className={`absolute top-0.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded text-[9px] font-semibold font-mono-tabular whitespace-nowrap shadow-md flex items-center gap-1 border border-zinc-950/60 ${
                    snapGuide.source === 'keyframe'
                      ? 'bg-sky-400 text-zinc-950'
                      : snapGuide.source === 'beat'
                      ? 'bg-cyan-400 text-zinc-950'
                      : snapGuide.source === 'clip-edge'
                      ? 'bg-emerald-400 text-zinc-950'
                      : snapGuide.source === 'marker'
                      ? 'bg-fuchsia-400 text-zinc-950'
                      : snapGuide.source === 'origin'
                      ? 'bg-zinc-200 text-zinc-950'
                      : 'bg-amber-400 text-zinc-950'
                  }`}
                >
                  <span className="inline-block w-1.5 h-1.5 rotate-45 bg-zinc-950/80" />
                  <span>{snapGuide.label}</span>
                </div>
              </div>
            )}

            {/* Playhead Needle */}
            <div
              style={{ left: `${msToPx(playheadMs)}px` }}
              className="absolute top-0 bottom-0 w-[2px] bg-amber-500 pointer-events-none z-20"
            >
              <div
                className={`w-3 h-3 -ml-[5px] bg-amber-500 rounded-b-sm transition-shadow ${
                  snapGuide?.source === 'playhead'
                    ? 'ring-2 ring-white shadow-[0_0_10px_rgba(251,191,36,0.95)]'
                    : ''
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Compact Right-Click Clip Context Menu (Single or Multi-Clip Batch Mode) */}
      {clipContextMenu && (() => {
        const ctxClip = project.clips.find((c) => c.id === clipContextMenu.clipId);
        if (!ctxClip) return null;
        const ctxTrack = project.tracks.find((t) => t.id === ctxClip.trackId);
        const ctxAsset = project.mediaBin.find((m) => m.id === ctxClip.mediaId);
        const isLocked = Boolean(ctxTrack?.locked);
        const isBatch =
          selectedClipIds.includes(ctxClip.id) && selectedClipIds.length >= 2;
        const targetIds = isBatch ? selectedClipIds : [ctxClip.id];
        const targetClips = project.clips.filter((c) => targetIds.includes(c.id));
        const isCompound = !isBatch && ctxAsset?.kind === 'compound';
        const canSplitAtPlayhead =
          playheadMs > ctxClip.startMs + 100 &&
          playheadMs < ctxClip.startMs + ctxClip.durationMs - 100;
        const canSplitAtCursor =
          ctxClip.durationMs > 220 &&
          clipContextMenu.clickTimeMs > ctxClip.startMs + 100 &&
          clipContextMenu.clickTimeMs < ctxClip.startMs + ctxClip.durationMs - 100;
        const hasAudioFades = targetClips.some(
          (c) => c.audio.fadeInMs > 0 || c.audio.fadeOutMs > 0
        );
        const totalSpanMs =
          targetClips.length > 0
            ? Math.max(...targetClips.map((c) => c.startMs + c.durationMs)) -
              Math.min(...targetClips.map((c) => c.startMs))
            : ctxClip.durationMs;

        return (
          <div
            ref={contextMenuRef}
            role="menu"
            data-testid="clip-context-menu"
            style={{ left: `${clipContextMenu.x}px`, top: `${clipContextMenu.y}px` }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 w-56 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl py-1 text-[11px] text-zinc-800 dark:text-zinc-200 select-none hc-surface hc-border"
          >
            <div className="px-2.5 py-1 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="font-semibold truncate">
                {isBatch ? `${targetIds.length} Clips Selected` : ctxClip.label}
              </span>
              <span className="text-[9px] font-mono-tabular text-zinc-400 shrink-0">
                {(totalSpanMs / 1000).toFixed(1)}s
              </span>
            </div>

            {!isBatch && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={isLocked || !canSplitAtCursor}
                  onClick={() => {
                    onSplitClipDirect(ctxClip.id, clipContextMenu.clickTimeMs);
                    setClipContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <Scissors className="w-3 h-3 text-zinc-400" />
                    <span>Split Here</span>
                  </span>
                  <span className="text-[9px] font-mono-tabular text-zinc-400">
                    {((clipContextMenu.clickTimeMs - ctxClip.startMs) / 1000).toFixed(1)}s
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={isLocked || !canSplitAtPlayhead}
                  onClick={() => {
                    onSplitAtPlayhead();
                    setClipContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <Scissors className="w-3 h-3 text-zinc-400" />
                    <span>Split at Playhead</span>
                  </span>
                  <span className="text-[9px] font-mono-tabular text-zinc-400">S</span>
                </button>
              </>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCopySelectedClip();
                setClipContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5">
                <Copy className="w-3 h-3 text-zinc-400" />
                <span>{isBatch ? `Copy ${targetIds.length} Clips` : 'Copy Clip'}</span>
              </span>
              <span className="text-[9px] font-mono-tabular text-zinc-400">Ctrl+C</span>
            </button>

            {(onDuplicateClip || onDuplicateSelectedClips) && (
              <button
                type="button"
                role="menuitem"
                disabled={isLocked}
                onClick={() => {
                  if (isBatch && onDuplicateSelectedClips) {
                    onDuplicateSelectedClips(targetIds);
                  } else {
                    onDuplicateClip?.(ctxClip.id);
                  }
                  setClipContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5"
              >
                <ClipboardPaste className="w-3 h-3 text-zinc-400" />
                <span>{isBatch ? `Duplicate ${targetIds.length} Next` : 'Duplicate Next'}</span>
              </button>
            )}

            {isBatch && onAlignSelectedClips && (
              <>
                <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />
                <div className="px-2.5 py-1 flex items-center justify-between gap-1">
                  <span className="text-[10px] text-zinc-500">Align</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onAlignSelectedClips('starts');
                        setClipContextMenu(null);
                      }}
                      className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[9px]"
                    >
                      Starts
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAlignSelectedClips('ends');
                        setClipContextMenu(null);
                      }}
                      className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[9px]"
                    >
                      Ends
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAlignSelectedClips('pack');
                        setClipContextMenu(null);
                      }}
                      className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[9px]"
                    >
                      Pack
                    </button>
                  </div>
                </div>
              </>
            )}

            <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />

            {/* Quick Speed Row + Speed Ramp Link */}
            {onSetClipSpeedRate && (
              <div className="px-2.5 py-1 flex items-center justify-between gap-1">
                <span className="text-[10px] text-zinc-500 flex items-center gap-1">
                  <Gauge className="w-3 h-3 text-amber-500" />
                  <span>{isBatch ? 'Batch Speed' : 'Speed'}</span>
                </span>
                <div className="flex items-center gap-0.5">
                  {[0.5, 1, 2].map((rate) => {
                    const active =
                      !isBatch &&
                      ctxClip.speed.curvePoints.length < 2 &&
                      Math.abs(ctxClip.speed.rate - rate) < 0.01;
                    return (
                      <button
                        key={rate}
                        type="button"
                        disabled={isLocked}
                        onClick={() => {
                          onSetClipSpeedRate(ctxClip.id, rate, isBatch ? targetIds : undefined);
                          setClipContextMenu(null);
                        }}
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-tabular ${
                          active
                            ? 'border-amber-500 bg-amber-500/15 text-amber-500 font-semibold'
                            : 'border-zinc-200 dark:border-zinc-700 hover:border-amber-500'
                        }`}
                      >
                        {rate}x
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!isBatch && onEditClipSpeedRamp && (
              <button
                type="button"
                role="menuitem"
                data-testid="ctx-edit-speed-ramp"
                onClick={() => {
                  onEditClipSpeedRamp(ctxClip.id);
                  setClipContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <Gauge className="w-3 h-3 text-amber-500" />
                  <span>Edit Speed Ramp...</span>
                </span>
                {ctxClip.speed.curvePoints.length >= 2 && (
                  <span className="text-[9px] font-mono-tabular text-amber-500">On</span>
                )}
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              disabled={isLocked}
              onClick={() => {
                if (isBatch && onToggleReverseBatch) {
                  onToggleReverseBatch(targetIds);
                } else {
                  onToggleReverse();
                }
                setClipContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5">
                <FlipHorizontal className="w-3 h-3 text-zinc-400" />
                <span>{isBatch ? `Reverse (${targetIds.length})` : 'Reverse Playback'}</span>
              </span>
              {!isBatch && ctxClip.reversed && <span className="text-amber-500 text-[10px]">✓</span>}
            </button>

            {!isBatch && (
              <button
                type="button"
                role="menuitem"
                disabled={isLocked}
                onClick={() => {
                  onFreezeFrame();
                  setClipContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5"
              >
                <Snowflake className="w-3 h-3 text-zinc-400" />
                <span>Freeze Frame (2s)</span>
              </button>
            )}

            {!isBatch && ctxClip.text && (onEditClipText || onToggleClipKaraoke) && (
              <>
                <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />
                {onEditClipText && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="ctx-edit-kinetic-text"
                    onClick={() => {
                      onEditClipText(ctxClip.id);
                      setClipContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
                  >
                    <Type className="w-3 h-3 text-amber-500" />
                    <span>Edit Title &amp; Karaoke...</span>
                  </button>
                )}
                {onToggleClipKaraoke && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLocked}
                    data-testid="ctx-toggle-karaoke"
                    onClick={() => {
                      onToggleClipKaraoke(ctxClip.id);
                      setClipContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-amber-500" />
                      <span>Karaoke Highlight</span>
                    </span>
                    <span className="text-[9px] font-mono-tabular text-amber-500">
                      {ctxClip.text.karaokeMode && ctxClip.text.karaokeMode !== 'none'
                        ? KARAOKE_MODE_LABELS[ctxClip.text.karaokeMode]
                        : 'Off'}
                    </span>
                  </button>
                )}
              </>
            )}

            <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />

            {onCopyClipAttributes && onPasteClipAttributes && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-copy-attributes"
                  onClick={() => {
                    onCopyClipAttributes(ctxClip.id);
                    setClipContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
                >
                  <Copy className="w-3 h-3 text-zinc-400" />
                  <span>Copy Attributes</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="ctx-paste-attributes"
                  disabled={!hasCopiedAttributes || isLocked}
                  onClick={() => {
                    setPasteAttrDialogTargets(targetIds);
                    setClipContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center justify-between gap-1.5"
                >
                  <span className="flex items-center gap-1.5">
                    <ClipboardPaste className="w-3 h-3 text-amber-500" />
                    <span>
                      {isBatch ? `Paste Attributes (${targetIds.length})...` : 'Paste Attributes...'}
                    </span>
                  </span>
                </button>
              </>
            )}

            {hasAudioFades && onResetClipFades && (
              <button
                type="button"
                role="menuitem"
                disabled={isLocked}
                onClick={() => {
                  onResetClipFades(ctxClip.id, isBatch ? targetIds : undefined);
                  setClipContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5"
              >
                <VolumeX className="w-3 h-3 text-zinc-400" />
                <span>{isBatch ? `Reset Fades (${targetIds.length})` : 'Reset Audio Fades'}</span>
              </button>
            )}

            {onMutateClipVolume &&
              (ctxTrack?.kind === 'audio' || Boolean(ctxAsset?.hasAudio)) && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLocked}
                    data-testid="ctx-add-vol-keyframe"
                    onClick={() => {
                      const localMs = Math.max(
                        0,
                        Math.min(
                          ctxClip.durationMs,
                          clipContextMenu.clickTimeMs - ctxClip.startMs
                        )
                      );
                      const curDb = evaluateClipVolumeDbAtMs(ctxClip, localMs);
                      const added = upsertVolumeKeyframe(ctxClip, localMs, curDb);
                      onMutateClipVolume(ctxClip.id, added.clip, 'Add Volume Keyframe');
                      setSelectedVolNode({ clipId: ctxClip.id, nodeId: added.nodeId });
                      setClipContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5"
                  >
                    <Activity className="w-3 h-3 text-emerald-500" />
                    <span>Add Volume Node Here</span>
                  </button>
                  {hasVolumeAutomation(ctxClip) && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isLocked}
                      data-testid="ctx-edit-vol-curve"
                      onClick={() => {
                        const localMs = Math.max(
                          0,
                          Math.min(
                            ctxClip.durationMs,
                            clipContextMenu.clickTimeMs - ctxClip.startMs
                          )
                        );
                        const kfs = ctxClip.keyframes.volumeDb ?? [];
                        const nearest = kfs.reduce((best, cur) =>
                          Math.abs(cur.timeMs - localMs) < Math.abs(best.timeMs - localMs)
                            ? cur
                            : best
                        );
                        setSelectedVolNode({ clipId: ctxClip.id, nodeId: nearest.id });
                        setVolCurvePopover({
                          clipId: ctxClip.id,
                          nodeId: nearest.id,
                          anchorX: clipContextMenu.x,
                          anchorY: clipContextMenu.y,
                        });
                        setClipContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5"
                    >
                      <Sliders className="w-3 h-3 text-emerald-500" />
                      <span>Edit Volume Bezier Curve...</span>
                    </button>
                  )}
                  {(hasVolumeAutomation(ctxClip) || Math.abs(ctxClip.audio.volumeDb) >= 0.1) && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isLocked}
                      data-testid="ctx-clear-vol-automation"
                      onClick={() => {
                        onMutateClipVolume(
                          ctxClip.id,
                          clearClipVolumeAutomation(ctxClip, true),
                          'Reset Volume & Clear Automation'
                        );
                        setClipContextMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5"
                    >
                      <Volume2 className="w-3 h-3 text-zinc-400" />
                      <span>
                        {hasVolumeAutomation(ctxClip)
                          ? `Clear Vol Automation (${ctxClip.keyframes.volumeDb?.length ?? 0})`
                          : 'Reset Volume (0 dB)'}
                      </span>
                    </button>
                  )}
                </>
              )}

            {!isBatch &&
              onOpenSmartCutForClip &&
              (ctxTrack?.kind === 'audio' ||
                Boolean(ctxAsset?.hasAudio) ||
                project.transcript.words.some((w) => !w.deleted && w.clipId === ctxClip.id)) && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={isLocked}
                  data-testid="ctx-smart-autocut"
                  onClick={() => {
                    onOpenSmartCutForClip(ctxClip.id);
                    setClipContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 flex items-center gap-1.5"
                >
                  <Scissors className="w-3 h-3 text-rose-400" />
                  <span>Smart Silence &amp; Filler Cut...</span>
                </button>
              )}

            {(selectedClipIds.length >= 2 || isCompound) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  if (isCompound) onUnnestSelected();
                  else onCompoundSelected();
                  setClipContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
              >
                <Layers className="w-3 h-3 text-zinc-400" />
                <span>
                  {isCompound
                    ? 'Unnest Compound'
                    : `Compound Clips (${selectedClipIds.length})`}
                </span>
              </button>
            )}

            <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />

            <button
              type="button"
              role="menuitem"
              disabled={isLocked}
              onClick={() => {
                onDeleteSelected(false);
                setClipContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 text-left hover:bg-red-500/10 text-red-500 disabled:opacity-40 flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5">
                <Trash2 className="w-3 h-3" />
                <span>{isBatch ? `Delete (${targetIds.length})` : 'Delete'}</span>
              </span>
              <span className="text-[9px] font-mono-tabular opacity-75">Del</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={isLocked}
              onClick={() => {
                onDeleteSelected(true);
                setClipContextMenu(null);
              }}
              className="w-full px-2.5 py-1.5 text-left hover:bg-red-500/10 text-red-500 disabled:opacity-40 flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5">
                <Trash2 className="w-3 h-3" />
                <span>{isBatch ? `Ripple Delete (${targetIds.length})` : 'Ripple Delete'}</span>
              </span>
              <span className="text-[9px] font-mono-tabular opacity-75">Shift+Del</span>
            </button>
          </div>
        );
      })()}

      <PasteAttributesDialog
        isOpen={Boolean(pasteAttrDialogTargets && pasteAttrDialogTargets.length > 0)}
        copied={copiedAttributes}
        targetClips={
          pasteAttrDialogTargets
            ? project.clips.filter((c) => pasteAttrDialogTargets.includes(c.id))
            : []
        }
        onApply={(selection) => {
          if (!pasteAttrDialogTargets || pasteAttrDialogTargets.length === 0) return;
          onPasteClipAttributes?.(pasteAttrDialogTargets[0], selection, pasteAttrDialogTargets);
          setPasteAttrDialogTargets(null);
        }}
        onClose={() => setPasteAttrDialogTargets(null)}
      />

      {volCurvePopover &&
        onPreviewClipVolume &&
        onCommitClipVolume &&
        onMutateClipVolume &&
        (() => {
          const targetClip = project.clips.find((c) => c.id === volCurvePopover.clipId);
          const targetTrack = targetClip
            ? project.tracks.find((t) => t.id === targetClip.trackId)
            : null;
          if (!targetClip || !targetTrack) return null;
          return (
            <VolumeCurvePopover
              clip={targetClip}
              trackKind={targetTrack.kind}
              nodeId={volCurvePopover.nodeId}
              anchorX={volCurvePopover.anchorX}
              anchorY={volCurvePopover.anchorY}
              onSelectNode={(nextId) => {
                setSelectedVolNode({ clipId: targetClip.id, nodeId: nextId });
                setVolCurvePopover((prev) => (prev ? { ...prev, nodeId: nextId } : null));
              }}
              onPreviewClipVolume={onPreviewClipVolume}
              onCommitClipVolume={onCommitClipVolume}
              onMutateClipVolume={onMutateClipVolume}
              onClose={() => setVolCurvePopover(null)}
            />
          );
        })()}

      <MarkersManagerPopover
        isOpen={showMarkersManager}
        onClose={() => {
          setShowMarkersManager(false);
          setFocusedMarkerId(null);
        }}
        markers={project.markers}
        fps={project.settings.fps}
        projectName={project.name}
        playheadMs={playheadMs}
        focusedMarkerId={focusedMarkerId}
        onSeek={onSeek}
        onAddMarker={(kind) => onAddMarker(kind)}
        onUpdateMarker={(markerId, patch) => onUpdateMarker?.(markerId, patch)}
        onDeleteMarker={(markerId) => onDeleteMarker?.(markerId)}
        onDeleteBeatMarkers={() => onDeleteBeatMarkers?.()}
        onExportDownload={(content, filename, mime) =>
          onExportMarkersDownload?.(content, filename, mime)
        }
        onNotify={onNotify}
      />

      <BeatSyncPopover
        isOpen={showBeatSync}
        onClose={() => setShowBeatSync(false)}
        beatGrid={beatGrid}
        tracks={project.tracks}
        clips={project.clips}
        mediaBin={project.mediaBin}
        beatMarkerCount={project.markers.filter((m) => m.kind === 'beat').length}
        durationMs={durationMs}
        onUpdateBeatGrid={(patch) => onUpdateBeatGrid?.(patch)}
        onDetectBeats={(opts) => onDetectBeats?.(opts)}
        onSyncBeatMarkers={(mode) => onSyncBeatMarkers?.(mode)}
        onClearBeatMarkers={() => onDeleteBeatMarkers?.()}
      />

      {/* Rich Hover Tooltip Preview over Ruler Markers */}
      {hoveredMarker && (() => {
        const mk = project.markers.find((m) => m.id === hoveredMarker.markerId);
        if (!mk) return null;
        const clampedX =
          typeof window !== 'undefined'
            ? Math.max(116, Math.min(window.innerWidth - 116, hoveredMarker.anchorX))
            : hoveredMarker.anchorX;
        const isChapter = mk.kind === 'chapter';
        const isBeat = mk.kind === 'beat';
        const tc = formatTimecode(mk.timeMs, project.settings.fps);
        const ytTs = formatYouTubeTimestamp(mk.timeMs);

        return (
          <div
            role="tooltip"
            data-testid="ruler-marker-tooltip"
            style={{
              left: `${clampedX}px`,
              top: `${hoveredMarker.anchorY - 10}px`,
            }}
            className="fixed -translate-x-1/2 -translate-y-full z-50 w-56 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm text-zinc-900 dark:text-zinc-100 shadow-2xl pointer-events-none hc-surface hc-border overflow-hidden"
          >
            <div style={{ backgroundColor: mk.color }} className="h-0.5 w-full" />
            <div className="px-2.5 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {isChapter ? (
                    <Flag className="w-2.5 h-2.5" style={{ color: mk.color }} />
                  ) : (
                    <span
                      className="w-2 h-2 rotate-45 rounded-[1px] inline-block"
                      style={{ backgroundColor: mk.color }}
                    />
                  )}
                  <span>{isChapter ? 'Chapter' : isBeat ? 'Beat' : 'Marker'}</span>
                </span>
                <span className="text-[10px] font-mono-tabular text-amber-600 dark:text-amber-400 font-semibold">
                  {tc}
                </span>
              </div>

              <p className="text-xs font-semibold leading-snug break-words text-zinc-900 dark:text-zinc-50">
                {mk.label}
              </p>

              <div className="pt-1 border-t border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between text-[9px] text-zinc-500 dark:text-zinc-400">
                <span className="font-mono-tabular">YT {ytTs}</span>
                <span>Drag · Double-click to edit</span>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
