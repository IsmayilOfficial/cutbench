import { estimateAssetBitrateMbps } from '../core/proxy';
import { makeId } from '../core/timeline';
import type { MediaAsset } from '../core/types';
import type { WaveformRequest, WaveformResponse } from '../workers/waveform.worker';

async function extractWaveformInWorker(file: File): Promise<number[]> {
  if (typeof AudioContext === 'undefined' || typeof Worker === 'undefined') {
    return [0.25, 0.55, 0.72, 0.45, 0.68, 0.5, 0.8, 0.35];
  }

  try {
    const ctx = new AudioContext();
    const buf = await file.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(buf);
    await ctx.close();

    const channel = new Float32Array(audioBuf.getChannelData(0));
    const worker = new Worker(
      new URL('../workers/waveform.worker.ts', import.meta.url),
      { type: 'module' }
    );

    return await new Promise<number[]>((resolve) => {
      const timer = setTimeout(() => {
        worker.terminate();
        resolve([0.3, 0.6, 0.8, 0.4, 0.7, 0.5, 0.9, 0.35]);
      }, 4000);

      worker.onmessage = (e: MessageEvent<WaveformResponse>) => {
        clearTimeout(timer);
        worker.terminate();
        resolve(e.data.peaks);
      };
      worker.onerror = () => {
        clearTimeout(timer);
        worker.terminate();
        resolve([0.3, 0.6, 0.8, 0.4, 0.7, 0.5, 0.9, 0.35]);
      };

      const req: WaveformRequest = {
        requestId: makeId('wf'),
        pcm: channel,
        bucketCount: 64,
      };
      worker.postMessage(req, [channel.buffer]);
    });
  } catch {
    return [0.28, 0.62, 0.78, 0.42, 0.7, 0.52, 0.84, 0.36];
  }
}

function captureVideoThumbnail(video: HTMLVideoElement): string | undefined {
  try {
    const w = Math.min(320, video.videoWidth || 320);
    const h = Math.round(w * ((video.videoHeight || 180) / (video.videoWidth || 320)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(160, w);
    canvas.height = Math.max(90, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

export async function probeMediaFile(file: File): Promise<MediaAsset> {
  const url = URL.createObjectURL(file);
  const isAudio =
    file.type.startsWith('audio/') || /\.(mp3|wav|ogg|aac|m4a)$/i.test(file.name);
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpg|jpeg|gif|webp)$/i.test(file.name);

  let durationMs = isImage ? 4000 : 5000;
  let width = 1920;
  let height = 1080;
  let thumbnailUrl: string | undefined = isImage ? url : undefined;
  let waveformPeaks: number[] = [];

  if (!isImage && !isAudio) {
    const probe = document.createElement('video');
    probe.src = url;
    probe.muted = true;
    probe.playsInline = true;
    probe.preload = 'auto';

    await new Promise<void>((res) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        probe.onloadedmetadata = null;
        probe.onloadeddata = null;
        probe.onseeked = null;
        probe.onerror = null;
        probe.pause();
        probe.removeAttribute('src');
        probe.load();
        res();
      };
      probe.onloadedmetadata = () => {
        const seekableEnd =
          probe.seekable && probe.seekable.length > 0
            ? probe.seekable.end(probe.seekable.length - 1)
            : 0;
        const resolvedSec =
          Number.isFinite(probe.duration) && probe.duration > 0
            ? probe.duration
            : Number.isFinite(seekableEnd) && seekableEnd > 0
            ? seekableEnd
            : 0;
        if (resolvedSec > 0) {
          durationMs = Math.max(250, Math.round(resolvedSec * 1000));
        }
        width = probe.videoWidth || 1920;
        height = probe.videoHeight || 1080;
        if (Number.isFinite(probe.duration) && probe.duration > 0.6) {
          probe.currentTime = Math.min(0.4, probe.duration / 3);
        }
      };
      probe.onseeked = () => {
        thumbnailUrl = captureVideoThumbnail(probe);
        finish();
      };
      probe.onloadeddata = () => {
        width = probe.videoWidth || width;
        height = probe.videoHeight || height;
        if (!thumbnailUrl) thumbnailUrl = captureVideoThumbnail(probe);
        if (!Number.isFinite(probe.duration) || probe.duration <= 0.6) {
          finish();
        }
      };
      probe.onerror = finish;
      setTimeout(finish, 3000);
    });

    waveformPeaks = await extractWaveformInWorker(file);
  } else if (isAudio) {
    const probe = document.createElement('audio');
    probe.src = url;
    await new Promise<void>((res) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        probe.onloadedmetadata = null;
        probe.onerror = null;
        probe.removeAttribute('src');
        probe.load();
        res();
      };
      probe.onloadedmetadata = () => {
        if (Number.isFinite(probe.duration) && probe.duration > 0) {
          durationMs = Math.round(probe.duration * 1000);
        }
        finish();
      };
      probe.onerror = finish;
      setTimeout(finish, 2500);
    });
    waveformPeaks = await extractWaveformInWorker(file);
  } else if (isImage) {
    const img = new Image();
    img.src = url;
    await new Promise<void>((res) => {
      img.onload = () => {
        width = img.naturalWidth || 1920;
        height = img.naturalHeight || 1080;
        res();
      };
      img.onerror = () => res();
    });
  }

  const estimatedBitrateMbps = !isImage
    ? estimateAssetBitrateMbps(file.size, durationMs)
    : undefined;

  return {
    id: makeId('media'),
    name: file.name,
    kind: isAudio ? 'audio' : isImage ? 'image' : 'video',
    sourceUrl: url,
    thumbnailUrl,
    durationMs,
    width,
    height,
    fps: 30,
    hasAudio: !isImage,
    waveformPeaks,
    fileSizeBytes: file.size,
    estimatedBitrateMbps,
    proxyStatus: 'none',
  };
}
