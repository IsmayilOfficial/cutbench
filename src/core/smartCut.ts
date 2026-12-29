import { clampClipFades, sampleClipWaveformBars } from './audioMix';
import { makeId, MIN_CLIP_DURATION_MS } from './timeline';
import type {
  CutbenchProject,
  MediaAsset,
  TimelineClip,
  TranscriptWord,
} from './types';

export interface SmartCutOptions {
  thresholdDb: number; // -48..-6
  minSilenceMs: number; // 100..2000
  paddingMs: number; // 0..250
  includeSilences: boolean;
  includeFillers: boolean;
  rippleClose: boolean;
  microFadeMs: number; // 0..40 click-free micro fade on cut edges
}

export const DEFAULT_SMART_CUT_OPTIONS: SmartCutOptions = {
  thresholdDb: -24,
  minSilenceMs: 220,
  paddingMs: 45,
  includeSilences: true,
  includeFillers: true,
  rippleClose: true,
  microFadeMs: 15,
};

export type SmartCutRegionKind = 'silence' | 'filler';

export interface SmartCutRegion {
  id: string;
  clipId: string;
  kind: SmartCutRegionKind;
  label: string;
  localStartMs: number;
  localEndMs: number;
  globalStartMs: number;
  globalEndMs: number;
  avgDb: number;
  wordId?: string;
  enabled: boolean;
}

export interface ClipSmartCutPreview {
  clipId: string;
  clipLabel: string;
  trackId: string;
  durationMs: number;
  waveformBars: number[];
  regions: SmartCutRegion[];
  savedMs: number;
  canCutCount: number;
}

export interface SmartCutPlanSummary {
  clipPreviews: ClipSmartCutPreview[];
  regions: SmartCutRegion[];
  totalCutCount: number;
  totalSilenceCount: number;
  totalFillerCount: number;
  totalSavedMs: number;
}

const FILLER_TEXT_RE = /^(um+|uh+|er+|ah+|hmm+|like|you know)$/i;

export function dbToLinearAmp(db: number): number {
  if (db <= -48) return 0;
  return Math.pow(10, db / 20);
}

export function linearAmpToDb(amp: number): number {
  if (!Number.isFinite(amp) || amp <= 0.0001) return -60;
  return Math.max(-60, Math.min(0, 20 * Math.log10(amp)));
}

export function clampSmartCutOptions(
  patch: Partial<SmartCutOptions>,
  base: SmartCutOptions = DEFAULT_SMART_CUT_OPTIONS
): SmartCutOptions {
  const merged = { ...base, ...patch };
  return {
    thresholdDb: Math.max(-48, Math.min(-6, Math.round(merged.thresholdDb))),
    minSilenceMs: Math.max(100, Math.min(2000, Math.round(merged.minSilenceMs))),
    paddingMs: Math.max(0, Math.min(250, Math.round(merged.paddingMs))),
    includeSilences: Boolean(merged.includeSilences),
    includeFillers: Boolean(merged.includeFillers),
    rippleClose: Boolean(merged.rippleClose),
    microFadeMs: Math.max(0, Math.min(40, Math.round(merged.microFadeMs))),
  };
}

/**
 * Samples normalized waveform bars for a clip's active trimmed window (without applying fade envelope,
 * so real source silence isn't confused with intentional fade-ins/fade-outs).
 */
export function sampleRawClipWaveformBars(
  clip: TimelineClip,
  asset: MediaAsset | undefined,
  barCount = 64
): number[] {
  if (!asset || !asset.hasAudio || !asset.waveformPeaks || asset.waveformPeaks.length === 0) {
    return [];
  }
  return sampleClipWaveformBars({
    peaks: asset.waveformPeaks,
    assetDurationMs: asset.durationMs,
    sourceInMs: clip.sourceInMs,
    sourceOutMs: clip.sourceOutMs,
    clipDurationMs: clip.durationMs,
    fadeInMs: 0,
    fadeOutMs: 0,
    reversed: clip.reversed,
    barCount,
  });
}

