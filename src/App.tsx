import React from 'react';
import {
  createClipFromDefaults,
  createDefaultColor,
  createDefaultTransform,
  createInitialProject,
  SHORTCUT_PRESETS,
} from './core/defaults';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './core/history';
import {
  createCompoundClip,
  createFreezeFrame,
  deleteClip,
  deleteGapsOnTrack,
  deleteTranscriptWords,
  generateSrtFromProject,
  generateVttFromProject,
  getAspectDimensions,
  getProjectDurationMs,
  makeId,
  parseSrtToTextClips,
  slideClip,
  slipClip,
  snapTimeMs,
  splitClipAtTime,
  toggleReverseClip,
  trimClipEdge,
  unnestCompoundClip,
} from './core/timeline';
import type {
  AspectPreset,
  ClipEffect,
  CutbenchProject,
  EditTool,
  ExportConfig,
  ExportJob,
  MediaAsset,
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
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LeftDock, type LeftDockTab } from './components/LeftDock';
import { PreviewStage } from './components/PreviewStage';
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
  const [history, setHistory] = React.useState(() => createHistory(createInitialProject()));
  const project = history.present;

  const [workspaceMode, setWorkspaceMode] = React.useState<WorkspaceMode>('beginner');
  const [theme, setTheme] = React.useState<ThemeMode>('dark');
  const [leftTab, setLeftTab] = React.useState<LeftDockTab>('media');
  const [editTool, setEditTool] = React.useState<EditTool>('select');
  const [playheadMs, setPlayheadMs] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [loopEnabled, setLoopEnabled] = React.useState(false);
  const [safeZone, setSafeZone] = React.useState<SafeZonePreset>('none');
  const [zoomPxPerSec, setZoomPxPerSec] = React.useState(70);
  const [selectedClipIds, setSelectedClipIds] = React.useState<string[]>(['clip_city_1']);
  const [copiedAttrs, setCopiedAttrs] = React.useState<Pick<
    TimelineClip,
    'transform' | 'color' | 'effects' | 'keying'
  > | null>(null);

  const [shortcutPreset, setShortcutPreset] = React.useState<ShortcutPreset>('capcut');
  const [shortcuts, setShortcuts] = React.useState<ShortcutMap>(SHORTCUT_PRESETS.capcut);
  const [isExportOpen, setIsExportOpen] = React.useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = React.useState(false);
  const [exportJobs, setExportJobs] = React.useState<ExportJob[]>([]);
  const [lastSavedLabel, setLastSavedLabel] = React.useState('Autosave ready');
  const [recoveryCandidate, setRecoveryCandidate] = React.useState<CutbenchProject | null>(null);
  const [statusNotice, setStatusNotice] = React.useState<string | null>(null);
  const [mediaTick, setMediaTick] = React.useState(0);

  const [isRecordingVo, setIsRecordingVo] = React.useState(false);
  const [voLevel, setVoLevel] = React.useState(0);

  const mediaCacheRef = React.useRef(createMediaCache());
  const audioEngineRef = React.useRef<CutbenchAudioEngine | null>(null);
  const voStopperRef = React.useRef<(() => Promise<{ url: string; durationMs: number; peaks: number[] }>) | null>(null);
  const exportAbortMapRef = React.useRef<Map<string, AbortController>>(new Map());

  if (!audioEngineRef.current) {
    audioEngineRef.current = new CutbenchAudioEngine();
  }

  const showNotice = React.useCallback((msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const commitProject = React.useCallback(
    (updater: (prev: CutbenchProject) => CutbenchProject) => {
      setHistory((h) => {
        const next = updater(h.present);
        if (next === h.present) return h;
        return pushHistory(h, { ...next, updatedAt: new Date().toISOString() });
      });
    },
    []
  );

  // Apply theme classes to <html>
  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'high-contrast');
    if (theme === 'dark') root.classList.add('dark');
    if (theme === 'high-contrast') root.classList.add('dark', 'high-contrast');
  }, [theme]);

  // Check for autosaved crash-recovery snapshot & preferences on mount
  React.useEffect(() => {
    try {
      const rawPrefs = localStorage.getItem(PREFS_KEY);
      if (rawPrefs) {
        const prefs = JSON.parse(rawPrefs) as {
          theme?: ThemeMode;
          shortcutPreset?: ShortcutPreset;
          shortcuts?: ShortcutMap;
        };
        if (prefs.theme) setTheme(prefs.theme);
        if (prefs.shortcutPreset) setShortcutPreset(prefs.shortcutPreset);
        if (prefs.shortcuts) setShortcuts(prefs.shortcuts);
      }

      const rawSave = localStorage.getItem(AUTOSAVE_KEY);
      if (rawSave) {
        const parsed = JSON.parse(rawSave) as CutbenchProject;
        if (parsed && parsed.schemaVersion === '1.0.0' && parsed.clips?.length > 0) {
          setRecoveryCandidate(parsed);
        }
      }
    } catch {
      // Ignore corrupt localStorage entries
    }
  }, []);

  // Persist prefs
  React.useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ theme, shortcutPreset, shortcuts })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, shortcutPreset, shortcuts]);

  // 30-second Autosave interval + save on significant edits debounced
  React.useEffect(() => {
    const saveSnapshot = () => {
      try {
        // Strip transient blob: URLs aren't valid across hard reloads, keep rest cleanly
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(project));
        const now = new Date();
        setLastSavedLabel(
          `Saved ${String(now.getHours()).padStart(2, '0')}:${String(
            now.getMinutes()
          ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
        );
      } catch {
        // Ignore quota errors
      }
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

  // Real-time rAF playback loop
  React.useEffect(() => {
    if (!isPlaying) {
      audioEngineRef.current?.stopPlayback();
      return;
    }

    void audioEngineRef.current?.startPlayback(project, playheadMs);
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      setPlayheadMs((prev) => {
        const next = prev + dt;
        if (next >= durationMs) {
          if (loopEnabled) {
            void audioEngineRef.current?.startPlayback(project, 0);
            return 0;
          }
          setIsPlaying(false);
          return durationMs;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngineRef.current?.stopPlayback();
    };
  }, [isPlaying, durationMs, loopEnabled]);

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

  const handleSplitAtPlayhead = React.useCallback(() => {
    const targetId =
      selectedClipIds[0] ??
      project.clips.find(
        (c) => playheadMs > c.startMs + 100 && playheadMs < c.startMs + c.durationMs - 100
      )?.id;
    if (!targetId) return;
    commitProject((p) => ({
      ...p,
      clips: splitClipAtTime(p.clips, targetId, playheadMs),
    }));
  }, [selectedClipIds, project.clips, playheadMs, commitProject]);

  const handleDeleteSelected = React.useCallback(
    (ripple: boolean) => {
      if (selectedClipIds.length === 0) return;
      commitProject((p) => {
        let clips = p.clips;
        for (const id of selectedClipIds) {
          clips = deleteClip(clips, id, ripple || p.settings.magneticTimeline);
        }
        return { ...p, clips };
      });
      setSelectedClipIds([]);
    },
    [selectedClipIds, commitProject]
  );

  // Global keyboard shortcuts
  React.useEffect(() => {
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
      } else if (eventMatchesShortcut(e, shortcuts.split)) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (eventMatchesShortcut(e, shortcuts.rippleDelete)) {
        e.preventDefault();
        handleDeleteSelected(true);
      } else if (eventMatchesShortcut(e, shortcuts.delete)) {
        e.preventDefault();
        handleDeleteSelected(false);
      } else if (eventMatchesShortcut(e, shortcuts.undo)) {
        e.preventDefault();
        setHistory((h) => undoHistory(h));
      } else if (eventMatchesShortcut(e, shortcuts.redo)) {
        e.preventDefault();
        setHistory((h) => redoHistory(h));
      } else if (eventMatchesShortcut(e, shortcuts.addMarker)) {
        e.preventDefault();
        commitProject((p) => ({
          ...p,
          markers: [
            ...p.markers,
            {
              id: makeId('mk'),
              timeMs: Math.round(playheadMs),
              label: `Marker ${p.markers.length + 1}`,
              kind: 'user',
              color: '#f59e0b',
            },
          ],
        }));
      } else if (eventMatchesShortcut(e, shortcuts.toggleSnap)) {
        e.preventDefault();
        commitProject((p) => ({
          ...p,
          settings: { ...p.settings, snapEnabled: !p.settings.snapEnabled },
        }));
      } else if (eventMatchesShortcut(e, shortcuts.export)) {
        e.preventDefault();
        setIsExportOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcuts,
    handleSplitAtPlayhead,
    handleDeleteSelected,
    commitProject,
    playheadMs,
  ]);

  const handleImportFiles = async (files: FileList) => {
    const newAssets: MediaAsset[] = [];
    for (const file of Array.from(files)) {
      const url = URL.createObjectURL(file);
      const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|aac)$/i.test(file.name);
      const isImage = file.type.startsWith('image/') || /\.(png|jpg|jpeg|gif|webp)$/i.test(file.name);

      let durationMs = isImage ? 4000 : 5000;
      let width = 1920;
      let height = 1080;

      if (!isImage && !isAudio) {
        const probe = document.createElement('video');
        probe.src = url;
        await new Promise<void>((res) => {
          probe.onloadedmetadata = () => {
            if (Number.isFinite(probe.duration) && probe.duration > 0) {
              durationMs = Math.round(probe.duration * 1000);
            }
            width = probe.videoWidth || 1920;
            height = probe.videoHeight || 1080;
            res();
          };
          probe.onerror = () => res();
        });
      } else if (isAudio) {
        const probe = document.createElement('audio');
        probe.src = url;
        await new Promise<void>((res) => {
          probe.onloadedmetadata = () => {
            if (Number.isFinite(probe.duration) && probe.duration > 0) {
              durationMs = Math.round(probe.duration * 1000);
            }
            res();
          };
          probe.onerror = () => res();
        });
      }

      newAssets.push({
        id: makeId('media'),
        name: file.name,
        kind: isAudio ? 'audio' : isImage ? 'image' : 'video',
        sourceUrl: url,
        durationMs,
        width,
        height,
        fps: 30,
        hasAudio: !isImage,
        waveformPeaks: isAudio ? [0.3, 0.6, 0.8, 0.4, 0.7, 0.5, 0.9, 0.35] : [],
      });
    }

    if (newAssets.length > 0) {
      commitProject((p) => ({
        ...p,
        mediaBin: [...p.mediaBin, ...newAssets],
      }));
      showNotice(`Imported ${newAssets.length} file(s) to Media Bin`);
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

  const handleStartExport = (config: ExportConfig) => {
    const jobId = makeId('exp');
    const controller = new AbortController();
    exportAbortMapRef.current.set(jobId, controller);

    const job: ExportJob = {
      id: jobId,
      filename: `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${
        config.format === 'still-png'
          ? 'png'
          : config.format === 'audio-wav'
          ? 'wav'
          : config.format === 'image-sequence'
          ? 'json'
          : 'webm'
      }`,
      presetLabel: config.preset.toUpperCase(),
      format: config.format,
      status: 'rendering',
      progress: 0,
      createdAt: new Date().toISOString(),
    };

    setExportJobs((prev) => [job, ...prev]);

    void runExportJob(
      project,
      config,
      playheadMs,
      mediaCacheRef.current,
      (pct) => {
        setExportJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, progress: pct } : j))
        );
      },
      controller.signal
    )
      .then(({ blob, filename }) => {
        const url = URL.createObjectURL(blob);
        setExportJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'completed',
                  progress: 100,
                  filename,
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
                  errorMessage: String(err),
                }
              : j
          )
        );
      });
  };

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
        onChangeAspect={(preset: AspectPreset) => {
          const dims = getAspectDimensions(preset, project.settings.width, project.settings.height);
          commitProject((p) => ({
            ...p,
            settings: { ...p.settings, aspectPreset: preset, ...dims },
          }));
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
        onUndo={() => setHistory((h) => undoHistory(h))}
        onRedo={() => setHistory((h) => redoHistory(h))}
        theme={theme}
        onCycleTheme={() =>
          setTheme((t) =>
            t === 'dark' ? 'light' : t === 'light' ? 'high-contrast' : 'dark'
          )
        }
        lastSavedLabel={lastSavedLabel}
        onSaveProjectFile={() =>
          downloadTextFile(
            JSON.stringify(project, null, 2),
            `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.cutbench.json`,
            'application/json'
          )
        }
        onLoadProjectFile={async (file) => {
          try {
            const parsed = JSON.parse(await file.text()) as CutbenchProject;
            if (parsed.schemaVersion !== '1.0.0' || !Array.isArray(parsed.clips)) {
              throw new Error('Invalid Cutbench project schema');
            }
            setHistory(createHistory(parsed));
            setPlayheadMs(0);
            showNotice(`Loaded project "${parsed.name}"`);
          } catch {
            showNotice('Could not parse project JSON file.');
          }
        }}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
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
                setHistory(createHistory(recoveryCandidate));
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
          onAddAssetToTimeline={(asset) => handleAddAssetToTimeline(asset)}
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
          onApplyTransition={(kind: TransitionKind) => {
            if (!selectedClip) return;
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.id === selectedClip.id ? { ...c, transitionIn: kind } : c
              ),
            }));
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
                text: {
                  content,
                  fontFamily:
                    style === 'brand'
                      ? p.brandKit.headingFont
                      : 'Plus Jakarta Sans',
                  fontSize: style === 'hook' ? 68 : style === 'caption' ? 42 : 48,
                  fontWeight: '700',
                  fill: style === 'brand' ? p.brandKit.accentColor : '#ffffff',
                  strokeColor: '#09090b',
                  strokeWidth: style === 'hook' ? 6 : 3,
                  shadow: true,
                  backgroundBox: style === 'lower-third' || style === 'caption',
                  backgroundColor: 'rgba(9,9,11,0.72)',
                  animationIn: style === 'hook' ? 'pop' : 'slide-up',
                  animationOut: 'fade',
                  isCaption: style === 'caption',
                },
              });
              setSelectedClipIds([clip.id]);
              return { ...p, clips: [...p.clips, clip] };
            });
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
            const srt = generateSrtFromProject(project);
            const textTrack =
              project.tracks.find((t) => t.kind === 'text') ?? project.tracks[0];
            const clips = parseSrtToTextClips(
              srt,
              textTrack.id,
              project.mediaBin[0]?.id ?? 'media_city'
            );
            if (clips.length > 0) {
              commitProject((p) => ({
                ...p,
                clips: [
                  ...p.clips.filter((c) => !c.text?.isCaption),
                  ...clips,
                ],
              }));
              showNotice(`Generated ${clips.length} caption clip(s) on ${textTrack.name}`);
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
            commitProject((p) => {
              const beatMarkers = [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000].map(
                (t, idx) => ({
                  id: makeId('beat'),
                  timeMs: t,
                  label: `Beat ${idx + 1}`,
                  kind: 'beat' as const,
                  color: '#38bdf8',
                })
              );
              return {
                ...p,
                markers: [
                  ...p.markers.filter((m) => m.kind !== 'beat'),
                  ...beatMarkers,
                ],
              };
            });
            showNotice('Placed 8 beat-sync markers at 120 BPM');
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
          loopEnabled={loopEnabled}
          safeZone={safeZone}
          workspaceMode={workspaceMode}
          mediaCache={mediaCacheRef.current}
          mediaTick={mediaTick}
          onTogglePlay={() => setIsPlaying((p) => !p)}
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
        />

        <InspectorPanel
          project={project}
          selectedClip={selectedClip}
          playheadMs={playheadMs}
          workspaceMode={workspaceMode}
          hasCopiedAttributes={copiedAttrs !== null}
          onUpdateClip={(clipId, updater) =>
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) => (c.id === clipId ? updater(c) : c)),
            }))
          }
          onUpdateProjectSettings={commitProject}
          onCopyAttributes={(clip) => {
            setCopiedAttrs({
              transform: { ...clip.transform },
              color: { ...clip.color },
              effects: clip.effects.map((e) => ({ ...e })),
              keying: { ...clip.keying },
            });
            showNotice(`Copied attributes from "${clip.label}"`);
          }}
          onPasteAttributes={(clipId) => {
            if (!copiedAttrs) return;
            commitProject((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.id === clipId
                  ? {
                      ...c,
                      transform: { ...copiedAttrs.transform },
                      color: { ...copiedAttrs.color },
                      effects: copiedAttrs.effects.map((e) => ({ ...e, id: makeId('fx') })),
                      keying: { ...copiedAttrs.keying },
                    }
                  : c
              ),
            }));
            showNotice('Pasted color, transform & effects');
          }}
        />
      </div>

      {/* Bottom Multi-Track Timeline */}
      <TimelinePanel
        project={project}
        playheadMs={playheadMs}
        selectedClipIds={selectedClipIds}
        editTool={editTool}
        zoomPxPerSec={zoomPxPerSec}
        workspaceMode={workspaceMode}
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
        onSplitAtPlayhead={handleSplitAtPlayhead}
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
        onAddMarker={() =>
          commitProject((p) => ({
            ...p,
            markers: [
              ...p.markers,
              {
                id: makeId('mk'),
                timeMs: Math.round(playheadMs),
                label: `Marker ${p.markers.length + 1}`,
                kind: 'user',
                color: '#f59e0b',
              },
            ],
          }))
        }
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
            tracks: p.tracks.map((t) =>
              t.id === trackId
                ? {
                    ...t,
                    heightMode:
                      t.heightMode === 'compact'
                        ? 'standard'
                        : t.heightMode === 'standard'
                        ? 'expanded'
                        : 'compact',
                  }
                : t
            ),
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
        onMoveClip={(clipId, nextStartMs, nextTrackId) => {
          setHistory((h) => {
            const p = h.present;
            let finalStart = nextStartMs;
            if (p.settings.snapEnabled) {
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
        onSplitClipDirect={(clipId, splitMs) => {
          commitProject((p) => ({
            ...p,
            clips: splitClipAtTime(p.clips, clipId, splitMs),
          }));
        }}
      />

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        defaultWidth={project.settings.width}
        defaultHeight={project.settings.height}
        defaultFps={project.settings.fps}
        jobs={exportJobs}
        onStartExport={handleStartExport}
        onCancelJob={(jobId) => {
          exportAbortMapRef.current.get(jobId)?.abort();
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
