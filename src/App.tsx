import React from 'react';
import {
  applyEffectChainToClip,
  EFFECT_CHAIN_PRESETS,
  type EffectChainPreset,
} from './core/effectPresets';
import {
  applyTransitionBetweenClips,
  TRANSITION_PRESETS,
} from './core/transitions';
import {
  createBlankProject,
  createClipFromDefaults,
  createDefaultColor,
  createDefaultTransform,
  createInitialProject,
  SHORTCUT_PRESETS,
} from './core/defaults';
import {
  DEFAULT_MARKER_COLOR_BY_KIND,
  findAdjacentMarker,
} from './core/markers';
import {
  type BeatGridState,
  buildBeatGridLines,
  buildBeatMarkersFromDetection,
  DEFAULT_BEAT_GRID_STATE,
  detectProjectBeats,
} from './core/beatDetect';
import {
  deleteClipKeyframesBatch,
  retimeClipKeyframesBatch,
} from './core/keyframes';
import {
  applySmartCutPlan,
  buildSmartCutPlan,
  DEFAULT_SMART_CUT_OPTIONS,
  type SmartCutOptions,
} from './core/smartCut';
import {
  createCommandHistory,
  createDeleteClipCommand,
  createPatchCommand,
  createSplitClipCommand,
  executeCommand,
  redoCommand,
  undoCommand,
} from './core/commands';
import {
  alignClipsBatch,
  applyClipAttributesBatch,
  applyTrackHeightZoom,
  batchUpdateClips,
  captureClipAttributes,
  createCompoundClip,
  createFreezeFrame,
  deleteClipsBatch,
  deleteGapsOnTrack,
  deleteTranscriptWords,
  duplicateClipAtTime,
  duplicateClipsBatch,
  generateCaptionClipsFromTranscript,
  generateSrtFromProject,
  generateVttFromProject,
  getAspectDimensions,
  getProjectDurationMs,
  makeId,
  moveClipsBatch,
  normalizeWorkArea,
  parseSrtToTextClips,
  setWorkAreaPoint,
  slideClip,
  slipClip,
  snapTimeMs,
  splitClipAtTime,
  toggleReverseClip,
  TRACK_HEIGHT_PRESET_PX,
  trimClipEdge,
  unnestCompoundClip,
  validateAndSanitizeProject,
} from './core/timeline';
import { applyKineticPresetToText } from './core/kineticText';
import {
  computeProxyDimensions,
  isHighBitrateOr4KAsset,
} from './core/proxy';
import type {
  AspectPreset,
  ClipAttributeSelection,
  ClipEffect,
  CopiedClipAttributes,
  CutbenchProject,
  EditTool,
  ExportConfig,
  ExportJob,
  Marker,
  MediaAsset,
  ProxyJob,
  SafeZonePreset,
  ShortcutAction,
  ShortcutMap,
  ShortcutPreset,
  ThemeMode,
  TimelineClip,
  TrackKind,
  TransitionKind,
  WorkspaceMode,
} from './core/types';
import { CutbenchAudioEngine } from './engine/audioEngine';
import { createMediaCache, preloadMediaAsset } from './engine/compositor';
import { runExportJob } from './engine/exporter';
import { probeMediaFile } from './engine/mediaProbe';
import { generateAssetProxy } from './engine/proxyGenerator';
import {
  deleteProjectFromIndexedDb,
  listProjectsFromIndexedDb,
  loadAutosaveFromIndexedDb,
  loadProjectFromIndexedDb,
  pickLocalMediaFiles,
  type SavedProjectSummary,
  saveProjectToIndexedDb,
  saveProjectWithFsAccess,
  supportsFileSystemAccess,
} from './engine/storage';
import type {
  WhisperTranscribeRequest,
  WhisperTranscribeResponse,
} from './workers/whisper.worker';
import { AudioMixerPanel } from './components/AudioMixerPanel';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel, type InspectorTab } from './components/InspectorPanel';
import { LeftDock, type LeftDockTab } from './components/LeftDock';
import { PreviewStage } from './components/PreviewStage';
import { ProjectModal } from './components/ProjectModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TimelinePanel } from './components/TimelinePanel';
import { TopBar } from './components/TopBar';

const AUTOSAVE_KEY = 'cutbench.autosave.v1';
const PREFS_KEY = 'cutbench.prefs.v1';

function eventMatchesShortcut(e: KeyboardEvent, combo: string): boolean {
  const parts = combo.split('+');
  const keyPart = parts[parts.length - 1];
  const needCtrl = parts.includes('Ctrl');
  const needShift = parts.includes('Shift');
  const needAlt = parts.includes('Alt');

  if ((e.ctrlKey || e.metaKey) !== needCtrl) return false;
  if (e.shiftKey !== needShift) return false;
  if (e.altKey !== needAlt) return false;

  const pressed = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return pressed.toLowerCase() === keyPart.toLowerCase();
}