/**
 * Detects contiguous quiet/silence spans from a clip's waveformPeaks within [0, clip.durationMs].
 */
export function detectClipSilenceRegions(
  clip: TimelineClip,
  asset: MediaAsset | undefined,
  options: SmartCutOptions
): SmartCutRegion[] {
  if (!options.includeSilences) return [];
  if (!asset || !asset.hasAudio || asset.waveformPeaks.length === 0 || clip.durationMs < 240) {
    return [];
  }

  const bars = sampleRawClipWaveformBars(
    clip,
    asset,
    Math.max(24, Math.min(160, Math.round(clip.durationMs / 40)))
  );
  if (bars.length === 0) return [];

  const threshAmp = dbToLinearAmp(options.thresholdDb);
  const msPerBar = clip.durationMs / bars.length;

  const rawRuns: Array<{ startIdx: number; endIdx: number; sumAmp: number }> = [];
  let runStart = -1;
  let runSum = 0;

  for (let i = 0; i < bars.length; i++) {
    if (bars[i] <= threshAmp) {
      if (runStart === -1) {
        runStart = i;
        runSum = bars[i];
      } else {
        runSum += bars[i];
      }
    } else if (runStart !== -1) {
      rawRuns.push({ startIdx: runStart, endIdx: i - 1, sumAmp: runSum });
      runStart = -1;
      runSum = 0;
    }
  }
  if (runStart !== -1) {
    rawRuns.push({ startIdx: runStart, endIdx: bars.length - 1, sumAmp: runSum });
  }

  const regions: SmartCutRegion[] = [];
  for (let idx = 0; idx < rawRuns.length; idx++) {
    const run = rawRuns[idx];
    const spanStartMs = Math.round(run.startIdx * msPerBar);
    const spanEndMs = Math.round((run.endIdx + 1) * msPerBar);
    const rawDur = spanEndMs - spanStartMs;
    if (rawDur < options.minSilenceMs) continue;

    // Preserve natural breath/attack padding unless edge is clipped against clip boundary
    const padStart = spanStartMs <= 10 ? 0 : options.paddingMs;
    const padEnd = spanEndMs >= clip.durationMs - 10 ? 0 : options.paddingMs;
    const localStartMs = Math.max(0, spanStartMs + padStart);
    const localEndMs = Math.min(clip.durationMs, spanEndMs - padEnd);

    if (localEndMs - localStartMs < 80) continue;

    const avgAmp = run.sumAmp / Math.max(1, run.endIdx - run.startIdx + 1);
    const avgDb = Math.round(linearAmpToDb(avgAmp));
    regions.push({
      id: `sc_sil_${clip.id}_${idx}`,
      clipId: clip.id,
      kind: 'silence',
      label: `Silence (${((localEndMs - localStartMs) / 1000).toFixed(2)}s)`,
      localStartMs,
      localEndMs,
      globalStartMs: clip.startMs + localStartMs,
      globalEndMs: clip.startMs + localEndMs,
      avgDb,
      enabled: true,
    });
  }

  return regions;
}

/**
 * Detects transcript filler words ("um", "uh", etc.) falling inside a clip's timeline range.
 */
