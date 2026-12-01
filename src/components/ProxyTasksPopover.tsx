import React from 'react';
import { CheckCircle2, Cpu, Loader2, RotateCw, X, AlertCircle } from 'lucide-react';
import type { ProjectSettings, ProxyJob } from '../core/types';

interface ProxyTasksPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  jobs: ProxyJob[];
  proxyMode: ProjectSettings['proxyMode'];
  onChangeProxyMode: (mode: ProjectSettings['proxyMode']) => void;
  onCancelJob: (jobId: string) => void;
  onRetryJob: (mediaId: string) => void;
  onClearFinished: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ProxyTasksPopover: React.FC<ProxyTasksPopoverProps> = ({
  isOpen,
  onClose,
  jobs,
  proxyMode,
  onChangeProxyMode,
  onCancelJob,
  onRetryJob,
  onClearFinished,
}) => {
  if (!isOpen) return null;

  const hasFinished = jobs.some(
    (j) => j.status === 'completed' || j.status === 'cancelled' || j.status === 'error'
  );

  return (
    <div
      role="dialog"
      aria-label="Background proxy generator queue"
      data-testid="proxy-queue-popover"
      className="absolute right-0 top-10 w-88 z-50 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl p-3 space-y-2.5 text-left"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-amber-500" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Background 4K Proxies
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Auto proxy generation mode"
            value={proxyMode}
            onChange={(e) => onChangeProxyMode(e.target.value as ProjectSettings['proxyMode'])}
            className="h-6 px-1.5 text-[10px] rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 outline-none focus:border-amber-500"
          >
            <option value="auto">Auto (4K / ≥20M)</option>
            <option value="always">Always Low-Res</option>
            <option value="off">Off</option>
          </select>
          <button
            type="button"
            aria-label="Close proxy queue"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {jobs.length === 0 ? (
        <p className="text-[11px] text-zinc-500 leading-relaxed py-1">
          Imported 4K+ or high-bitrate (≥20 Mbps) assets automatically transcode to 540p editing
          proxies in the background. Exports always use original sources.
        </p>
      ) : (
        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
          {jobs.map((job) => (
            <div
              key={job.id}
              data-testid={`proxy-job-${job.mediaId}`}
              className="rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-2 space-y-1"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-zinc-800 dark:text-zinc-100 truncate">
                    {job.assetName}
                  </p>
                  <p className="text-[10px] text-zinc-500 font-mono-tabular">
                    {job.sourceWidth}×{job.sourceHeight} → {job.targetWidth}×{job.targetHeight}
                    {job.estimatedBitrateMbps ? ` · ${job.estimatedBitrateMbps} Mbps` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {job.status === 'generating' && (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-amber-500 animate-spin" />
                      <span className="text-[10px] font-mono-tabular text-amber-500">
                        {job.progress}%
                      </span>
                      <button
                        type="button"
                        aria-label={`Cancel proxy for ${job.assetName}`}
                        onClick={() => onCancelJob(job.id)}
                        className="p-0.5 rounded text-zinc-400 hover:text-red-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  {job.status === 'queued' && (
                    <>
                      <span className="text-[10px] text-zinc-400">Queued</span>
                      <button
                        type="button"
                        aria-label={`Cancel queued proxy for ${job.assetName}`}
                        onClick={() => onCancelJob(job.id)}
                        className="p-0.5 rounded text-zinc-400 hover:text-red-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  {job.status === 'completed' && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-500 font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{formatBytes(job.proxySizeBytes) || '540p'}</span>
                    </span>
                  )}
                  {(job.status === 'error' || job.status === 'cancelled') && (
                    <button
                      type="button"
                      aria-label={`Retry proxy for ${job.assetName}`}
                      onClick={() => onRetryJob(job.mediaId)}
                      className="inline-flex items-center gap-1 text-[10px] text-amber-500 hover:text-amber-400"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>

              {(job.status === 'generating' || job.status === 'queued') && (
                <div className="h-1 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${Math.max(4, job.progress)}%` }}
                  />
                </div>
              )}

              {job.status === 'completed' && job.codecUsed && (
                <p className="text-[10px] text-zinc-500">{job.codecUsed}</p>
              )}
              {job.status === 'error' && job.errorMessage && (
                <p className="text-[10px] text-red-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span className="truncate">{job.errorMessage}</span>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {hasFinished && (
        <div className="pt-1 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
          <button
            type="button"
            onClick={onClearFinished}
            className="text-[10px] text-zinc-400 hover:text-zinc-200"
          >
            Clear finished
          </button>
        </div>
      )}
    </div>
  );
};
