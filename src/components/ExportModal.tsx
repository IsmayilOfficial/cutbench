import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { resolveExportRangeMs, type WorkAreaRange } from '../core/timeline';
import type { ExportConfig, ExportJob } from '../core/types';
import { type CodecSupportSummary, detectCodecSupport } from '../engine/webcodecsExporter';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultWidth: number;
  defaultHeight: number;
  defaultFps: 24 | 30 | 60;
  projectDurationMs: number;
  workArea: WorkAreaRange | null;
  jobs: ExportJob[];
  onStartExport: (config: ExportConfig) => void;
  onCancelJob: (jobId: string) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  defaultWidth,
  defaultHeight,
  defaultFps,
  projectDurationMs,
  workArea,
  jobs,
  onStartExport,
  onCancelJob,
}) => {
  const [preset, setPreset] = React.useState<ExportConfig['preset']>(
    defaultHeight > defaultWidth ? 'tiktok' : 'youtube'
  );
  const [format, setFormat] = React.useState<ExportConfig['format']>('video-mp4');
  const [codecLabel, setCodecLabel] =
    React.useState<ExportConfig['codecLabel']>('H.264 (NVENC/MF)');
  const [codecSupport, setCodecSupport] = React.useState<CodecSupportSummary | null>(null);
  const [width, setWidth] = React.useState(defaultWidth);
  const [height, setHeight] = React.useState(defaultHeight);
  const [fps, setFps] = React.useState<24 | 30 | 60>(defaultFps);
  const [bitrateMbps, setBitrateMbps] = React.useState(18);
  const [normalizeLufs, setNormalizeLufs] = React.useState(true);
  const [targetLufs, setTargetLufs] = React.useState<-14 | -16>(-14);
  const [rangeMode, setRangeMode] = React.useState<'full' | 'work-area' | 'custom'>(
    workArea ? 'work-area' : 'full'
  );
  const [customStartSec, setCustomStartSec] = React.useState(0);
  const [customEndSec, setCustomEndSec] = React.useState(
    Number((Math.max(1000, projectDurationMs) / 1000).toFixed(2))
  );
  const [gifFps, setGifFps] = React.useState<8 | 10 | 12 | 15 | 24>(12);
  const [gifWidth, setGifWidth] = React.useState<320 | 480 | 640 | 720>(480);
  const [gifLoop, setGifLoop] = React.useState(true);

  React.useEffect(() => {
    if (!isOpen) return;
    if (workArea) {
      setRangeMode('work-area');
      setCustomStartSec(Number((workArea.inMs / 1000).toFixed(2)));
      setCustomEndSec(Number((workArea.outMs / 1000).toFixed(2)));
    } else {
      setRangeMode((prev) => (prev === 'work-area' ? 'full' : prev));
      setCustomEndSec(Number((Math.max(1000, projectDurationMs) / 1000).toFixed(2)));
    }
    void detectCodecSupport().then((sup) => {
      setCodecSupport(sup);
      if (!sup.webcodecsVideoMp4 && sup.webcodecsVideoWebm) {
        setFormat((prev) => (prev === 'video-mp4' ? 'video-webm' : prev));
        setCodecLabel((prev) => (prev === 'H.264 (NVENC/MF)' ? 'VP9 / WebM' : prev));
      }
    });
  }, [isOpen, workArea, projectDurationMs]);

  React.useEffect(() => {
    setWidth(defaultWidth);
    setHeight(defaultHeight);
    setFps(defaultFps);
    setPreset(
      defaultHeight > defaultWidth
        ? 'tiktok'
        : defaultWidth === defaultHeight
        ? 'custom'
        : 'youtube'
    );
  }, [defaultWidth, defaultHeight, defaultFps]);

  if (!isOpen) return null;

  const applyPreset = (p: ExportConfig['preset']) => {
    setPreset(p);
    if (p === 'tiktok') {
      setWidth(1080);
      setHeight(1920);
      setFps(60);
      setBitrateMbps(16);
      setTargetLufs(-14);
    } else if (p === 'instagram') {
      setWidth(1080);
      setHeight(1920);
      setFps(30);
      setBitrateMbps(14);
      setTargetLufs(-14);
    } else if (p === 'youtube') {
      setWidth(1920);
      setHeight(1080);
      setFps(60);
      setBitrateMbps(24);
      setTargetLufs(-14);
    }
  };

  const isVideoFormat = format === 'video-mp4' || format === 'video-webm';
  const resolvedRange = resolveExportRangeMs(
    projectDurationMs,
    workArea?.inMs ?? null,
    workArea?.outMs ?? null,
    rangeMode,
    Math.round(customStartSec * 1000),
    Math.round(customEndSec * 1000)
  );
  const estimatedFrames =
    format === 'image-gif'
      ? Math.min(300, Math.max(2, Math.round((resolvedRange.durationMs / 1000) * gifFps)))
      : Math.max(1, Math.round((resolvedRange.durationMs / 1000) * fps));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="export-modal-title" className="font-display text-sm font-bold">
                Export Media
              </h2>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-semibold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                No Watermark
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Client-side WebCodecs background queue · Up to 4K 60fps · LUFS audio mixdown
            </p>
          </div>
          <button
            type="button"
            aria-label="Close export dialog"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Platform Presets */}
          <div>
            <span className="block font-semibold mb-2">Delivery Preset</span>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  ['youtube', 'YouTube 1080p/4K'],
                  ['tiktok', 'TikTok 9:16'],
                  ['instagram', 'Instagram 9:16'],
                  ['custom', 'Custom'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyPreset(id)}
                  className={`py-2 px-2.5 rounded-md border font-medium text-center transition-colors ${
                    preset === id
                      ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                      : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="space-y-1">
              <span className="font-medium text-zinc-500">Output Format</span>
              <select
                value={format}
                onChange={(e) => {
                  const next = e.target.value as ExportConfig['format'];
                  setFormat(next);
                  if (next === 'video-webm' && codecLabel === 'H.264 (NVENC/MF)') {
                    setCodecLabel('VP9 / WebM');
                  } else if (next === 'video-mp4' && codecLabel === 'VP9 / WebM') {
                    setCodecLabel('H.264 (NVENC/MF)');
                  }
                }}
                className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950"
              >
                <option value="video-mp4">MP4 Video (H.264 + AAC · mp4-muxer)</option>
                <option value="video-webm">WebM Video (VP9 / AV1 + Opus · webm-muxer)</option>
                <option value="image-gif">Animated GIF (GIF89a Palette)</option>
                <option value="audio-wav">Audio Only (48 kHz Stereo WAV)</option>
                <option value="still-png">Current Frame Still (PNG)</option>
                <option value="image-sequence">Frame Sequence (JSON/PNG)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-zinc-500">Encoder Target</span>
              <select
                value={codecLabel}
                disabled={!isVideoFormat}
                onChange={(e) =>
                  setCodecLabel(e.target.value as ExportConfig['codecLabel'])
                }
                className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 disabled:opacity-50"
              >
                <option value="H.264 (NVENC/MF)">H.264 (HW Accelerated if available)</option>
                <option value="VP9 / WebM">VP9 (WebCodecs Fallback)</option>
                <option value="AV1 (SVT-AV1)">AV1 (WebCodecs / Fallback)</option>
                <option value="H.265 (HEVC)">H.265 / HEVC (Fallback → H.264/VP9)</option>
                <option value="ProRes 422">ProRes 422 (Fallback → H.264/VP9)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-zinc-500">Resolution</span>
              <select
                value={`${width}x${height}`}
                onChange={(e) => {
                  const [w, h] = e.target.value.split('x').map(Number);
                  setWidth(w);
                  setHeight(h);
                  setPreset('custom');
                }}
                className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 font-mono-tabular"
              >
                {![
                  '1280x720',
                  '1920x1080',
                  '3840x2160',
                  '1080x1920',
                  '2160x3840',
                  '1080x1080',
                ].includes(`${width}x${height}`) && (
                  <option value={`${width}x${height}`}>
                    Project Custom ({width}x{height})
                  </option>
                )}
                <option value="1280x720">720p HD (1280x720)</option>
                <option value="1920x1080">1080p Full HD (1920x1080)</option>
                <option value="3840x2160">4K UHD (3840x2160)</option>
                <option value="1080x1920">1080p Vertical (1080x1920)</option>
                <option value="2160x3840">4K Vertical (2160x3840)</option>
                <option value="1080x1080">Square (1080x1080)</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-medium text-zinc-500">Frame Rate</span>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
                  className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 font-mono-tabular"
                >
                  <option value={24}>24 fps</option>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-zinc-500">Bitrate (Mbps)</span>
                <input
                  type="number"
                  min={2}
                  max={120}
                  disabled={!isVideoFormat}
                  value={bitrateMbps}
                  onChange={(e) => setBitrateMbps(Math.max(2, Math.min(120, Number(e.target.value) || 8)))}
                  className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 font-mono-tabular disabled:opacity-50"
                />
              </label>
            </div>
          </div>

          {/* Export Range Selector */}
          {format !== 'still-png' && (
            <div className="p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Export Range</span>
                <span
                  data-testid="export-range-summary"
                  className="font-mono-tabular text-[11px] text-amber-500"
                >
                  {(resolvedRange.startMs / 1000).toFixed(2)}s – {(resolvedRange.endMs / 1000).toFixed(2)}s ({(resolvedRange.durationMs / 1000).toFixed(2)}s · {estimatedFrames}f)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['full', 'Full Timeline', false],
                    ['work-area', 'Work Area (I/O)', !workArea],
                    ['custom', 'Custom Range', false],
                  ] as const
                ).map(([id, label, isDisabled]) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`export-range-${id}`}
                    disabled={isDisabled}
                    onClick={() => setRangeMode(id)}
                    className={`py-1.5 px-2 rounded border text-[11px] font-medium disabled:opacity-40 transition-colors ${
                      rangeMode === id
                        ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {rangeMode === 'custom' && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-500">Start (seconds)</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, projectDurationMs / 1000 - 0.1)}
                      step={0.1}
                      value={customStartSec}
                      onChange={(e) => setCustomStartSec(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono-tabular"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-500">End (seconds)</span>
                    <input
                      type="number"
                      min={0.1}
                      max={projectDurationMs / 1000}
                      step={0.1}
                      value={customEndSec}
                      onChange={(e) =>
                        setCustomEndSec(
                          Math.max(0.1, Math.min(projectDurationMs / 1000, Number(e.target.value) || 0.1))
                        )
                      }
                      className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono-tabular"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Configurable GIF Settings */}
          {format === 'image-gif' && (
            <div
              data-testid="export-gif-options"
              className="p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 grid grid-cols-3 gap-3 items-end"
            >
              <label className="space-y-1">
                <span className="text-[10px] font-medium text-zinc-500">GIF Frame Rate</span>
                <select
                  aria-label="GIF Frame Rate"
                  value={gifFps}
                  onChange={(e) => setGifFps(Number(e.target.value) as 8 | 10 | 12 | 15 | 24)}
                  className="w-full px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono-tabular"
                >
                  <option value={8}>8 fps</option>
                  <option value={10}>10 fps</option>
                  <option value={12}>12 fps</option>
                  <option value={15}>15 fps</option>
                  <option value={24}>24 fps</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-medium text-zinc-500">GIF Max Width</span>
                <select
                  aria-label="GIF Max Width"
                  value={gifWidth}
                  onChange={(e) => setGifWidth(Number(e.target.value) as 320 | 480 | 640 | 720)}
                  className="w-full px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono-tabular"
                >
                  <option value={320}>320 px</option>
                  <option value={480}>480 px</option>
                  <option value={640}>640 px</option>
                  <option value={720}>720 px</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pb-1.5">
                <input
                  type="checkbox"
                  checked={gifLoop}
                  onChange={(e) => setGifLoop(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Loop forever</span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-between p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={normalizeLufs}
                onChange={(e) => setNormalizeLufs(e.target.checked)}
                className="accent-amber-500"
              />
              <span>EBU R128 Audio Mixdown &amp; LUFS Normalization</span>
            </label>
            <select
              aria-label="Target LUFS"
              disabled={!normalizeLufs}
              value={targetLufs}
              onChange={(e) => setTargetLufs(Number(e.target.value) as -14 | -16)}
              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono-tabular disabled:opacity-50"
            >
              <option value={-14}>-14 LUFS (YouTube / TikTok)</option>
              <option value={-16}>-16 LUFS (Podcast / Mobile)</option>
            </select>
          </div>

          {codecSupport && (
            <div
              data-testid="hardware-capability-banner"
              className="p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-[11px] text-zinc-500 flex flex-wrap items-center justify-between gap-2"
            >
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Hardware Capability:</span>
                <strong className="text-zinc-800 dark:text-zinc-200">
                  {codecSupport.capabilitySummary}
                </strong>
              </span>
              <span className="text-[10px] text-zinc-400">
                {codecSupport.hardwareH264
                  ? 'GPU H.264 active · VP9/AV1 fallback ready'
                  : 'Software WebCodecs / MediaRecorder fallback active'}
              </span>
            </div>
          )}

          {/* Background Export Queue */}
          {jobs.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <h3 className="font-semibold">Background Export Queue ({jobs.length})</h3>
              <div className="space-y-2">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between mb-1 gap-2">
                          <span className="font-medium truncate">
                            {job.filename}
                            {job.codecUsed ? (
                              <span className="ml-2 text-[10px] text-zinc-400 font-normal">
                                [{job.codecUsed}]
                              </span>
                            ) : null}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-zinc-400 shrink-0">
                            {job.status === 'rendering'
                              ? `${job.progress}%`
                              : job.status === 'completed' && job.fileSizeBytes
                              ? `completed · ${formatBytes(job.fileSizeBytes)}`
                              : job.status}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              job.status === 'error' || job.status === 'cancelled'
                                ? 'bg-red-500'
                                : job.status === 'completed'
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                            }`}
                            style={{ width: `${job.progress}%` }}
                          />
                        </div>
                      </div>

                      {(job.status === 'rendering' || job.status === 'queued') && (
                        <button
                          type="button"
                          aria-label={`Cancel ${job.filename}`}
                          onClick={() => onCancelJob(job.id)}
                          className="p-1.5 text-red-400 hover:bg-red-500/10 rounded shrink-0"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}

                      {job.status === 'completed' && job.downloadUrl && (
                        <a
                          href={job.downloadUrl}
                          download={job.filename}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1 shrink-0"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                      )}
                    </div>

                    {job.fallbackNotice && (
                      <p className="text-[10px] text-amber-400 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{job.fallbackNotice}</span>
                      </p>
                    )}

                    {job.status === 'error' && job.errorMessage && (
                      <p className="text-[10px] text-red-400">{job.errorMessage}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2 bg-zinc-50 dark:bg-zinc-950">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() =>
              onStartExport({
                preset,
                format,
                codecLabel,
                width,
                height,
                fps,
                bitrateMbps,
                normalizeLufs,
                targetLufs,
                rangeMode,
                rangeStartMs: rangeMode === 'custom' ? Math.round(customStartSec * 1000) : undefined,
                rangeEndMs: rangeMode === 'custom' ? Math.round(customEndSec * 1000) : undefined,
                gifFps: format === 'image-gif' ? gifFps : undefined,
                gifWidth: format === 'image-gif' ? gifWidth : undefined,
                gifLoop: format === 'image-gif' ? gifLoop : undefined,
              })
            }
            className="px-4 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Add to Export Queue</span>
          </button>
        </div>
      </div>
    </div>
  );
};
