import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';
import { Mp4TimestampNormalizer, type NormalizedMuxSample } from '../core/muxerTiming';
import { getProjectDurationMs, resolveExportRangeMs } from '../core/timeline';
import type { CutbenchProject, ExportConfig } from '../core/types';
import { renderMixedProjectAudio } from './audioEngine';
import { type MediaElementCache, renderProjectFrame } from './compositor';

export interface CodecSupportSummary {
  webcodecsAvailable: boolean;
  hardwareH264: boolean;
  softwareH264: boolean;
  webcodecsVideoMp4: boolean;
  webcodecsVideoWebm: boolean;
  vp9: boolean;
  av1: boolean;
  webcodecsAudioAac: boolean;
  webcodecsAudioOpus: boolean;
  capabilitySummary: string;
}

export async function detectCodecSupport(): Promise<CodecSupportSummary> {
  if (typeof VideoEncoder === 'undefined') {
    return {
      webcodecsAvailable: false,
      hardwareH264: false,
      softwareH264: false,
      webcodecsVideoMp4: false,
      webcodecsVideoWebm: false,
      vp9: false,
      av1: false,
      webcodecsAudioAac: false,
      webcodecsAudioOpus: false,
      capabilitySummary: 'WebCodecs unavailable — MediaRecorder WebM fallback active.',
    };
  }

  const checkVideo = async (
    codec: string,
    hardwareAcceleration?: HardwareAcceleration
  ) => {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width: 1280,
        height: 720,
        bitrate: 4_000_000,
        framerate: 30,
        latencyMode: 'realtime',
        hardwareAcceleration,
      });
      return Boolean(res.supported);
    } catch {
      return false;
    }
  };

  const checkAudio = async (codec: string) => {
    if (typeof AudioEncoder === 'undefined') return false;
    try {
      const res = await AudioEncoder.isConfigSupported({
        codec,
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128_000,
      });
      return Boolean(res.supported);
    } catch {
      return false;
    }
  };

  const [hwH264, swH264, vp9, av1, vp8, aac, opus] = await Promise.all([
    checkVideo('avc1.42002a', 'prefer-hardware'),
    checkVideo('avc1.42001f'),
    checkVideo('vp09.00.10.08'),
    checkVideo('av01.0.04M.08'),
    checkVideo('vp8'),
    checkAudio('mp4a.40.2'),
    checkAudio('opus'),
  ]);

  const webcodecsVideoMp4 = hwH264 || swH264;
  const webcodecsVideoWebm = vp9 || av1 || vp8;

  const parts: string[] = [];
  if (hwH264) parts.push('H.264 HW');
  else if (swH264) parts.push('H.264 SW');
  if (vp9) parts.push('VP9');
  if (av1) parts.push('AV1');
  if (aac || opus) parts.push([aac ? 'AAC' : null, opus ? 'Opus' : null].filter(Boolean).join('/'));

  return {
    webcodecsAvailable: true,
    hardwareH264: hwH264,
    softwareH264: swH264,
    webcodecsVideoMp4,
    webcodecsVideoWebm,
    vp9,
    av1,
    webcodecsAudioAac: aac,
    webcodecsAudioOpus: opus,
    capabilitySummary:
      parts.length > 0
        ? `Ready: ${parts.join(' · ')}`
        : 'Hardware WebCodecs codecs unsupported — MediaRecorder fallback active.',
  };
}

interface CandidateChoice {
  codec: string;
  container: 'mp4' | 'webm';
  label: string;
  hw?: HardwareAcceleration;
  isFallback: boolean;
}

async function selectBestVideoEncoder(
  config: ExportConfig,
  requestedContainer: 'mp4' | 'webm',
  width: number,
  height: number,
  fps: number
): Promise<CandidateChoice | null> {
  const h264Candidates: CandidateChoice[] = [
    { codec: 'avc1.420033', container: 'mp4', label: 'H.264 HW', hw: 'prefer-hardware', isFallback: false },
    { codec: 'avc1.42002a', container: 'mp4', label: 'H.264 HW', hw: 'prefer-hardware', isFallback: false },
    { codec: 'avc1.420033', container: 'mp4', label: 'H.264', isFallback: false },
    { codec: 'avc1.42002a', container: 'mp4', label: 'H.264', isFallback: false },
    { codec: 'avc1.42001f', container: 'mp4', label: 'H.264 Baseline', isFallback: false },
    { codec: 'avc1.4d002a', container: 'mp4', label: 'H.264 Main', isFallback: false },
  ];
  const vp9Candidates: CandidateChoice[] = [
    { codec: 'vp09.00.10.08', container: 'webm', label: 'VP9 HW', hw: 'prefer-hardware', isFallback: requestedContainer === 'mp4' },
    { codec: 'vp09.00.10.08', container: 'webm', label: 'VP9', isFallback: requestedContainer === 'mp4' },
  ];
  const av1Candidates: CandidateChoice[] = [
    { codec: 'av01.0.08M.08', container: 'webm', label: 'AV1', isFallback: requestedContainer === 'mp4' },
    { codec: 'av01.0.04M.08', container: 'webm', label: 'AV1', isFallback: requestedContainer === 'mp4' },
  ];
  const vp8Fallback: CandidateChoice[] = [
    { codec: 'vp8', container: 'webm', label: 'VP8 Fallback', isFallback: true },
  ];

  const ordered =
    config.codecLabel === 'AV1 (SVT-AV1)'
      ? [...av1Candidates, ...vp9Candidates, ...h264Candidates, ...vp8Fallback]
      : requestedContainer === 'webm' || config.codecLabel === 'VP9 / WebM'
      ? [...vp9Candidates, ...av1Candidates, ...vp8Fallback]
      : [...h264Candidates, ...vp9Candidates, ...av1Candidates, ...vp8Fallback];

  for (const cand of ordered) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: cand.codec,
        width,
        height,
        bitrate: config.bitrateMbps * 1_000_000,
        framerate: fps,
        latencyMode: 'realtime',
        hardwareAcceleration: cand.hw,
      });
      if (support.supported) return cand;
    } catch {
      // Try next codec candidate
    }
  }
  return null;
}

