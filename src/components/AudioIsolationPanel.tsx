import React from 'react';
import { AudioWaveform, RotateCcw } from 'lucide-react';
import {
  AUDIO_ISOLATION_PRESETS,
  clampUnit01,
  computeNoiseReductionCurveDb,
  computeVocalIsolationCurveDb,
  estimateAudioIsolationMetrics,
  hasActiveAudioIsolation,
  NOISE_PROFILE_OPTIONS,
  resolveNoiseProfile,
  resolveVocalMode,
} from '../core/audioIsolation';
import type {
  ClipAudioSettings,
  NoiseReductionProfile,
  TimelineClip,
  VocalIsolationMode,
} from '../core/types';

interface AudioIsolationPanelProps {
  selectedClip: TimelineClip;
  sampleRate: number;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
}

export const AudioIsolationPanel: React.FC<AudioIsolationPanelProps> = ({
  selectedClip,
  sampleRate,
  onUpdateClip,
}) => {
  const [bypassSnapshot, setBypassSnapshot] = React.useState<{
    clipId: string;
    noiseReduction: number;
    noiseProfile: NoiseReductionProfile;
    vocalIsolation: number;
    vocalMode: VocalIsolationMode;
  } | null>(null);

  const nr = clampUnit01(selectedClip.audio.noiseReduction);
  const profile = resolveNoiseProfile(selectedClip.audio.noiseProfile);
  const vi = clampUnit01(selectedClip.audio.vocalIsolation);
  const vocalMode = resolveVocalMode(selectedClip.audio.vocalMode);
  const isActive = hasActiveAudioIsolation(selectedClip.audio);
  const isBypassed =
    bypassSnapshot !== null && bypassSnapshot.clipId === selectedClip.id && !isActive;

  // Clear stale bypass snapshot if user switches clip or adjusts sliders manually while bypassed
  React.useEffect(() => {
    if (bypassSnapshot && bypassSnapshot.clipId !== selectedClip.id) {
      setBypassSnapshot(null);
    } else if (bypassSnapshot && bypassSnapshot.clipId === selectedClip.id && isActive) {
      setBypassSnapshot(null);
    }
  }, [bypassSnapshot, selectedClip.id, isActive]);

  const patchAudio = (patch: Partial<ClipAudioSettings>) => {
    onUpdateClip(selectedClip.id, (c) => ({
      ...c,
      audio: {
        ...c.audio,
        ...patch,
      },
    }));
  };

  const handleToggleBypass = () => {
    if (isBypassed && bypassSnapshot) {
      patchAudio({
        noiseReduction: bypassSnapshot.noiseReduction,
        noiseProfile: bypassSnapshot.noiseProfile,
        vocalIsolation: bypassSnapshot.vocalIsolation,
        vocalMode: bypassSnapshot.vocalMode,
      });
      setBypassSnapshot(null);
    } else if (isActive) {
      setBypassSnapshot({
        clipId: selectedClip.id,
        noiseReduction: nr,
        noiseProfile: profile,
        vocalIsolation: vi,
        vocalMode,
      });
      patchAudio({
        noiseReduction: 0,
        vocalIsolation: 0,
      });
    }
  };

  const metrics = estimateAudioIsolationMetrics(selectedClip.audio);

  // Build synchronized spectral curve paths across 30 Hz - 18 kHz
  const width = 224;
  const height = 56;
  const minLog = Math.log10(30);
  const maxLog = Math.log10(18000);
  const samples = 44;

  const noisePoints: string[] = [];
  const vocalPoints: string[] = [];
  const zeroY = height * 0.34; // +8 dB top, -20 dB bottom
  const dbToY = (db: number) => {
    const clamped = Math.max(-22, Math.min(10, db));
    // Map +10 -> 4px, 0 -> zeroY, -22 -> height - 4px
    if (clamped >= 0) {
      return zeroY - (clamped / 10) * (zeroY - 4);
    }
    return zeroY + (-clamped / 22) * (height - 4 - zeroY);
  };

  for (let i = 0; i <= samples; i++) {
    const frac = i / samples;
    const freq = Math.pow(10, minLog + frac * (maxLog - minLog));
    const x = (frac * width).toFixed(1);
    const nDb = computeNoiseReductionCurveDb(freq, nr, profile, sampleRate);
    const vDb = computeVocalIsolationCurveDb(freq, vi, vocalMode, sampleRate);
    noisePoints.push(`${x},${dbToY(nDb).toFixed(1)}`);
    vocalPoints.push(`${x},${dbToY(vDb).toFixed(1)}`);
  }

  const noisePolyline = noisePoints.join(' ');
  const vocalPolyline = vocalPoints.join(' ');

  return (
    <section
      data-testid="audio-isolation-panel"
      className="p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/75 space-y-2.5 hc-surface hc-border"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <AudioWaveform className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <h4 className="text-[11px] font-semibold truncate">
            AI Noise &amp; Vocal Isolation
          </h4>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {(isActive || isBypassed) && (
            <button
              type="button"
              data-testid="audio-isolation-bypass-btn"
              aria-pressed={isBypassed}
              onClick={handleToggleBypass}
              className={`px-1.5 py-0.5 rounded border text-[9.5px] font-medium transition-colors ${
                isBypassed
                  ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                  : 'border-sky-500/50 bg-sky-500/10 text-sky-500 dark:text-sky-300'
              }`}
            >
              {isBypassed ? 'Bypassed' : 'A/B Active'}
            </button>
          )}
          <button
            type="button"
            data-testid="audio-isolation-reset-btn"
            aria-label="Reset noise reduction and vocal isolation"
            disabled={!isActive && !isBypassed}
            onClick={() => {
              setBypassSnapshot(null);
              patchAudio({
                noiseReduction: 0,
                noiseProfile: 'auto',
                vocalIsolation: 0,
                vocalMode: 'isolate',
              });
            }}
            className="p-1 rounded text-zinc-500 hover:text-amber-500 disabled:opacity-35 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Presets */}
      <div
        className="grid grid-cols-5 gap-1"
        role="group"
        aria-label="Noise and vocal isolation presets"
      >
        {AUDIO_ISOLATION_PRESETS.map((preset) => {
          const isMatch =
            Math.abs(nr - preset.noiseReduction) <= 0.02 &&
            profile === preset.noiseProfile &&
            Math.abs(vi - preset.vocalIsolation) <= 0.02 &&
            vocalMode === preset.vocalMode;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`isolation-preset-${preset.id}`}
              aria-pressed={isMatch}
              onClick={() => {
                setBypassSnapshot(null);
                patchAudio({
                  noiseReduction: preset.noiseReduction,
                  noiseProfile: preset.noiseProfile,
                  vocalIsolation: preset.vocalIsolation,
                  vocalMode: preset.vocalMode,
                });
              }}
              className={`py-1 px-1 rounded border text-[9.5px] font-medium truncate transition-colors ${
                isMatch
                  ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300 font-semibold'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Live Spectral Response & Separation Preview */}
      <div className="space-y-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          data-testid="audio-isolation-curve"
          aria-label="Noise reduction and vocal isolation frequency response curve"
          className="w-full h-14 rounded bg-zinc-100 dark:bg-zinc-900/95 border border-zinc-200/80 dark:border-zinc-800"
        >
          <line
            x1={0}
            y1={zeroY}
            x2={width}
            y2={zeroY}
            stroke="currentColor"
            strokeOpacity={0.2}
            strokeDasharray="3 3"
          />
          {[100, 1000, 6000].map((hz) => {
            const gx = ((Math.log10(hz) - minLog) / (maxLog - minLog)) * width;
            return (
              <line
                key={hz}
                x1={gx}
                y1={0}
                x2={gx}
                y2={height}
                stroke="currentColor"
                strokeOpacity={0.1}
              />
            );
          })}
          {nr > 0.01 && (
            <polyline
              points={noisePolyline}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={1.65}
              strokeLinejoin="round"
            />
          )}
          {vi > 0.01 && (
            <polyline
              points={vocalPolyline}
              fill="none"
              stroke={vocalMode === 'remove' ? '#a78bfa' : '#f59e0b'}
              strokeWidth={1.75}
              strokeLinejoin="round"
            />
          )}
          {!isActive && (
            <line
              x1={0}
              y1={zeroY}
              x2={width}
              y2={zeroY}
              stroke="#71717a"
              strokeWidth={1.4}
            />
          )}
        </svg>
        <div className="flex items-center justify-between gap-2 text-[9.5px] font-mono-tabular text-zinc-500">
          <span className={nr > 0.01 ? 'text-sky-400' : ''}>
            {nr > 0.01
              ? `Noise ${metrics.noiseFloorSuppressionDb} dB · Gate ${metrics.gateThresholdDb} dB`
              : 'Noise gate off'}
          </span>
          <span
            className={
              vi > 0.01
                ? vocalMode === 'remove'
                  ? 'text-violet-400'
                  : 'text-amber-400'
                : ''
            }
          >
            {vi > 0.01
              ? vocalMode === 'remove'
                ? `Vocal ${metrics.vocalBandRejectionDb} dB`
                : `Side ${metrics.sideAttenuationDb} dB`
              : 'Stem balanced'}
          </span>
        </div>
      </div>

      {/* Background Noise Reduction Slider & Adaptive Profile */}
      <div className="space-y-1.5 pt-0.5 border-t border-zinc-200/70 dark:border-zinc-800/80">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-600 dark:text-zinc-300 font-medium">
            Background Noise Reduction
          </span>
          <span
            data-testid="noise-reduction-readout"
            className="font-mono-tabular text-zinc-700 dark:text-zinc-300"
          >
            {Math.round(nr * 100)}%
          </span>
        </div>
        <input
          type="range"
          data-testid="noise-reduction-slider"
          aria-label="Background noise reduction"
          min={0}
          max={1}
          step={0.05}
          value={nr}
          onChange={(e) => patchAudio({ noiseReduction: Number(e.target.value) })}
          className="w-full accent-sky-400 h-1"
        />
        <div
          className="grid grid-cols-4 gap-1"
          role="group"
          aria-label="Noise reduction profile"
        >
          {NOISE_PROFILE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`noise-profile-${opt.id}`}
              aria-pressed={profile === opt.id}
              onClick={() => patchAudio({ noiseProfile: opt.id })}
              className={`py-0.5 px-1 rounded border text-[9.5px] font-medium truncate transition-colors ${
                profile === opt.id
                  ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {opt.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Vocal Isolation Slider & Stem Mode */}
      <div className="space-y-1.5 pt-1.5 border-t border-zinc-200/70 dark:border-zinc-800/80">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-600 dark:text-zinc-300 font-medium">
            Vocal Isolation
          </span>
          <span
            data-testid="vocal-isolation-readout"
            className="font-mono-tabular text-zinc-700 dark:text-zinc-300"
          >
            {Math.round(vi * 100)}%
          </span>
        </div>
        <input
          type="range"
          data-testid="vocal-isolation-slider"
          aria-label="Vocal isolation intensity"
          min={0}
          max={1}
          step={0.05}
          value={vi}
          onChange={(e) => patchAudio({ vocalIsolation: Number(e.target.value) })}
          className="w-full accent-amber-500 h-1"
        />
        <div
          className="grid grid-cols-2 gap-1"
          role="group"
          aria-label="Vocal isolation mode"
        >
          {(
            [
              { id: 'isolate', label: 'Isolate Voice' },
              { id: 'remove', label: 'Remove Vocals' },
            ] as const
          ).map((modeOpt) => (
            <button
              key={modeOpt.id}
              type="button"
              data-testid={`vocal-mode-${modeOpt.id}`}
              aria-pressed={vocalMode === modeOpt.id}
              onClick={() => patchAudio({ vocalMode: modeOpt.id })}
              className={`py-1 px-1.5 rounded border text-[9.5px] font-medium transition-colors ${
                vocalMode === modeOpt.id
                  ? modeOpt.id === 'remove'
                    ? 'border-violet-500 bg-violet-500/15 text-violet-600 dark:text-violet-300'
                    : 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {modeOpt.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
