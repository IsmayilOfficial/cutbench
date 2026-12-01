export interface QueuedEncodedVideoChunk {
  timestampUs: number;
  durationUs: number;
  type: 'key' | 'delta';
  data: Uint8Array;
  meta?: EncodedVideoChunkMetadata;
}

export interface NormalizedMuxSample {
  data: Uint8Array;
  type: 'key' | 'delta';
  /** Presentation timestamp in microseconds passed to muxer. */
  timestampUs: number;
  durationUs: number;
  /** Non-negative compositionTimeOffset (PTS - DTS) in microseconds. */
  compositionTimeOffsetUs: number;
  /** Resulting monotonic decode timestamp (timestampUs - compositionTimeOffsetUs). */
  decodeTimestampUs: number;
  meta?: EncodedVideoChunkMetadata;
}

/**
 * Normalizes WebCodecs EncodedVideoChunk timestamps for MP4 muxing.
 * Handles both non-zero first-chunk offsets and B-frame PTS reordering
 * while ensuring DTS is strictly monotonically increasing from 0 and
 * compositionTimeOffset is non-negative (required by mp4-muxer ctts v0).
 */
export class Mp4TimestampNormalizer {
  private readonly submittedTimestampsUs: number[] = [];
  private readonly lookahead: QueuedEncodedVideoChunk[] = [];
  private readonly lookaheadLimit: number;
  private finalizedLookahead = false;
  private hasReordering = false;
  private ptsShiftUs = 0;
  private emittedCount = 0;
  private lastDtsUs = -1;
  private lastSubmittedStepUs = 16667;

  constructor(lookaheadLimit = 8) {
    this.lookaheadLimit = Math.max(2, lookaheadLimit);
  }

  recordSubmittedTimestamp(timestampUs: number): void {
    const prev =
      this.submittedTimestampsUs.length > 0
        ? this.submittedTimestampsUs[this.submittedTimestampsUs.length - 1]
        : null;
    if (prev !== null && timestampUs > prev) {
      this.lastSubmittedStepUs = timestampUs - prev;
    }
    this.submittedTimestampsUs.push(timestampUs);
  }

  pushChunk(chunk: QueuedEncodedVideoChunk): NormalizedMuxSample[] {
    if (!this.finalizedLookahead) {
      this.lookahead.push(chunk);
      if (this.lookahead.length < this.lookaheadLimit) {
        return [];
      }
      return this.commitLookahead();
    }
    return [this.normalizeOne(chunk)];
  }

  flush(): NormalizedMuxSample[] {
    if (!this.finalizedLookahead) {
      return this.commitLookahead();
    }
    return [];
  }

  private commitLookahead(): NormalizedMuxSample[] {
    this.finalizedLookahead = true;
    if (this.lookahead.length === 0) return [];

    let prevPts = -Infinity;
    for (const c of this.lookahead) {
      if (c.timestampUs < prevPts) {
        this.hasReordering = true;
        break;
      }
      prevPts = c.timestampUs;
    }

    if (this.hasReordering) {
      let minLeadUs = 0;
      for (let i = 0; i < this.lookahead.length; i++) {
        const dtsUs = this.getScheduledDtsUs(i);
        const leadUs = this.lookahead[i].timestampUs - dtsUs;
        if (leadUs < minLeadUs) minLeadUs = leadUs;
      }
      this.ptsShiftUs = minLeadUs < 0 ? -minLeadUs : 0;
    }

    const out: NormalizedMuxSample[] = [];
    for (const c of this.lookahead) {
      out.push(this.normalizeOne(c));
    }
    this.lookahead.length = 0;
    return out;
  }

  private getScheduledDtsUs(index: number): number {
    if (index < this.submittedTimestampsUs.length) {
      return this.submittedTimestampsUs[index];
    }
    if (this.submittedTimestampsUs.length === 0) {
      return index * this.lastSubmittedStepUs;
    }
    const lastIdx = this.submittedTimestampsUs.length - 1;
    return this.submittedTimestampsUs[lastIdx] + (index - lastIdx) * this.lastSubmittedStepUs;
  }

  private normalizeOne(chunk: QueuedEncodedVideoChunk): NormalizedMuxSample {
    const idx = this.emittedCount++;

    if (!this.hasReordering) {
      // Check in case B-frame reordering appears after the initial lookahead window.
      if (chunk.timestampUs < this.lastDtsUs) {
        this.hasReordering = true;
      } else {
        const dtsUs = Math.max(0, Math.round(chunk.timestampUs));
        this.lastDtsUs = dtsUs;
        return {
          data: chunk.data,
          type: chunk.type,
          timestampUs: dtsUs,
          durationUs: Math.max(0, Math.round(chunk.durationUs)),
          compositionTimeOffsetUs: 0,
          decodeTimestampUs: dtsUs,
          meta: chunk.meta,
        };
      }
    }

    const scheduledDtsUs = this.getScheduledDtsUs(idx);
    const minMonotonicDtsUs =
      this.lastDtsUs >= 0 ? Math.max(scheduledDtsUs, this.lastDtsUs + 1) : scheduledDtsUs;
    const dtsUs = Math.max(0, Math.round(minMonotonicDtsUs));
    const shiftedPtsUs = Math.max(dtsUs, Math.round(chunk.timestampUs + this.ptsShiftUs));
    const compositionTimeOffsetUs = shiftedPtsUs - dtsUs;
    this.lastDtsUs = dtsUs;

    return {
      data: chunk.data,
      type: chunk.type,
      timestampUs: shiftedPtsUs,
      durationUs: Math.max(0, Math.round(chunk.durationUs)),
      compositionTimeOffsetUs,
      decodeTimestampUs: dtsUs,
      meta: chunk.meta,
    };
  }
}
