import React from 'react';
import { CheckCircle2, Download, X, XCircle } from 'lucide-react';
import type { ExportConfig, ExportJob } from '../core/types';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultWidth: number;
  defaultHeight: number;
  defaultFps: 24 | 30 | 60;
  jobs: ExportJob[];
  onStartExport: (config: ExportConfig) => void;
  onCancelJob: (jobId: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  defaultWidth,
  defaultHeight,
  defaultFps,
  jobs,
  onStartExport,
  onCancelJob,
}) => {
  const [preset, setPreset] = React.useState<ExportConfig['preset']>(
    defaultHeight > defaultWidth ? 'tiktok' : 'youtube'
  );
  const [format, setFormat] = React.useState<ExportConfig['format']>('video-webm');
  const [codecLabel, setCodecLabel] =
    React.useState<ExportConfig['codecLabel']>('H.264 (NVENC/MF)');
  const [width, setWidth] = React.useState(defaultWidth);
  const [height, setHeight] = React.useState(defaultHeight);
  const [fps, setFps] = React.useState<24 | 30 | 60>(defaultFps);
  const [bitrateMbps, setBitrateMbps] = React.useState(18);
  const [normalizeLufs, setNormalizeLufs] = React.useState(true);
  const [targetLufs, setTargetLufs] = React.useState<-14 | -16>(-14);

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
            <h2 id="export-modal-title" className="font-display text-sm font-bold">
              Export Media
            </h2>
            <p className="text-xs text-zinc-500">
              No watermark · Hardware-accelerated desktop presets (NVENC / QSV / AMF)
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

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Platform Presets */}
          <div>
            <span className="block font-semibold mb-2">Delivery Preset</span>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  ['youtube', 'YouTube 1080p/4K'],
                  ['tiktok', 'TikTok 9:16'],
                  ['instagram', 'IG Reels 9:16'],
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
                onChange={(e) => setFormat(e.target.value as ExportConfig['format'])}
                className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950"
              >
                <option value="video-webm">Video (Playable WebM / VP9)</option>
                <option value="still-png">Current Frame Still (PNG)</option>
                <option value="audio-wav">Audio Only (48 kHz WAV)</option>
                <option value="image-sequence">Frame Image Sequence (JSON/PNG)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-zinc-500">Encoder Target</span>
              <select
                value={codecLabel}
                onChange={(e) =>
                  setCodecLabel(e.target.value as ExportConfig['codecLabel'])
                }
                className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950"
              >
                <option value="H.264 (NVENC/MF)">H.264 (NVENC / MediaFoundation)</option>
                <option value="H.265 (HEVC)">H.265 / HEVC (10-bit HW)</option>
                <option value="AV1 (SVT-AV1)">AV1 (SVT-AV1 / Intel Arc)</option>
                <option value="ProRes 422">ProRes 422 Intermediate</option>
                <option value="VP9 / WebM">VP9 / WebM (Browser Engine)</option>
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
                  value={bitrateMbps}
                  onChange={(e) => setBitrateMbps(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 font-mono-tabular"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={normalizeLufs}
                onChange={(e) => setNormalizeLufs(e.target.checked)}
                className="accent-amber-500"
              />
              <span>EBU R128 Loudness Normalization</span>
            </label>
            <select
              aria-label="Target LUFS"
              value={targetLufs}
              onChange={(e) => setTargetLufs(Number(e.target.value) as -14 | -16)}
              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 font-mono-tabular"
            >
              <option value={-14}>-14 LUFS (YouTube / TikTok)</option>
              <option value={-16}>-16 LUFS (Podcast / Mobile)</option>
            </select>
          </div>

          {/* Background Export Queue */}
          {jobs.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <h3 className="font-semibold">Export Queue</h3>
              <div className="space-y-2">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-medium truncate">{job.filename}</span>
                        <span className="font-mono-tabular text-[11px] text-zinc-400">
                          {job.status === 'rendering'
                            ? `${job.progress}%`
                            : job.status}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            job.status === 'error' || job.status === 'cancelled'
                              ? 'bg-red-500'
                              : 'bg-amber-500'
                          }`}
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                    </div>

                    {job.status === 'rendering' && (
                      <button
                        type="button"
                        aria-label={`Cancel ${job.filename}`}
                        onClick={() => onCancelJob(job.id)}
                        className="p-1.5 text-red-400 hover:bg-red-500/10 rounded"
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
