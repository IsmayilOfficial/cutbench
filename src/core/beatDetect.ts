import { DEFAULT_MARKER_COLOR_BY_KIND } from './markers';
import { getProjectDurationMs } from './timeline';
import type { CutbenchProject, Marker, MediaAsset, TimelineClip, Track } from './types';

export interface BeatDetectionOptions {
  /** Detection sensitivity in [0.15, 1.0]. Higher values surface softer transients. */
  sensitivity?: number;
  /** Minimum tempo lag to search (BPM). */
  minBpm?: number;
  /** Maximum tempo lag to search (BPM). */
  maxBpm?: number;
  /** Number of beats per musical bar for downbeat emphasis. */
  beatsPerBar?: number;
  /** Optional single track ID to analyze instead of auto-mixing all audio tracks. */
  sourceTrackId?: string | null;
}

export interface DetectedBeat {
  timeMs: number;
  strength: number; // normalized 0..1 onset energy
  isDownbeat: boolean;
  index: number;
}

export interface BeatDetectionResult {
  bpm: number;
  offsetMs: number;
  confidence: number; // 0..1 tempo regularity score
  beats: DetectedBeat[];
  envelope: number[]; // normalized 0..1 energy curve for UI preview
  hopMs: number;
  durationMs: number;
  sourceTrackId: string | null;
  analyzedClipCount: number;
}

export interface BeatGridState {
  hasDetected: boolean;
  showOverlay: boolean;
  snapToGrid: boolean;
  bpm: number;
  offsetMs: number;
  beatsPerBar: number;
  confidence: number;
  sensitivity: number;
  sourceTrackId: string | null;
  detectedBeats: DetectedBeat[];
  envelope: number[];
  analyzedClipCount: number;
}

export interface BeatGridLine {
  timeMs: number;
  beatNumber: number;
  barNumber: number;
  isDownbeat: boolean;
}

export const DEFAULT_BEAT_GRID_STATE: BeatGridState = {
  hasDetected: false,
  showOverlay: false,
  snapToGrid: true,
  bpm: 120,
  offsetMs: 0,
  beatsPerBar: 4,
  confidence: 0,
  sensitivity: 0.55,
  sourceTrackId: null,
  detectedBeats: [],
  envelope: [],
  analyzedClipCount: 0,
};

function dbToLinearGain(volumeDb: number): number {
  if (!Number.isFinite(volumeDb) || volumeDb <= -47) return 0;
  return Math.pow(10, Math.max(-48, Math.min(12, volumeDb)) / 20);
}

/**
 * Samples a unified normalized audio energy envelope across the timeline from clip waveformPeaks.
 * Respects source trims, reverse playback, playback speed rate, clip/track mute, and gain.
 */
