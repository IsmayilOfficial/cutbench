import React from 'react';
import { Maximize2, RotateCcw, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import type {
  CutbenchAudioEngine,
  MixerMeterSnapshot,
  StereoMeterReading,
} from '../engine/audioEngine';
import { clampEqDb, hasActiveTrackEq } from '../core/audioMix';
import type { CutbenchProject, Track } from '../core/types';

interface AudioMixerPanelProps {
  project: CutbenchProject;
  playheadMs: number;
  isPlaying: boolean;
  audioEngine: CutbenchAudioEngine | null;
  variant?: 'console' | 'compact';
  masterVolumeDb?: number;
  masterMuted?: boolean;
  heightPx?: number;
  onResizeHeight?: (heightPx: number) => void;
  onChangeMasterVolume?: (db: number) => void;
  onToggleMasterMute?: () => void;
  onUpdateTrack: (trackId: string, updater: (track: Track) => Track) => void;
  onResetAllTracks: () => void;
  onToggleAutoDucking?: () => void;
  onOpenConsole?: () => void;
  onClose?: () => void;
  isOpen?: boolean;
}

interface MeterDisplayState {
  l: number;
  r: number;
  holdL: number;
  holdR: number;
  peakDb: number;
  clipped: boolean;
}

function linearToMeterPct(lin: number): number {
  if (lin <= 0.001) return 0;
  const db = 20 * Math.log10(lin);
  // Map -54 dBFS -> 0%, 0 dBFS -> 94%, +3 dBFS -> 100%
  return Math.max(0, Math.min(100, ((db + 54) / 57) * 100));
}

function formatDb(db: number): string {
  if (db <= -47.5) return '-∞';
  const rounded = Math.round(db * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}`;
}

function formatPan(pan: number): string {
  const pct = Math.round(pan * 100);
  if (Math.abs(pct) < 2) return 'C';
  return pct < 0 ? `L${Math.abs(pct)}` : `R${pct}`;
}

function formatEqDb(db: number | undefined): string {
  const v = clampEqDb(db);
  if (Math.abs(v) < 0.1) return '0';
  return `${v > 0 ? '+' : ''}${Number.isInteger(v) ? v : v.toFixed(1)}`;
}

/**
 * Dual-channel vertical stereo peak level meter rendered via DOM transforms/heights
 * with smooth ballistic decay, peak-hold line, and clickable clip latch.
 */
const VerticalStereoMeter: React.FC<{
  state: MeterDisplayState;
  onClearClip: () => void;
  testId?: string;
}> = ({ state, onClearClip, testId }) => {
  const lPct = linearToMeterPct(state.l);
  const rPct = linearToMeterPct(state.r);
  const holdLPct = linearToMeterPct(state.holdL);
  const holdRPct = linearToMeterPct(state.holdR);

  const renderChannel = (pct: number, holdPct: number, key: string) => (
    <div
      key={key}
      className="relative w-2 h-full rounded-[2px] bg-zinc-200 dark:bg-zinc-900 overflow-hidden border border-zinc-300/70 dark:border-zinc-800"
    >
      <div
        className="absolute bottom-0 left-0 right-0 rounded-[1px]"
        style={{
          height: `${pct.toFixed(1)}%`,
          background:
            'linear-gradient(to top, #10b981 0%, #22c55e 56%, #f59e0b 78%, #ef4444 93%)',
        }}
      />
      {holdPct > 1 && (
        <div
          className="absolute left-0 right-0 h-[2px]"
          style={{
            bottom: `calc(${holdPct.toFixed(1)}% - 1px)`,
            backgroundColor: holdPct >= 93 ? '#ef4444' : holdPct >= 78 ? '#f59e0b' : '#e4e4e7',
          }}
        />
      )}
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-1 h-full" data-testid={testId}>
      <button
        type="button"
        onClick={onClearClip}
        title={state.clipped ? 'Peak clip detected — click to reset' : 'Peak headroom OK'}
        className={`w-5 h-2 rounded-[2px] transition-colors ${
          state.clipped
            ? 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]'
            : 'bg-zinc-300 dark:bg-zinc-800'
        }`}
      />
      <div className="flex items-stretch gap-0.5 flex-1 min-h-[76px]">
        {renderChannel(lPct, holdLPct, 'L')}
        {renderChannel(rPct, holdRPct, 'R')}
      </div>
    </div>
  );
};

/**
 * Compact horizontal stereo peak level meter for the Inspector Audio tab.
 */
const HorizontalStereoMeter: React.FC<{
  state: MeterDisplayState;
  onClearClip: () => void;
}> = ({ state, onClearClip }) => {
  const lPct = linearToMeterPct(state.l);
  const rPct = linearToMeterPct(state.r);
  const holdLPct = linearToMeterPct(state.holdL);
  const holdRPct = linearToMeterPct(state.holdR);

  const renderBar = (pct: number, holdPct: number, key: string) => (
    <div
      key={key}
      className="relative h-1.5 flex-1 rounded-[2px] bg-zinc-200 dark:bg-zinc-900 overflow-hidden"
    >
      <div
        className="absolute top-0 bottom-0 left-0 rounded-[1px]"
        style={{
          width: `${pct.toFixed(1)}%`,
          background:
            'linear-gradient(to right, #10b981 0%, #22c55e 56%, #f59e0b 78%, #ef4444 93%)',
        }}
      />
      {holdPct > 1 && (
        <div
          className="absolute top-0 bottom-0 w-[2px]"
          style={{
            left: `calc(${holdPct.toFixed(1)}% - 1px)`,
            backgroundColor: holdPct >= 93 ? '#ef4444' : holdPct >= 78 ? '#f59e0b' : '#f4f4f5',
          }}
        />
      )}
    </div>
  );

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex flex-col gap-0.5 flex-1">
        {renderBar(lPct, holdLPct, 'L')}
        {renderBar(rPct, holdRPct, 'R')}
      </div>
      <button
        type="button"
        onClick={onClearClip}
        title={state.clipped ? 'Clipped — click to clear' : 'Peak level'}
        className={`w-10 text-right text-[9px] font-mono-tabular shrink-0 ${
          state.clipped
            ? 'text-red-500 font-semibold'
            : 'text-zinc-500 dark:text-zinc-400'
        }`}
      >
        {state.peakDb <= -55 ? '-∞' : `${formatDb(state.peakDb)}`}
      </button>
    </div>
  );
};

const EMPTY_METER: MeterDisplayState = {
  l: 0,
  r: 0,
  holdL: 0,
  holdR: 0,
  peakDb: -60,
  clipped: false,
};

const DB_SCALE_TICKS = [12, 6, 0, -6, -12, -24, -48];

export const AudioMixerPanel: React.FC<AudioMixerPanelProps> = ({
  project,
  playheadMs,
  isPlaying,
  audioEngine,
  variant = 'console',
  masterVolumeDb: masterVolumeDbProp,
  masterMuted: masterMutedProp,
  heightPx = 240,
  onResizeHeight,
  onChangeMasterVolume,
  onToggleMasterMute,
  onUpdateTrack,
  onResetAllTracks,
  onToggleAutoDucking,
  onOpenConsole,
  onClose,
  isOpen = true,
}) => {
  const mixerTracks = React.useMemo(
    () =>
      [...project.tracks]
        .filter((t) => t.kind === 'audio' || t.kind === 'video')
        .sort((a, b) => a.order - b.order),
    [project.tracks]
  );

  const hasSolo = mixerTracks.some((t) => t.solo);
  const [localMasterVolumeDb, setLocalMasterVolumeDb] = React.useState(
    () => project.settings.masterVolumeDb ?? audioEngine?.getMasterState().volumeDb ?? 0
  );
  const [localMasterMuted, setLocalMasterMuted] = React.useState(
    () => project.settings.masterMuted ?? audioEngine?.getMasterState().muted ?? false
  );
  const masterVolumeDb = masterVolumeDbProp ?? project.settings.masterVolumeDb ?? localMasterVolumeDb;
  const masterMuted = masterMutedProp ?? project.settings.masterMuted ?? localMasterMuted;
  const resizeDragRef = React.useRef<{ startY: number; startHeight: number } | null>(null);
  const [isResizingHeight, setIsResizingHeight] = React.useState(false);

  React.useEffect(() => {
    if (!onResizeHeight) return;
    const onMouseMove = (e: MouseEvent) => {
      const st = resizeDragRef.current;
      if (!st) return;
      const dy = st.startY - e.clientY;
      const next = Math.max(168, Math.min(420, Math.round(st.startHeight + dy)));
      onResizeHeight(next);
    };
    const onMouseUp = () => {
      if (resizeDragRef.current) {
        resizeDragRef.current = null;
        setIsResizingHeight(false);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [onResizeHeight]);

  const [meters, setMeters] = React.useState<{
    tracks: Record<string, MeterDisplayState>;
    master: MeterDisplayState;
  }>({ tracks: {}, master: EMPTY_METER });

  const meterRef = React.useRef<{
    tracks: Record<string, MeterDisplayState>;
    master: MeterDisplayState;
  }>({ tracks: {}, master: EMPTY_METER });
  const holdTimerRef = React.useRef<Record<string, { l: number; r: number }>>({});
  const playheadRef = React.useRef(playheadMs);
  playheadRef.current = playheadMs;
  const projectRef = React.useRef(project);
  projectRef.current = project;

  const updateBallistic = (
    key: string,
    prev: MeterDisplayState | undefined,
    reading: StereoMeterReading | undefined,
    now: number
  ): MeterDisplayState => {
    const cur = prev ?? EMPTY_METER;
    const rawL = reading?.leftPeak ?? 0;
    const rawR = reading?.rightPeak ?? 0;

    // Fast attack, smooth exponential release
    const nextL = rawL >= cur.l ? rawL : Math.max(0, cur.l * 0.86);
    const nextR = rawR >= cur.r ? rawR : Math.max(0, cur.r * 0.86);

    const timers = holdTimerRef.current[key] ?? { l: now, r: now };
    let holdL = cur.holdL;
    let holdR = cur.holdR;

    if (rawL >= holdL) {
      holdL = rawL;
      timers.l = now;
    } else if (now - timers.l > 900) {
      holdL = Math.max(nextL, holdL * 0.94);
    }

    if (rawR >= holdR) {
      holdR = rawR;
      timers.r = now;
    } else if (now - timers.r > 900) {
      holdR = Math.max(nextR, holdR * 0.94);
    }
    holdTimerRef.current[key] = timers;

    const maxPeak = Math.max(nextL, nextR);
    const peakDb = maxPeak <= 0.0005 ? -60 : Math.max(-60, Math.min(12, 20 * Math.log10(maxPeak)));
    const clipped = cur.clipped || Boolean(reading?.clipped);

    return {
      l: nextL,
      r: nextR,
      holdL,
      holdR,
      peakDb,
      clipped,
    };
  };

  // Sample real Web Audio levels (or waveform-derived scrub levels when paused)
  React.useEffect(() => {
    let rafId = 0;
    let lastPaint = 0;

    const tick = (now: number) => {
      if (now - lastPaint >= 32) {
        lastPaint = now;
        const snapshot: MixerMeterSnapshot | null = audioEngine
          ? audioEngine.getMixerLevels(projectRef.current, playheadRef.current)
          : null;

        const nextTracks: Record<string, MeterDisplayState> = {};
        let anyMoving = false;
        for (const tr of projectRef.current.tracks) {
          if (tr.kind !== 'audio' && tr.kind !== 'video') continue;
          const nextState = updateBallistic(
            tr.id,
            meterRef.current.tracks[tr.id],
            snapshot?.tracks[tr.id],
            now
          );
          nextTracks[tr.id] = nextState;
          if (nextState.l > 0.002 || nextState.r > 0.002 || nextState.holdL > 0.002 || nextState.holdR > 0.002) {
            anyMoving = true;
          }
        }
        const nextMaster = updateBallistic(
          '__master__',
          meterRef.current.master,
          snapshot?.master,
          now
        );
        if (nextMaster.l > 0.002 || nextMaster.r > 0.002 || nextMaster.holdL > 0.002 || nextMaster.holdR > 0.002) {
          anyMoving = true;
        }

        meterRef.current = { tracks: nextTracks, master: nextMaster };
        setMeters({ tracks: nextTracks, master: nextMaster });

        if (!isPlaying && !anyMoving) {
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [audioEngine, isPlaying, playheadMs, project.tracks, project.clips, masterVolumeDb, masterMuted]);

  const clearClipForKey = (key: string) => {
    if (key === '__master__') {
      meterRef.current = {
        ...meterRef.current,
        master: { ...meterRef.current.master, clipped: false, holdL: 0, holdR: 0 },
      };
    } else {
      const cur = meterRef.current.tracks[key] ?? EMPTY_METER;
      meterRef.current = {
        ...meterRef.current,
        tracks: {
          ...meterRef.current.tracks,
          [key]: { ...cur, clipped: false, holdL: 0, holdR: 0 },
        },
      };
    }
    setMeters({ ...meterRef.current });
  };

  const handleMasterVolume = (db: number) => {
    const clamped = Math.max(-48, Math.min(12, db));
    setLocalMasterVolumeDb(clamped);
    audioEngine?.setMasterVolumeDb(clamped);
    onChangeMasterVolume?.(clamped);
  };

  const handleMasterMute = () => {
    const next = !masterMuted;
    setLocalMasterMuted(next);
    audioEngine?.setMasterMuted(next);
    onToggleMasterMute?.();
  };

  const handleResetMix = () => {
    onResetAllTracks();
    setLocalMasterVolumeDb(0);
    setLocalMasterMuted(false);
    audioEngine?.syncMasterMix(0, false);
    if (!onChangeMasterVolume) return;
    onChangeMasterVolume(0);
    if (masterMuted && onToggleMasterMute) {
      onToggleMasterMute();
    }
  };

  if (variant === 'compact') {
    return (
      <div
        className="cb-panel-fade-in pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5"
        data-testid="inspector-audio-mixer"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
            <h4 className="font-semibold text-xs">Track Audio Mixer</h4>
          </div>
          <div className="flex items-center gap-1">
            {onOpenConsole && (
              <button
                type="button"
                onClick={onOpenConsole}
                title="Open full multi-track mixer console"
                className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[10px] font-medium flex items-center gap-1 text-zinc-600 dark:text-zinc-300"
              >
                <Maximize2 className="w-2.5 h-2.5" />
                <span>Console</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleResetMix}
              title="Reset all track volume and pan"
              className="p-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-zinc-500"
            >
              <RotateCcw className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {mixerTracks.map((tr) => {
            const mState = meters.tracks[tr.id] ?? EMPTY_METER;
            const silencedBySolo = hasSolo && !tr.solo;
            return (
              <div
                key={tr.id}
                className={`p-2 rounded-md border bg-white dark:bg-zinc-950/70 space-y-1.5 transition-opacity ${
                  tr.muted || silencedBySolo
                    ? 'border-zinc-200 dark:border-zinc-800 opacity-65'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-1.5 h-3 rounded-xs shrink-0 ${
                        tr.kind === 'audio' ? 'bg-emerald-500' : 'bg-sky-500'
                      }`}
                    />
                    <span className="text-[11px] font-medium truncate">{tr.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Mute ${tr.name}`}
                      aria-pressed={tr.muted}
                      onClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, muted: !t.muted }))}
                      className={`w-5 h-4 rounded text-[9px] font-semibold border ${
                        tr.muted
                          ? 'bg-red-500/20 border-red-500/70 text-red-500'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      M
                    </button>
                    <button
                      type="button"
                      aria-label={`Solo ${tr.name}`}
                      aria-pressed={tr.solo}
                      onClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, solo: !t.solo }))}
                      className={`w-5 h-4 rounded text-[9px] font-semibold border ${
                        tr.solo
                          ? 'bg-amber-500/20 border-amber-500/70 text-amber-500'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      S
                    </button>
                  </div>
                </div>

                {/* Live Stereo Meter */}
                <HorizontalStereoMeter
                  state={mState}
                  onClearClip={() => clearClipForKey(tr.id)}
                />

                {/* Volume Fader */}
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="text-zinc-500 w-7 shrink-0">Vol</span>
                  <input
                    type="range"
                    min={-48}
                    max={12}
                    step={0.5}
                    value={tr.volumeDb}
                    onDoubleClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, volumeDb: 0 }))}
                    onChange={(e) =>
                      onUpdateTrack(tr.id, (t) => ({ ...t, volumeDb: Number(e.target.value) }))
                    }
                    aria-label={`${tr.name} volume fader`}
                    className="flex-1 accent-emerald-500 h-1"
                  />
                  <span className="font-mono-tabular w-10 text-right text-zinc-700 dark:text-zinc-300">
                    {formatDb(tr.volumeDb)} dB
                  </span>
                </div>

                {/* Stereo Pan Slider */}
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="text-zinc-500 w-7 shrink-0">Pan</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={Math.round(tr.pan * 100)}
                    onDoubleClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, pan: 0 }))}
                    onChange={(e) =>
                      onUpdateTrack(tr.id, (t) => ({ ...t, pan: Number(e.target.value) / 100 }))
                    }
                    aria-label={`${tr.name} stereo pan`}
                    className="flex-1 accent-amber-500 h-1"
                  />
                  <span className="font-mono-tabular w-10 text-right text-zinc-500">
                    {formatPan(tr.pan)}
                  </span>
                </div>

                {/* Compact 3-Band EQ */}
                <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-800/80 text-[9px]">
                  {(
                    [
                      { key: 'eqLowDb', label: 'LO', value: clampEqDb(tr.eqLowDb) },
                      { key: 'eqMidDb', label: 'MID', value: clampEqDb(tr.eqMidDb) },
                      { key: 'eqHighDb', label: 'HI', value: clampEqDb(tr.eqHighDb) },
                    ] as const
                  ).map((band) => {
                    const active = Math.abs(band.value) > 0.05;
                    return (
                      <div key={band.key} className="space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className={active ? 'text-amber-500 font-semibold' : 'text-zinc-500'}>
                            {band.label}
                          </span>
                          <span
                            className={`font-mono-tabular ${
                              active ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400'
                            }`}
                          >
                            {formatEqDb(band.value)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={0.5}
                          value={band.value}
                          onDoubleClick={() =>
                            onUpdateTrack(tr.id, (t) => ({ ...t, [band.key]: 0 }))
                          }
                          onChange={(e) =>
                            onUpdateTrack(tr.id, (t) => ({
                              ...t,
                              [band.key]: Number(e.target.value),
                            }))
                          }
                          aria-label={`${tr.name} EQ ${band.label}`}
                          className="w-full accent-amber-500 h-1"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Master Bus Compact */}
          <div className="p-2 rounded-md border border-amber-500/40 bg-zinc-100 dark:bg-zinc-900 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold flex items-center gap-1">
                {masterMuted ? (
                  <VolumeX className="w-3 h-3 text-red-500" />
                ) : (
                  <Volume2 className="w-3 h-3 text-amber-500" />
                )}
                <span>Master Bus</span>
              </span>
              <button
                type="button"
                aria-label="Mute master output"
                aria-pressed={masterMuted}
                onClick={handleMasterMute}
                className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                  masterMuted
                    ? 'bg-red-500/20 border-red-500/70 text-red-500'
                    : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
                }`}
              >
                {masterMuted ? 'MUTED' : 'M'}
              </button>
            </div>
            <HorizontalStereoMeter
              state={meters.master}
              onClearClip={() => clearClipForKey('__master__')}
            />
            <div className="flex items-center gap-2 text-[10px]">
              <span className="text-zinc-500 w-7 shrink-0">Out</span>
              <input
                type="range"
                min={-48}
                max={12}
                step={0.5}
                value={masterVolumeDb}
                onDoubleClick={() => handleMasterVolume(0)}
                onChange={(e) => handleMasterVolume(Number(e.target.value))}
                aria-label="Master output volume"
                className="flex-1 accent-amber-500 h-1"
              />
              <span className="font-mono-tabular w-10 text-right font-semibold">
                {formatDb(masterVolumeDb)} dB
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Full Bottom-Docked Console View
  const clampedHeight = Math.max(168, Math.min(420, heightPx));
  const mixerTransitionClasses = isResizingHeight
    ? 'transition-none'
    : 'transition-[height,opacity] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none';

  return (
    <section
      aria-label="Multi-track audio mixer console"
      aria-hidden={!isOpen}
      data-testid="audio-mixer-console"
      data-open={isOpen ? 'true' : 'false'}
      style={{
        height: isOpen ? `${clampedHeight}px` : '0px',
        opacity: isOpen ? 1 : 0,
        pointerEvents: isOpen ? 'auto' : 'none',
      }}
      className={`relative shrink-0 bg-zinc-50 dark:bg-zinc-950 flex flex-col select-none hc-surface hc-border ${mixerTransitionClasses} ${
        isOpen
          ? 'border-t border-zinc-200 dark:border-zinc-800'
          : 'border-t-0 overflow-hidden'
      }`}
    >
      {/* Draggable Top Resize Handle */}
      {onResizeHeight && isOpen && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize audio mixer height"
          data-testid="audio-mixer-resize-handle"
          title="Drag to resize mixer height (double-click to reset)"
          onMouseDown={(e) => {
            e.preventDefault();
            resizeDragRef.current = {
              startY: e.clientY,
              startHeight: clampedHeight,
            };
            setIsResizingHeight(true);
          }}
          onDoubleClick={() => onResizeHeight(240)}
          className="absolute -top-1 left-0 right-0 h-2 cursor-row-resize z-20 group flex items-center justify-center"
        >
          <span className="h-[2px] w-16 rounded-full bg-transparent group-hover:bg-amber-500/80 transition-colors" />
        </div>
      )}

      <div
        style={{
          transform: isOpen ? 'translate3d(0, 0, 0)' : 'translate3d(0, 14px, 0)',
        }}
        className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
          isResizingHeight
            ? 'transition-none'
            : 'transition-transform duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none'
        }`}
      >

      {/* Console Header */}
      <div className="h-9 px-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-zinc-900/70 hc-border">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <h2 className="font-display text-xs font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
            Audio Mixer
          </h2>
          <span className="text-[10px] font-mono-tabular text-zinc-500 whitespace-nowrap">
            {mixerTracks.length} {mixerTracks.length === 1 ? 'channel' : 'channels'} · Stereo L/R
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onToggleAutoDucking && (
            <button
              type="button"
              onClick={onToggleAutoDucking}
              aria-pressed={project.settings.autoDucking}
              className={`h-6 px-2 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                project.settings.autoDucking
                  ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Auto-Duck
            </button>
          )}
          <button
            type="button"
            onClick={handleResetMix}
            data-testid="mixer-reset-btn"
            className="h-6 px-2 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[10px] font-medium flex items-center gap-1 text-zinc-600 dark:text-zinc-300"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Mix</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close audio mixer"
              className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Channel Strips + Master Bus */}
      <div className="flex-1 min-h-0 flex items-stretch overflow-x-auto px-3 py-2 gap-2">
        {/* dB Scale Reference */}
        <div className="hidden sm:flex flex-col justify-between pt-11 pb-6 pr-1 text-[9px] font-mono-tabular text-zinc-400 select-none shrink-0 text-right w-7">
          {DB_SCALE_TICKS.map((tick) => (
            <span key={tick}>{tick > 0 ? `+${tick}` : tick}</span>
          ))}
        </div>

        {/* Individual Track Channel Strips */}
        <div className="flex items-stretch gap-2 flex-1 min-w-0">
          {mixerTracks.map((tr) => {
            const clipCount = project.clips.filter((c) => c.trackId === tr.id).length;
            const mState = meters.tracks[tr.id] ?? EMPTY_METER;
            const silencedBySolo = hasSolo && !tr.solo;

            return (
              <div
                key={tr.id}
                data-testid={`mixer-strip-${tr.id}`}
                className={`w-32 shrink-0 rounded-md border bg-white dark:bg-zinc-900/70 flex flex-col overflow-hidden transition-opacity ${
                  tr.muted || silencedBySolo
                    ? 'border-zinc-200 dark:border-zinc-800 opacity-65'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                {/* Color accent top bar */}
                <div
                  className={`h-1 w-full shrink-0 ${
                    tr.kind === 'audio' ? 'bg-emerald-500' : 'bg-sky-500'
                  }`}
                />

                {/* Strip header */}
                <div className="px-2 pt-1.5 pb-1 flex items-center justify-between gap-1 border-b border-zinc-100 dark:border-zinc-800/80">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold truncate text-zinc-900 dark:text-zinc-100">
                      {tr.name}
                    </div>
                    <div className="text-[9px] font-mono-tabular text-zinc-500">
                      {clipCount} {clipCount === 1 ? 'clip' : 'clips'}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`mixer-mute-${tr.id}`}
                      aria-label={`Mute ${tr.name}`}
                      aria-pressed={tr.muted}
                      onClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, muted: !t.muted }))}
                      className={`w-5 h-5 rounded text-[9px] font-bold border transition-colors ${
                        tr.muted
                          ? 'bg-red-500 text-white border-red-500'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      M
                    </button>
                    <button
                      type="button"
                      data-testid={`mixer-solo-${tr.id}`}
                      aria-label={`Solo ${tr.name}`}
                      aria-pressed={tr.solo}
                      onClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, solo: !t.solo }))}
                      className={`w-5 h-5 rounded text-[9px] font-bold border transition-colors ${
                        tr.solo
                          ? 'bg-amber-500 text-zinc-950 border-amber-500'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      S
                    </button>
                  </div>
                </div>

                {/* Stereo Pan */}
                <div className="px-2 pt-1 pb-0.5 space-y-0.5">
                  <div className="flex items-center justify-between text-[9px] text-zinc-500">
                    <span>L</span>
                    <span className="font-mono-tabular font-medium text-zinc-700 dark:text-zinc-300">
                      {formatPan(tr.pan)}
                    </span>
                    <span>R</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={Math.round(tr.pan * 100)}
                    onDoubleClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, pan: 0 }))}
                    onChange={(e) =>
                      onUpdateTrack(tr.id, (t) => ({ ...t, pan: Number(e.target.value) / 100 }))
                    }
                    data-testid={`mixer-pan-${tr.id}`}
                    aria-label={`${tr.name} stereo pan`}
                    className="w-full accent-amber-500 h-1 cursor-pointer"
                  />
                </div>

                {/* Compact 3-Band EQ Strip */}
                <div
                  className={`px-2 py-1 border-y space-y-0.5 ${
                    hasActiveTrackEq(tr.eqLowDb, tr.eqMidDb, tr.eqHighDb)
                      ? 'border-amber-500/30 bg-amber-500/5'
                      : 'border-zinc-100 dark:border-zinc-800/80'
                  }`}
                >
                  {(
                    [
                      { key: 'eqLowDb', label: 'LO', value: clampEqDb(tr.eqLowDb) },
                      { key: 'eqMidDb', label: 'MID', value: clampEqDb(tr.eqMidDb) },
                      { key: 'eqHighDb', label: 'HI', value: clampEqDb(tr.eqHighDb) },
                    ] as const
                  ).map((band) => {
                    const active = Math.abs(band.value) > 0.05;
                    return (
                      <div key={band.key} className="flex items-center gap-1 text-[8px]">
                        <span
                          className={`w-5 shrink-0 font-semibold ${
                            active ? 'text-amber-500' : 'text-zinc-500'
                          }`}
                        >
                          {band.label}
                        </span>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={0.5}
                          value={band.value}
                          onDoubleClick={() =>
                            onUpdateTrack(tr.id, (t) => ({ ...t, [band.key]: 0 }))
                          }
                          onChange={(e) =>
                            onUpdateTrack(tr.id, (t) => ({
                              ...t,
                              [band.key]: Number(e.target.value),
                            }))
                          }
                          data-testid={`mixer-${band.key}-${tr.id}`}
                          aria-label={`${tr.name} EQ ${band.label}`}
                          className="flex-1 min-w-0 accent-amber-500 h-1 cursor-pointer"
                        />
                        <span
                          className={`w-6 text-right font-mono-tabular shrink-0 ${
                            active ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400'
                          }`}
                        >
                          {formatEqDb(band.value)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Vertical Volume Fader + Live Stereo Peak Meter */}
                <div className="flex-1 min-h-[60px] px-2 pb-1 pt-1 flex items-stretch justify-center gap-3">
                  <div className="relative flex items-center justify-center w-8">
                    <input
                      type="range"
                      min={-48}
                      max={12}
                      step={0.5}
                      value={tr.volumeDb}
                      onDoubleClick={() => onUpdateTrack(tr.id, (t) => ({ ...t, volumeDb: 0 }))}
                      onChange={(e) =>
                        onUpdateTrack(tr.id, (t) => ({ ...t, volumeDb: Number(e.target.value) }))
                      }
                      data-testid={`mixer-fader-${tr.id}`}
                      aria-label={`${tr.name} volume fader`}
                      className="h-16 w-1.5 cursor-pointer accent-emerald-500"
                      style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                    />
                  </div>

                  <VerticalStereoMeter
                    state={mState}
                    onClearClip={() => clearClipForKey(tr.id)}
                    testId={`mixer-meter-${tr.id}`}
                  />
                </div>

                {/* Bottom dB Readout */}
                <div className="px-2 py-1 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between text-[10px] font-mono-tabular bg-zinc-50 dark:bg-zinc-950/50">
                  <span className="text-zinc-800 dark:text-zinc-200 font-semibold">
                    {formatDb(tr.volumeDb)} dB
                  </span>
                  <span
                    className={
                      mState.clipped ? 'text-red-500 font-semibold' : 'text-zinc-400'
                    }
                  >
                    {mState.peakDb <= -55 ? '-∞' : formatDb(mState.peakDb)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated Master Bus Channel Strip */}
        <div
          data-testid="mixer-strip-master"
          className="w-36 shrink-0 rounded-md border border-amber-500/50 bg-white dark:bg-zinc-900 flex flex-col overflow-hidden ml-auto shadow-sm"
        >
          <div className="h-1 w-full bg-amber-500 shrink-0" />

          <div className="px-2.5 pt-1.5 pb-1 flex items-center justify-between gap-1 border-b border-zinc-100 dark:border-zinc-800">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
                {masterMuted ? (
                  <VolumeX className="w-3 h-3 text-red-500" />
                ) : (
                  <Volume2 className="w-3 h-3 text-amber-500" />
                )}
                <span>Master</span>
              </div>
              <div className="text-[9px] font-mono-tabular text-zinc-500">
                {project.settings.sampleRate / 1000} kHz Bus
              </div>
            </div>
            <button
              type="button"
              data-testid="mixer-mute-master"
              aria-label="Mute master bus"
              aria-pressed={masterMuted}
              onClick={handleMasterMute}
              className={`w-6 h-5 rounded text-[9px] font-bold border transition-colors ${
                masterMuted
                  ? 'bg-red-500 text-white border-red-500'
                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              M
            </button>
          </div>

          <div className="flex-1 min-h-0 px-3 pb-1 pt-2 flex items-stretch justify-center gap-3.5">
            <div className="relative flex items-center justify-center w-8">
              <input
                type="range"
                min={-48}
                max={12}
                step={0.5}
                value={masterVolumeDb}
                onDoubleClick={() => handleMasterVolume(0)}
                onChange={(e) => handleMasterVolume(Number(e.target.value))}
                data-testid="mixer-fader-master"
                aria-label="Master bus volume fader"
                className="h-28 w-1.5 cursor-pointer accent-amber-500"
                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
              />
            </div>

            <VerticalStereoMeter
              state={meters.master}
              onClearClip={() => clearClipForKey('__master__')}
              testId="mixer-meter-master"
            />
          </div>

          <div className="px-2.5 py-1 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-[10px] font-mono-tabular bg-amber-500/5">
            <span className="text-amber-600 dark:text-amber-400 font-semibold">
              {formatDb(masterVolumeDb)} dB
            </span>
            <span
              className={
                meters.master.clipped ? 'text-red-500 font-semibold' : 'text-zinc-400'
              }
            >
              Pk {meters.master.peakDb <= -55 ? '-∞' : formatDb(meters.master.peakDb)}
            </span>
          </div>
        </div>
      </div>
      </div>
    </section>
  );
};
