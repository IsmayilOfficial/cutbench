import React from 'react';
import { Check, Eye, EyeOff, RotateCcw, Scissors, Sparkles } from 'lucide-react';
import {
  clampSmartCutOptions,
  dbToLinearAmp,
  DEFAULT_SMART_CUT_OPTIONS,
  linearAmpToDb,
  type SmartCutOptions,
  type SmartCutPlanSummary,
  type SmartCutRegion,
} from '../core/smartCut';
import { formatTimecode } from '../core/timeline';
import type { CutbenchProject, TimelineClip } from '../core/types';

interface SmartAutoCutPanelProps {
  project: CutbenchProject;
  selectedClip: TimelineClip;
  scope: 'clip' | 'sequence';
  onChangeScope: (scope: 'clip' | 'sequence') => void;
  options: SmartCutOptions;
  onChangeOptions: (next: SmartCutOptions) => void;
  plan: SmartCutPlanSummary;
  disabledRegionIds: Set<string>;
  onToggleRegion: (regionId: string) => void;
  onResetDisabledRegions: () => void;
  showTimelinePreview: boolean;
  onToggleTimelinePreview: () => void;
  onJumpToTime: (ms: number) => void;
  onApplyAutoCut: () => void;
}

const THRESHOLD_PRESETS: Array<{ id: string; label: string; thresholdDb: number; minSilenceMs: number; paddingMs: number }> = [
  { id: 'tight', label: 'Tight', thresholdDb: -18, minSilenceMs: 160, paddingMs: 25 },
  { id: 'natural', label: 'Natural', thresholdDb: -24, minSilenceMs: 220, paddingMs: 45 },
  { id: 'safe', label: 'Safe', thresholdDb: -32, minSilenceMs: 360, paddingMs: 70 },
];