export function sampleTimelineAudioEnvelope(
  clips: readonly TimelineClip[],
  tracks: readonly Track[],
  mediaBin: readonly MediaAsset[],
  durationMs: number,
  options: { hopMs?: number; sourceTrackId?: string | null } = {}
): { envelope: number[]; hopMs: number; analyzedClipCount: number } {
  const hopMs = Math.max(10, Math.min(50, Math.round(options.hopMs ?? 20)));
  const safeDuration = Math.max(hopMs * 4, Math.round(durationMs));
  const bucketCount = Math.ceil(safeDuration / hopMs);
  const envelope = new Array<number>(bucketCount).fill(0);

  const trackById = new Map<string, Track>();
  tracks.forEach((t) => trackById.set(t.id, t));

  const assetById = new Map<string, MediaAsset>();
  mediaBin.forEach((m) => assetById.set(m.id, m));

  const hasSolo = tracks.some((t) => t.solo);
  let analyzedClipCount = 0;

  for (const clip of clips) {
    const track = trackById.get(clip.trackId);
    if (!track) continue;

    if (options.sourceTrackId) {
      if (clip.trackId !== options.sourceTrackId) continue;
    } else {
      if (track.muted) continue;
      if (hasSolo && !track.solo && track.kind === 'audio') continue;
    }

    const asset = assetById.get(clip.mediaId);
    if (!asset || asset.waveformPeaks.length === 0) continue;
    if (track.kind !== 'audio' && !asset.hasAudio) continue;

    const peaks = asset.waveformPeaks;
    const peakCount = peaks.length;
    const assetDur = Math.max(1, asset.durationMs);
    const clipGain = dbToLinearGain(clip.audio.volumeDb) * dbToLinearGain(track.volumeDb);
    if (clipGain <= 0.001) continue;

    // Emphasize dedicated audio tracks slightly over embedded video ambience
    const trackWeight = track.kind === 'audio' ? 1.0 : 0.65;
    const srcStart = Math.max(0, Math.min(assetDur, clip.sourceInMs));
    const srcEnd = Math.max(srcStart + 1, Math.min(assetDur, clip.sourceOutMs));
    const srcSpan = srcEnd - srcStart;

    const firstBucket = Math.max(0, Math.floor(clip.startMs / hopMs));
    const lastBucket = Math.min(
      bucketCount - 1,
      Math.ceil((clip.startMs + clip.durationMs) / hopMs)
    );
    if (lastBucket < firstBucket) continue;

    analyzedClipCount += 1;

    for (let b = firstBucket; b <= lastBucket; b++) {
      const tMs = b * hopMs;
      const localMs = tMs - clip.startMs;
      if (localMs < 0 || localMs > clip.durationMs) continue;
      const norm = clip.durationMs > 0 ? localMs / clip.durationMs : 0;
      const orientedNorm = clip.reversed ? 1 - norm : norm;
      const srcMs = srcStart + orientedNorm * srcSpan;
      const peakPos = (srcMs / assetDur) * (peakCount - 1);
      const i0 = Math.max(0, Math.min(peakCount - 1, Math.floor(peakPos)));
      const i1 = Math.max(0, Math.min(peakCount - 1, i0 + 1));
      const frac = peakPos - i0;
      const rawPeak = peaks[i0] * (1 - frac) + peaks[i1] * frac;
      envelope[b] += Math.max(0, rawPeak) * clipGain * trackWeight;
    }
  }

  // Normalize peak envelope to [0, 1]
  let maxVal = 0;
  for (let i = 0; i < envelope.length; i++) {
    if (envelope[i] > maxVal) maxVal = envelope[i];
  }
  if (maxVal > 0) {
    for (let i = 0; i < envelope.length; i++) {
      envelope[i] = envelope[i] / maxVal;
    }
  }

  return { envelope, hopMs, analyzedClipCount };
}

/**
 * Detects rhythmic onset peaks, dominant BPM (via autocorrelation of onset flux),
 * beat phase offset, and bar downbeats from a normalized energy envelope.
 */