export default function App() {
  const [history, setHistory] = React.useState(() => createCommandHistory(createInitialProject()));
  const project = history.present;

  const [workspaceMode, setWorkspaceMode] = React.useState<WorkspaceMode>('beginner');
  const [theme, setTheme] = React.useState<ThemeMode>('dark');
  const [leftTab, setLeftTab] = React.useState<LeftDockTab>('media');
  const [editTool, setEditTool] = React.useState<EditTool>('select');
  const [playheadMs, setPlayheadMs] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [playbackRate, setPlaybackRate] = React.useState(1);
  const [loopEnabled, setLoopEnabled] = React.useState(false);
  const [safeZone, setSafeZone] = React.useState<SafeZonePreset>('none');
  const [zoomPxPerSec, setZoomPxPerSec] = React.useState(70);
  const [selectedClipIds, setSelectedClipIds] = React.useState<string[]>(['clip_city_1']);
  const [copiedClips, setCopiedClips] = React.useState<TimelineClip[]>([]);
  const [copiedAttrs, setCopiedAttrs] = React.useState<CopiedClipAttributes | null>(null);

  const [shortcutPreset, setShortcutPreset] = React.useState<ShortcutPreset>('capcut');
  const [shortcuts, setShortcuts] = React.useState<ShortcutMap>(SHORTCUT_PRESETS.capcut);
  const [isProjectsOpen, setIsProjectsOpen] = React.useState(false);
  const [savedProjects, setSavedProjects] = React.useState<SavedProjectSummary[]>([]);
  const [isExportOpen, setIsExportOpen] = React.useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = React.useState(false);
  const [exportJobs, setExportJobs] = React.useState<ExportJob[]>([]);
  const [proxyJobs, setProxyJobs] = React.useState<ProxyJob[]>([]);
  const [lastSavedLabel, setLastSavedLabel] = React.useState('Autosave ready');
  const [recoveryCandidate, setRecoveryCandidate] = React.useState<CutbenchProject | null>(null);
  const [statusNotice, setStatusNotice] = React.useState<string | null>(null);
  const [mediaTick, setMediaTick] = React.useState(0);

  const [isRecordingVo, setIsRecordingVo] = React.useState(false);
  const [voLevel, setVoLevel] = React.useState(0);
  const [isTranscribingWhisper, setIsTranscribingWhisper] = React.useState(false);
  const [isMaskEditing, setIsMaskEditing] = React.useState(false);
  const [stageCompareEnabled, setStageCompareEnabled] = React.useState(false);
  const [showAudioMixer, setShowAudioMixer] = React.useState(false);
  const [shouldRenderMixer, setShouldRenderMixer] = React.useState(false);
  const [isMixerDrawerOpen, setIsMixerDrawerOpen] = React.useState(false);
  const [showInspector, setShowInspector] = React.useState(true);
  const [inspectorWidthPx, setInspectorWidthPx] = React.useState(320);
  const [mixerHeightPx, setMixerHeightPx] = React.useState(240);

  React.useEffect(() => {
    if (showAudioMixer) {
      setShouldRenderMixer(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setIsMixerDrawerOpen(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setIsMixerDrawerOpen(false);
    const timer = window.setTimeout(() => setShouldRenderMixer(false), 230);
    return () => window.clearTimeout(timer);
  }, [showAudioMixer]);
  const [previewFrameTick, setPreviewFrameTick] = React.useState(0);
  const [requestedInspectorTab, setRequestedInspectorTab] = React.useState<{
    tab: InspectorTab;
    nonce: number;
  } | null>(null);
  const [beatGrid, setBeatGrid] = React.useState<BeatGridState>(DEFAULT_BEAT_GRID_STATE);
  const [smartCutScope, setSmartCutScope] = React.useState<'clip' | 'sequence'>('clip');
  const [smartCutOptions, setSmartCutOptions] = React.useState<SmartCutOptions>(
    DEFAULT_SMART_CUT_OPTIONS
  );
  const [smartCutDisabledIds, setSmartCutDisabledIds] = React.useState<Set<string>>(
    () => new Set()
  );
  const [showSmartCutTimelinePreview, setShowSmartCutTimelinePreview] = React.useState(false);

  const dragOrigClipsRef = React.useRef<TimelineClip[] | null>(null);
  const batchDragOrigClipsRef = React.useRef<TimelineClip[] | null>(null);
  const maskDragOrigClipsRef = React.useRef<TimelineClip[] | null>(null);
  const transformDragOrigClipsRef = React.useRef<TimelineClip[] | null>(null);
  const kfDragOrigClipsRef = React.useRef<TimelineClip[] | null>(null);
  const fadeDragOrigClipsRef = React.useRef<TimelineClip[] | null>(null);
  const volDragOrigClipsRef = React.useRef<TimelineClip[] | null>(null);
  const markerDragOrigRef = React.useRef<Marker[] | null>(null);
  const previewCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const rawThumbCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const handlePreviewFrameRendered = React.useCallback(() => {
    setPreviewFrameTick((t) => t + 1);
  }, []);

  const mediaCacheRef = React.useRef(createMediaCache());
  const audioEngineRef = React.useRef<CutbenchAudioEngine | null>(null);
  const voStopperRef = React.useRef<(() => Promise<{ url: string; durationMs: number; peaks: number[] }>) | null>(null);
  const exportAbortMapRef = React.useRef<Map<string, AbortController>>(new Map());
  const proxyAbortMapRef = React.useRef<Map<string, AbortController>>(new Map());

  if (!audioEngineRef.current) {
    audioEngineRef.current = new CutbenchAudioEngine();
  }

  // Smoothly push track fader, stereo pan, mute, solo & master bus changes directly into active Web Audio buses
  React.useEffect(() => {
    audioEngineRef.current?.syncTrackMix(project.tracks);
    audioEngineRef.current?.syncMasterMix(
      project.settings.masterVolumeDb ?? 0,
      project.settings.masterMuted ?? false
    );
  }, [project.tracks, project.settings.masterVolumeDb, project.settings.masterMuted]);

  const showNotice = React.useCallback((msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const commitProject = React.useCallback(
    (updater: (prev: CutbenchProject) => CutbenchProject, label = 'Edit Timeline') => {
      setHistory((h) => {
        const next = updater(h.present);
        if (next === h.present) return h;
        const cmd = createPatchCommand(label, h.present, {
          ...next,
          updatedAt: new Date().toISOString(),
        });
        return executeCommand(h, cmd);
      });
    },
    []
  );

  // Updates MediaAsset proxy metadata silently without polluting timeline Undo/Redo history
  const updateAssetSilently = React.useCallback(
    (mediaId: string, updater: (asset: MediaAsset) => MediaAsset) => {
      setHistory((h) => {
        const idx = h.present.mediaBin.findIndex((m) => m.id === mediaId);
        if (idx === -1) return h;
        const prevAsset = h.present.mediaBin[idx];
        const nextAsset = updater(prevAsset);
        if (nextAsset === prevAsset) return h;
        const nextBin = [...h.present.mediaBin];
        nextBin[idx] = nextAsset;
        return {
          ...h,
          present: {
            ...h.present,
            mediaBin: nextBin,
          },
        };
      });
    },
    []
  );

  const enqueueProxyForAssets = React.useCallback(
    (assets: MediaAsset[]) => {
      if (assets.length === 0) return;
      const newJobs: ProxyJob[] = [];
      for (const asset of assets) {
        if (!asset.sourceUrl || !asset.sourceUrl.startsWith('blob:')) continue;
        const targetDims = computeProxyDimensions(asset.width, asset.height);
        const jobId = makeId('prx');
        proxyAbortMapRef.current.set(jobId, new AbortController());
        newJobs.push({
          id: jobId,
          mediaId: asset.id,
          assetName: asset.name,
          sourceWidth: asset.width,
          sourceHeight: asset.height,
          targetWidth: targetDims.width,
          targetHeight: targetDims.height,
          estimatedBitrateMbps: asset.estimatedBitrateMbps,
          status: 'queued',
          progress: 0,
          createdAt: new Date().toISOString(),
        });
        updateAssetSilently(asset.id, (m) => ({
          ...m,
          proxyStatus: 'queued',
          proxyProgress: 0,
          proxyError: undefined,
        }));
      }

      if (newJobs.length > 0) {
        setProxyJobs((prev) => {
          const activeMediaIds = new Set(
            prev
              .filter((j) => j.status === 'queued' || j.status === 'generating')
              .map((j) => j.mediaId)
          );
          const filtered = newJobs.filter((j) => !activeMediaIds.has(j.mediaId));
          return [...filtered.reverse(), ...prev];
        });
      }
    },
    [updateAssetSilently]
  );

  const resetProxyQueue = React.useCallback(() => {
    for (const controller of proxyAbortMapRef.current.values()) {
      controller.abort();
    }
    proxyAbortMapRef.current.clear();
    setProxyJobs([]);
  }, []);

  // Apply theme classes to <html>
  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'high-contrast');
    if (theme === 'dark') root.classList.add('dark');
    if (theme === 'high-contrast') root.classList.add('dark', 'high-contrast');
  }, [theme]);

  // Check for autosaved crash-recovery snapshot (IndexedDB first, localStorage fallback) & prefs
  React.useEffect(() => {
    let active = true;
    try {
      const rawPrefs = localStorage.getItem(PREFS_KEY);
      if (rawPrefs) {
        const prefs = JSON.parse(rawPrefs) as {
          theme?: ThemeMode;
          shortcutPreset?: ShortcutPreset;
          shortcuts?: ShortcutMap;
          inspectorWidthPx?: number;
          mixerHeightPx?: number;
        };
        if (prefs.theme) setTheme(prefs.theme);
        if (prefs.shortcutPreset) setShortcutPreset(prefs.shortcutPreset);
        if (prefs.shortcuts) {
          setShortcuts({
            ...SHORTCUT_PRESETS[prefs.shortcutPreset ?? 'capcut'],
            ...prefs.shortcuts,
          });
        }
        if (typeof prefs.inspectorWidthPx === 'number' && Number.isFinite(prefs.inspectorWidthPx)) {
          setInspectorWidthPx(Math.max(280, Math.min(520, Math.round(prefs.inspectorWidthPx))));
        }
        if (typeof prefs.mixerHeightPx === 'number' && Number.isFinite(prefs.mixerHeightPx)) {
          setMixerHeightPx(Math.max(168, Math.min(420, Math.round(prefs.mixerHeightPx))));
        }
      }
    } catch {
      // Ignore corrupt preferences
    }

    void (async () => {
      const idbSave = await loadAutosaveFromIndexedDb();
      if (active && idbSave && idbSave.clips.length > 0) {
        setRecoveryCandidate(idbSave);
        return;
      }
      try {
        const rawSave = localStorage.getItem(AUTOSAVE_KEY);
        if (active && rawSave) {
          const sanitized = validateAndSanitizeProject(JSON.parse(rawSave));
          if (sanitized.clips.length > 0) {
            setRecoveryCandidate(sanitized);
          }
        }
      } catch {
        // Ignore corrupt storage entries
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Persist prefs
  React.useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          theme,
          shortcutPreset,
          shortcuts,
          inspectorWidthPx,
          mixerHeightPx,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, shortcutPreset, shortcuts, inspectorWidthPx, mixerHeightPx]);

  // 30-second Autosave interval to IndexedDB (+ localStorage backup)
  React.useEffect(() => {
    const saveSnapshot = () => {
      void saveProjectToIndexedDb(project).catch(() => {});
      try {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(project));
      } catch {
        // Ignore quota errors
      }
      const now = new Date();
      setLastSavedLabel(
        `Saved IDB ${String(now.getHours()).padStart(2, '0')}:${String(
          now.getMinutes()
        ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      );
    };

    const timer = setInterval(saveSnapshot, 30000);
    return () => clearInterval(timer);
  }, [project]);

  // Preload media assets into cache
  React.useEffect(() => {
    for (const asset of project.mediaBin) {
      preloadMediaAsset(asset, mediaCacheRef.current, () =>
        setMediaTick((t) => t + 1)
      );
    }
  }, [project.mediaBin]);

  const durationMs = getProjectDurationMs(project.clips);
  const workArea = React.useMemo(
    () =>
      normalizeWorkArea(
        project.settings.workAreaInMs,
        project.settings.workAreaOutMs,
        Math.max(1000, durationMs)
      ),
    [project.settings.workAreaInMs, project.settings.workAreaOutMs, durationMs]
  );

  // Real-time rAF playback loop (supports 0.5x/1x/2x, J/K/L reverse shuttle, and In/Out loop range)
  React.useEffect(() => {
    if (!isPlaying || playbackRate === 0) {
      audioEngineRef.current?.stopPlayback();
      return;
    }

    const loopStartMs = loopEnabled && workArea ? workArea.inMs : 0;
    const loopEndMs = loopEnabled && workArea ? workArea.outMs : durationMs;

    let startMs = playheadMs;
    if (playbackRate > 0 && loopEnabled && workArea && (startMs < loopStartMs || startMs >= loopEndMs - 20)) {
      startMs = loopStartMs;
      setPlayheadMs(startMs);
    }

    if (playbackRate > 0) {
      void audioEngineRef.current?.startPlayback(project, startMs);
    } else {
      audioEngineRef.current?.stopPlayback();
    }
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTs) * playbackRate;
      lastTs = now;
      setPlayheadMs((prev) => {
        const next = prev + dt;
        if (next <= loopStartMs && playbackRate < 0) {
          if (loopEnabled && workArea) {
            return loopEndMs;
          }
          setIsPlaying(false);
          setPlaybackRate(1);
          return Math.max(0, loopStartMs);
        }
        if (next >= loopEndMs && playbackRate > 0) {
          if (loopEnabled) {
            void audioEngineRef.current?.startPlayback(project, loopStartMs);
            return loopStartMs;
          }
          setIsPlaying(false);
          return loopEndMs;
        }
        return Math.max(0, Math.min(durationMs, next));
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngineRef.current?.stopPlayback();
    };
  }, [isPlaying, playbackRate, durationMs, loopEnabled, workArea?.inMs, workArea?.outMs]);

  const handleSeek = React.useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(durationMs, ms));
      setPlayheadMs(clamped);
      if (isPlaying) {
        void audioEngineRef.current?.startPlayback(project, clamped);
      }
    },
    [durationMs, isPlaying, project]
  );

  const selectedClip =
    project.clips.find((c) => c.id === selectedClipIds[0]) ?? null;

  const smartCutTargetIds = React.useMemo(() => {
    if (smartCutScope === 'sequence') {
      return project.clips.map((c) => c.id);
    }
    return selectedClip ? [selectedClip.id] : [];
  }, [smartCutScope, project.clips, selectedClip]);

  const smartCutPlan = React.useMemo(
    () => buildSmartCutPlan(project, smartCutTargetIds, smartCutOptions, smartCutDisabledIds),
    [project, smartCutTargetIds, smartCutOptions, smartCutDisabledIds]
  );

  const handleToggleSmartCutRegion = React.useCallback((regionId: string) => {
    setSmartCutDisabledIds((prev) => {
      const next = new Set(prev);
      if (next.has(regionId)) next.delete(regionId);
      else next.add(regionId);
      return next;
    });
  }, []);

  const handleResetSmartCutDisabled = React.useCallback(() => {
    setSmartCutDisabledIds(new Set());
  }, []);

  const handleApplySmartCut = React.useCallback(() => {
    if (smartCutPlan.totalCutCount === 0) {
      showNotice('No silence or filler regions matched the current threshold.');
      return;
    }
    const res = applySmartCutPlan(project, smartCutPlan.regions, smartCutOptions);
    if (res.cutCount <= 0) {
      showNotice('Segments would become too short to slice safely.');
      return;
    }
    commitProject(() => res.project, 'Smart Silence & Filler Cut');
    setSmartCutDisabledIds(new Set());
    showNotice(
      `Cut ${res.cutCount} pause/filler region${res.cutCount === 1 ? '' : 's'} (-${(
        res.savedMs / 1000
      ).toFixed(2)}s)`
    );
  }, [project, smartCutPlan, smartCutOptions, commitProject, showNotice]);

  const handleOpenSmartCutForClip = React.useCallback((clipId: string) => {
    setSelectedClipIds([clipId]);
    setShowInspector(true);
    setShowSmartCutTimelinePreview(true);
    setRequestedInspectorTab({ tab: 'audio', nonce: Date.now() });
  }, []);

  const handleInspectorTabChange = React.useCallback((tab: InspectorTab) => {
    if (tab === 'audio') {
      setShowSmartCutTimelinePreview(true);
    }
  }, []);

  const handleSplitAtPlayhead = React.useCallback(() => {
    const targetId =
      selectedClipIds[0] ??
      project.clips.find(
        (c) => playheadMs > c.startMs + 100 && playheadMs < c.startMs + c.durationMs - 100
      )?.id;
    if (!targetId) return;
    setHistory((h) => executeCommand(h, createSplitClipCommand(targetId, playheadMs)));
  }, [selectedClipIds, project.clips, playheadMs]);

  const handleDeleteSelected = React.useCallback(
    (ripple: boolean) => {
      if (selectedClipIds.length === 0) return;
      const useRipple = ripple || project.settings.magneticTimeline;
      if (selectedClipIds.length === 1) {
        const track = project.tracks.find(
          (t) => t.id === project.clips.find((c) => c.id === selectedClipIds[0])?.trackId
        );
        if (track?.locked) return;
        setHistory((h) =>
          executeCommand(h, createDeleteClipCommand(selectedClipIds[0], useRipple))
        );
      } else {
        commitProject(
          (p) => ({
            ...p,
            clips: deleteClipsBatch(
              p.clips,
              selectedClipIds,
              useRipple,
              p.tracks
            ),
          }),
          `Delete ${selectedClipIds.length} Clips`
        );
      }
      setSelectedClipIds([]);
    },
    [selectedClipIds, project.settings.magneticTimeline, project.tracks, project.clips, commitProject]
  );

  const handleCopySelectedClip = React.useCallback(() => {
    const selectedList = project.clips.filter((c) => selectedClipIds.includes(c.id));
    if (selectedList.length === 0) return;
    setCopiedClips(selectedList);
    showNotice(
      selectedList.length === 1
        ? `Copied clip "${selectedList[0].label}"`
        : `Copied ${selectedList.length} clips`
    );
  }, [project.clips, selectedClipIds, showNotice]);

  const handlePasteClipAtPlayhead = React.useCallback(() => {
    if (copiedClips.length === 0) return;
    const minStart = Math.min(...copiedClips.map((c) => c.startMs));
    const pasted = copiedClips.map((c) =>
      duplicateClipAtTime(c, playheadMs + (c.startMs - minStart), c.trackId)
    );
    commitProject(
      (p) => ({
        ...p,
        clips: [...p.clips, ...pasted],
      }),
      pasted.length === 1 ? 'Paste Clip' : `Paste ${pasted.length} Clips`
    );
    setSelectedClipIds(pasted.map((c) => c.id));
    showNotice(
      pasted.length === 1
        ? `Pasted "${pasted[0].label}"`
        : `Pasted ${pasted.length} clips at playhead`
    );
  }, [copiedClips, playheadMs, commitProject, showNotice]);

  const handleSelectAllClips = React.useCallback(() => {
    const lockedIds = new Set(project.tracks.filter((t) => t.locked).map((t) => t.id));
    const allIds = project.clips
      .filter((c) => !lockedIds.has(c.trackId))
      .map((c) => c.id);
    setSelectedClipIds(allIds);
    showNotice(
      allIds.length > 0
        ? `Selected ${allIds.length} unlocked clip(s)`
        : 'No unlocked clips to select'
    );
  }, [project.tracks, project.clips, showNotice]);

  const handleAlignSelectedClips = React.useCallback(
    (mode: 'starts' | 'ends' | 'playhead' | 'pack') => {
      if (selectedClipIds.length === 0) return;
      const labels = {
        starts: 'Align Clip Starts',
        ends: 'Align Clip Ends',
        playhead: 'Align Selection to Playhead',
        pack: 'Pack Selected Clips',
      };
      commitProject(
        (p) => ({
          ...p,
          clips: alignClipsBatch(p.clips, selectedClipIds, mode, playheadMs, p.tracks),
        }),
        labels[mode]
      );
      showNotice(`${labels[mode]} (${selectedClipIds.length} clips)`);
    },
    [selectedClipIds, playheadMs, commitProject, showNotice]
  );

  const handleUpdateBeatGrid = React.useCallback((patch: Partial<BeatGridState>) => {
    setBeatGrid((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleDetectBeats = React.useCallback(
    (options?: { sourceTrackId?: string | null; sensitivity?: number }) => {
      const sourceTrackId =
        options?.sourceTrackId !== undefined ? options.sourceTrackId : beatGrid.sourceTrackId;
      const sensitivity = options?.sensitivity ?? beatGrid.sensitivity;
      const result = detectProjectBeats(project, {
        sourceTrackId,
        sensitivity,
        beatsPerBar: beatGrid.beatsPerBar,
      });
      setBeatGrid((prev) => ({
        ...prev,
        hasDetected: result.analyzedClipCount > 0,
        showOverlay: result.analyzedClipCount > 0 ? true : prev.showOverlay,
        bpm: result.bpm,
        offsetMs: result.offsetMs,
        confidence: result.confidence,
        sensitivity,
        sourceTrackId,
        detectedBeats: result.beats,
        envelope: result.envelope,
        analyzedClipCount: result.analyzedClipCount,
      }));
      if (result.analyzedClipCount === 0) {
        showNotice('No audio clips with waveform data found on the selected source');
      } else {
        showNotice(
          `Detected ${result.beats.length} beats at ${result.bpm} BPM (${Math.round(result.confidence * 100)}% conf)`
        );
      }
      return result;
    },
    [project, beatGrid.sourceTrackId, beatGrid.sensitivity, beatGrid.beatsPerBar, showNotice]
  );

  const handleSyncBeatMarkers = React.useCallback(
    (mode: 'all' | 'downbeats' | 'grid') => {
      const durationMs = Math.max(12000, getProjectDurationMs(project.clips));
      const beatMarkers =
        mode === 'grid'
          ? buildBeatGridLines(beatGrid.bpm, beatGrid.offsetMs, durationMs, beatGrid.beatsPerBar).map(
              (line) => ({
                id: makeId('beat'),
                timeMs: line.timeMs,
                label: line.isDownbeat ? `Bar ${line.barNumber}` : `Beat ${line.beatNumber}`,
                kind: 'beat' as const,
                color: line.isDownbeat ? '#0ea5e9' : DEFAULT_MARKER_COLOR_BY_KIND.beat,
              })
            )
          : buildBeatMarkersFromDetection(beatGrid.detectedBeats, mode, makeId);

      if (beatMarkers.length === 0) {
        showNotice('Detect beats first to sync markers');
        return;
      }
      commitProject(
        (p) => ({
          ...p,
          markers: [...p.markers.filter((m) => m.kind !== 'beat'), ...beatMarkers],
        }),
        'Sync Beat Markers'
      );
      showNotice(
        `Synced ${beatMarkers.length} ${
          mode === 'downbeats' ? 'downbeat' : mode === 'grid' ? 'grid' : 'beat'
        } marker(s) to timeline`
      );
    },
    [project.clips, beatGrid.bpm, beatGrid.offsetMs, beatGrid.beatsPerBar, beatGrid.detectedBeats, commitProject, showNotice]
  );

  const handlePasteClipAttributes = React.useCallback(
    (
      clipId: string,
      selection: ClipAttributeSelection = {
        transform: true,
        color: true,
        effects: true,
        keying: true,
      },
      targetIds?: string[]
    ) => {
      if (!copiedAttrs) return;
      const ids = targetIds && targetIds.length > 0 ? targetIds : [clipId];
      commitProject(
        (p) => ({
          ...p,
          clips: applyClipAttributesBatch(p.clips, ids, copiedAttrs, selection, p.tracks),
        }),
        ids.length > 1 ? `Paste Attributes (${ids.length} Clips)` : 'Paste Attributes'
      );
      const activeCats = (Object.keys(selection) as Array<keyof ClipAttributeSelection>).filter(
        (k) => selection[k]
      );
      showNotice(
        `Applied ${activeCats.length} attribute group(s) to ${
          ids.length === 1 ? 'clip' : `${ids.length} clips`
        }`
      );
    },
    [copiedAttrs, commitProject, showNotice]
  );

  const handleBatchSetSpeedRate = React.useCallback(
    (targetIds: string[], rate: number) => {
      commitProject(
        (p) => ({
          ...p,
          clips: batchUpdateClips(
            p.clips,
            targetIds,
            (c) => ({ ...c, speed: { ...c.speed, rate, curvePoints: [] } }),
            p.tracks
          ),
        }),
        targetIds.length > 1 ? `Set Speed ${rate}x (${targetIds.length} Clips)` : `Set Speed ${rate}x`
      );
      showNotice(
        `Set speed to ${rate}x on ${
          targetIds.length === 1 ? 'clip' : `${targetIds.length} clips`
        }`
      );
    },
    [commitProject, showNotice]
  );

  // Global keyboard shortcuts
  React.useEffect(() => {
    const frameStepMs = Math.round(1000 / project.settings.fps);
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (eventMatchesShortcut(e, shortcuts.playPause)) {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (eventMatchesShortcut(e, shortcuts.shuttleBack)) {
        e.preventDefault();
        setPlaybackRate((r) => (isPlaying && r === -1 ? -2 : -1));
        setIsPlaying(true);
      } else if (eventMatchesShortcut(e, shortcuts.shuttleStop)) {
        e.preventDefault();
        setIsPlaying(false);
        setPlaybackRate(1);
      } else if (eventMatchesShortcut(e, shortcuts.shuttleForward)) {
        e.preventDefault();
        setPlaybackRate((r) => (isPlaying && r === 1 ? 2 : 1));
        setIsPlaying(true);
      } else if (eventMatchesShortcut(e, shortcuts.frameBack)) {
        e.preventDefault();
        setIsPlaying(false);
        handleSeek(playheadMs - frameStepMs);
      } else if (eventMatchesShortcut(e, shortcuts.frameForward)) {
        e.preventDefault();
        setIsPlaying(false);
        handleSeek(playheadMs + frameStepMs);
      } else if (eventMatchesShortcut(e, shortcuts.split)) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (eventMatchesShortcut(e, shortcuts.copyClip)) {
        e.preventDefault();
        handleCopySelectedClip();
      } else if (eventMatchesShortcut(e, shortcuts.pasteClip)) {
        e.preventDefault();
        handlePasteClipAtPlayhead();
      } else if (eventMatchesShortcut(e, shortcuts.rippleDelete)) {
        e.preventDefault();
        handleDeleteSelected(true);
      } else if (eventMatchesShortcut(e, shortcuts.delete)) {
        e.preventDefault();
        handleDeleteSelected(false);
      } else if (eventMatchesShortcut(e, shortcuts.undo)) {
        e.preventDefault();
        setHistory((h) => undoCommand(h));
      } else if (
        eventMatchesShortcut(e, shortcuts.redo) ||
        eventMatchesShortcut(e, 'Ctrl+Shift+Z')
      ) {
        e.preventDefault();
        setHistory((h) => redoCommand(h));
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.shiftKey &&
        e.key.toLowerCase() === 'm'
      ) {
        e.preventDefault();
        const tMs = Math.round(playheadMs);
        commitProject(
          (p) => ({
            ...p,
            markers: [
              ...p.markers,
              {
                id: makeId('mk'),
                timeMs: tMs,
                label: `Chapter ${p.markers.filter((m) => m.kind === 'chapter').length + 1}`,
                kind: 'chapter',
                color: DEFAULT_MARKER_COLOR_BY_KIND.chapter,
              },
            ],
          }),
          'Add Chapter Marker'
        );
        showNotice(`Added chapter at ${(tMs / 1000).toFixed(2)}s`);
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.shiftKey &&
        e.key === 'ArrowLeft'
      ) {
        e.preventDefault();
        const prev = findAdjacentMarker(project.markers, playheadMs, 'prev');
        if (prev) {
          handleSeek(prev.timeMs);
          showNotice(`Jumped to "${prev.label}"`);
        }
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.shiftKey &&
        e.key === 'ArrowRight'
      ) {
        e.preventDefault();
        const next = findAdjacentMarker(project.markers, playheadMs, 'next');
        if (next) {
          handleSeek(next.timeMs);
          showNotice(`Jumped to "${next.label}"`);
        }
      } else if (eventMatchesShortcut(e, shortcuts.addMarker)) {
        e.preventDefault();
        commitProject(
          (p) => ({
            ...p,
            markers: [
              ...p.markers,
              {
                id: makeId('mk'),
                timeMs: Math.round(playheadMs),
                label: `Marker ${p.markers.length + 1}`,
                kind: 'user',
                color: DEFAULT_MARKER_COLOR_BY_KIND.user,
              },
            ],
          }),
          'Add Marker'
        );
      } else if (eventMatchesShortcut(e, shortcuts.toggleSnap)) {
        e.preventDefault();
        commitProject((p) => ({
          ...p,
          settings: { ...p.settings, snapEnabled: !p.settings.snapEnabled },
        }));
      } else if (eventMatchesShortcut(e, shortcuts.fullscreen)) {
        e.preventDefault();
        const el = document.querySelector('[aria-label="Video preview player"]');
        if (!document.fullscreenElement) {
          el?.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      } else if (eventMatchesShortcut(e, shortcuts.export)) {
        e.preventDefault();
        setIsExportOpen(true);
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'i'
      ) {
        e.preventDefault();
        const nextWa = setWorkAreaPoint(
          project.settings.workAreaInMs,
          project.settings.workAreaOutMs,
          'in',
          playheadMs,
          Math.max(1000, durationMs)
        );
        commitProject(
          (p) => ({
            ...p,
            settings: {
              ...p.settings,
              workAreaInMs: nextWa.inMs,
              workAreaOutMs: nextWa.outMs,
            },
          }),
          'Set Work Area In'
        );
        showNotice(`Work Area In set at ${(nextWa.inMs / 1000).toFixed(2)}s`);
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'o'
      ) {
        e.preventDefault();
        const nextWa = setWorkAreaPoint(
          project.settings.workAreaInMs,
          project.settings.workAreaOutMs,
          'out',
          playheadMs,
          Math.max(1000, durationMs)
        );
        commitProject(
          (p) => ({
            ...p,
            settings: {
              ...p.settings,
              workAreaInMs: nextWa.inMs,
              workAreaOutMs: nextWa.outMs,
            },
          }),
          'Set Work Area Out'
        );
        showNotice(`Work Area Out set at ${(nextWa.outMs / 1000).toFixed(2)}s`);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        commitProject(
          (p) => ({
            ...p,
            settings: {
              ...p.settings,
              workAreaInMs: null,
              workAreaOutMs: null,
            },
          }),
          'Clear Work Area'
        );
        showNotice('Cleared Work Area');
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleSelectAllClips();
      } else if (e.key === 'Escape' && selectedClipIds.length >= 2) {
        setSelectedClipIds([]);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '\\') {
        e.preventDefault();
        setStageCompareEnabled((prev) => {
          const next = !prev;
          showNotice(next ? 'A/B Wipe On (Original vs. Graded + FX)' : 'A/B Wipe Off');
          return next;
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcuts,
    isPlaying,
    durationMs,
    project.settings.fps,
    project.settings.workAreaInMs,
    project.settings.workAreaOutMs,
    project.markers,
    handleSplitAtPlayhead,
    handleCopySelectedClip,
    handlePasteClipAtPlayhead,
    handleDeleteSelected,
    handleSelectAllClips,
    selectedClipIds.length,
    handleSeek,
    commitProject,
    showNotice,
    playheadMs,
  ]);

  const handleImportFiles = async (files: FileList | File[]) => {
    const newAssets: MediaAsset[] = [];
    for (const file of Array.from(files)) {
      const asset = await probeMediaFile(file);
      newAssets.push(asset);
    }

    if (newAssets.length > 0) {
      const qualifying =
        project.settings.proxyMode !== 'off'
          ? newAssets.filter(isHighBitrateOr4KAsset)
          : [];
      const qualifyingIds = new Set(qualifying.map((a) => a.id));
      const markedAssets = newAssets.map((a) =>
        qualifyingIds.has(a.id) ? { ...a, proxyStatus: 'queued' as const, proxyProgress: 0 } : a
      );

      commitProject(
        (p) => ({
          ...p,
          mediaBin: [...p.mediaBin, ...markedAssets],
        }),
        'Import Local Media'
      );

      if (qualifying.length > 0) {
        enqueueProxyForAssets(qualifying);
        showNotice(
          `Imported ${newAssets.length} file(s) · generating 540p background proxy for ${qualifying.length} 4K/high-bitrate asset(s)`
        );
      } else {
        showNotice(`Imported ${newAssets.length} file(s) · waveforms & thumbnails ready`);
      }
    }
  };

  const handleAddAssetToTimeline = (
    asset: MediaAsset,
    targetTrackId?: string,
    targetTimeMs?: number
  ) => {
    commitProject((p) => {
      const desiredKind = asset.kind === 'audio' ? 'audio' : 'video';
      const track =
        p.tracks.find((t) => t.id === targetTrackId) ??
        p.tracks.find((t) => t.kind === desiredKind && !t.locked) ??
        p.tracks[0];
      if (!track) return p;

      const existingOnTrack = p.clips.filter((c) => c.trackId === track.id);
      const trackEnd = existingOnTrack.reduce(
        (max, c) => Math.max(max, c.startMs + c.durationMs),
        0
      );

      const newClip = createClipFromDefaults({
        id: makeId('clip'),
        trackId: track.id,
        mediaId: asset.id,
        label: asset.name.replace(/\.[^.]+$/, ''),
        startMs: targetTimeMs !== undefined ? Math.max(0, targetTimeMs) : trackEnd,
        durationMs: Math.min(8000, asset.durationMs),
      });

      setSelectedClipIds([newClip.id]);
      return { ...p, clips: [...p.clips, newClip] };
    });
  };

  const handleApplyTransitionBetweenClips = React.useCallback(
    (
      fromClipId: string,
      toClipId: string,
      kind: TransitionKind,
      durationMs?: number
    ) => {
      const fromClip = project.clips.find((c) => c.id === fromClipId);
      const toClip = project.clips.find((c) => c.id === toClipId);
      if (!fromClip || !toClip) return;
      const presetLabel =
        TRANSITION_PRESETS.find((t) => t.kind === kind)?.label ?? 'Hard Cut';

      commitProject(
        (p) => ({
          ...p,
          clips: applyTransitionBetweenClips(
            p.clips,
            fromClipId,
            toClipId,
            kind,
            durationMs
          ),
        }),
        kind === 'none' ? 'Remove Transition' : `Apply ${presetLabel}`
      );
      setSelectedClipIds([toClip.id]);
      if (kind !== 'none') {
        const previewMs =
          toClip.startMs + Math.round((durationMs ?? toClip.transitionDurationMs) * 0.5);
        setPlayheadMs(Math.min(durationMs ? previewMs : toClip.startMs + 300, getProjectDurationMs(project.clips)));
        showNotice(`Applied "${presetLabel}" between "${fromClip.label}" and "${toClip.label}"`);
      } else {
        showNotice(`Removed transition between "${fromClip.label}" and "${toClip.label}"`);
      }
    },
    [project.clips, commitProject, showNotice]
  );

  const handleStartExport = (config: ExportConfig) => {
    const jobId = makeId('exp');
    const controller = new AbortController();
    exportAbortMapRef.current.set(jobId, controller);

    const ext =
      config.format === 'still-png'
        ? 'png'
        : config.format === 'audio-wav'
        ? 'wav'
        : config.format === 'image-gif'
        ? 'gif'
        : config.format === 'image-sequence'
        ? 'json'
        : config.format === 'video-mp4'
        ? 'mp4'
        : 'webm';

    const job: ExportJob = {
      id: jobId,
      filename: `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'cutbench-export'}.${ext}`,
      presetLabel: config.preset.toUpperCase(),
      format: config.format,
      config,
      status: 'queued',
      progress: 0,
      createdAt: new Date().toISOString(),
    };

    setExportJobs((prev) => [job, ...prev]);
    showNotice(`Added ${job.filename} to background export queue`);
  };

  // Sequential background export queue runner (keeps memory/GPU bounded)
  React.useEffect(() => {
    const isRendering = exportJobs.some((j) => j.status === 'rendering');
    if (isRendering) return;

    const nextQueued = [...exportJobs].reverse().find((j) => j.status === 'queued');
    if (!nextQueued) return;

    const jobId = nextQueued.id;
    const controller =
      exportAbortMapRef.current.get(jobId) ?? new AbortController();
    exportAbortMapRef.current.set(jobId, controller);

    setExportJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, status: 'rendering', progress: 2 } : j))
    );

    void runExportJob(
      project,
      nextQueued.config,
      playheadMs,
      mediaCacheRef.current,
      (pct) => {
        setExportJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, progress: pct } : j))
        );
      },
      controller.signal
    )
      .then(({ blob, filename, codecUsed, fallbackNotice }) => {
        const url = URL.createObjectURL(blob);
        setExportJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'completed',
                  progress: 100,
                  filename,
                  codecUsed,
                  fallbackNotice,
                  downloadUrl: url,
                  fileSizeBytes: blob.size,
                }
              : j
          )
        );
      })
      .catch((err) => {
        const cancelled = controller.signal.aborted;
        setExportJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: cancelled ? 'cancelled' : 'error',
                  errorMessage: cancelled
                    ? 'Cancelled by user'
                    : err instanceof Error
                    ? err.message
                    : String(err),
                }
              : j
          )
        );
      });
  }, [exportJobs, project, playheadMs]);

  // Global watchdog: automatically enqueue unproxied 4K/high-bitrate blob assets when proxyMode is enabled
  React.useEffect(() => {
    if (project.settings.proxyMode === 'off') return;
    const queuedOrRunningIds = new Set(
      proxyJobs
        .filter((j) => j.status === 'queued' || j.status === 'generating')
        .map((j) => j.mediaId)
    );
    const missing = project.mediaBin.filter(
      (m) =>
        m.sourceUrl.startsWith('blob:') &&
        !m.proxyUrl &&
        (!m.proxyStatus || m.proxyStatus === 'none') &&
        !queuedOrRunningIds.has(m.id) &&
        isHighBitrateOr4KAsset(m)
    );
    if (missing.length > 0) {
      enqueueProxyForAssets(missing);
    }
  }, [project.mediaBin, project.settings.proxyMode, proxyJobs, enqueueProxyForAssets]);

  // Sequential global background proxy generator runner (keeps UI & playback responsive on lower-end systems)
  React.useEffect(() => {
    const isGenerating = proxyJobs.some((j) => j.status === 'generating');
    if (isGenerating) return;

    const nextQueued = [...proxyJobs].reverse().find((j) => j.status === 'queued');
    if (!nextQueued) return;

    const targetAsset = project.mediaBin.find((m) => m.id === nextQueued.mediaId);
    if (!targetAsset) {
      setProxyJobs((prev) =>
        prev.map((j) =>
          j.id === nextQueued.id
            ? { ...j, status: 'cancelled', errorMessage: 'Source asset removed' }
            : j
        )
      );
      return;
    }

    const jobId = nextQueued.id;
    const controller =
      proxyAbortMapRef.current.get(jobId) ?? new AbortController();
    proxyAbortMapRef.current.set(jobId, controller);

    setProxyJobs((prev) =>
      prev.map((j) =>
        j.id === jobId ? { ...j, status: 'generating', progress: 4 } : j
      )
    );
    updateAssetSilently(targetAsset.id, (m) => ({
      ...m,
      proxyStatus: 'generating',
      proxyProgress: 4,
    }));

    void generateAssetProxy(
      targetAsset,
      (pct) => {
        setProxyJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, progress: pct } : j))
        );
        updateAssetSilently(targetAsset.id, (m) => ({
          ...m,
          proxyProgress: pct,
        }));
      },
      controller.signal
    )
      .then((res) => {
        updateAssetSilently(targetAsset.id, (m) => {
          if (m.proxyUrl && m.proxyUrl !== res.proxyUrl && m.proxyUrl.startsWith('blob:')) {
            URL.revokeObjectURL(m.proxyUrl);
          }
          return {
            ...m,
            proxyGenerated: true,
            proxyUrl: res.proxyUrl,
            proxyWidth: res.width,
            proxyHeight: res.height,
            proxyFileSizeBytes: res.fileSizeBytes,
            proxyStatus: 'ready',
            proxyProgress: 100,
            proxyError: undefined,
          };
        });
        setProxyJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'completed',
                  progress: 100,
                  targetWidth: res.width,
                  targetHeight: res.height,
                  codecUsed: res.codecUsed,
                  proxySizeBytes: res.fileSizeBytes,
                }
              : j
          )
        );
        showNotice(
          `540p proxy ready for "${targetAsset.name}" (${res.width}×${res.height})`
        );
      })
      .catch((err) => {
        const cancelled = controller.signal.aborted;
        const msg = cancelled
          ? 'Cancelled by user'
          : err instanceof Error
          ? err.message
          : String(err);
        updateAssetSilently(targetAsset.id, (m) => ({
          ...m,
          proxyStatus: cancelled ? 'none' : 'error',
          proxyProgress: 0,
          proxyError: cancelled ? undefined : msg,
        }));
        setProxyJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: cancelled ? 'cancelled' : 'error',
                  errorMessage: msg,
                }
              : j
          )
        );
      });
  }, [proxyJobs, project.mediaBin, updateAssetSilently, showNotice]);

  const downloadTextFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 hc-surface">
      <TopBar
        projectName={project.name}
        onRenameProject={(name) =>
          commitProject((p) => ({ ...p, name }))
        }
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={setWorkspaceMode}
        aspectPreset={project.settings.aspectPreset}
        canvasWidth={project.settings.width}
        canvasHeight={project.settings.height}
        onChangeAspect={(preset: AspectPreset) => {
          const dims = getAspectDimensions(preset, project.settings.width, project.settings.height);
          commitProject((p) => ({
            ...p,
            settings: { ...p.settings, aspectPreset: preset, ...dims },
          }), 'Change Aspect Ratio');
        }}
        onChangeCustomDimensions={(w, h) => {
          const safeW = Math.max(256, Math.min(3840, Math.round(w || 1920)));
          const safeH = Math.max(256, Math.min(3840, Math.round(h || 1080)));
          commitProject((p) => ({
            ...p,
            settings: { ...p.settings, aspectPreset: 'custom', width: safeW, height: safeH },
          }), 'Custom Canvas Dimensions');
        }}
        fps={project.settings.fps}
        onChangeFps={(fps) =>
          commitProject((p) => ({
            ...p,
            settings: { ...p.settings, fps },
          }))
        }
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={() => setHistory((h) => undoCommand(h))}
        onRedo={() => setHistory((h) => redoCommand(h))}
        theme={theme}
        onCycleTheme={() =>
          setTheme((t) =>
            t === 'dark' ? 'light' : t === 'light' ? 'high-contrast' : 'dark'
          )
        }
        lastSavedLabel={lastSavedLabel}
        onNewProject={() => {
          resetProxyQueue();
          const blank = createBlankProject();
          setHistory(createCommandHistory(blank));
          setPlayheadMs(0);
          setIsPlaying(false);
          setSelectedClipIds([]);
          showNotice('Started new blank sequence');
        }}
        onSaveProjectFile={async () => {
          await saveProjectToIndexedDb(project, true).catch(() => {});
          setSavedProjects(await listProjectsFromIndexedDb());
          showNotice(`Saved "${project.name}" to IndexedDB`);
        }}
        onOpenProjectsModal={async () => {
          setSavedProjects(await listProjectsFromIndexedDb());
          setIsProjectsOpen(true);
        }}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
        proxyJobs={proxyJobs}
        proxyMode={project.settings.proxyMode}
        onChangeProxyMode={(mode) =>
          commitProject(
            (p) => ({
              ...p,
              settings: { ...p.settings, proxyMode: mode },
            }),
            'Change Proxy Mode'
          )
        }
        onCancelProxyJob={(jobId) => {
          proxyAbortMapRef.current.get(jobId)?.abort();
          setProxyJobs((prev) =>
            prev.map((j) =>
              j.id === jobId && j.status === 'queued'
                ? { ...j, status: 'cancelled', errorMessage: 'Cancelled by user' }
                : j
            )
          );
        }}
        onRetryProxyJob={(mediaId) => {
          const asset = project.mediaBin.find((m) => m.id === mediaId);
          if (asset) enqueueProxyForAssets([asset]);
        }}
        onClearFinishedProxyJobs={() =>
          setProxyJobs((prev) =>
            prev.filter((j) => j.status === 'queued' || j.status === 'generating')
          )
        }
        showInspector={showInspector}
        onToggleInspector={() => setShowInspector((v) => !v)}
      />

      {/* Crash Recovery Banner or Brief Action Notice */}
      {recoveryCandidate && (
        <div className="px-4 py-1.5 bg-amber-500/15 border-b border-amber-500/30 text-xs flex items-center justify-between">
          <span>
            Autosave snapshot found for <strong>{recoveryCandidate.name}</strong>. Restore previous session?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHistory(createCommandHistory(recoveryCandidate));
                setRecoveryCandidate(null);
              }}
              className="px-2.5 py-0.5 rounded bg-amber-500 text-zinc-950 font-semibold"
            >
              Restore
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem(AUTOSAVE_KEY);
                setRecoveryCandidate(null);
              }}
              className="px-2 py-0.5 rounded border border-zinc-600 text-zinc-300"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {statusNotice && (
        <div className="px-4 py-1 bg-zinc-900 text-amber-400 border-b border-zinc-800 text-xs text-center">
          {statusNotice}
        </div>
      )}

      {/* Middle 3-Pane Studio Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <LeftDock
          activeTab={leftTab}
          onChangeTab={setLeftTab}
          project={project}
          selectedClipId={selectedClip?.id ?? null}
          onImportFiles={handleImportFiles}
          supportsFsAccess={supportsFileSystemAccess()}
          onPickLocalFs={async () => {
            const picked = await pickLocalMediaFiles();
            if (picked && picked.files.length > 0) {
              await handleImportFiles(picked.files);
              showNotice(`Linked ${picked.files.length} local file(s) via File System Access API`);
            }
          }}
          onToggleAssetProxy={(assetId) => {
            const asset = project.mediaBin.find((m) => m.id === assetId);
            if (!asset) return;
            if (asset.proxyStatus === 'generating' || asset.proxyStatus === 'queued') {
              showNotice(`Generating 540p proxy for "${asset.name}"...`);
              return;
            }
            if (!asset.proxyUrl && asset.sourceUrl.startsWith('blob:')) {
              enqueueProxyForAssets([asset]);
              showNotice(`Queued background 540p proxy for "${asset.name}"`);
              return;
            }
            commitProject((p) => ({
              ...p,
              mediaBin: p.mediaBin.map((m) =>
                m.id === assetId ? { ...m, proxyGenerated: !m.proxyGenerated } : m
              ),
            }), 'Toggle Asset Proxy');
          }}
          isTranscribingWhisper={isTranscribingWhisper}
          onRunWhisperWorker={async () => {
            if (typeof Worker === 'undefined' || isTranscribingWhisper) return;
            setIsTranscribingWhisper(true);
            try {
              const audioAsset =
                project.mediaBin.find((m) => m.kind === 'audio') ?? project.mediaBin[0];
              const buf = audioAsset
                ? await audioEngineRef.current!.getOrCreateAssetBuffer(audioAsset)
                : null;
              const pcm = buf
                ? new Float32Array(buf.getChannelData(0))
                : new Float32Array(48000 * 4);
              const sampleRate = buf?.sampleRate ?? 48000;
              const clipId = project.clips[0]?.id ?? 'clip_city_1';
              const durMs = Math.max(4000, Math.round((pcm.length / sampleRate) * 1000));

              const worker = new Worker(
                new URL('./workers/whisper.worker.ts', import.meta.url),
                { type: 'module' }
              );
              const words = await new Promise<WhisperTranscribeResponse['words']>((resolve) => {
                worker.onmessage = (e: MessageEvent<WhisperTranscribeResponse>) => {
                  resolve(e.data.words);
                  worker.terminate();
                };
                const req: WhisperTranscribeRequest = {
                  type: 'transcribe',
                  requestId: makeId('wh'),
                  clipId,
                  sampleRate,
                  durationMs: durMs,
                  pcm,
                  language: project.transcript.language,
                };
                worker.postMessage(req, [pcm.buffer]);
              });
              commitProject(
                (p) => ({
                  ...p,
                  transcript: { ...p.transcript, words },
                }),
                'Whisper Worker Transcription'
              );
              showNotice(`Local Whisper Worker transcribed ${words.length} tokens`);
            } catch {
              showNotice('Whisper Worker could not access audio buffer.');
            } finally {
              setIsTranscribingWhisper(false);
            }
          }}
          onAddAssetToTimeline={(asset) => handleAddAssetToTimeline(asset)}
          onApplyEffectChain={(preset: EffectChainPreset, mode: 'replace' | 'append') => {
            if (!selectedClip) return;
            commitProject(
              (p) => ({
                ...p,
                clips: p.clips.map((c) =>
                  c.id === selectedClip.id ? applyEffectChainToClip(c, preset, mode) : c
                ),
              }),
              `Apply ${preset.name}`
            );
            showNotice(`Applied "${preset.name}" to "${selectedClip.label}"`);
          }}
          onApplyEffect={(kind: ClipEffect['kind'], label, intensity) => {
            if (!selectedClip) return;
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.id === selectedClip.id
                  ? {
                      ...c,
                      effects: [
                        ...c.effects,
                        { id: makeId('fx'), kind, label, enabled: true, intensity },
                      ],
                    }
                  : c
              ),
            }));
          }}
          onApplyTransition={(kind: TransitionKind, durationMs?: number) => {
            if (!selectedClip) return;
            const presetLabel =
              TRANSITION_PRESETS.find((t) => t.kind === kind)?.label ?? 'Hard Cut';
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.id === selectedClip.id
                  ? {
                      ...c,
                      transitionIn: kind,
                      transitionDurationMs: durationMs ?? c.transitionDurationMs,
                    }
                  : c
              ),
            }), kind === 'none' ? 'Remove Transition' : `Apply ${presetLabel}`);
            if (kind !== 'none') {
              showNotice(`Applied "${presetLabel}" to "${selectedClip.label}"`);
            }
          }}
          onApplyTransitionBetweenClips={handleApplyTransitionBetweenClips}
          onJumpToCut={(toClipId, timeMs) => {
            setSelectedClipIds([toClipId]);
            handleSeek(timeMs);
          }}
          onApplyLut={(lutId) => {
            if (!selectedClip) return;
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.id === selectedClip.id
                  ? { ...c, color: { ...c.color, lutId } }
                  : c
              ),
            }));
          }}
          onAddTextTemplate={(title, content, style) => {
            commitProject((p) => {
              const textTrack =
                p.tracks.find((t) => t.kind === 'text') ?? p.tracks[0];
              const baseText = {
                content,
                fontFamily:
                  style === 'brand'
                    ? p.brandKit.headingFont
                    : 'Plus Jakarta Sans',
                fontSize: style === 'hook' ? 68 : style === 'caption' ? 48 : 44,
                fontWeight: '700' as const,
                fill: style === 'brand' ? p.brandKit.accentColor : '#ffffff',
                strokeColor: '#09090b',
                strokeWidth: style === 'hook' ? 7 : style === 'caption' ? 5 : 2,
                shadow: true,
                backgroundBox: style === 'lower-third' || style === 'caption',
                backgroundColor: 'rgba(9,9,11,0.74)',
                animationIn:
                  style === 'hook'
                    ? ('pop' as const)
                    : style === 'caption'
                    ? ('word-pop' as const)
                    : ('slide-up' as const),
                animationOut: 'fade' as const,
                animDurationMs: style === 'caption' ? 320 : 380,
                karaokeMode: style === 'caption' ? ('pill' as const) : ('none' as const),
                highlightColor: p.brandKit.accentColor || '#f59e0b',
                highlightTextColor: '#09090b',
                uppercase: style === 'hook' || style === 'caption',
                letterSpacingPx: style === 'hook' ? 2 : 0,
                boxRadiusPx: 10,
                isCaption: style === 'caption',
              };
              const styledText =
                style === 'caption'
                  ? applyKineticPresetToText(baseText, 'viral-karaoke')
                  : style === 'hook'
                  ? applyKineticPresetToText(baseText, 'bold-hook')
                  : style === 'lower-third'
                  ? applyKineticPresetToText(baseText, 'editorial-lower')
                  : baseText;
              const clip = createClipFromDefaults({
                id: makeId('txt'),
                trackId: textTrack.id,
                mediaId: p.mediaBin[0]?.id ?? 'media_city',
                label: title,
                startMs: Math.round(playheadMs),
                durationMs: 3000,
                transform: {
                  ...createDefaultTransform(),
                  y: style === 'lower-third' || style === 'caption' ? 0.3 : 0,
                },
                text: styledText,
              });
              setSelectedClipIds([clip.id]);
              return { ...p, clips: [...p.clips, clip] };
            }, `Add ${title}`);
          }}
          onAddSticker={(emoji) => {
            commitProject((p) => {
              const textTrack =
                p.tracks.find((t) => t.kind === 'text') ?? p.tracks[0];
              const clip = createClipFromDefaults({
                id: makeId('stk'),
                trackId: textTrack.id,
                mediaId: p.mediaBin[0]?.id ?? 'media_city',
                label: `Sticker ${emoji}`,
                startMs: Math.round(playheadMs),
                durationMs: 2500,
                stickerEmoji: emoji,
              });
              setSelectedClipIds([clip.id]);
              return { ...p, clips: [...p.clips, clip] };
            });
          }}
          onAutoGenerateCaptions={() => {
            const textTrack =
              project.tracks.find((t) => t.kind === 'text') ?? project.tracks[0];
            const mediaId = project.mediaBin[0]?.id ?? 'media_city';
            const transcriptClips = generateCaptionClipsFromTranscript(
              project,
              textTrack.id,
              mediaId,
              4
            );
            const clips =
              transcriptClips.length > 0
                ? transcriptClips
                : parseSrtToTextClips(
                    generateSrtFromProject(project),
                    textTrack.id,
                    mediaId
                  );
            if (clips.length > 0) {
              commitProject(
                (p) => ({
                  ...p,
                  clips: [
                    ...p.clips.filter((c) => !c.text?.isCaption),
                    ...clips,
                  ],
                }),
                'Generate Karaoke Captions'
              );
              setSelectedClipIds([clips[0].id]);
              showNotice(
                `Generated ${clips.length} word-synced karaoke caption(s) on ${textTrack.name}`
              );
            }
          }}
          onExportSrt={() =>
            downloadTextFile(
              generateSrtFromProject(project),
              `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.srt`,
              'text/plain'
            )
          }
          onExportVtt={() =>
            downloadTextFile(
              generateVttFromProject(project),
              `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.vtt`,
              'text/vtt'
            )
          }
          onImportSrt={async (file) => {
            const text = await file.text();
            const textTrack =
              project.tracks.find((t) => t.kind === 'text') ?? project.tracks[0];
            const clips = parseSrtToTextClips(
              text,
              textTrack.id,
              project.mediaBin[0]?.id ?? 'media_city'
            );
            if (clips.length > 0) {
              commitProject((p) => ({ ...p, clips: [...p.clips, ...clips] }));
              showNotice(`Imported ${clips.length} subtitle clip(s)`);
            }
          }}
          onJumpToTime={handleSeek}
          onDeleteTranscriptWord={(wordIds) => {
            commitProject((p) => deleteTranscriptWords(p, wordIds));
            showNotice('Cut word from timeline & rippled downstream clips');
          }}
          onDeleteAllFillers={() => {
            const fillerIds = project.transcript.words
              .filter((w) => w.isFiller && !w.deleted)
              .map((w) => w.id);
            if (fillerIds.length === 0) {
              showNotice('No active filler words left to remove.');
              return;
            }
            commitProject((p) => deleteTranscriptWords(p, fillerIds));
            showNotice(`Removed ${fillerIds.length} filler word(s) from timeline`);
          }}
          onGenerateBeatMarkers={() => {
            const result = handleDetectBeats();
            if (result.beats.length > 0) {
              const beatMarkers = buildBeatMarkersFromDetection(result.beats, 'all', makeId);
              commitProject(
                (p) => ({
                  ...p,
                  markers: [...p.markers.filter((m) => m.kind !== 'beat'), ...beatMarkers],
                }),
                'Generate Beat Markers'
              );
            }
          }}
          isRecordingVo={isRecordingVo}
          voLevel={voLevel}
          onToggleVoiceover={async () => {
            if (isRecordingVo && voStopperRef.current) {
              const result = await voStopperRef.current();
              setIsRecordingVo(false);
              setVoLevel(0);
              voStopperRef.current = null;
              const voAsset: MediaAsset = {
                id: makeId('vo'),
                name: `Voiceover ${new Date().toLocaleTimeString()}.webm`,
                kind: 'audio',
                sourceUrl: result.url,
                durationMs: result.durationMs,
                width: 0,
                height: 0,
                fps: 30,
                hasAudio: true,
                waveformPeaks: result.peaks,
              };
              commitProject((p) => ({
                ...p,
                mediaBin: [...p.mediaBin, voAsset],
              }));
              handleAddAssetToTimeline(voAsset, undefined, Math.round(playheadMs));
            } else {
              try {
                const recorder = await audioEngineRef.current!.startVoiceoverRecording(
                  (lvl) => setVoLevel(lvl)
                );
                voStopperRef.current = recorder.stop;
                setIsRecordingVo(true);
              } catch {
                showNotice('Microphone access unavailable in this browser environment.');
              }
            }
          }}
          onApplyBrandKit={() => {
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.text
                  ? {
                      ...c,
                      text: {
                        ...c.text,
                        fontFamily: p.brandKit.headingFont,
                        fill: p.brandKit.accentColor,
                      },
                    }
                  : c
              ),
            }));
            showNotice('Applied Brand Kit typography & accent color to all text clips');
          }}
        />

        <PreviewStage
          project={project}
          playheadMs={playheadMs}
          durationMs={durationMs}
          isPlaying={isPlaying}
          playbackRate={playbackRate}
          loopEnabled={loopEnabled}
          safeZone={safeZone}
          workspaceMode={workspaceMode}
          mediaCache={mediaCacheRef.current}
          mediaTick={mediaTick}
          selectedClip={selectedClip}
          isMaskEditing={isMaskEditing}
          onExitMaskEditing={() => setIsMaskEditing(false)}
          onSelectClip={(clipId) => setSelectedClipIds([clipId])}
          onPreviewMaskDrag={(clipId, updater) => {
            setHistory((h) => {
              const p = h.present;
              if (!maskDragOrigClipsRef.current) {
                maskDragOrigClipsRef.current = p.clips;
              }
              return {
                ...h,
                present: {
                  ...p,
                  clips: p.clips.map((c) => (c.id === clipId ? updater(c) : c)),
                },
              };
            });
          }}
          onCommitMaskDrag={() => {
            const origClips = maskDragOrigClipsRef.current;
            maskDragOrigClipsRef.current = null;
            if (!origClips) return;
            setHistory((h) => {
              if (origClips === h.present.clips) return h;
              const prevProj = { ...h.present, clips: origClips };
              const cmd = createPatchCommand('Edit Clip Mask', prevProj, h.present);
              return {
                past: [...h.past, cmd],
                present: h.present,
                future: [],
              };
            });
          }}
          onPreviewTransformDrag={(clipId, updater) => {
            setHistory((h) => {
              const p = h.present;
              if (!transformDragOrigClipsRef.current) {
                transformDragOrigClipsRef.current = p.clips;
              }
              return {
                ...h,
                present: {
                  ...p,
                  clips: p.clips.map((c) => (c.id === clipId ? updater(c) : c)),
                },
              };
            });
          }}
          onCommitTransformDrag={(_clipId, label) => {
            const origClips = transformDragOrigClipsRef.current;
            transformDragOrigClipsRef.current = null;
            if (!origClips) return;
            setHistory((h) => {
              if (origClips === h.present.clips) return h;
              const prevProj = { ...h.present, clips: origClips };
              const cmd = createPatchCommand(
                label ?? 'Transform Clip on Canvas',
                prevProj,
                h.present
              );
              return {
                past: [...h.past, cmd],
                present: h.present,
                future: [],
              };
            });
          }}
          onCancelTransformDrag={() => {
            const origClips = transformDragOrigClipsRef.current;
            transformDragOrigClipsRef.current = null;
            if (!origClips) return;
            setHistory((h) => ({
              ...h,
              present: {
                ...h.present,
                clips: origClips,
              },
            }));
          }}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onChangePlaybackRate={(rate) => {
            setPlaybackRate(rate);
            setIsPlaying(true);
          }}
          onToggleLoop={() => setLoopEnabled((l) => !l)}
          onSeek={handleSeek}
          onChangeSafeZone={setSafeZone}
          onToggleProxyMode={() =>
            commitProject((p) => ({
              ...p,
              settings: {
                ...p.settings,
                proxyMode: p.settings.proxyMode === 'always' ? 'auto' : 'always',
              },
            }))
          }
          stageCompareEnabled={stageCompareEnabled}
          onToggleStageCompare={() => setStageCompareEnabled((v) => !v)}
          externalPreviewCanvasRef={previewCanvasRef}
          externalRawCanvasRef={rawThumbCanvasRef}
          onPreviewFrameRendered={handlePreviewFrameRendered}
        />

        <InspectorPanel
          project={project}
          selectedClip={selectedClip}
          selectedClipIds={selectedClipIds}
          playheadMs={playheadMs}
          workspaceMode={workspaceMode}
          hasCopiedAttributes={copiedAttrs !== null}
          copiedAttributes={copiedAttrs}
          isMaskEditing={isMaskEditing}
          onToggleMaskEditing={setIsMaskEditing}
          onJumpToTime={handleSeek}
          onShowNotice={showNotice}
          previewCanvasRef={previewCanvasRef}
          rawThumbCanvasRef={rawThumbCanvasRef}
          previewFrameTick={previewFrameTick}
          stageCompareEnabled={stageCompareEnabled}
          onToggleStageCompare={() => setStageCompareEnabled((v) => !v)}
          isPlaying={isPlaying}
          audioEngine={audioEngineRef.current}
          onOpenAudioMixer={() => setShowAudioMixer(true)}
          widthPx={inspectorWidthPx}
          onResizeWidth={setInspectorWidthPx}
          isOpen={showInspector}
          onClose={() => setShowInspector(false)}
          requestedTab={requestedInspectorTab}
          onUpdateClip={(clipId, updater) =>
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) => (c.id === clipId ? updater(c) : c)),
            }))
          }
          onUpdateProjectSettings={commitProject}
          onCopyAttributes={(clip) => {
            setCopiedAttrs(captureClipAttributes(clip));
            showNotice(`Copied attributes from "${clip.label}"`);
          }}
          onPasteAttributes={handlePasteClipAttributes}
          onBatchSetSpeedRate={handleBatchSetSpeedRate}
          onAlignSelectedClips={handleAlignSelectedClips}
          onCompoundSelected={() => {
            if (selectedClipIds.length < 2) return;
            commitProject((p) => createCompoundClip(p, selectedClipIds, 'Nested Sequence'));
          }}
          smartCutScope={smartCutScope}
          onChangeSmartCutScope={(nextScope) => {
            setSmartCutScope(nextScope);
            setShowSmartCutTimelinePreview(true);
          }}
          smartCutOptions={smartCutOptions}
          onChangeSmartCutOptions={(nextOpts) => {
            setSmartCutOptions(nextOpts);
            setShowSmartCutTimelinePreview(true);
          }}
          smartCutPlan={smartCutPlan}
          smartCutDisabledIds={smartCutDisabledIds}
          onToggleSmartCutRegion={handleToggleSmartCutRegion}
          onResetSmartCutDisabled={handleResetSmartCutDisabled}
          showSmartCutTimelinePreview={showSmartCutTimelinePreview}
          onToggleSmartCutTimelinePreview={() => setShowSmartCutTimelinePreview((v) => !v)}
          onApplySmartCut={handleApplySmartCut}
          onTabChange={handleInspectorTabChange}
        />
      </div>

      {/* Optional Docked Multi-Track Audio Mixer Console */}
      {shouldRenderMixer && (
        <AudioMixerPanel
          project={project}
          playheadMs={playheadMs}
          isPlaying={isPlaying}
          audioEngine={audioEngineRef.current}
          variant="console"
          isOpen={isMixerDrawerOpen}
          heightPx={mixerHeightPx}
          onResizeHeight={setMixerHeightPx}
          masterVolumeDb={project.settings.masterVolumeDb ?? 0}
          masterMuted={project.settings.masterMuted ?? false}
          onChangeMasterVolume={(db) =>
            commitProject((p) => ({
              ...p,
              settings: { ...p.settings, masterVolumeDb: db },
            }), 'Set Master Volume')
          }
          onToggleMasterMute={() =>
            commitProject((p) => ({
              ...p,
              settings: {
                ...p.settings,
                masterMuted: !(p.settings.masterMuted ?? false),
              },
            }), 'Toggle Master Mute')
          }
          onUpdateTrack={(trackId, updater) =>
            commitProject((p) => ({
              ...p,
              tracks: p.tracks.map((t) => (t.id === trackId ? updater(t) : t)),
            }))
          }
          onResetAllTracks={() => {
            commitProject((p) => ({
              ...p,
              settings: { ...p.settings, masterVolumeDb: 0, masterMuted: false },
              tracks: p.tracks.map((t) =>
                t.kind === 'audio' || t.kind === 'video'
                  ? {
                      ...t,
                      volumeDb: 0,
                      pan: 0,
                      eqLowDb: 0,
                      eqMidDb: 0,
                      eqHighDb: 0,
                      muted: false,
                      solo: false,
                    }
                  : t
              ),
            }), 'Reset Audio Mix');
            showNotice('Reset all track volume faders, pan, EQ, mute, solo, and master bus');
          }}
          onToggleAutoDucking={() =>
            commitProject((p) => ({
              ...p,
              settings: { ...p.settings, autoDucking: !p.settings.autoDucking },
            }))
          }
          onClose={() => setShowAudioMixer(false)}
        />
      )}

      {/* Bottom Multi-Track Timeline */}
      <TimelinePanel
        project={project}
        playheadMs={playheadMs}
        selectedClipIds={selectedClipIds}
        editTool={editTool}
        zoomPxPerSec={zoomPxPerSec}
        workspaceMode={workspaceMode}
        hasCopiedClip={copiedClips.length > 0}
        showAudioMixer={showAudioMixer}
        onToggleAudioMixer={() => setShowAudioMixer((v) => !v)}
        onSelectTool={setEditTool}
        onChangeZoom={setZoomPxPerSec}
        onSeek={handleSeek}
        onSelectClip={(id, multi) =>
          setSelectedClipIds((prev) =>
            multi
              ? prev.includes(id)
                ? prev.filter((x) => x !== id)
                : [...prev, id]
              : [id]
          )
        }
        onSetSelectedClipIds={setSelectedClipIds}
        onSelectAllClips={handleSelectAllClips}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onCopySelectedClip={handleCopySelectedClip}
        onPasteClipAtPlayhead={handlePasteClipAtPlayhead}
        onDeleteSelected={handleDeleteSelected}
        onDeleteGaps={() => {
          const trackId = selectedClip?.trackId ?? 'track_v1';
          commitProject((p) => ({
            ...p,
            clips: deleteGapsOnTrack(p.clips, trackId),
          }));
        }}
        onFreezeFrame={() => {
          if (!selectedClip) return;
          commitProject((p) => ({
            ...p,
            clips: createFreezeFrame(p.clips, selectedClip.id, playheadMs),
          }));
        }}
        onToggleReverse={() => {
          if (!selectedClip) return;
          commitProject((p) => ({
            ...p,
            clips: toggleReverseClip(p.clips, selectedClip.id),
          }));
        }}
        onCompoundSelected={() => {
          if (selectedClipIds.length < 2) return;
          commitProject((p) => createCompoundClip(p, selectedClipIds, 'Nested Sequence'));
        }}
        onUnnestSelected={() => {
          if (!selectedClip) return;
          commitProject((p) => unnestCompoundClip(p, selectedClip.id));
        }}
        onAddMarker={(kind = 'user') => {
          const tMs = Math.round(playheadMs);
          commitProject(
            (p) => ({
              ...p,
              markers: [
                ...p.markers,
                {
                  id: makeId('mk'),
                  timeMs: tMs,
                  label:
                    kind === 'chapter'
                      ? `Chapter ${p.markers.filter((m) => m.kind === 'chapter').length + 1}`
                      : `Marker ${p.markers.length + 1}`,
                  kind,
                  color: DEFAULT_MARKER_COLOR_BY_KIND[kind],
                },
              ],
            }),
            kind === 'chapter' ? 'Add Chapter Marker' : 'Add Marker'
          );
          if (kind === 'chapter') {
            showNotice(`Added chapter at ${(tMs / 1000).toFixed(2)}s`);
          }
        }}
        onUpdateMarker={(markerId, patch) =>
          commitProject(
            (p) => ({
              ...p,
              markers: p.markers.map((m) =>
                m.id === markerId ? { ...m, ...patch } : m
              ),
            }),
            'Update Marker'
          )
        }
        onDeleteMarker={(markerId) =>
          commitProject(
            (p) => ({
              ...p,
              markers: p.markers.filter((m) => m.id !== markerId),
            }),
            'Delete Marker'
          )
        }
        onDeleteBeatMarkers={() => {
          commitProject(
            (p) => ({
              ...p,
              markers: p.markers.filter((m) => m.kind !== 'beat'),
            }),
            'Clear Beat Markers'
          );
          showNotice('Cleared beat markers');
        }}
        beatGrid={beatGrid}
        onUpdateBeatGrid={handleUpdateBeatGrid}
        onDetectBeats={handleDetectBeats}
        onSyncBeatMarkers={handleSyncBeatMarkers}
        onPreviewMoveMarker={(markerId, nextTimeMs) => {
          if (!markerDragOrigRef.current) {
            markerDragOrigRef.current = project.markers;
          }
          const clampedMs = Math.max(0, Math.round(nextTimeMs));
          setHistory((h) => ({
            ...h,
            present: {
              ...h.present,
              markers: h.present.markers.map((m) =>
                m.id === markerId ? { ...m, timeMs: clampedMs } : m
              ),
            },
          }));
        }}
        onCommitMarkerMove={(markerId) => {
          const origMarkers = markerDragOrigRef.current;
          markerDragOrigRef.current = null;
          if (!origMarkers) return;
          setHistory((h) => {
            const before = origMarkers.find((m) => m.id === markerId);
            const after = h.present.markers.find((m) => m.id === markerId);
            if (!before || !after || before.timeMs === after.timeMs) {
              return h;
            }
            const prevProj = { ...h.present, markers: origMarkers };
            const cmd = createPatchCommand('Move Marker', prevProj, h.present);
            return {
              past: [...h.past, cmd],
              present: h.present,
              future: [],
            };
          });
        }}
        onExportMarkersDownload={(content, filename, mime) =>
          downloadTextFile(content, filename, mime)
        }
        onNotify={showNotice}
        onToggleSnap={() =>
          commitProject((p) => ({
            ...p,
            settings: { ...p.settings, snapEnabled: !p.settings.snapEnabled },
          }))
        }
        onToggleTrackFlag={(trackId, flag) =>
          commitProject((p) => ({
            ...p,
            tracks: p.tracks.map((t) =>
              t.id === trackId ? { ...t, [flag]: !t[flag] } : t
            ),
          }))
        }
        onCycleTrackHeight={(trackId) =>
          commitProject((p) => ({
            ...p,
            tracks: p.tracks.map((t) => {
              if (t.id !== trackId) return t;
              const nextMode =
                t.heightMode === 'compact'
                  ? 'standard'
                  : t.heightMode === 'standard'
                  ? 'expanded'
                  : 'compact';
              return {
                ...t,
                heightMode: nextMode,
                heightPx: TRACK_HEIGHT_PRESET_PX[nextMode],
              };
            }),
          }))
        }
        onSetTrackHeight={(trackId, heightPx) =>
          setHistory((h) => ({
            ...h,
            present: {
              ...h.present,
              tracks: applyTrackHeightZoom(h.present.tracks, trackId, heightPx),
            },
          }))
        }
        onSetTracksHeightByKind={(target, heightPx) =>
          setHistory((h) => ({
            ...h,
            present: {
              ...h.present,
              tracks: applyTrackHeightZoom(h.present.tracks, target, heightPx),
            },
          }))
        }
        onAddTrack={(kind: TrackKind) =>
          commitProject((p) => {
            const count = p.tracks.filter((t) => t.kind === kind).length + 1;
            const prefix = kind[0].toUpperCase();
            return {
              ...p,
              tracks: [
                ...p.tracks,
                {
                  id: makeId('track'),
                  kind,
                  name: `${prefix}${count} ${kind}`,
                  order: kind === 'text' ? 0 : p.tracks.length,
                  muted: false,
                  solo: false,
                  locked: false,
                  volumeDb: 0,
                  pan: 0,
                  heightMode: 'standard',
                },
              ],
            };
          })
        }
        onMoveClip={(clipId, nextStartMs, nextTrackId, alreadySnapped) => {
          setHistory((h) => {
            const p = h.present;
            if (!dragOrigClipsRef.current) {
              dragOrigClipsRef.current = p.clips;
            }
            let finalStart = nextStartMs;
            if (p.settings.snapEnabled && !alreadySnapped) {
              finalStart = snapTimeMs(
                nextStartMs,
                p.clips,
                p.markers,
                playheadMs,
                clipId
              ).snappedMs;
            }
            return {
              ...h,
              present: {
                ...p,
                clips: p.clips.map((c) =>
                  c.id === clipId
                    ? { ...c, startMs: finalStart, trackId: nextTrackId }
                    : c
                ),
              },
            };
          });
        }}
        onCommitClipMove={(clipId, origStartMs, origTrackId) => {
          const origClips = dragOrigClipsRef.current;
          dragOrigClipsRef.current = null;
          if (!origClips) return;
          setHistory((h) => {
            const moved = h.present.clips.find((c) => c.id === clipId);
            if (
              !moved ||
              (moved.startMs === origStartMs && moved.trackId === origTrackId)
            ) {
              return h;
            }
            const prevProj = { ...h.present, clips: origClips };
            const cmd = createPatchCommand('Move Clip', prevProj, h.present);
            return {
              past: [...h.past, cmd],
              present: h.present,
              future: [],
            };
          });
        }}
        onMoveClipsBatch={(selectedIds, primaryClipId, deltaMs, trackDeltaIndex, snapEnabled) => {
          if (!batchDragOrigClipsRef.current) {
            batchDragOrigClipsRef.current = project.clips;
          }
          const origClips = batchDragOrigClipsRef.current;
          setHistory((h) => {
            const activeBeats =
              beatGrid.snapToGrid && (beatGrid.showOverlay || beatGrid.hasDetected)
                ? buildBeatGridLines(
                    beatGrid.bpm,
                    beatGrid.offsetMs,
                    Math.max(15000, getProjectDurationMs(h.present.clips) + 4000),
                    beatGrid.beatsPerBar
                  ).map((l) => l.timeMs)
                : undefined;
            const moved = moveClipsBatch({
              clips: origClips,
              selectedIds,
              primaryClipId,
              requestedDeltaMs: deltaMs,
              trackDeltaIndex,
              tracks: h.present.tracks,
              snapEnabled,
              markers: h.present.markers,
              beatTimesMs: activeBeats,
              playheadMs,
              thresholdMs: Math.max(45, Math.min(180, (10 / zoomPxPerSec) * 1000)),
            });
            return {
              ...h,
              present: {
                ...h.present,
                clips: moved.clips,
              },
            };
          });
        }}
        onCommitClipsBatchMove={() => {
          const origClips = batchDragOrigClipsRef.current;
          batchDragOrigClipsRef.current = null;
          if (!origClips) return;
          setHistory((h) => {
            const changed = h.present.clips.some((c, i) => {
              const orig = origClips[i];
              return !orig || orig.startMs !== c.startMs || orig.trackId !== c.trackId;
            });
            if (!changed) return h;
            const prevProj = { ...h.present, clips: origClips };
            const cmd = createPatchCommand('Move Selected Clips', prevProj, h.present);
            return {
              past: [...h.past, cmd],
              present: h.present,
              future: [],
            };
          });
        }}
        onAlignSelectedClips={handleAlignSelectedClips}
        onTrimClip={(clipId, edge, deltaMs) => {
          const mode =
            editTool === 'ripple' || editTool === 'roll' ? editTool : 'select';
          commitProject((p) => ({
            ...p,
            clips: trimClipEdge(p.clips, clipId, edge, deltaMs, mode),
          }));
        }}
        onSlipOrSlideClip={(clipId, deltaMs) => {
          commitProject((p) => {
            const clip = p.clips.find((c) => c.id === clipId);
            if (!clip) return p;
            const asset = p.mediaBin.find((m) => m.id === clip.mediaId);
            if (editTool === 'slip') {
              return {
                ...p,
                clips: slipClip(p.clips, clipId, deltaMs, asset?.durationMs ?? 10000),
              };
            }
            return {
              ...p,
              clips: slideClip(p.clips, clipId, deltaMs),
            };
          });
        }}
        onDropAssetOnTrack={(assetId, trackId, timeMs) => {
          const asset = project.mediaBin.find((m) => m.id === assetId);
          if (asset) handleAddAssetToTimeline(asset, trackId, timeMs);
        }}
        onDropEffectOnClip={(clipId, payload) => {
          const targetClip = project.clips.find((c) => c.id === clipId);
          if (!targetClip) return;
          if (payload.kind === 'chain') {
            const preset = EFFECT_CHAIN_PRESETS.find((pr) => pr.id === payload.presetId);
            if (!preset) return;
            commitProject(
              (p) => ({
                ...p,
                clips: p.clips.map((c) =>
                  c.id === clipId ? applyEffectChainToClip(c, preset, payload.mode) : c
                ),
              }),
              `Drop ${preset.name}`
            );
            showNotice(`Dropped "${preset.name}" onto "${targetClip.label}"`);
          } else if (payload.kind === 'single') {
            commitProject(
              (p) => ({
                ...p,
                clips: p.clips.map((c) =>
                  c.id === clipId
                    ? {
                        ...c,
                        effects: [
                          ...c.effects,
                          {
                            id: makeId('fx'),
                            kind: payload.effect.kind,
                            label: payload.effect.label,
                            enabled: true,
                            intensity: payload.effect.defaultIntensity,
                          },
                        ],
                      }
                    : c
                ),
              }),
              `Drop ${payload.effect.label}`
            );
            showNotice(`Dropped "${payload.effect.label}" onto "${targetClip.label}"`);
          } else if (payload.kind === 'lut') {
            commitProject(
              (p) => ({
                ...p,
                clips: p.clips.map((c) =>
                  c.id === clipId
                    ? { ...c, color: { ...c.color, lutId: payload.lutId } }
                    : c
                ),
              }),
              'Drop Color LUT'
            );
            showNotice(`Applied Color LUT to "${targetClip.label}"`);
          }
        }}
        onDropTransitionBetweenClips={handleApplyTransitionBetweenClips}
        onSelectTransitionCut={(toClipId, seekTimeMs) => {
          setSelectedClipIds([toClipId]);
          handleSeek(seekTimeMs);
        }}
        onSplitClipDirect={(clipId, splitMs) => {
          commitProject((p) => ({
            ...p,
            clips: splitClipAtTime(p.clips, clipId, splitMs),
          }));
        }}
        onPreviewRetimeKeyframe={(clipId, origTimeMs, nextTimeMs) => {
          if (!kfDragOrigClipsRef.current) {
            kfDragOrigClipsRef.current = project.clips;
          }
          const origClipsSnapshot = kfDragOrigClipsRef.current;
          setHistory((h) => {
            const origClip = origClipsSnapshot.find((c) => c.id === clipId);
            if (!origClip) return h;
            const clampedNext = Math.max(
              0,
              Math.min(origClip.durationMs, Math.round(nextTimeMs))
            );
            const nextKeyframes = { ...origClip.keyframes };
            for (const key of Object.keys(nextKeyframes) as Array<keyof typeof nextKeyframes>) {
              const list = nextKeyframes[key];
              if (!list || list.length === 0) continue;
              nextKeyframes[key] = list
                .map((kf) =>
                  Math.abs(kf.timeMs - origTimeMs) <= 12
                    ? { ...kf, timeMs: clampedNext }
                    : kf
                )
                .sort((a, b) => a.timeMs - b.timeMs);
            }
            return {
              ...h,
              present: {
                ...h.present,
                clips: h.present.clips.map((c) =>
                  c.id === clipId ? { ...c, keyframes: nextKeyframes } : c
                ),
              },
            };
          });
        }}
        onPreviewBatchRetimeKeyframes={(clipId, selectedIds, deltaMs) => {
          if (!kfDragOrigClipsRef.current) {
            kfDragOrigClipsRef.current = project.clips;
          }
          const origClipsSnapshot = kfDragOrigClipsRef.current;
          const idSet = new Set(selectedIds);
          setHistory((h) => {
            const origClip = origClipsSnapshot.find((c) => c.id === clipId);
            if (!origClip) return h;
            const nextClip = retimeClipKeyframesBatch(origClip, idSet, deltaMs);
            return {
              ...h,
              present: {
                ...h.present,
                clips: h.present.clips.map((c) => (c.id === clipId ? nextClip : c)),
              },
            };
          });
        }}
        onDeleteKeyframesBatch={(clipId, selectedIds) => {
          const idSet = new Set(selectedIds);
          if (idSet.size === 0) return;
          commitProject((p) => ({
            ...p,
            clips: p.clips.map((c) =>
              c.id === clipId ? deleteClipKeyframesBatch(c, idSet) : c
            ),
          }));
        }}
        onCommitKeyframeDrag={() => {
          const origClips = kfDragOrigClipsRef.current;
          kfDragOrigClipsRef.current = null;
          if (!origClips) return;
          setHistory((h) => {
            if (origClips === h.present.clips) return h;
            const prevProj = { ...h.present, clips: origClips };
            const cmd = createPatchCommand('Retime Keyframes', prevProj, h.present);
            return {
              past: [...h.past, cmd],
              present: h.present,
              future: [],
            };
          });
        }}
        onPreviewClipFade={(clipId, edge, fadeMs) => {
          if (!fadeDragOrigClipsRef.current) {
            fadeDragOrigClipsRef.current = project.clips;
          }
          setHistory((h) => ({
            ...h,
            present: {
              ...h.present,
              clips: h.present.clips.map((c) => {
                if (c.id !== clipId) return c;
                const otherFade = edge === 'in' ? c.audio.fadeOutMs : c.audio.fadeInMs;
                const maxAllowed = Math.max(0, c.durationMs - otherFade);
                const clamped = Math.max(0, Math.min(maxAllowed, Math.round(fadeMs)));
                return {
                  ...c,
                  audio: {
                    ...c.audio,
                    fadeInMs: edge === 'in' ? clamped : c.audio.fadeInMs,
                    fadeOutMs: edge === 'out' ? clamped : c.audio.fadeOutMs,
                  },
                };
              }),
            },
          }));
        }}
        onCommitClipFade={() => {
          const origClips = fadeDragOrigClipsRef.current;
          fadeDragOrigClipsRef.current = null;
          if (!origClips) return;
          setHistory((h) => {
            if (origClips === h.present.clips) return h;
            const prevProj = { ...h.present, clips: origClips };
            const cmd = createPatchCommand('Adjust Audio Fade', prevProj, h.present);
            return {
              past: [...h.past, cmd],
              present: h.present,
              future: [],
            };
          });
        }}
        onPreviewClipVolume={(clipId, nextClip) => {
          if (!volDragOrigClipsRef.current) {
            volDragOrigClipsRef.current = project.clips;
          }
          setHistory((h) => ({
            ...h,
            present: {
              ...h.present,
              clips: h.present.clips.map((c) => (c.id === clipId ? nextClip : c)),
            },
          }));
        }}
        onCommitClipVolume={(_clipId, label) => {
          const origClips = volDragOrigClipsRef.current;
          volDragOrigClipsRef.current = null;
          if (!origClips) return;
          setHistory((h) => {
            if (origClips === h.present.clips) return h;
            const prevProj = { ...h.present, clips: origClips };
            const cmd = createPatchCommand(
              label || 'Edit Volume Automation',
              prevProj,
              h.present
            );
            return {
              past: [...h.past, cmd],
              present: h.present,
              future: [],
            };
          });
        }}
        onMutateClipVolume={(clipId, nextClip, label) => {
          commitProject(
            (p) => ({
              ...p,
              clips: p.clips.map((c) => (c.id === clipId ? nextClip : c)),
            }),
            label
          );
        }}
        onSetWorkArea={(inMs, outMs) => {
          setHistory((h) => ({
            ...h,
            present: {
              ...h.present,
              settings: {
                ...h.present.settings,
                workAreaInMs: inMs,
                workAreaOutMs: outMs,
              },
            },
          }));
        }}
        onSetWorkAreaAtPlayhead={(edge) => {
          const nextWa = setWorkAreaPoint(
            project.settings.workAreaInMs,
            project.settings.workAreaOutMs,
            edge,
            playheadMs,
            Math.max(1000, durationMs)
          );
          commitProject(
            (p) => ({
              ...p,
              settings: {
                ...p.settings,
                workAreaInMs: nextWa.inMs,
                workAreaOutMs: nextWa.outMs,
              },
            }),
            edge === 'in' ? 'Set Work Area In' : 'Set Work Area Out'
          );
          showNotice(
            `Work Area ${edge === 'in' ? 'In' : 'Out'} set at ${((edge === 'in' ? nextWa.inMs : nextWa.outMs) / 1000).toFixed(2)}s`
          );
        }}
        onClearWorkArea={() => {
          commitProject(
            (p) => ({
              ...p,
              settings: {
                ...p.settings,
                workAreaInMs: null,
                workAreaOutMs: null,
              },
            }),
            'Clear Work Area'
          );
          showNotice('Cleared Work Area');
        }}
        hasCopiedAttributes={copiedAttrs !== null}
        copiedAttributes={copiedAttrs}
        onDuplicateClip={(clipId) => {
          const src = project.clips.find((c) => c.id === clipId);
          if (!src) return;
          const dup = duplicateClipAtTime(src, src.startMs + src.durationMs);
          commitProject(
            (p) => ({ ...p, clips: [...p.clips, dup] }),
            'Duplicate Clip'
          );
          setSelectedClipIds([dup.id]);
          showNotice(`Duplicated "${src.label}"`);
        }}
        onDuplicateSelectedClips={(targetIds) => {
          const targets = project.clips.filter((c) => targetIds.includes(c.id));
          if (targets.length === 0) return;
          const maxEnd = Math.max(...targets.map((c) => c.startMs + c.durationMs));
          const { nextClips, clonedIds } = duplicateClipsBatch(project.clips, targetIds, maxEnd);
          commitProject(
            (p) => ({ ...p, clips: nextClips }),
            `Duplicate ${targets.length} Clips`
          );
          setSelectedClipIds(clonedIds);
          showNotice(`Duplicated ${targets.length} clips`);
        }}
        onSetClipSpeedRate={(clipId, rate, targetIds) => {
          const ids = targetIds && targetIds.length > 0 ? targetIds : [clipId];
          handleBatchSetSpeedRate(ids, rate);
        }}
        onToggleReverseBatch={(targetIds) => {
          commitProject(
            (p) => ({
              ...p,
              clips: batchUpdateClips(
                p.clips,
                targetIds,
                (c) => ({ ...c, reversed: !c.reversed }),
                p.tracks
              ),
            }),
            `Reverse ${targetIds.length} Clips`
          );
          showNotice(`Toggled reverse on ${targetIds.length} clips`);
        }}
        onEditClipSpeedRamp={(clipId) => {
          setSelectedClipIds([clipId]);
          setShowInspector(true);
          setRequestedInspectorTab((prev) => ({
            tab: 'basic',
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
        onEditClipText={(clipId) => {
          setSelectedClipIds([clipId]);
          setShowInspector(true);
          setRequestedInspectorTab((prev) => ({
            tab: 'basic',
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
        onToggleClipKaraoke={(clipId) => {
          const target = project.clips.find((c) => c.id === clipId);
          if (!target?.text) return;
          const nextMode =
            target.text.karaokeMode && target.text.karaokeMode !== 'none'
              ? ('none' as const)
              : ('pill' as const);
          commitProject(
            (p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.id === clipId && c.text
                  ? {
                      ...c,
                      text: {
                        ...c.text,
                        karaokeMode: nextMode,
                        highlightColor: c.text.highlightColor ?? '#f59e0b',
                        highlightTextColor: c.text.highlightTextColor ?? '#09090b',
                        animationIn:
                          nextMode === 'pill' && c.text.animationIn === 'none'
                            ? 'word-pop'
                            : c.text.animationIn,
                      },
                    }
                  : c
              ),
            }),
            nextMode === 'pill' ? 'Enable Karaoke Highlight' : 'Disable Karaoke Highlight'
          );
          showNotice(
            nextMode === 'pill'
              ? `Enabled Karaoke Pill on "${target.label}"`
              : `Disabled Karaoke Highlight on "${target.label}"`
          );
        }}
        onCopyClipAttributes={(clipId) => {
          const src = project.clips.find((c) => c.id === clipId);
          if (!src) return;
          setCopiedAttrs(captureClipAttributes(src));
          showNotice(`Copied attributes from "${src.label}"`);
        }}
        onPasteClipAttributes={handlePasteClipAttributes}
        onResetClipFades={(clipId, targetIds) => {
          const ids = targetIds && targetIds.length > 0 ? targetIds : [clipId];
          commitProject(
            (p) => ({
              ...p,
              clips: batchUpdateClips(
                p.clips,
                ids,
                (c) => ({ ...c, audio: { ...c.audio, fadeInMs: 0, fadeOutMs: 0 } }),
                p.tracks
              ),
            }),
            ids.length > 1 ? `Reset Audio Fades (${ids.length} Clips)` : 'Reset Audio Fades'
          );
          showNotice(
            ids.length > 1
              ? `Cleared audio fades on ${ids.length} clips`
              : 'Cleared clip fade-in and fade-out'
          );
        }}
        smartCutPreviewRegions={showSmartCutTimelinePreview ? smartCutPlan.regions : []}
        showSmartCutPreview={showSmartCutTimelinePreview}
        onOpenSmartCutForClip={handleOpenSmartCutForClip}
      />

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        defaultWidth={project.settings.width}
        defaultHeight={project.settings.height}
        defaultFps={project.settings.fps}
        projectDurationMs={durationMs}
        workArea={workArea}
        jobs={exportJobs}
        onStartExport={handleStartExport}
        onCancelJob={(jobId) => {
          exportAbortMapRef.current.get(jobId)?.abort();
          setExportJobs((prev) =>
            prev.map((j) =>
              j.id === jobId && j.status === 'queued'
                ? { ...j, status: 'cancelled', errorMessage: 'Cancelled before start' }
                : j
            )
          );
        }}
      />

      <ProjectModal
        isOpen={isProjectsOpen}
        onClose={() => setIsProjectsOpen(false)}
        currentProjectId={project.projectId}
        savedProjects={savedProjects}
        onNewProject={() => {
          resetProxyQueue();
          const blank = createBlankProject();
          setHistory(createCommandHistory(blank));
          setPlayheadMs(0);
          setIsPlaying(false);
          setSelectedClipIds([]);
          showNotice('Created new blank sequence');
        }}
        onSaveToIndexedDb={async () => {
          await saveProjectToIndexedDb(project, true).catch(() => {});
          setSavedProjects(await listProjectsFromIndexedDb());
          showNotice(`Saved "${project.name}" to IndexedDB`);
        }}
        onExportJson={async () => {
          const savedViaFs = await saveProjectWithFsAccess(project);
          if (!savedViaFs) {
            downloadTextFile(
              JSON.stringify(project, null, 2),
              `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.cutbench.json`,
              'application/json'
            );
          }
        }}
        onLoadFromIndexedDb={async (projectId) => {
          const loaded = await loadProjectFromIndexedDb(projectId);
          if (loaded) {
            resetProxyQueue();
            setHistory(createCommandHistory(loaded));
            setPlayheadMs(0);
            setIsPlaying(false);
            setSelectedClipIds(loaded.clips[0] ? [loaded.clips[0].id] : []);
            showNotice(`Opened "${loaded.name}" from IndexedDB`);
          }
        }}
        onDeleteFromIndexedDb={async (projectId) => {
          await deleteProjectFromIndexedDb(projectId);
          setSavedProjects(await listProjectsFromIndexedDb());
        }}
        onLoadJsonFile={async (file) => {
          try {
            const sanitized = validateAndSanitizeProject(JSON.parse(await file.text()));
            resetProxyQueue();
            setHistory(createCommandHistory(sanitized));
            setPlayheadMs(0);
            showNotice(`Loaded project "${sanitized.name}"`);
          } catch {
            showNotice('Could not parse project JSON file.');
          }
        }}
      />

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
        preset={shortcutPreset}
        shortcuts={shortcuts}
        onSelectPreset={(p) => {
          setShortcutPreset(p);
          setShortcuts(SHORTCUT_PRESETS[p]);
        }}
        onRebindKey={(action: ShortcutAction, combo: string) =>
          setShortcuts((prev) => ({ ...prev, [action]: combo }))
        }
        theme={theme}
        onChangeTheme={setTheme}
      />
    </div>
  );
}
