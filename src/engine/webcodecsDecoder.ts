/**
 * WebCodecs VideoDecoder capability & VideoFrame -> ImageBitmap frame cache bridge.
 * Used by Milestone 1 preview decoding; seamlessly falls back to HTMLVideoElement
 * when raw elementary stream demuxing is unavailable for container files.
 *
 * TODO(Milestone 2: Export): Reuse decoded VideoFrames directly for frame-accurate H.264/VP9 transcoding.
 * TODO(Milestone 3: Keyframes & Effects): Upload decoded VideoFrame textures to WebGL/WebGPU effect shaders.
 */
export interface WebCodecsDecodeCapability {
  available: boolean;
  h264Decode: boolean;
  vp9Decode: boolean;
}

const decodedFrameCache = new Map<string, ImageBitmap>();
const MAX_DECODED_FRAMES = 48;

export async function detectWebCodecsDecodeSupport(): Promise<WebCodecsDecodeCapability> {
  if (typeof VideoDecoder === 'undefined') {
    return { available: false, h264Decode: false, vp9Decode: false };
  }

  const check = async (codec: string) => {
    try {
      const res = await VideoDecoder.isConfigSupported({ codec });
      return Boolean(res.supported);
    } catch {
      return false;
    }
  };

  const [h264Decode, vp9Decode] = await Promise.all([
    check('avc1.4d002a'),
    check('vp09.00.10.08'),
  ]);

  return { available: true, h264Decode, vp9Decode };
}

export async function cacheVideoElementFrame(
  cacheKey: string,
  video: HTMLVideoElement
): Promise<ImageBitmap | null> {
  const existing = decodedFrameCache.get(cacheKey);
  if (existing) return existing;
  if (typeof VideoFrame === 'undefined' || typeof createImageBitmap !== 'function') {
    return null;
  }
  if (video.readyState < 2) return null;

  try {
    // Wrap video element in a WebCodecs VideoFrame -> zero-copy ImageBitmap for the frame cache
    const vFrame = new VideoFrame(video, { timestamp: Math.round(video.currentTime * 1_000_000) });
    const bmp = await createImageBitmap(vFrame);
    vFrame.close();

    if (decodedFrameCache.size >= MAX_DECODED_FRAMES) {
      const oldest = decodedFrameCache.keys().next().value;
      if (oldest) {
        decodedFrameCache.get(oldest)?.close();
        decodedFrameCache.delete(oldest);
      }
    }
    decodedFrameCache.set(cacheKey, bmp);
    return bmp;
  } catch {
    return null;
  }
}

export function clearDecodedFrameCache(): void {
  for (const bmp of decodedFrameCache.values()) {
    bmp.close();
  }
  decodedFrameCache.clear();
}
