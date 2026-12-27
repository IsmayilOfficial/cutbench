import { encodeGif89a, type GifFrameInput } from '../core/gifEncoder';
import { getProjectDurationMs, resolveExportRangeMs } from '../core/timeline';
import type { CutbenchProject, ExportConfig } from '../core/types';
import { encodeMixedWavFromProject } from './audioEngine';
import { type MediaElementCache, renderProjectFrame } from './compositor';
import { exportWithWebCodecs } from './webcodecsExporter';

export interface ExportResult {
  blob: Blob;
  filename: string;
  codecUsed?: string;
  fallbackNotice?: string;
}

export async function runExportJob(
  project: CutbenchProject,
  config: ExportConfig,
  playheadMs: number,
  mediaCache: MediaElementCache,
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<ExportResult> {
  const safeBase = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'cutbench-export';
  const projectDurationMs = getProjectDurationMs(project.clips);
  const range = resolveExportRangeMs(
    projectDurationMs,
    project.settings.workAreaInMs,
    project.settings.workAreaOutMs,
    config.rangeMode,
    config.rangeStartMs,
    config.rangeEndMs
  );
  const rangeSuffix = range.isSubRange ? '-range' : '';
  const durationMs = range.durationMs;

  if (config.format === 'still-png') {
    onProgress(35);
    const canvas = document.createElement('canvas');
    canvas.width = config.width;
    canvas.height = config.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to initialize 2D canvas context for PNG export.');
    renderProjectFrame(ctx, project, playheadMs, mediaCache, {
      safeZone: 'none',
      preferOriginalSource: true,
    });
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG still'))),
        'image/png'
      );
    });
    onProgress(100);
    return { blob, filename: `${safeBase}-still.png`, codecUsed: 'PNG Lossless' };
  }

  if (config.format === 'audio-wav') {
    onProgress(30);
    const blob = await encodeMixedWavFromProject(
      project,
      durationMs,
      config.normalizeLufs,
      config.targetLufs,
      range.startMs
    );
    onProgress(100);
    return {
      blob,
      filename: `${safeBase}${rangeSuffix}-audio.wav`,
      codecUsed: config.normalizeLufs
        ? `48 kHz PCM (${config.targetLufs} LUFS)${range.isSubRange ? ` · ${(durationMs / 1000).toFixed(1)}s` : ''}`
        : '48 kHz PCM Unnormalized',
    };
  }

  if (config.format === 'image-gif') {
    const maxW = config.gifWidth ?? 480;
    const aspect = config.width / Math.max(1, config.height);
    const gifW = aspect >= 1 ? maxW : Math.max(120, Math.round(maxW * aspect));
    const gifH = aspect >= 1 ? Math.max(120, Math.round(maxW / aspect)) : maxW;
    const canvas = document.createElement('canvas');
    canvas.width = gifW;
    canvas.height = gifH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Unable to initialize canvas for GIF export.');

    const gifFps = config.gifFps ?? Math.min(12, config.fps);
    const gifLoop = config.gifLoop ?? true;
    const rawFrameCount = Math.max(2, Math.round((durationMs / 1000) * gifFps));
    const MAX_GIF_FRAMES = 300;
    const frameCount = Math.min(MAX_GIF_FRAMES, rawFrameCount);
    const frames: GifFrameInput[] = [];

    for (let i = 0; i < frameCount; i++) {
      if (signal.aborted) throw new Error('Export cancelled');
      const tMs = range.startMs + (i / Math.max(1, frameCount - 1)) * durationMs;
      renderProjectFrame(ctx, project, tMs, mediaCache, {
        safeZone: 'none',
        preferOriginalSource: true,
      });
      const imgData = ctx.getImageData(0, 0, gifW, gifH);
      frames.push({ width: gifW, height: gifH, data: imgData.data });
      onProgress(Math.min(88, Math.round(((i + 1) / frameCount) * 88)));
      if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    const delayCs = Math.round(100 / gifFps);
    const gifBytes = encodeGif89a(frames, delayCs, gifLoop);
    onProgress(100);
    return {
      blob: new Blob([gifBytes.buffer as ArrayBuffer], { type: 'image/gif' }),
      filename: `${safeBase}${rangeSuffix}.gif`,
      codecUsed: `GIF89a (${gifW}x${gifH} @ ${gifFps}fps · ${frameCount}f${gifLoop ? ' · loop' : ''})`,
      fallbackNotice:
        rawFrameCount > MAX_GIF_FRAMES
          ? `Sampled ${MAX_GIF_FRAMES} frames from ${(durationMs / 1000).toFixed(1)}s range to keep memory bounded`
          : undefined,
    };
  }

  if (config.format === 'image-sequence') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1280, config.width);
    canvas.height = Math.min(720, config.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to initialize canvas for sequence export.');
    const frameCount = Math.max(4, Math.min(32, Math.round((durationMs / 1000) * 2)));
    const frames: Array<{ timeMs: number; dataUrl: string }> = [];
    for (let i = 0; i < frameCount; i++) {
      if (signal.aborted) throw new Error('Export cancelled');
      const t = range.startMs + (i / Math.max(1, frameCount - 1)) * durationMs;
      renderProjectFrame(ctx, project, t, mediaCache, {
        safeZone: 'none',
        preferOriginalSource: true,
      });
      frames.push({ timeMs: Math.round(t), dataUrl: canvas.toDataURL('image/png') });
      onProgress(Math.round(((i + 1) / frameCount) * 100));
      await new Promise((r) => setTimeout(r, 12));
    }
    const blob = new Blob([JSON.stringify({ range, frames }, null, 2)], {
      type: 'application/json',
    });
    return {
      blob,
      filename: `${safeBase}${rangeSuffix}-sequence.json`,
      codecUsed: `PNG Sequence Bundle (${frameCount}f)`,
    };
  }

  if (config.format === 'video-mp4' || config.format === 'video-webm') {
    const container = config.format === 'video-mp4' ? 'mp4' : 'webm';
    try {
      const webcodecsRes = await exportWithWebCodecs(
        project,
        config,
        mediaCache,
        container,
        onProgress,
        signal
      );
      if (webcodecsRes) return webcodecsRes;
    } catch (err) {
      if (signal.aborted) throw err;
      // Fall through cleanly to MediaRecorder only if WebCodecs failed to initialize/encode
    }
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error(
      'Neither WebCodecs nor MediaRecorder video encoding is supported in this browser.'
    );
  }

  // Fallback: Canvas.captureStream + MediaRecorder WebM
  const canvas = document.createElement('canvas');
  const scale = config.width > 1920 ? 1920 / config.width : 1;
  canvas.width = Math.round(config.width * scale);
  canvas.height = Math.round(config.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas for MediaRecorder fallback.');

  const stream = canvas.captureStream(Math.min(30, config.fps));
  const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mimeType) {
    throw new Error('Browser MediaRecorder does not support WebM video recording.');
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: config.bitrateMbps * 1_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const exportDurationMs = Math.min(durationMs, 30000);
  const stepMs = 1000 / Math.min(30, config.fps);
  recorder.start(150);

  for (let offset = 0; offset <= exportDurationMs; offset += stepMs) {
    if (signal.aborted) {
      recorder.stop();
      throw new Error('Export cancelled');
    }
    renderProjectFrame(ctx, project, range.startMs + offset, mediaCache, {
      safeZone: 'none',
      preferOriginalSource: true,
    });
    onProgress(Math.min(96, Math.round((offset / Math.max(1, exportDurationMs)) * 96)));
    await new Promise((r) => setTimeout(r, Math.max(16, stepMs * 0.45)));
  }

  const blob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.stop();
  });

  onProgress(100);
  return {
    blob,
    filename: `${safeBase}${rangeSuffix}.webm`,
    codecUsed: 'MediaRecorder WebM',
    fallbackNotice: 'WebCodecs hardware/software encoder unavailable; fell back to MediaRecorder WebM',
  };
}
