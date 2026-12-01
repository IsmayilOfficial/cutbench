import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';
import { Mp4TimestampNormalizer, type NormalizedMuxSample } from '../core/muxerTiming';
import { computeProxyDimensions, PROXY_TARGET_BITRATE_BPS } from '../core/proxy';
import { isSafeMediaUrl } from '../core/timeline';
import type { MediaAsset } from '../core/types';

export interface GeneratedProxyResult {
  proxyUrl: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  codecUsed: string;
}

interface ProxyEncoderCandidate {
  codec: string;
  container: 'mp4' | 'webm';
  label: string;
  hardwareAcceleration?: HardwareAcceleration;
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function selectProxyVideoCodec(
  width: number,
  height: number,
  fps: number
): Promise<ProxyEncoderCandidate | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  const candidates: ProxyEncoderCandidate[] = [
    { codec: 'avc1.42001f', container: 'mp4', label: 'H.264 540p Proxy', hardwareAcceleration: 'prefer-hardware' },
    { codec: 'avc1.42002a', container: 'mp4', label: 'H.264 540p Proxy', hardwareAcceleration: 'prefer-hardware' },
    { codec: 'avc1.42001f', container: 'mp4', label: 'H.264 540p Proxy' },
    { codec: 'avc1.42002a', container: 'mp4', label: 'H.264 540p Proxy' },
    { codec: 'vp8', container: 'webm', label: 'VP8 540p Proxy' },
    { codec: 'vp09.00.10.08', container: 'webm', label: 'VP9 540p Proxy' },
  ];

  for (const cand of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: cand.codec,
        width,
        height,
        bitrate: PROXY_TARGET_BITRATE_BPS,
        framerate: fps,
        latencyMode: 'realtime',
        hardwareAcceleration: cand.hardwareAcceleration,
      });
      if (support.supported) return cand;
    } catch {
      // Try next proxy candidate
    }
  }
  return null;
}

async function generateImageProxy(
  asset: MediaAsset,
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<GeneratedProxyResult> {
  if (signal.aborted) throw new Error('Proxy generation cancelled');
  onProgress(15);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = asset.sourceUrl;

  await new Promise<void>((resolve, reject) => {
    if (img.complete && img.naturalWidth > 0) {
      resolve();
      return;
    }
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load high-res image for proxy generation'));
  });

  if (signal.aborted) throw new Error('Proxy generation cancelled');
  onProgress(50);

  const dims = computeProxyDimensions(
    img.naturalWidth || asset.width,
    img.naturalHeight || asset.height
  );

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas for image proxy');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, 0, 0, dims.width, dims.height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode proxy image'))),
      'image/jpeg',
      0.82
    );
  });

  onProgress(100);
  return {
    proxyUrl: URL.createObjectURL(blob),
    width: dims.width,
    height: dims.height,
    fileSizeBytes: blob.size,
    codecUsed: 'JPEG 540p Proxy',
  };
}

async function seekVideoToTime(video: HTMLVideoElement, targetSec: number): Promise<void> {
  const seekableEnd =
    video.seekable && video.seekable.length > 0
      ? video.seekable.end(video.seekable.length - 1)
      : 0;
  const maxDur =
    Number.isFinite(video.duration) && video.duration > 0
      ? video.duration
      : Number.isFinite(seekableEnd) && seekableEnd > 0
      ? seekableEnd
      : targetSec;
  const safeMax = maxDur > 0.04 ? maxDur - 0.02 : maxDur;
  const clamped = Math.max(0, Math.min(safeMax, targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.008 && video.readyState >= 2) {
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', finish);
      resolve();
    };
    video.addEventListener('seeked', finish, { once: true });
    video.currentTime = clamped;
    setTimeout(finish, 350);
  });
}

async function encodeProxyWithMediaRecorder(
  video: HTMLVideoElement,
  width: number,
  height: number,
  fps: number,
  durationMs: number,
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<GeneratedProxyResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Neither WebCodecs VideoEncoder nor MediaRecorder is available for proxy encoding');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize proxy canvas context');

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
    ? 'video/webm;codecs=vp8'
    : 'video/webm';
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: PROXY_TARGET_BITRATE_BPS,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
  });

  recorder.start(200);
  const totalFrames = Math.max(2, Math.min(480, Math.ceil((durationMs / 1000) * fps)));
  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      recorder.stop();
      throw new Error('Proxy generation cancelled');
    }
    const sec = (i / Math.max(1, totalFrames - 1)) * (durationMs / 1000);
    await seekVideoToTime(video, sec);
    ctx.drawImage(video, 0, 0, width, height);
    onProgress(Math.min(92, 10 + Math.round(((i + 1) / totalFrames) * 82)));
    await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
  }

  recorder.stop();
  const blob = await stopped;
  onProgress(100);
  return {
    proxyUrl: URL.createObjectURL(blob),
    width,
    height,
    fileSizeBytes: blob.size,
    codecUsed: 'WebM 540p Fallback Proxy',
  };
}

/**
 * Generates a lightweight 540p low-bitrate proxy file locally in the background
 * for high-bitrate or 4K+ assets without altering the original source media.
 */