export function detectBeatsFromEnvelope(
  envelope: readonly number[],
  hopMs: number,
  options: BeatDetectionOptions = {}
): Omit<BeatDetectionResult, 'envelope' | 'hopMs' | 'sourceTrackId' | 'analyzedClipCount'> {
  const sensitivity = Math.max(0.15, Math.min(1.0, options.sensitivity ?? 0.55));
  const minBpm = Math.max(50, Math.min(180, Math.round(options.minBpm ?? 70)));
  const maxBpm = Math.max(minBpm + 10, Math.min(220, Math.round(options.maxBpm ?? 175)));
  const beatsPerBar = Math.max(2, Math.min(8, Math.round(options.beatsPerBar ?? 4)));
  const safeHop = Math.max(5, hopMs);
  const durationMs = envelope.length * safeHop;

  if (envelope.length < 8) {
    return { bpm: 120, offsetMs: 0, confidence: 0, beats: [], durationMs };
  }

  const maxEnergy = Math.max(...envelope);
  if (maxEnergy < 0.02) {
    return { bpm: 120, offsetMs: 0, confidence: 0, beats: [], durationMs };
  }

  // 1. Compute half-wave rectified onset strength combining energy rise and peak prominence
  const flux = new Array<number>(envelope.length).fill(0);
  let maxFlux = 0;
  for (let i = 1; i < envelope.length; i++) {
    const rise = Math.max(0, envelope[i] - envelope[i - 1]);
    const weighted = rise * 0.72 + envelope[i] * 0.28;
    flux[i] = weighted;
    if (weighted > maxFlux) maxFlux = weighted;
  }
  if (maxFlux > 0) {
    for (let i = 0; i < flux.length; i++) {
      flux[i] /= maxFlux;
    }
  }

  // 2. Estimate BPM via normalized autocorrelation over the onset flux curve
  const minLag = Math.max(2, Math.round((60000 / maxBpm) / safeHop));
  const maxLag = Math.min(
    Math.floor(flux.length / 2),
    Math.round((60000 / minBpm) / safeHop)
  );

  let bestLag = Math.round((60000 / 120) / safeHop);
  let bestScore = -1;
  let totalScore = 0;
  let scoreCount = 0;

  if (maxLag > minLag) {
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      let count = 0;
      for (let i = 0; i < flux.length - lag; i++) {
        sum += flux[i] * flux[i + lag];
        count++;
      }
      const rawCorr = count > 0 ? sum / count : 0;
      // Mild perceptual tempo preference centered around 115 BPM so we avoid half/double jitter
      const bpmCand = 60000 / (lag * safeHop);
      const tempoPrior = 1 - 0.14 * Math.pow((Math.log2(bpmCand / 115)), 2);
      const score = rawCorr * Math.max(0.75, tempoPrior);
      totalScore += score;
      scoreCount++;
      if (score > bestScore) {
        bestScore = score;
        bestLag = lag;
      }
    }
  }

  const bpmRaw = 60000 / (bestLag * safeHop);
  const bpm = Math.max(minBpm, Math.min(maxBpm, Math.round(bpmRaw)));
  const avgScore = scoreCount > 0 ? totalScore / scoreCount : 0;
  const confidence =
    bestScore > 0 && avgScore >= 0
      ? Math.max(0, Math.min(1, Number(((bestScore - avgScore) / Math.max(0.001, bestScore)).toFixed(2))))
      : 0;

  // 3. Find beat phase offset (0..periodMs) maximizing onset energy sum
  const periodBins = Math.max(2, Math.round((60000 / bpm) / safeHop));
  let bestPhaseBin = 0;
  let bestPhaseEnergy = -1;
  for (let phase = 0; phase < periodBins; phase++) {
    let eSum = 0;
    for (let i = phase; i < flux.length; i += periodBins) {
      eSum += flux[i];
    }
    if (eSum > bestPhaseEnergy) {
      bestPhaseEnergy = eSum;
      bestPhaseBin = phase;
    }
  }
  const offsetMs = Math.round(bestPhaseBin * safeHop);

  // 4. Adaptive local peak picking governed by sensitivity
  const windowRadius = Math.max(4, Math.round(600 / safeHop));
  const minGapBins = Math.max(2, Math.round((60000 / maxBpm) * 0.72 / safeHop));
  // Higher sensitivity lowers threshold multiplier k so softer transients pass
  const k = 1.45 - sensitivity * 1.15; // maps 0.15 -> 1.28, 0.55 -> 0.82, 1.0 -> 0.30
  const minFloor = 0.08 + (1 - sensitivity) * 0.24;

  const pickedBins: Array<{ bin: number; strength: number }> = [];
  for (let i = 1; i < flux.length - 1; i++) {
    const val = flux[i];
    if (val < minFloor) continue;
    // Strict local peak inside ±1 neighbor
    if (val < flux[i - 1] || val <= flux[i + 1]) continue;

    const wStart = Math.max(0, i - windowRadius);
    const wEnd = Math.min(flux.length - 1, i + windowRadius);
    let sum = 0;
    let sumSq = 0;
    const n = wEnd - wStart + 1;
    for (let j = wStart; j <= wEnd; j++) {
      sum += flux[j];
      sumSq += flux[j] * flux[j];
    }
    const mean = sum / n;
    const variance = Math.max(0, sumSq / n - mean * mean);
    const std = Math.sqrt(variance);
    const threshold = mean + k * std;
    if (val < threshold) continue;

    const prev = pickedBins[pickedBins.length - 1];
    if (prev && i - prev.bin < minGapBins) {
      if (val > prev.strength) {
        pickedBins[pickedBins.length - 1] = { bin: i, strength: val };
      }
      continue;
    }
    pickedBins.push({ bin: i, strength: val });
  }

  // Classify downbeats relative to strongest onset phase or periodic index
  const beats: DetectedBeat[] = pickedBins.map((item, index) => {
    const timeMs = Math.round(item.bin * safeHop);
    const periodMs = 60000 / bpm;
    const barPhase = Math.abs((((timeMs - offsetMs) / periodMs) % beatsPerBar + beatsPerBar) % beatsPerBar);
    const isNearBarStart = barPhase < 0.35 || barPhase > beatsPerBar - 0.35;
    return {
      timeMs,
      strength: Number(Math.min(1, item.strength).toFixed(2)),
      isDownbeat: pickedBins.length >= beatsPerBar ? isNearBarStart || index % beatsPerBar === 0 && confidence < 0.25 : index === 0,
      index,
    };
  });

  // Normalize downbeat assignment cleanly when confidence is low so every Nth beat still stands out
  if (beats.length > 0 && !beats.some((b) => b.isDownbeat)) {
    beats[0].isDownbeat = true;
  }

  return {
    bpm,
    offsetMs,
    confidence,
    beats,
    durationMs,
  };
}

