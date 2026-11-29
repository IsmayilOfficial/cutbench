import { getProjectDurationMs } from '../core/timeline';
import type { CutbenchProject, ExportConfig } from '../core/types';
import { encodeWavFromProject } from './audioEngine';
import { type MediaElementCache, renderProjectFrame } from './compositor';

export async function runExportJob(
  project: CutbenchProject,
  config: ExportConfig,
  playheadMs: number,
  mediaCache: MediaElementCache,
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; filename: string }> {
  const safeBase = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'cutbench-export';
  const durationMs = getProjectDurationMs(project.clips);

  if (config.format === 'still-png') {
    onProgress(35);
    const canvas = document.createElement('canvas');
    canvas.width = config.width;
    canvas.height = config.height;
    const ctx = canvas.getContext('2d')!;
    renderProjectFrame(ctx, project, playheadMs, mediaCache, { safeZone: 'none' });
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG still'))),
        'image/png'
      );
    });
    onProgress(100);
    return { blob, filename: `${safeBase}-still.png` };
  }

  if (config.format === 'audio-wav') {
    onProgress(40);
    const blob = encodeWavFromProject(project, durationMs);
    onProgress(100);
    return { blob, filename: `${safeBase}-audio.wav` };
  }

  if (config.format === 'image-sequence') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(1280, config.width);
    canvas.height = Math.min(720, config.height);
    const ctx = canvas.getContext('2d')!;
    const frameCount = 8;
    const frames: Array<{ timeMs: number; dataUrl: string }> = [];
    for (let i = 0; i < frameCount; i++) {
      if (signal.aborted) throw new Error('Export cancelled');
      const t = (i / (frameCount - 1)) * durationMs;
      renderProjectFrame(ctx, project, t, mediaCache, { safeZone: 'none' });
      frames.push({ timeMs: Math.round(t), dataUrl: canvas.toDataURL('image/png') });
      onProgress(Math.round(((i + 1) / frameCount) * 100));
      await new Promise((r) => setTimeout(r, 40));
    }
    const blob = new Blob([JSON.stringify({ frames }, null, 2)], {
      type: 'application/json',
    });
    return { blob, filename: `${safeBase}-sequence.json` };
  }

  // Video export via Canvas.captureStream + MediaRecorder (real playable WebM video, zero watermark)
  const canvas = document.createElement('canvas');
  // Cap live browser capture canvas dimensions smoothly while preserving exact aspect ratio
  const scale = config.width > 1920 ? 1920 / config.width : 1;
  canvas.width = Math.round(config.width * scale);
  canvas.height = Math.round(config.height * scale);
  const ctx = canvas.getContext('2d')!;

  const stream = canvas.captureStream(Math.min(30, config.fps));
  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType =
    mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ??
    'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: config.bitrateMbps * 1_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const exportDurationMs = Math.min(durationMs, 12000);
  const stepMs = 1000 / Math.min(30, config.fps);
  recorder.start(150);

  for (let t = 0; t <= exportDurationMs; t += stepMs) {
    if (signal.aborted) {
      recorder.stop();
      throw new Error('Export cancelled');
    }
    renderProjectFrame(ctx, project, t, mediaCache, { safeZone: 'none' });
    onProgress(Math.min(96, Math.round((t / exportDurationMs) * 96)));
    await new Promise((r) => setTimeout(r, Math.max(16, stepMs * 0.45)));
  }

  const blob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.stop();
  });

  onProgress(100);
  return { blob, filename: `${safeBase}.webm` };
}