export async function generateAssetProxy(
  asset: MediaAsset,
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<GeneratedProxyResult> {
  if (!asset.sourceUrl || !isSafeMediaUrl(asset.sourceUrl)) {
    throw new Error('Asset has no safe local media URL for proxy generation');
  }

  if (asset.kind === 'image') {
    return generateImageProxy(asset, onProgress, signal);
  }

  if (asset.kind !== 'video') {
    throw new Error('Proxy generation only applies to video and high-resolution image assets');
  }

  onProgress(4);
  const video = document.createElement('video');
  video.src = asset.sourceUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      if (video.readyState >= 2) {
        resolve();
        return;
      }
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error(`Unable to decode source video "${asset.name}" for proxy generation`));
      };
      const timer = setTimeout(() => {
        cleanup();
        if (video.readyState >= 1) resolve();
        else reject(new Error(`Timed out loading "${asset.name}" for proxy transcoding`));
      }, 6000);
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('error', onErr);
      };
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('error', onErr);
    });

    if (signal.aborted) throw new Error('Proxy generation cancelled');

    const srcWidth = video.videoWidth || asset.width || 3840;
    const srcHeight = video.videoHeight || asset.height || 2160;
    const seekableEnd =
      video.seekable && video.seekable.length > 0
        ? video.seekable.end(video.seekable.length - 1)
        : 0;
    const durationMs =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 1000)
        : Number.isFinite(seekableEnd) && seekableEnd > 0
        ? Math.max(250, Math.round(seekableEnd * 1000))
        : asset.durationMs;

    const dims = computeProxyDimensions(srcWidth, srcHeight);
    const proxyFps = Math.min(24, Math.max(15, Math.round((asset.fps || 30) * 0.8)));

    const candidate = await selectProxyVideoCodec(dims.width, dims.height, proxyFps);
    if (!candidate) {
      return await encodeProxyWithMediaRecorder(
        video,
        dims.width,
        dims.height,
        proxyFps,
        durationMs,
        onProgress,
        signal
      );
    }

    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to initialize canvas context for proxy encoder');

    const isMp4 = candidate.container === 'mp4';
    const mp4Target = isMp4 ? new Mp4Target() : null;
    const webmTarget = !isMp4 ? new WebmTarget() : null;

    const mp4Muxer = mp4Target
      ? new Mp4Muxer({
          target: mp4Target,
          video: {
            codec: 'avc',
            width: dims.width,
            height: dims.height,
            frameRate: proxyFps,
          },
          fastStart: 'in-memory',
          firstTimestampBehavior: 'offset',
        })
      : null;

    const webmMuxer = webmTarget
      ? new WebmMuxer({
          target: webmTarget,
          video: {
            codec: candidate.codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8',
            width: dims.width,
            height: dims.height,
            frameRate: proxyFps,
          },
        })
      : null;

    const normalizer = new Mp4TimestampNormalizer();
    let encoderError: Error | null = null;

    const writeMp4Sample = (sample: NormalizedMuxSample) => {
      mp4Muxer?.addVideoChunkRaw(
        sample.data,
        sample.type,
        sample.timestampUs,
        sample.durationUs,
        sample.meta,
        sample.compositionTimeOffsetUs
      );
    };

    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (mp4Muxer) {
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          const ready = normalizer.pushChunk({
            data: bytes,
            type: chunk.type,
            timestampUs: chunk.timestamp,
            durationUs: chunk.duration ?? Math.round(1_000_000 / proxyFps),
            meta,
          });
          for (const sample of ready) writeMp4Sample(sample);
        } else {
          webmMuxer?.addVideoChunk(chunk, meta);
        }
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    encoder.configure({
      codec: candidate.codec,
      width: dims.width,
      height: dims.height,
      bitrate: PROXY_TARGET_BITRATE_BPS,
      framerate: proxyFps,
      latencyMode: 'realtime',
      hardwareAcceleration: candidate.hardwareAcceleration,
    });

    const totalFrames = Math.max(2, Math.ceil((durationMs / 1000) * proxyFps));
    const frameDurUs = Math.round(1_000_000 / proxyFps);
    const keyframeInterval = Math.max(12, Math.round(proxyFps * 1.5));

    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        encoder.close();
        throw new Error('Proxy generation cancelled');
      }
      if (encoderError) throw encoderError;

      while (encoder.encodeQueueSize > 6) {
        if (signal.aborted) {
          encoder.close();
          throw new Error('Proxy generation cancelled');
        }
        await yieldToUi();
      }

      const sec = Math.min(durationMs / 1000, i / proxyFps);
      await seekVideoToTime(video, sec);
      ctx.drawImage(video, 0, 0, dims.width, dims.height);

      const timestampUs = i * frameDurUs;
      normalizer.recordSubmittedTimestamp(timestampUs);
      const vFrame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurUs,
      });
      encoder.encode(vFrame, { keyFrame: i % keyframeInterval === 0 });
      vFrame.close();

      onProgress(Math.min(94, 8 + Math.round(((i + 1) / totalFrames) * 86)));
      await yieldToUi();
    }

    await encoder.flush();
    encoder.close();

    if (encoderError) throw encoderError;

    if (mp4Muxer && mp4Target) {
      for (const sample of normalizer.flush()) writeMp4Sample(sample);
      mp4Muxer.finalize();
      const blob = new Blob([mp4Target.buffer], { type: 'video/mp4' });
      onProgress(100);
      return {
        proxyUrl: URL.createObjectURL(blob),
        width: dims.width,
        height: dims.height,
        fileSizeBytes: blob.size,
        codecUsed: candidate.label,
      };
    }

    if (webmMuxer && webmTarget) {
      webmMuxer.finalize();
      const blob = new Blob([webmTarget.buffer], { type: 'video/webm' });
      onProgress(100);
      return {
        proxyUrl: URL.createObjectURL(blob),
        width: dims.width,
        height: dims.height,
        fileSizeBytes: blob.size,
        codecUsed: candidate.label,
      };
    }

    throw new Error('Proxy muxer failed to finalize output buffer');
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}
