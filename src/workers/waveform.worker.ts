export interface WaveformRequest {
  requestId: string;
  pcm: Float32Array;
  bucketCount?: number;
}

export interface WaveformResponse {
  requestId: string;
  peaks: number[];
}

/**
 * Offloads audio peak extraction from the main UI thread so importing
 * long WAV/MP3/MP4 files stays responsive at 60 fps.
 */
self.onmessage = (e: MessageEvent<WaveformRequest>) => {
  const { requestId, pcm, bucketCount = 64 } = e.data;
  const count = Math.max(8, Math.min(256, bucketCount));
  const peaks: number[] = [];

  if (!pcm || pcm.length === 0) {
    for (let i = 0; i < count; i++) peaks.push(0.15);
    const res: WaveformResponse = { requestId, peaks };
    (self as unknown as Worker).postMessage(res);
    return;
  }

  const step = Math.max(1, Math.floor(pcm.length / count));
  let globalMax = 0.001;
  const rawBuckets: number[] = [];

  for (let b = 0; b < count; b++) {
    const start = b * step;
    const end = Math.min(pcm.length, start + step);
    let sumSq = 0;
    let maxAbs = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(pcm[i]);
      if (v > maxAbs) maxAbs = v;
      sumSq += v * v;
    }
    const rms = end > start ? Math.sqrt(sumSq / (end - start)) : 0;
    const combined = rms * 0.65 + maxAbs * 0.35;
    if (combined > globalMax) globalMax = combined;
    rawBuckets.push(combined);
  }

  for (const val of rawBuckets) {
    peaks.push(Number(Math.min(1, Math.max(0.08, val / globalMax)).toFixed(2)));
  }

  const res: WaveformResponse = { requestId, peaks };
  (self as unknown as Worker).postMessage(res);
};