export const SmartAutoCutPanel: React.FC<SmartAutoCutPanelProps> = ({
  project,
  selectedClip,
  scope,
  onChangeScope,
  options,
  onChangeOptions,
  plan,
  disabledRegionIds,
  onToggleRegion,
  onResetDisabledRegions,
  showTimelinePreview,
  onToggleTimelinePreview,
  onJumpToTime,
  onApplyAutoCut,
}) => {
  const waveSvgRef = React.useRef<SVGSVGElement>(null);
  const draggingThreshRef = React.useRef(false);

  // Pick preview waveform: prefer selected clip if it has waveform bars, otherwise first preview with bars
  const primaryPreview = React.useMemo(() => {
    const exact = plan.clipPreviews.find((p) => p.clipId === selectedClip.id);
    if (exact && (exact.waveformBars.length > 0 || exact.regions.length > 0)) {
      return exact;
    }
    return (
      plan.clipPreviews.find((p) => p.waveformBars.length > 0) ??
      exact ??
      plan.clipPreviews[0] ??
      null
    );
  }, [plan.clipPreviews, selectedClip.id]);

  const threshAmp = dbToLinearAmp(options.thresholdDb);
  const threshY = Math.max(4, Math.min(96, (1 - threshAmp) * 100));

  const updateThreshFromPointer = (clientY: number) => {
    const rect = waveSvgRef.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return;
    const norm = Math.max(0.005, Math.min(0.95, 1 - (clientY - rect.top) / rect.height));
    const db = Math.max(-48, Math.min(-6, Math.round(linearAmpToDb(norm))));
    onChangeOptions(clampSmartCutOptions({ thresholdDb: db }, options));
  };

  const renderRegions = primaryPreview?.regions ?? [];
  const bars = primaryPreview?.waveformBars ?? [];
  const previewDur = Math.max(1, primaryPreview?.durationMs ?? selectedClip.durationMs);

  const isRegionBarCut = (barIdx: number, barCount: number): SmartCutRegion | undefined => {
    if (barCount <= 0 || renderRegions.length === 0) return undefined;
    const midMs = ((barIdx + 0.5) / barCount) * previewDur;
    return renderRegions.find(
      (r) => r.enabled && midMs >= r.localStartMs && midMs <= r.localEndMs
    );
  };

  const hasCustomDisabled = disabledRegionIds.size > 0;

  return (
    <section
      data-testid="smart-autocut-panel"
      className="p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/75 space-y-2.5 hc-surface hc-border"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Scissors className="w-3.5 h-3.5 text-rose-500 shrink-0" />
          <h4 className="text-[11px] font-semibold truncate">
            Smart Silence &amp; Filler Cut
          </h4>
        </div>
        <button
          type="button"
          data-testid="smartcut-timeline-preview-toggle"
          aria-pressed={showTimelinePreview}
          title="Toggle live cut-zone highlights on timeline clips"
          onClick={onToggleTimelinePreview}
          className={`px-1.5 py-0.5 rounded border text-[9.5px] font-medium flex items-center gap-1 shrink-0 transition-colors ${
            showTimelinePreview
              ? 'border-rose-500/60 bg-rose-500/10 text-rose-500 dark:text-rose-300'
              : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          {showTimelinePreview ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
          <span>Timeline</span>
        </button>
      </div>

      {/* Scope & Sensitivity Presets */}
      <div className="flex items-center justify-between gap-1.5">
        <div
          className="inline-flex rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900 p-0.5 shrink-0"
          role="group"
          aria-label="Smart auto-cut scope"
        >
          {(
            [
              { id: 'clip', label: 'Clip' },
              { id: 'sequence', label: 'All Clips' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`smartcut-scope-${item.id}`}
              aria-pressed={scope === item.id}
              onClick={() => onChangeScope(item.id)}
              className={`px-1.5 py-0.5 rounded text-[9.5px] font-medium transition-colors ${
                scope === item.id
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {THRESHOLD_PRESETS.map((preset) => {
            const active =
              Math.abs(options.thresholdDb - preset.thresholdDb) <= 1 &&
              Math.abs(options.minSilenceMs - preset.minSilenceMs) <= 20;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`smartcut-preset-${preset.id}`}
                onClick={() =>
                  onChangeOptions(
                    clampSmartCutOptions(
                      {
                        thresholdDb: preset.thresholdDb,
                        minSilenceMs: preset.minSilenceMs,
                        paddingMs: preset.paddingMs,
                      },
                      options
                    )
                  )
                }
                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-medium transition-colors ${
                  active
                    ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Visual Waveform Preview with Cut Highlights & Interactive Threshold Line */}
      <div className="rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-950 p-1.5 space-y-1">
        <div className="flex items-center justify-between text-[9.5px] font-mono-tabular text-zinc-400">
          <span className="truncate max-w-[140px]">
            {primaryPreview?.clipLabel ?? selectedClip.label}
          </span>
          <span
            data-testid="smartcut-summary-badge"
            className={
              plan.totalCutCount > 0 ? 'text-rose-400 font-semibold' : 'text-zinc-500'
            }
          >
            {plan.totalCutCount > 0
              ? `${plan.totalCutCount} cut${plan.totalCutCount === 1 ? '' : 's'} · -${(
                  plan.totalSavedMs / 1000
                ).toFixed(2)}s`
              : 'No cuts matched'}
          </span>
        </div>

        <svg
          ref={waveSvgRef}
          viewBox="0 0 240 64"
          data-testid="smartcut-waveform-preview"
          aria-label="Waveform silence and filler cut preview (drag vertically to set threshold)"
          className="w-full h-16 rounded bg-zinc-900/90 border border-zinc-800/80 cursor-ns-resize select-none touch-none"
          onPointerDown={(e) => {
            draggingThreshRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateThreshFromPointer(e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingThreshRef.current) return;
            updateThreshFromPointer(e.clientY);
          }}
          onPointerUp={(e) => {
            if (!draggingThreshRef.current) return;
            draggingThreshRef.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
        >
          <defs>
            <pattern
              id="smartcut-hatch"
              width="6"
              height="6"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="rgba(244, 63, 94, 0.45)"
                strokeWidth="2"
              />
            </pattern>
          </defs>

          {/* Cut Region Highlights */}
          {renderRegions.map((reg) => {
            const x = (reg.localStartMs / previewDur) * 240;
            const w = Math.max(2, ((reg.localEndMs - reg.localStartMs) / previewDur) * 240);
            const isFiller = reg.kind === 'filler';
            return (
              <g
                key={reg.id}
                opacity={reg.enabled ? 1 : 0.25}
                onClick={(ev) => {
                  ev.stopPropagation();
                  onJumpToTime(reg.globalStartMs);
                }}
              >
                <rect
                  x={x}
                  y={0}
                  width={w}
                  height={64}
                  fill={isFiller ? 'rgba(245, 158, 11, 0.22)' : 'rgba(244, 63, 94, 0.22)'}
                />
                {reg.enabled && (
                  <rect x={x} y={0} width={w} height={64} fill="url(#smartcut-hatch)" />
                )}
                <line
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={64}
                  stroke={isFiller ? '#f59e0b' : '#fb7185'}
                  strokeWidth="1"
                  strokeOpacity={0.85}
                />
              </g>
            );
          })}

          {/* Waveform Amplitude Bars */}
          {bars.length > 0 ? (
            bars.map((amp, idx) => {
              const barW = 240 / bars.length;
              const h = Math.max(2, amp * 58);
              const cutHit = isRegionBarCut(idx, bars.length);
              return (
                <rect
                  key={idx}
                  x={idx * barW + 0.4}
                  y={64 - h}
                  width={Math.max(1.2, barW - 0.8)}
                  height={h}
                  rx={0.6}
                  fill={
                    cutHit
                      ? cutHit.kind === 'filler'
                        ? '#fbbf24'
                        : '#fb7185'
                      : '#34d399'
                  }
                  opacity={cutHit ? 0.5 : 0.9}
                />
              );
            })
          ) : (
            <text
              x="120"
              y="35"
              textAnchor="middle"
              fontSize="8.5"
              fill="rgba(161,161,170,0.8)"
            >
              {renderRegions.length > 0
                ? `${renderRegions.length} transcript filler cut(s) queued`
                : 'No audio waveform on this clip'}
            </text>
          )}

          {/* Threshold dB Reference Line */}
          {options.includeSilences && bars.length > 0 && (
            <>
              <line
                x1={0}
                y1={(threshY / 100) * 64}
                x2={240}
                y2={(threshY / 100) * 64}
                stroke="#f43f5e"
                strokeWidth="1.2"
                strokeDasharray="3 2"
              />
              <rect
                x={2}
                y={Math.max(2, Math.min(51, (threshY / 100) * 64 - 11))}
                width={34}
                height={11}
                rx={2}
                fill="rgba(9, 9, 11, 0.85)"
                stroke="rgba(244, 63, 94, 0.65)"
                strokeWidth="0.6"
              />
              <text
                x={19}
                y={Math.max(10, Math.min(59, (threshY / 100) * 64 - 3))}
                textAnchor="middle"
                fontSize="7.5"
                fill="#fda4af"
                fontFamily="monospace"
              >
                {options.thresholdDb}dB
              </text>
            </>
          )}
        </svg>

        <div className="flex items-center justify-between gap-2 text-[9px] text-zinc-500">
          <span className="truncate">Drag line vertically for gate</span>
          <span className="font-mono-tabular shrink-0">
            {plan.totalSilenceCount} sil · {plan.totalFillerCount} filler
          </span>
        </div>
      </div>

      {/* Threshold, Min Pause & Padding Controls */}
      <div className="space-y-1.5 text-[10px]">
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-zinc-500">Threshold</span>
          <input
            type="range"
            data-testid="smartcut-threshold-slider"
            aria-label="Silence threshold dB"
            min={-48}
            max={-6}
            step={1}
            value={options.thresholdDb}
            onChange={(e) =>
              onChangeOptions(
                clampSmartCutOptions({ thresholdDb: Number(e.target.value) }, options)
              )
            }
            className="flex-1 min-w-0 accent-rose-500 h-1"
          />
          <span className="w-11 text-right font-mono-tabular text-zinc-700 dark:text-zinc-300 shrink-0">
            {options.thresholdDb} dB
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-zinc-500">Min Pause</span>
          <input
            type="range"
            data-testid="smartcut-min-pause-slider"
            aria-label="Minimum silence duration ms"
            min={120}
            max={1200}
            step={20}
            value={options.minSilenceMs}
            onChange={(e) =>
              onChangeOptions(
                clampSmartCutOptions({ minSilenceMs: Number(e.target.value) }, options)
              )
            }
            className="flex-1 min-w-0 accent-amber-500 h-1"
          />
          <span className="w-11 text-right font-mono-tabular text-zinc-700 dark:text-zinc-300 shrink-0">
            {options.minSilenceMs}ms
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-zinc-500">Padding</span>
          <input
            type="range"
            data-testid="smartcut-padding-slider"
            aria-label="Speech padding ms"
            min={0}
            max={200}
            step={5}
            value={options.paddingMs}
            onChange={(e) =>
              onChangeOptions(
                clampSmartCutOptions({ paddingMs: Number(e.target.value) }, options)
              )
            }
            className="flex-1 min-w-0 accent-amber-500 h-1"
          />
          <span className="w-11 text-right font-mono-tabular text-zinc-700 dark:text-zinc-300 shrink-0">
            {options.paddingMs}ms
          </span>
        </div>
      </div>

      {/* Mode Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            data-testid="smartcut-include-silences"
            checked={options.includeSilences}
            onChange={(e) =>
              onChangeOptions(
                clampSmartCutOptions({ includeSilences: e.target.checked }, options)
              )
            }
            className="accent-rose-500"
          />
          <span className="text-zinc-600 dark:text-zinc-300">Silences</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            data-testid="smartcut-include-fillers"
            checked={options.includeFillers}
            onChange={(e) =>
              onChangeOptions(
                clampSmartCutOptions({ includeFillers: e.target.checked }, options)
              )
            }
            className="accent-amber-500"
          />
          <span className="text-zinc-600 dark:text-zinc-300">Fillers (um/uh)</span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            data-testid="smartcut-ripple-close"
            checked={options.rippleClose}
            onChange={(e) =>
              onChangeOptions(
                clampSmartCutOptions({ rippleClose: e.target.checked }, options)
              )
            }
            className="accent-amber-500"
          />
          <span className="text-zinc-600 dark:text-zinc-300">Ripple Close</span>
        </label>
      </div>

      {/* Detected Cut Segments List */}
      {plan.regions.length > 0 ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[9.5px] text-zinc-500">
            <span>Detected segments (click to audition)</span>
            {hasCustomDisabled && (
              <button
                type="button"
                onClick={onResetDisabledRegions}
                className="flex items-center gap-0.5 text-amber-500 hover:underline"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Include All</span>
              </button>
            )}
          </div>
          <div
            data-testid="smartcut-region-list"
            className="max-h-24 overflow-y-auto space-y-1 pr-0.5"
          >
            {plan.regions.map((reg) => {
              const isFiller = reg.kind === 'filler';
              return (
                <div
                  key={reg.id}
                  className={`px-1.5 py-1 rounded border text-[10px] flex items-center justify-between gap-1.5 transition-opacity ${
                    reg.enabled
                      ? isFiller
                        ? 'border-amber-500/40 bg-amber-500/10'
                        : 'border-rose-500/40 bg-rose-500/10'
                      : 'opacity-45 border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onJumpToTime(reg.globalStartMs)}
                    className="flex-1 min-w-0 text-left flex items-center gap-1.5"
                    title="Jump playhead to start of detected region"
                  >
                    <span
                      className={`px-1 rounded text-[8.5px] font-bold uppercase shrink-0 ${
                        isFiller
                          ? 'bg-amber-500/25 text-amber-400'
                          : 'bg-rose-500/25 text-rose-400'
                      }`}
                    >
                      {isFiller ? 'Filler' : 'Sil'}
                    </span>
                    <span className="truncate font-medium">{reg.label}</span>
                    <span className="font-mono-tabular text-[9px] text-zinc-500 shrink-0 ml-auto">
                      {formatTimecode(reg.globalStartMs, project.settings.fps).slice(3)}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid={`smartcut-toggle-${reg.id}`}
                    aria-label={`${reg.enabled ? 'Skip' : 'Include'} ${reg.label}`}
                    aria-pressed={reg.enabled}
                    onClick={() => onToggleRegion(reg.id)}
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      reg.enabled
                        ? 'bg-rose-500 border-rose-500 text-white'
                        : 'border-zinc-400 dark:border-zinc-700 text-transparent'
                    }`}
                  >
                    <Check className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          data-testid="smartcut-empty-hint"
          className="px-2 py-1.5 rounded border border-dashed border-zinc-200 dark:border-zinc-800 text-[10px] text-zinc-500 text-center"
        >
          No pauses or fillers matched. Raise threshold or switch to All Clips.
        </div>
      )}

      {/* One-Click Apply CTA */}
      <button
        type="button"
        data-testid="apply-smart-autocut-btn"
        disabled={plan.totalCutCount === 0}
        onClick={onApplyAutoCut}
        className="w-full py-1.5 px-2.5 rounded-md bg-rose-500 hover:bg-rose-400 disabled:bg-zinc-200 dark:disabled:bg-zinc-800 disabled:text-zinc-400 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>
          {plan.totalCutCount > 0
            ? `Apply Auto-Cut (${plan.totalCutCount} · -${(
                plan.totalSavedMs / 1000
              ).toFixed(2)}s)`
            : 'Apply Auto-Cut (0 cuts)'}
        </span>
      </button>
    </section>
  );
};