async function encodeAudioTrack(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  codecString: 'mp4a.40.2' | 'opus',
  onChunk: (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void
): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return false;
  }
  try {
    const sup = await AudioEncoder.isConfigSupported({
      codec: codecString,
      numberOfChannels: 2,
      sampleRate,
      bitrate: 160_000,
    });
    if (!sup.supported) return false;
  } catch {
    return false;
  }

  let audioErr: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      if (!audioErr) onChunk(chunk, meta);
    },
    error: (err) => {
      audioErr = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: codecString,
    numberOfChannels: 2,
    sampleRate,
    bitrate: 160_000,
  });

  const frameSize = 1024;
  const totalSamples = Math.min(left.length, right.length);
  try {
    for (let offset = 0; offset < totalSamples; offset += frameSize) {
      if (audioErr) break;
      const count = Math.min(frameSize, totalSamples - offset);
      const planar = new Float32Array(count * 2);
      planar.set(left.subarray(offset, offset + count), 0);
      planar.set(right.subarray(offset, offset + count), count);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: count,
        numberOfChannels: 2,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      encoder.encode(audioData);
      audioData.close();
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }

  return audioErr === null;
}

export async function exportWithWebCodecs(
  project: CutbenchProject,
  config: ExportConfig,
  mediaCache: MediaElementCache,
  requestedContainer: 'mp4' | 'webm',
  onProgress: (pct: number) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; filename: string; codecUsed: string; fallbackNotice?: string } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const safeBase = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'cutbench-export';
  const evenW = Math.max(256, Math.min(3840, config.width & ~1));
  const evenH = Math.max(256, Math.min(3840, config.height & ~1));
  const fps = Math.max(1, Math.round(config.fps));

  const chosen = await selectBestVideoEncoder(config, requestedContainer, evenW, evenH, fps);
  if (!chosen) return null;

  const fallbackNotes: string[] = [];
  if (config.codecLabel === 'H.265 (HEVC)' || config.codecLabel === 'ProRes 422') {
    fallbackNotes.push(`${config.codecLabel} requires desktop FFmpeg; using ${chosen.label}`);
  } else if (chosen.isFallback) {
    fallbackNotes.push(`Requested codec unavailable; using ${chosen.label} (${chosen.container.toUpperCase()})`);
  }

  const projectDurationMs = getProjectDurationMs(project.clips);
  const range = resolveExportRangeMs(
    projectDurationMs,
    project.settings.workAreaInMs,
    project.settings.workAreaOutMs,
    config.rangeMode,
    config.rangeStartMs,
    config.rangeEndMs
  );
  const rangeStartMs = range.startMs;
  const durationMs = Math.min(range.durationMs, 60000);
  if (range.durationMs > 60000) {
    fallbackNotes.push('Export capped at 60s in browser memory');
  }
  const rangeSuffix = range.isSubRange ? '-range' : '';
  const audioSampleRate = project.settings.sampleRate;
  const targetAudioCodec = chosen.container === 'mp4' ? 'mp4a.40.2' : 'opus';
  const canMuxAudio =
    typeof AudioEncoder !== 'undefined' &&
    typeof AudioData !== 'undefined' &&
    (await AudioEncoder.isConfigSupported({
      codec: targetAudioCodec,
      numberOfChannels: 2,
      sampleRate: audioSampleRate,
      bitrate: 160_000,
    })
      .then((r) => Boolean(r.supported))
      .catch(() => false));

  const canvas = document.createElement('canvas');
  canvas.width = evenW;
  canvas.height = evenH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const mp4Target = chosen.container === 'mp4' ? new Mp4Target() : null;
  const webmTarget = chosen.container === 'webm' ? new WebmTarget() : null;

  const mp4Muxer = mp4Target
    ? new Mp4Muxer({
        target: mp4Target,
        video: { codec: 'avc', width: evenW, height: evenH, frameRate: fps },
        audio: canMuxAudio ? { codec: 'aac', numberOfChannels: 2, sampleRate: audioSampleRate } : undefined,
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset',
      })
    : null;

  const webmMuxer = webmTarget
    ? new WebmMuxer({
        target: webmTarget,
        video: {
          codec: chosen.codec.startsWith('av01')
            ? 'V_AV1'
            : chosen.codec.startsWith('vp09')
            ? 'V_VP9'
            : 'V_VP8',
          width: evenW,
          height: evenH,
          frameRate: fps,
        },
        audio: canMuxAudio ? { codec: 'A_OPUS', numberOfChannels: 2, sampleRate: audioSampleRate } : undefined,
        firstTimestampBehavior: 'offset',
      })
    : null;

  const mp4Normalizer = mp4Muxer ? new Mp4TimestampNormalizer(8) : null;
  let encoderError: Error | null = null;
  let lastWebmTimestampUs = -1;

  const writeMp4Samples = (samples: NormalizedMuxSample[]) => {
    if (!mp4Muxer) return;
    for (const s of samples) {
      mp4Muxer.addVideoChunkRaw(
        s.data,
        s.type,
        s.timestampUs,
        s.durationUs,
        s.meta,
        s.compositionTimeOffsetUs
      );
    }
  };

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (encoderError) return;
      try {
        if (mp4Muxer && mp4Normalizer) {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          const samples = mp4Normalizer.pushChunk({
            data,
            type: chunk.type,
            timestampUs: chunk.timestamp,
            durationUs: chunk.duration ?? Math.round(1_000_000 / fps),
            meta,
          });
          writeMp4Samples(samples);
        } else if (webmMuxer) {
          const safeTsUs =
            lastWebmTimestampUs >= 0 && chunk.timestamp <= lastWebmTimestampUs
              ? lastWebmTimestampUs + Math.round(1_000_000 / fps)
              : Math.max(0, Math.round(chunk.timestamp));
          lastWebmTimestampUs = safeTsUs;
          webmMuxer.addVideoChunk(chunk, meta, safeTsUs);
        }
      } catch (err) {
        encoderError = err instanceof Error ? err : new Error(String(err));
      }
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: chosen.codec,
    width: evenW,
    height: evenH,
    bitrate: config.bitrateMbps * 1_000_000,
    framerate: fps,
    latencyMode: 'realtime',
    hardwareAcceleration: chosen.hw,
  });

  const totalFrames = Math.max(1, Math.round((durationMs / 1000) * fps));

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) throw new Error('Export cancelled');
      if (encoderError) throw encoderError;

      const tMs = rangeStartMs + (i / fps) * 1000;
      const timestampUs = Math.round((i * 1_000_000) / fps);
      const nextTimestampUs = Math.round(((i + 1) * 1_000_000) / fps);
      const frameDurationUs = Math.max(1, nextTimestampUs - timestampUs);

      renderProjectFrame(ctx, project, tMs, mediaCache, {
        safeZone: 'none',
        preferOriginalSource: true,
      });
      mp4Normalizer?.recordSubmittedTimestamp(timestampUs);

      const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: frameDurationUs });
      encoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();

      while (encoder.encodeQueueSize > 6) {
        if (signal.aborted) throw new Error('Export cancelled');
        if (encoderError) throw encoderError;
        await new Promise((r) => setTimeout(r, 6));
      }

      onProgress(Math.min(88, Math.round(((i + 1) / totalFrames) * 88)));
      if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }

  if (encoderError) throw encoderError;

  if (mp4Muxer && mp4Normalizer) {
    writeMp4Samples(mp4Normalizer.flush());
  }

  if (canMuxAudio) {
    onProgress(92);
    const mix = await renderMixedProjectAudio(
      project,
      durationMs,
      config.normalizeLufs,
      config.targetLufs,
      rangeStartMs
    );
    const audioOk = await encodeAudioTrack(
      mix.left,
      mix.right,
      mix.sampleRate,
      targetAudioCodec,
      (chunk, meta) => {
        try {
          mp4Muxer?.addAudioChunk(chunk, meta);
          webmMuxer?.addAudioChunk(chunk, meta);
        } catch {
          // Ignore trailing audio chunk mismatch
        }
      }
    );
    if (!audioOk) fallbackNotes.push('Audio track skipped due to encoder limitation');
  }

  if (mp4Muxer && mp4Target) {
    mp4Muxer.finalize();
    onProgress(100);
    return {
      blob: new Blob([mp4Target.buffer], { type: 'video/mp4' }),
      filename: `${safeBase}${rangeSuffix}.mp4`,
      codecUsed: `${chosen.label}${canMuxAudio ? ' + AAC' : ''}`,
      fallbackNotice: fallbackNotes.length > 0 ? fallbackNotes.join(' · ') : undefined,
    };
  }

  if (webmMuxer && webmTarget) {
    webmMuxer.finalize();
    onProgress(100);
    return {
      blob: new Blob([webmTarget.buffer], { type: 'video/webm' }),
      filename: `${safeBase}${rangeSuffix}.webm`,
      codecUsed: `${chosen.label}${canMuxAudio ? ' + Opus' : ''}`,
      fallbackNotice: fallbackNotes.length > 0 ? fallbackNotes.join(' · ') : undefined,
    };
  }

  return null;
}