export function detectClipFillerRegions(
  clip: TimelineClip,
  words: TranscriptWord[],
  options: SmartCutOptions
): SmartCutRegion[] {
  if (!options.includeFillers || words.length === 0 || clip.durationMs <= 0) {
    return [];
  }
  const clipEndMs = clip.startMs + clip.durationMs;
  const trimPad = Math.min(20, Math.round(options.paddingMs * 0.25));
  const out: SmartCutRegion[] = [];

  for (const w of words) {
    if (w.deleted) continue;
    const cleanText = w.text.replace(/[^a-zA-Z0-9\s]/g, '').trim();
    const isFiller = Boolean(w.isFiller) || FILLER_TEXT_RE.test(cleanText);
    if (!isFiller) continue;

    const belongs = w.clipId
      ? w.clipId === clip.id
      : w.endMs > clip.startMs + 20 && w.startMs < clipEndMs - 20;
    if (!belongs) continue;

    const clampedGlobalStart = Math.max(clip.startMs, w.startMs - trimPad);
    const clampedGlobalEnd = Math.min(clipEndMs, w.endMs + trimPad);
    const localStartMs = Math.max(0, Math.round(clampedGlobalStart - clip.startMs));
    const localEndMs = Math.min(clip.durationMs, Math.round(clampedGlobalEnd - clip.startMs));
    if (localEndMs - localStartMs < 60) continue;

    out.push({
      id: `sc_fil_${clip.id}_${w.id}`,
      clipId: clip.id,
      kind: 'filler',
      label: `"${w.text}"`,
      localStartMs,
      localEndMs,
      globalStartMs: clip.startMs + localStartMs,
      globalEndMs: clip.startMs + localEndMs,
      avgDb: -18,
      wordId: w.id,
      enabled: true,
    });
  }

  return out;
}

/**
 * Merges overlapping silence and filler regions cleanly so cuts never conflict or double-subtract.
 */