/**
 * Runs end-to-end beat detection against the current Cutbench project timeline.
 */
export function detectProjectBeats(
  project: CutbenchProject,
  options: BeatDetectionOptions = {}
): BeatDetectionResult {
  const durationMs = Math.max(4000, getProjectDurationMs(project.clips));
  const { envelope, hopMs, analyzedClipCount } = sampleTimelineAudioEnvelope(
    project.clips,
    project.tracks,
    project.mediaBin,
    durationMs,
    { hopMs: 20, sourceTrackId: options.sourceTrackId ?? null }
  );

  const detected = detectBeatsFromEnvelope(envelope, hopMs, options);
  return {
    ...detected,
    envelope,
    hopMs,
    sourceTrackId: options.sourceTrackId ?? null,
    analyzedClipCount,
  };
}

/**
 * Builds rhythmic visual grid lines across [0, maxDurationMs] from BPM and phase offset.
 */
export function buildBeatGridLines(
  bpm: number,
  offsetMs: number,
  maxDurationMs: number,
  beatsPerBar = 4
): BeatGridLine[] {
  const safeBpm = Math.max(40, Math.min(240, Number.isFinite(bpm) ? bpm : 120));
  const safeBeatsPerBar = Math.max(2, Math.min(8, Math.round(beatsPerBar)));
  const periodMs = 60000 / safeBpm;
  const safeDur = Math.max(0, maxDurationMs);
  if (safeDur <= 0) return [];

  // Normalize offset into [0, periodMs)
  const wrappedOffset = ((offsetMs % periodMs) + periodMs) % periodMs;
  const lines: BeatGridLine[] = [];
  let idx = 0;
  for (let t = wrappedOffset; t <= safeDur + 1; t += periodMs) {
    const rounded = Math.round(t);
    if (rounded < 0 || rounded > safeDur) continue;
    const isDownbeat = idx % safeBeatsPerBar === 0;
    const barNumber = Math.floor(idx / safeBeatsPerBar) + 1;
    lines.push({
      timeMs: rounded,
      beatNumber: idx + 1,
      barNumber,
      isDownbeat,
    });
    idx++;
    if (idx > 2000) break;
  }
  return lines;
}

/**
 * Converts detected beats or uniform beat grid lines into timeline Marker objects.
 */
export function buildBeatMarkersFromDetection(
  beats: readonly DetectedBeat[],
  mode: 'all' | 'downbeats' = 'all',
  makeMarkerId: (prefix: string) => string = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`
): Marker[] {
  const filtered = mode === 'downbeats' ? beats.filter((b) => b.isDownbeat) : beats;
  let barCount = 0;
  return filtered.map((beat, idx) => {
    if (beat.isDownbeat) barCount += 1;
    return {
      id: makeMarkerId('beat'),
      timeMs: Math.max(0, Math.round(beat.timeMs)),
      label: beat.isDownbeat ? `Bar ${barCount}` : `Beat ${idx + 1}`,
      kind: 'beat' as const,
      color: beat.isDownbeat ? '#0ea5e9' : DEFAULT_MARKER_COLOR_BY_KIND.beat,
    };
  });
}

/**
 * Snaps an arbitrary timeline timestamp to the nearest beat time within thresholdMs.
 */
export function snapTimeToBeatTimesMs(
  timeMs: number,
  beatTimesMs: readonly number[],
  thresholdMs: number
): number | null {
  if (beatTimesMs.length === 0 || thresholdMs <= 0) return null;
  let bestTime: number | null = null;
  let bestDist = thresholdMs;
  for (const bt of beatTimesMs) {
    const dist = Math.abs(bt - timeMs);
    if (dist <= bestDist) {
      bestDist = dist;
      bestTime = bt;
    }
  }
  return bestTime !== null ? Math.round(bestTime) : null;
}
