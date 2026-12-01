import type { MediaAsset, ProjectSettings } from './types';

export const PROXY_MIN_LONG_EDGE_PX = 2560; // QHD / 4K+ video triggers automatic proxy generation
export const PROXY_HIGH_BITRATE_MBPS = 20; // High-bitrate video (>= 20 Mbps) triggers proxy generation
export const PROXY_HIGH_FILESIZE_BYTES = 45 * 1024 * 1024; // >= 45 MB video triggers proxy generation
export const PROXY_IMAGE_LONG_EDGE_PX = 3840; // 4K+ stills trigger downscaled proxy generation
export const PROXY_TARGET_SHORT_EDGE = 540; // 540p lightweight editing proxy
export const PROXY_TARGET_BITRATE_BPS = 1_500_000; // 1.5 Mbps proxy stream

/**
 * Estimates average container bitrate in Mbps from byte size and duration.
 */
export function estimateAssetBitrateMbps(byteSize: number, durationMs: number): number {
  if (!Number.isFinite(byteSize) || byteSize <= 0) return 0;
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 0;
  const seconds = durationMs / 1000;
  const mbps = (byteSize * 8) / seconds / 1_000_000;
  return Math.round(mbps * 10) / 10;
}

/**
 * Determines whether an asset qualifies as high-bitrate or 4K+ media that benefits
 * from automatic background low-resolution proxy generation.
 */
export function isHighBitrateOr4KAsset(
  asset: Pick<
    MediaAsset,
    'kind' | 'width' | 'height' | 'estimatedBitrateMbps' | 'fileSizeBytes'
  >
): boolean {
  const longEdge = Math.max(asset.width || 0, asset.height || 0);
  const shortEdge = Math.min(asset.width || 0, asset.height || 0);

  if (asset.kind === 'video') {
    if (longEdge >= PROXY_MIN_LONG_EDGE_PX || shortEdge >= 1440) return true;
    if ((asset.estimatedBitrateMbps ?? 0) >= PROXY_HIGH_BITRATE_MBPS) return true;
    if ((asset.fileSizeBytes ?? 0) >= PROXY_HIGH_FILESIZE_BYTES) return true;
    return false;
  }

  if (asset.kind === 'image') {
    return longEdge >= PROXY_IMAGE_LONG_EDGE_PX;
  }

  return false;
}

/**
 * Computes proportional even dimensions capped at `maxShortEdge` (default 540p) for WebCodecs/Canvas proxies.
 */
export function computeProxyDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxShortEdge = PROXY_TARGET_SHORT_EDGE
): { width: number; height: number } {
  const w = Math.max(128, Math.round(sourceWidth || 1920));
  const h = Math.max(128, Math.round(sourceHeight || 1080));
  const shortEdge = Math.min(w, h);

  if (shortEdge <= maxShortEdge) {
    return { width: w & ~1, height: h & ~1 };
  }

  const scale = maxShortEdge / shortEdge;
  const scaledW = Math.max(128, Math.round(w * scale)) & ~1;
  const scaledH = Math.max(128, Math.round(h * scale)) & ~1;
  return { width: scaledW, height: scaledH };
}

/**
 * Returns true when preview playback should prefer the lightweight proxy file over original source.
 */
export function shouldUseProxyPlayback(
  asset: Pick<MediaAsset, 'proxyGenerated' | 'proxyUrl'> | undefined,
  proxyMode: ProjectSettings['proxyMode'],
  preferOriginalSource = false
): boolean {
  if (preferOriginalSource || proxyMode === 'off') return false;
  if (!asset) return false;
  return Boolean(asset.proxyGenerated && asset.proxyUrl);
}