export function mergeSmartCutRegions(regions: SmartCutRegion[]): SmartCutRegion[] {
  if (regions.length <= 1) return [...regions];
  const sorted = [...regions].sort((a, b) => a.localStartMs - b.localStartMs);
  const merged: SmartCutRegion[] = [{ ...sorted[0] }];

  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = sorted[i];
    if (cur.localStartMs <= prev.localEndMs + 35) {
      prev.localEndMs = Math.max(prev.localEndMs, cur.localEndMs);
      prev.globalEndMs = Math.max(prev.globalEndMs, cur.globalEndMs);
      if (cur.kind === 'filler' && prev.kind === 'silence') {
        prev.kind = 'filler';
        prev.label = cur.label;
        prev.wordId = cur.wordId;
      }
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Builds visual waveform & cut-region preview plans for the requested target clips.
 */
export function buildSmartCutPlan(
  project: CutbenchProject,
  targetClipIds: string[],
  options: SmartCutOptions,
  disabledRegionIds: Set<string> = new Set()
): SmartCutPlanSummary {
  const safeOpts = clampSmartCutOptions(options);
  const targetSet = new Set(targetClipIds);
  const clipPreviews: ClipSmartCutPreview[] = [];
  const allRegions: SmartCutRegion[] = [];
  let totalCutCount = 0;
  let totalSilenceCount = 0;
  let totalFillerCount = 0;
  let totalSavedMs = 0;

  for (const clip of project.clips) {
    if (!targetSet.has(clip.id)) continue;
    const track = project.tracks.find((t) => t.id === clip.trackId);
    if (!track || track.locked) continue;

    const asset = project.mediaBin.find((m) => m.id === clip.mediaId);
    const waveformBars = sampleRawClipWaveformBars(clip, asset, 64);
    const silences = detectClipSilenceRegions(clip, asset, safeOpts);
    const fillers = detectClipFillerRegions(clip, project.transcript.words, safeOpts);
    const merged = mergeSmartCutRegions([...silences, ...fillers]).map((r) => ({
      ...r,
      enabled: !disabledRegionIds.has(r.id),
    }));

    const enabledRegions = merged.filter((r) => r.enabled);
    const savedMs = enabledRegions.reduce(
      (sum, r) => sum + Math.max(0, r.localEndMs - r.localStartMs),
      0
    );
    // Avoid proposing cuts that would eliminate the entire clip below minimum length
    const remainingMs = clip.durationMs - savedMs;
    const canApply = remainingMs >= MIN_CLIP_DURATION_MS || savedMs === 0;

    if (enabledRegions.length > 0 && canApply) {
      totalCutCount += enabledRegions.length;
      totalSilenceCount += enabledRegions.filter((r) => r.kind === 'silence').length;
      totalFillerCount += enabledRegions.filter((r) => r.kind === 'filler').length;
      totalSavedMs += savedMs;
    }

    clipPreviews.push({
      clipId: clip.id,
      clipLabel: clip.label,
      trackId: clip.trackId,
      durationMs: clip.durationMs,
      waveformBars,
      regions: merged,
      savedMs: canApply ? savedMs : 0,
      canCutCount: canApply ? enabledRegions.length : 0,
    });
    allRegions.push(...merged);
  }

  return {
    clipPreviews,
    regions: allRegions,
    totalCutCount,
    totalSilenceCount,
    totalFillerCount,
    totalSavedMs,
  };
}

function sliceKeyframesForSegment(
  keyframes: TimelineClip['keyframes'],
  segLocalStartMs: number,
  segLocalEndMs: number
): TimelineClip['keyframes'] {
  const next: TimelineClip['keyframes'] = {};
  for (const prop of Object.keys(keyframes) as Array<keyof TimelineClip['keyframes']>) {
    const list = keyframes[prop];
    if (!list || list.length === 0) continue;
    const shifted = list
      .filter((kf) => kf.timeMs >= segLocalStartMs && kf.timeMs <= segLocalEndMs)
      .map((kf) => ({
        ...kf,
        id: makeId('kf'),
        timeMs: Math.round(kf.timeMs - segLocalStartMs),
      }));
    if (shifted.length > 0) {
      next[prop] = shifted;
    }
  }
  return next;
}

/**
 * Slices a clip into kept sub-clips by removing `excludedLocalRanges`,
 * proportionally mapping sourceInMs/sourceOutMs, shifting keyframes, and adding click-free micro fades.
 */
export function sliceClipExcludingRanges(
  clip: TimelineClip,
  excludedLocalRanges: Array<{ localStartMs: number; localEndMs: number }>,
  options: { rippleClose: boolean; microFadeMs: number }
): { segments: TimelineClip[]; removedMs: number } {
  if (excludedLocalRanges.length === 0 || clip.durationMs <= MIN_CLIP_DURATION_MS) {
    return { segments: [clip], removedMs: 0 };
  }

  const sortedExcl = [...excludedLocalRanges]
    .map((r) => ({
      localStartMs: Math.max(0, Math.min(clip.durationMs, Math.round(r.localStartMs))),
      localEndMs: Math.max(0, Math.min(clip.durationMs, Math.round(r.localEndMs))),
    }))
    .filter((r) => r.localEndMs - r.localStartMs >= 40)
    .sort((a, b) => a.localStartMs - b.localStartMs);

  if (sortedExcl.length === 0) return { segments: [clip], removedMs: 0 };

  // Build kept [a, b] intervals inside [0, clip.durationMs]
  const kept: Array<{ start: number; end: number; cutLeft: boolean; cutRight: boolean }> = [];
  let cursor = 0;
  for (const ex of sortedExcl) {
    if (ex.localStartMs > cursor) {
      kept.push({
        start: cursor,
        end: ex.localStartMs,
        cutLeft: cursor > 0,
        cutRight: true,
      });
    }
    cursor = Math.max(cursor, ex.localEndMs);
  }
  if (cursor < clip.durationMs) {
    kept.push({
      start: cursor,
      end: clip.durationMs,
      cutLeft: cursor > 0,
      cutRight: false,
    });
  }

  const validKept = kept.filter((k) => k.end - k.start >= MIN_CLIP_DURATION_MS);
  if (validKept.length === 0) {
    return { segments: [clip], removedMs: 0 };
  }

  const sourceSpan = Math.max(1, clip.sourceOutMs - clip.sourceInMs);
  const clipDur = Math.max(1, clip.durationMs);
  let rippleShift = 0;
  let prevEndOriginal = 0;

  const segments: TimelineClip[] = validKept.map((seg, idx) => {
    const segDur = Math.round(seg.end - seg.start);
    const f0 = seg.start / clipDur;
    const f1 = seg.end / clipDur;
    const segSrcIn = clip.reversed
      ? Math.round(clip.sourceOutMs - f1 * sourceSpan)
      : Math.round(clip.sourceInMs + f0 * sourceSpan);
    const segSrcOut = clip.reversed
      ? Math.round(clip.sourceOutMs - f0 * sourceSpan)
      : Math.round(clip.sourceInMs + f1 * sourceSpan);

    const gapBefore = seg.start - prevEndOriginal;
    if (options.rippleClose) {
      rippleShift += gapBefore;
    }
    prevEndOriginal = seg.end;

    const nextStartMs = options.rippleClose
      ? Math.round(clip.startMs + seg.start - rippleShift)
      : Math.round(clip.startMs + seg.start);

    const baseFadeIn = idx === 0 ? clip.audio.fadeInMs : 0;
    const baseFadeOut = idx === validKept.length - 1 ? clip.audio.fadeOutMs : 0;
    const edgeMicroFade = Math.max(0, options.microFadeMs);
    const rawFadeIn = seg.cutLeft ? Math.max(baseFadeIn, edgeMicroFade) : baseFadeIn;
    const rawFadeOut = seg.cutRight ? Math.max(baseFadeOut, edgeMicroFade) : baseFadeOut;
    const clampedFades = clampClipFades(rawFadeIn, rawFadeOut, segDur);

    return {
      ...clip,
      id: idx === 0 ? clip.id : makeId('clip'),
      startMs: Math.max(0, nextStartMs),
      durationMs: segDur,
      sourceInMs: segSrcIn,
      sourceOutMs: Math.max(segSrcIn + 1, segSrcOut),
      transitionIn: idx === 0 ? clip.transitionIn : 'none',
      transitionDurationMs: idx === 0 ? clip.transitionDurationMs : 0,
      audio: {
        ...clip.audio,
        fadeInMs: clampedFades.fadeInMs,
        fadeOutMs: clampedFades.fadeOutMs,
      },
      keyframes: sliceKeyframesForSegment(clip.keyframes, seg.start, seg.end),
    };
  });

  const keptTotalMs = segments.reduce((sum, s) => sum + s.durationMs, 0);
  const removedMs = Math.max(0, clip.durationMs - keptTotalMs);
  return { segments, removedMs };
}

/**
 * Applies a Smart Auto-Cut plan across one or more clips:
 * - Slices out all enabled silence and filler regions
 * - Adds click-free micro-fades on internal jump cuts
 * - When rippleClose is true, compacts kept segments and shifts downstream clips & transcript words on each track
 * - Marks removed transcript filler words as deleted
 */
export function applySmartCutPlan(
  project: CutbenchProject,
  regions: SmartCutRegion[],
  options: Pick<SmartCutOptions, 'rippleClose' | 'microFadeMs'>
): {
  project: CutbenchProject;
  cutCount: number;
  savedMs: number;
} {
  const enabled = regions.filter((r) => r.enabled && r.localEndMs - r.localStartMs >= 40);
  if (enabled.length === 0) {
    return { project, cutCount: 0, savedMs: 0 };
  }

  const byClip = new Map<string, SmartCutRegion[]>();
  for (const r of enabled) {
    const list = byClip.get(r.clipId) ?? [];
    list.push(r);
    byClip.set(r.clipId, list);
  }

  const trackRemovedEvents = new Map<
    string,
    Array<{ clipId: string; origAfterMs: number; removedMs: number }>
  >();
  const trackCutIntervals = new Map<string, Array<{ startMs: number; endMs: number }>>();
  const origClipTrackMap = new Map<string, string>();
  for (const c of project.clips) origClipTrackMap.set(c.id, c.trackId);

  const nextEntries: Array<{
    clip: TimelineClip;
    originClipId: string;
    originStartMs: number;
  }> = [];
  let totalRemovedMs = 0;
  let appliedCutCount = 0;
  const deletedWordIds = new Set<string>();

  for (const clip of project.clips) {
    const clipRegions = byClip.get(clip.id);
    const track = project.tracks.find((t) => t.id === clip.trackId);
    if (!clipRegions || clipRegions.length === 0 || !track || track.locked) {
      nextEntries.push({
        clip,
        originClipId: clip.id,
        originStartMs: clip.startMs,
      });
      continue;
    }

    const { segments, removedMs } = sliceClipExcludingRanges(clip, clipRegions, {
      rippleClose: options.rippleClose,
      microFadeMs: options.microFadeMs,
    });

    if (removedMs <= 0) {
      nextEntries.push({
        clip,
        originClipId: clip.id,
        originStartMs: clip.startMs,
      });
      continue;
    }

    for (const seg of segments) {
      nextEntries.push({
        clip: seg,
        originClipId: clip.id,
        originStartMs: clip.startMs,
      });
    }
    totalRemovedMs += removedMs;
    appliedCutCount += clipRegions.length;

    for (const r of clipRegions) {
      if (r.wordId) deletedWordIds.add(r.wordId);
      const intervals = trackCutIntervals.get(clip.trackId) ?? [];
      intervals.push({ startMs: r.globalStartMs, endMs: r.globalEndMs });
      trackCutIntervals.set(clip.trackId, intervals);
    }

    if (options.rippleClose) {
      const evs = trackRemovedEvents.get(clip.trackId) ?? [];
      evs.push({
        clipId: clip.id,
        origAfterMs: clip.startMs + clip.durationMs,
        removedMs,
      });
      trackRemovedEvents.set(clip.trackId, evs);
    }
  }

  if (totalRemovedMs <= 0) {
    return { project, cutCount: 0, savedMs: 0 };
  }

  // Ripple ALL downstream clips & segments on each track by cumulative cuts that occurred earlier on that track
  const nextClips = nextEntries.map((entry) => {
    if (!options.rippleClose) return entry.clip;
    const evs = trackRemovedEvents.get(entry.clip.trackId);
    if (!evs || evs.length === 0) return entry.clip;
    let shift = 0;
    for (const ev of evs) {
      if (ev.clipId !== entry.originClipId && entry.originStartMs >= ev.origAfterMs - 2) {
        shift += ev.removedMs;
      }
    }
    return shift > 0
      ? { ...entry.clip, startMs: Math.max(0, entry.clip.startMs - shift) }
      : entry.clip;
  });

  // Mark cut filler words as deleted and align remaining transcript words when rippled
  const updatedWords = project.transcript.words.map((w) => {
    if (deletedWordIds.has(w.id)) {
      return { ...w, deleted: true };
    }
    const overlapCut = enabled.some(
      (r) =>
        (w.clipId === r.clipId || (w.endMs > r.globalStartMs && w.startMs < r.globalEndMs)) &&
        w.startMs >= r.globalStartMs - 15 &&
        w.endMs <= r.globalEndMs + 15
    );
    if (overlapCut) {
      return { ...w, deleted: true };
    }
    if (options.rippleClose && !w.deleted) {
      const wTrackId = origClipTrackMap.get(w.clipId);
      const intervals = wTrackId ? trackCutIntervals.get(wTrackId) : undefined;
      if (intervals && intervals.length > 0) {
        let wordShift = 0;
        for (const iv of intervals) {
          if (iv.endMs <= w.startMs + 15) {
            wordShift += Math.max(0, iv.endMs - iv.startMs);
          }
        }
        if (wordShift > 0) {
          return {
            ...w,
            startMs: Math.max(0, w.startMs - wordShift),
            endMs: Math.max(0, w.endMs - wordShift),
          };
        }
      }
    }
    return w;
  });

  return {
    project: {
      ...project,
      clips: nextClips,
      transcript: {
        ...project.transcript,
        words: updatedWords,
      },
    },
    cutCount: appliedCutCount,
    savedMs: totalRemovedMs,
  };
}
