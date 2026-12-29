import { cloneToneCurves, resampleCubeLut3D } from './colorGrade';
import { cloneClipMask, createDefaultMask } from './mask';
import { sanitizeMarkers } from './markers';
import type {
  AspectPreset,
  ClipAttributeSelection,
  CopiedClipAttributes,
  CopiedClipTextStyle,
  CubeLutTable,
  CutbenchProject,
  Keyframe,
  KeyframeProperty,
  Marker,
  TimelineClip,
  Track,
  TrackHeightMode,
  TrackKind,
} from './types';

export const MIN_CLIP_DURATION_MS = 100;

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function formatTimecode(ms: number, fps: number = 30): string {
  const safeMs = Math.max(0, ms);
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const remainderMs = safeMs % 1000;
  const frame = Math.min(fps - 1, Math.floor((remainderMs / 1000) * fps));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frame)}`;
}

export function getAspectDimensions(
  preset: AspectPreset,
  customW = 1920,
  customH = 1080
): { width: number; height: number } {
  switch (preset) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 1080, height: 1350 };
    case 'custom':
      return {
        width: Math.max(128, Math.round(customW)),
        height: Math.max(128, Math.round(customH)),
      };
  }
}

export function getProjectDurationMs(clips: TimelineClip[]): number {
  if (clips.length === 0) return 10000;
  return Math.max(
    4000,
    ...clips.map((c) => c.startMs + c.durationMs)
  );
}

export function snapTimeMs(
  targetMs: number,
  clips: TimelineClip[],
  markers: Marker[],
  playheadMs: number,
  ignoreClipId?: string,
  thresholdMs: number = 140
): { snappedMs: number; snapLineMs: number | null } {
  const candidates: number[] = [0, playheadMs];
  for (const c of clips) {
    if (c.id === ignoreClipId) continue;
    candidates.push(c.startMs, c.startMs + c.durationMs);
  }
  for (const m of markers) {
    candidates.push(m.timeMs);
  }

  let best = targetMs;
  let bestDist = thresholdMs;
  let snapLineMs: number | null = null;

  for (const cand of candidates) {
    const dist = Math.abs(targetMs - cand);
    if (dist <= bestDist) {
      bestDist = dist;
      best = cand;
      snapLineMs = cand;
    }
  }
  return { snappedMs: Math.max(0, best), snapLineMs };
}

function sliceKeyframesForSplit(
  keyframes: Partial<Record<KeyframeProperty, Keyframe[]>>,
  offsetMs: number
): {
  left: Partial<Record<KeyframeProperty, Keyframe[]>>;
  right: Partial<Record<KeyframeProperty, Keyframe[]>>;
} {
  const left: Partial<Record<KeyframeProperty, Keyframe[]>> = {};
  const right: Partial<Record<KeyframeProperty, Keyframe[]>> = {};

  (Object.keys(keyframes) as KeyframeProperty[]).forEach((prop) => {
    const list = keyframes[prop];
    if (!list) return;
    const leftItems = list.filter((k) => k.timeMs <= offsetMs).map((k) => ({ ...k }));
    const rightItems = list
      .filter((k) => k.timeMs >= offsetMs)
      .map((k) => ({ ...k, id: makeId('kf'), timeMs: k.timeMs - offsetMs }));
    if (leftItems.length > 0) left[prop] = leftItems;
    if (rightItems.length > 0) right[prop] = rightItems;
  });

  return { left, right };
}

export function splitClipAtTime(
  clips: TimelineClip[],
  clipId: string,
  splitMs: number
): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;

  const offset = splitMs - target.startMs;
  if (offset < MIN_CLIP_DURATION_MS || target.durationMs - offset < MIN_CLIP_DURATION_MS) {
    return clips;
  }

  const ratio = offset / target.durationMs;
  const sourceSpan = target.sourceOutMs - target.sourceInMs;
  const sourceSplit = target.reversed
    ? target.sourceOutMs - sourceSpan * ratio
    : target.sourceInMs + sourceSpan * ratio;

  const { left: leftKf, right: rightKf } = sliceKeyframesForSplit(target.keyframes, offset);

  const leftClip: TimelineClip = {
    ...target,
    durationMs: offset,
    sourceInMs: target.reversed ? sourceSplit : target.sourceInMs,
    sourceOutMs: target.reversed ? target.sourceOutMs : sourceSplit,
    keyframes: leftKf,
  };

  const baseLabel = target.label.replace(/\s+\(\d+\)$/, '');
  const rightClip: TimelineClip = {
    ...target,
    id: makeId('clip'),
    label: `${baseLabel} (2)`,
    startMs: splitMs,
    durationMs: target.durationMs - offset,
    sourceInMs: target.reversed ? target.sourceInMs : sourceSplit,
    sourceOutMs: target.reversed ? sourceSplit : target.sourceOutMs,
    transitionIn: 'none',
    keyframes: rightKf,
  };

  return clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c]));
}

export function trimClipEdge(
  clips: TimelineClip[],
  clipId: string,
  edge: 'left' | 'right',
  deltaMs: number,
  mode: 'select' | 'ripple' | 'roll' = 'select'
): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;

  const trackClips = clips
    .filter((c) => c.trackId === target.trackId)
    .sort((a, b) => a.startMs - b.startMs);
  const idx = trackClips.findIndex((c) => c.id === clipId);

  if (edge === 'left') {
    const maxDelta = target.durationMs - MIN_CLIP_DURATION_MS;
    const minDelta = -target.startMs;
    const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaMs));

    const prevClip = idx > 0 ? trackClips[idx - 1] : null;
    if (mode === 'roll' && prevClip) {
      const prevMinDelta = -(prevClip.durationMs - MIN_CLIP_DURATION_MS);
      const rollDelta = Math.max(prevMinDelta, Math.min(maxDelta, clampedDelta));
      return clips.map((c) => {
        if (c.id === prevClip.id) {
          return {
            ...c,
            durationMs: c.durationMs + rollDelta,
            sourceOutMs: c.sourceOutMs + rollDelta * c.speed.rate,
          };
        }
        if (c.id === target.id) {
          return {
            ...c,
            startMs: c.startMs + rollDelta,
            durationMs: c.durationMs - rollDelta,
            sourceInMs: c.sourceInMs + rollDelta * c.speed.rate,
          };
        }
        return c;
      });
    }

    if (mode === 'ripple') {
      // Shift target start unchanged? In ripple trim left, duration shrinks/grows and downstream clips shift
      return clips.map((c) => {
        if (c.id === target.id) {
          return {
            ...c,
            durationMs: c.durationMs - clampedDelta,
            sourceInMs: Math.max(0, c.sourceInMs + clampedDelta * c.speed.rate),
          };
        }
        if (c.trackId === target.trackId && c.startMs > target.startMs) {
          return {
            ...c,
            startMs: Math.max(0, c.startMs - clampedDelta),
          };
        }
        return c;
      });
    }

    return clips.map((c) => {
      if (c.id !== clipId) return c;
      return {
        ...c,
        startMs: c.startMs + clampedDelta,
        durationMs: c.durationMs - clampedDelta,
        sourceInMs: Math.max(0, c.sourceInMs + clampedDelta * c.speed.rate),
      };
    });
  } else {
    const minDelta = -(target.durationMs - MIN_CLIP_DURATION_MS);
    const clampedDelta = Math.max(minDelta, deltaMs);
    const nextClip = idx >= 0 && idx < trackClips.length - 1 ? trackClips[idx + 1] : null;

    if (mode === 'roll' && nextClip) {
      const maxRoll = nextClip.durationMs - MIN_CLIP_DURATION_MS;
      const rollDelta = Math.max(minDelta, Math.min(maxRoll, clampedDelta));
      return clips.map((c) => {
        if (c.id === target.id) {
          return {
            ...c,
            durationMs: c.durationMs + rollDelta,
            sourceOutMs: c.sourceOutMs + rollDelta * c.speed.rate,
          };
        }
        if (c.id === nextClip.id) {
          return {
            ...c,
            startMs: c.startMs + rollDelta,
            durationMs: c.durationMs - rollDelta,
            sourceInMs: c.sourceInMs + rollDelta * c.speed.rate,
          };
        }
        return c;
      });
    }

    if (mode === 'ripple') {
      return clips.map((c) => {
        if (c.id === target.id) {
          return {
            ...c,
            durationMs: c.durationMs + clampedDelta,
            sourceOutMs: c.sourceOutMs + clampedDelta * c.speed.rate,
          };
        }
        if (c.trackId === target.trackId && c.startMs > target.startMs) {
          return {
            ...c,
            startMs: Math.max(0, c.startMs + clampedDelta),
          };
        }
        return c;
      });
    }

    return clips.map((c) => {
      if (c.id !== clipId) return c;
      return {
        ...c,
        durationMs: c.durationMs + clampedDelta,
        sourceOutMs: c.sourceOutMs + clampedDelta * c.speed.rate,
      };
    });
  }
}

/**
 * Slip edit: moves sourceInMs/sourceOutMs inside the media without changing timeline start or duration.
 */
export function slipClip(
  clips: TimelineClip[],
  clipId: string,
  deltaSourceMs: number,
  assetDurationMs: number
): TimelineClip[] {
  return clips.map((c) => {
    if (c.id !== clipId) return c;
    const span = c.sourceOutMs - c.sourceInMs;
    const minShift = -c.sourceInMs;
    const maxShift = Math.max(0, assetDurationMs - c.sourceOutMs);
    const shift = Math.max(minShift, Math.min(maxShift, deltaSourceMs));
    return {
      ...c,
      sourceInMs: c.sourceInMs + shift,
      sourceOutMs: c.sourceInMs + shift + span,
    };
  });
}

/**
 * Slide edit: shifts clip on timeline and adjusts adjacent clips' out/in edges to fill gaps.
 */
export function slideClip(
  clips: TimelineClip[],
  clipId: string,
  deltaMs: number
): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;
  const trackClips = clips
    .filter((c) => c.trackId === target.trackId)
    .sort((a, b) => a.startMs - b.startMs);
  const idx = trackClips.findIndex((c) => c.id === clipId);
  const prev = idx > 0 ? trackClips[idx - 1] : null;
  const next = idx < trackClips.length - 1 ? trackClips[idx + 1] : null;

  let minDelta = -target.startMs;
  let maxDelta = Infinity;
  if (prev) {
    minDelta = Math.max(minDelta, -(prev.durationMs - MIN_CLIP_DURATION_MS));
  }
  if (next) {
    maxDelta = Math.min(maxDelta, next.durationMs - MIN_CLIP_DURATION_MS);
  }
  const shift = Math.max(minDelta, Math.min(maxDelta, deltaMs));

  return clips.map((c) => {
    if (c.id === target.id) {
      return { ...c, startMs: c.startMs + shift };
    }
    if (prev && c.id === prev.id) {
      return {
        ...c,
        durationMs: c.durationMs + shift,
        sourceOutMs: c.sourceOutMs + shift * c.speed.rate,
      };
    }
    if (next && c.id === next.id) {
      return {
        ...c,
        startMs: c.startMs + shift,
        durationMs: c.durationMs - shift,
        sourceInMs: c.sourceInMs + shift * c.speed.rate,
      };
    }
    return c;
  });
}

export function deleteClip(
  clips: TimelineClip[],
  clipId: string,
  ripple: boolean
): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;
  const remaining = clips.filter((c) => c.id !== clipId);
  if (!ripple) return remaining;

  return remaining.map((c) => {
    if (c.trackId === target.trackId && c.startMs > target.startMs) {
      return { ...c, startMs: Math.max(0, c.startMs - target.durationMs) };
    }
    return c;
  });
}

export function deleteGapsOnTrack(clips: TimelineClip[], trackId: string): TimelineClip[] {
  const onTrack = clips
    .filter((c) => c.trackId === trackId)
    .sort((a, b) => a.startMs - b.startMs);

  let cursor = 0;
  const packedMap = new Map<string, number>();
  for (const c of onTrack) {
    packedMap.set(c.id, cursor);
    cursor += c.durationMs;
  }

  return clips.map((c) =>
    packedMap.has(c.id) ? { ...c, startMs: packedMap.get(c.id)! } : c
  );
}

export function createFreezeFrame(
  clips: TimelineClip[],
  clipId: string,
  playheadMs: number,
  freezeDurationMs = 2000
): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;

  const offset = Math.max(0, Math.min(target.durationMs, playheadMs - target.startMs));
  const ratio = offset / Math.max(1, target.durationMs);
  const freezeSourceMs =
    target.sourceInMs + (target.sourceOutMs - target.sourceInMs) * ratio;

  const insertStart = target.startMs + offset;
  const freezeClip: TimelineClip = {
    ...target,
    id: makeId('freeze'),
    label: `${target.label} (Freeze)`,
    startMs: insertStart,
    durationMs: freezeDurationMs,
    freezeFrameMs: freezeSourceMs,
    transitionIn: 'none',
    keyframes: {},
  };

  const shifted = clips.map((c) => {
    if (c.trackId === target.trackId && c.startMs >= insertStart && c.id !== target.id) {
      return { ...c, startMs: c.startMs + freezeDurationMs };
    }
    return c;
  });

  // If playhead is strictly inside target, split first then insert freeze between
  if (offset > MIN_CLIP_DURATION_MS && target.durationMs - offset > MIN_CLIP_DURATION_MS) {
    const splitList = splitClipAtTime(shifted, clipId, insertStart);
    const updated = splitList.map((c) => {
      if (c.trackId === target.trackId && c.startMs >= insertStart && c.id !== target.id) {
        return { ...c, startMs: c.startMs + freezeDurationMs };
      }
      return c;
    });
    return [...updated, freezeClip];
  }

  return [...shifted.map((c) => (c.id === target.id ? c : c)), freezeClip];
}

export function toggleReverseClip(clips: TimelineClip[], clipId: string): TimelineClip[] {
  return clips.map((c) =>
    c.id === clipId ? { ...c, reversed: !c.reversed } : c
  );
}

export function createCompoundClip(
  project: CutbenchProject,
  clipIds: string[],
  name = 'Compound Clip'
): CutbenchProject {
  const selected = project.clips.filter((c) => clipIds.includes(c.id));
  if (selected.length < 2) return project;

  const minStart = Math.min(...selected.map((c) => c.startMs));
  const maxEnd = Math.max(...selected.map((c) => c.startMs + c.durationMs));
  const primaryTrackId = selected[0].trackId;
  const compoundAssetId = makeId('asset_cmp');
  const normalizedChildren = selected.map((c) => ({
    ...c,
    startMs: c.startMs - minStart,
  }));

  const newAsset = {
    id: compoundAssetId,
    name,
    kind: 'compound' as const,
    sourceUrl: '',
    durationMs: maxEnd - minStart,
    width: project.settings.width,
    height: project.settings.height,
    fps: project.settings.fps,
    hasAudio: true,
    waveformPeaks: [0.3, 0.7, 0.5, 0.8, 0.4, 0.6],
    compoundClips: normalizedChildren,
  };

  const compoundClip: TimelineClip = {
    ...selected[0],
    id: makeId('clip_cmp'),
    trackId: primaryTrackId,
    mediaId: compoundAssetId,
    label: name,
    startMs: minStart,
    durationMs: maxEnd - minStart,
    sourceInMs: 0,
    sourceOutMs: maxEnd - minStart,
    keyframes: {},
  };

  return {
    ...project,
    mediaBin: [...project.mediaBin, newAsset],
    clips: [
      ...project.clips.filter((c) => !clipIds.includes(c.id)),
      compoundClip,
    ],
  };
}

export function unnestCompoundClip(
  project: CutbenchProject,
  clipId: string
): CutbenchProject {
  const target = project.clips.find((c) => c.id === clipId);
  if (!target) return project;
  const asset = project.mediaBin.find((a) => a.id === target.mediaId);
  if (!asset || asset.kind !== 'compound' || !asset.compoundClips) return project;

  const restored = asset.compoundClips.map((child) => ({
    ...child,
    id: makeId('clip'),
    startMs: target.startMs + child.startMs,
  }));

  return {
    ...project,
    clips: [...project.clips.filter((c) => c.id !== clipId), ...restored],
  };
}

/**
 * Premiere-style text-based editing: deleting transcript words removes/splits their time ranges
 * from the linked clip and ripples downstream clips on that track.
 */
export function deleteTranscriptWords(
  project: CutbenchProject,
  wordIds: string[]
): CutbenchProject {
  const idSet = new Set(wordIds);
  const targets = project.transcript.words.filter((w) => idSet.has(w.id) && !w.deleted);
  if (targets.length === 0) return project;

  let nextClips = [...project.clips];
  // Group words sorted descending so timeline ripple offsets don't invalidate earlier cuts
  const sortedWords = [...targets].sort((a, b) => b.startMs - a.startMs);

  for (const word of sortedWords) {
    const spanMs = Math.max(80, word.endMs - word.startMs);
    const host = nextClips.find(
      (c) =>
        c.id === word.clipId ||
        (word.startMs >= c.startMs && word.endMs <= c.startMs + c.durationMs)
    );
    if (!host) continue;

    // Split before word and after word, remove middle, and ripple track
    const cutStart = Math.max(host.startMs + MIN_CLIP_DURATION_MS, word.startMs);
    const cutEnd = Math.min(host.startMs + host.durationMs - MIN_CLIP_DURATION_MS, word.endMs);

    if (cutEnd > cutStart + 40) {
      nextClips = splitClipAtTime(nextClips, host.id, cutStart);
      const rightPart = nextClips.find(
        (c) => c.trackId === host.trackId && Math.abs(c.startMs - cutStart) < 2
      );
      if (rightPart) {
        nextClips = splitClipAtTime(nextClips, rightPart.id, cutEnd);
        const middlePart = nextClips.find(
          (c) => c.trackId === host.trackId && Math.abs(c.startMs - cutStart) < 2
        );
        if (middlePart) {
          nextClips = deleteClip(nextClips, middlePart.id, true);
        }
      }
    } else {
      // Short clip edge trim fallback
      nextClips = trimClipEdge(nextClips, host.id, 'right', -spanMs, 'ripple');
    }
  }

  return {
    ...project,
    clips: nextClips,
    transcript: {
      ...project.transcript,
      words: project.transcript.words.map((w) =>
        idSet.has(w.id) ? { ...w, deleted: true } : w
      ),
    },
  };
}

function formatSrtTime(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const h = Math.floor(safe / 3600000);
  const m = Math.floor((safe % 3600000) / 60000);
  const s = Math.floor((safe % 60000) / 1000);
  const rem = safe % 1000;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(h)}:${pad2(m)}:${pad2(s)},${pad3(rem)}`;
}

export function generateSrtFromProject(project: CutbenchProject): string {
  const captionClips = project.clips
    .filter((c) => c.text && c.text.content.trim().length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  if (captionClips.length > 0) {
    return captionClips
      .map(
        (c, i) =>
          `${i + 1}\n${formatSrtTime(c.startMs)} --> ${formatSrtTime(
            c.startMs + c.durationMs
          )}\n${c.text!.content}`
      )
      .join('\n\n');
  }

  // Fallback to grouping transcript words into 4-word caption lines
  const activeWords = project.transcript.words.filter((w) => !w.deleted);
  const chunks: string[] = [];
  for (let i = 0; i < activeWords.length; i += 4) {
    const slice = activeWords.slice(i, i + 4);
    if (slice.length === 0) continue;
    const start = slice[0].startMs;
    const end = slice[slice.length - 1].endMs;
    chunks.push(
      `${chunks.length + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${slice
        .map((w) => w.text)
        .join(' ')}`
    );
  }
  return chunks.join('\n\n');
}

export function generateVttFromProject(project: CutbenchProject): string {
  const srt = generateSrtFromProject(project);
  return `WEBVTT\n\n${srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`;
}

export function parseSrtToTextClips(
  srtText: string,
  trackId: string,
  mediaId: string
): TimelineClip[] {
  const blocks = srtText.trim().split(/\r?\n\r?\n/);
  const toMs = (stamp: string) => {
    const m = stamp.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return 0;
    return (
      Number(m[1]) * 3600000 +
      Number(m[2]) * 60000 +
      Number(m[3]) * 1000 +
      Number(m[4])
    );
  };

  const clips: TimelineClip[] = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim());
    const timingLine = lines.find((l) => l.includes('-->'));
    if (!timingLine) continue;
    const [startStr, endStr] = timingLine.split('-->');
    const startMs = toMs(startStr);
    const endMs = toMs(endStr);
    const timingIdx = lines.indexOf(timingLine);
    const content = lines.slice(timingIdx + 1).join(' ').trim();
    if (!content || endMs <= startMs) continue;

    clips.push({
      id: makeId('cap'),
      trackId,
      mediaId,
      label: content.slice(0, 20),
      startMs,
      durationMs: Math.max(MIN_CLIP_DURATION_MS, endMs - startMs),
      sourceInMs: 0,
      sourceOutMs: Math.max(MIN_CLIP_DURATION_MS, endMs - startMs),
      reversed: false,
      freezeFrameMs: null,
      transitionIn: 'none',
      transitionDurationMs: 250,
      speed: { rate: 1, pitchCorrection: true, interpolation: 'blend', curvePoints: [] },
      transform: {
        x: 0,
        y: 0.34,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        blendMode: 'normal',
        cropTop: 0,
        cropRight: 0,
        cropBottom: 0,
        cropLeft: 0,
        maskShape: 'none',
        maskFeather: 0,
        mask: createDefaultMask(),
      },
      keyframes: {},
      color: {
        exposure: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        tint: 0,
        highlights: 0,
        shadows: 0,
        lutId: null,
        lutIntensity: 0.8,
      },
      keying: {
        mode: 'none',
        chromaColor: '#22c55e',
        tolerance: 42,
        spillSuppression: 0.5,
        edgeFeather: 2,
      },
      effects: [],
      audio: {
        volumeDb: 0,
        fadeInMs: 0,
        fadeOutMs: 0,
        noiseReduction: 0,
        noiseProfile: 'auto',
        vocalIsolation: 0,
        vocalMode: 'isolate',
        enhanceSpeech: false,
        duckTarget: false,
      },
      text: {
        content,
        fontFamily: 'Plus Jakarta Sans',
        fontSize: 46,
        fontWeight: '700',
        fill: '#ffffff',
        strokeColor: '#09090b',
        strokeWidth: 4,
        shadow: true,
        backgroundBox: true,
        backgroundColor: 'rgba(9,9,11,0.72)',
        animationIn: 'word-pop',
        animationOut: 'fade',
        animDurationMs: 280,
        karaokeMode: 'pill',
        highlightColor: '#f59e0b',
        highlightTextColor: '#09090b',
        boxRadiusPx: 10,
        presetId: 'viral-karaoke',
        isCaption: true,
      },
    });
  }

  return clips;
}

/**
 * Generates word-synced karaoke caption clips directly from transcript words,
 * preserving exact per-word start/end offsets relative to each caption chunk.
 */
export function generateCaptionClipsFromTranscript(
  project: CutbenchProject,
  trackId: string,
  mediaId: string,
  wordsPerClip = 4
): TimelineClip[] {
  const activeWords = project.transcript.words
    .filter((w) => !w.deleted && w.text.trim().length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  if (activeWords.length === 0) {
    return parseSrtToTextClips(generateSrtFromProject(project), trackId, mediaId);
  }

  const step = Math.max(1, Math.round(wordsPerClip));
  const clips: TimelineClip[] = [];
  for (let i = 0; i < activeWords.length; i += step) {
    const slice = activeWords.slice(i, i + step);
    if (slice.length === 0) continue;
    const startMs = Math.max(0, Math.round(slice[0].startMs));
    const endMs = Math.max(
      startMs + MIN_CLIP_DURATION_MS,
      Math.round(slice[slice.length - 1].endMs)
    );
    const durationMs = endMs - startMs;
    const content = slice.map((w) => w.text.trim()).join(' ');

    clips.push({
      id: makeId('cap'),
      trackId,
      mediaId,
      label: content.slice(0, 22),
      startMs,
      durationMs,
      sourceInMs: 0,
      sourceOutMs: durationMs,
      reversed: false,
      freezeFrameMs: null,
      transitionIn: 'none',
      transitionDurationMs: 250,
      speed: { rate: 1, pitchCorrection: true, interpolation: 'blend', curvePoints: [] },
      transform: {
        x: 0,
        y: 0.32,
        scale: 1,
        rotationDeg: 0,
        opacity: 1,
        blendMode: 'normal',
        cropTop: 0,
        cropRight: 0,
        cropBottom: 0,
        cropLeft: 0,
        maskShape: 'none',
        maskFeather: 0,
        mask: createDefaultMask(),
      },
      keyframes: {},
      color: {
        exposure: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        tint: 0,
        highlights: 0,
        shadows: 0,
        lutId: null,
        lutIntensity: 0.8,
      },
      keying: {
        mode: 'none',
        chromaColor: '#22c55e',
        tolerance: 42,
        spillSuppression: 0.5,
        edgeFeather: 2,
      },
      effects: [],
      audio: {
        volumeDb: 0,
        fadeInMs: 0,
        fadeOutMs: 0,
        noiseReduction: 0,
        noiseProfile: 'auto',
        vocalIsolation: 0,
        vocalMode: 'isolate',
        enhanceSpeech: false,
        duckTarget: false,
      },
      text: {
        content,
        fontFamily: 'Plus Jakarta Sans',
        fontSize: 48,
        fontWeight: '700',
        fill: '#ffffff',
        strokeColor: '#09090b',
        strokeWidth: 4,
        shadow: true,
        backgroundBox: false,
        backgroundColor: 'rgba(9,9,11,0.72)',
        animationIn: 'word-pop',
        animationOut: 'fade',
        animDurationMs: 260,
        karaokeMode: 'pill',
        highlightColor: '#f59e0b',
        highlightTextColor: '#09090b',
        uppercase: true,
        letterSpacingPx: 1,
        boxRadiusPx: 10,
        presetId: 'viral-karaoke',
        wordTimings: slice.map((w) => ({
          text: w.text.trim(),
          startOffsetMs: Math.max(0, Math.round(w.startMs) - startMs),
          endOffsetMs: Math.max(
            Math.max(0, Math.round(w.startMs) - startMs) + 40,
            Math.round(w.endMs) - startMs
          ),
        })),
        isCaption: true,
      },
    });
  }

  return clips;
}

/**
 * Parses a standard Adobe .cube 3D/1D LUT file, extracting both a real 3D lookup
 * table (resampled to <=17^3 for fast persistence/worker rendering) and a midtone color bias.
 */
export function parseCubeLut(cubeText: string): {
  title: string;
  size: number;
  tint: [number, number, number];
  table: CubeLutTable | null;
} {
  let title = 'Custom LUT';
  let size = 0;
  let is3D = false;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const entries: number[] = [];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  const lines = cubeText.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('TITLE')) {
      title = line.replace(/^TITLE\s+/, '').replace(/^"|"$/g, '') || title;
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      size = Number(line.split(/\s+/)[1]) || 0;
      is3D = true;
      continue;
    }
    if (line.startsWith('LUT_1D_SIZE')) {
      size = Number(line.split(/\s+/)[1]) || 0;
      is3D = false;
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const p = line.split(/\s+/);
      if (p.length >= 4) {
        domainMin = [Number(p[1]) || 0, Number(p[2]) || 0, Number(p[3]) || 0];
      }
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const p = line.split(/\s+/);
      if (p.length >= 4) {
        domainMax = [Number(p[1]) || 1, Number(p[2]) || 1, Number(p[3]) || 1];
      }
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length === 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        entries.push(r, g, b);
        rSum += r;
        gSum += g;
        bSum += b;
        count++;
      }
    }
  }

  if (count === 0) {
    return { title, size, tint: [0, 0, 0], table: null };
  }

  const avgR = rSum / count - 0.5;
  const avgG = gSum / count - 0.5;
  const avgB = bSum / count - 0.5;

  let table: CubeLutTable | null = null;
  if (is3D && size >= 2 && entries.length >= size * size * size * 3) {
    const rawTable: CubeLutTable = {
      title,
      size,
      originalSize: size,
      domainMin,
      domainMax,
      data: entries.slice(0, size * size * size * 3),
    };
    table = size > 17 ? resampleCubeLut3D(rawTable, 17) : rawTable;
  } else if (!is3D && size >= 2 && entries.length >= size * 3) {
    // Convert 1D curve into a compact 9^3 3D LUT so it renders uniformly everywhere
    const grid = 9;
    const data: number[] = [];
    const sample1D = (v: number, ch: number) => {
      const t = Math.max(0, Math.min(1, (v - domainMin[ch]) / Math.max(1e-6, domainMax[ch] - domainMin[ch])));
      const x = t * (size - 1);
      const i0 = Math.floor(x);
      const i1 = Math.min(size - 1, i0 + 1);
      const f = x - i0;
      const v0 = entries[i0 * 3 + ch];
      const v1 = entries[i1 * 3 + ch];
      return Math.max(0, Math.min(1, v0 + (v1 - v0) * f));
    };
    for (let bi = 0; bi < grid; bi++) {
      const bv = bi / (grid - 1);
      for (let gi = 0; gi < grid; gi++) {
        const gv = gi / (grid - 1);
        for (let ri = 0; ri < grid; ri++) {
          const rv = ri / (grid - 1);
          data.push(sample1D(rv, 0), sample1D(gv, 1), sample1D(bv, 2));
        }
      }
    }
    table = {
      title,
      size: grid,
      originalSize: size,
      domainMin: [0, 0, 0],
      domainMax: [1, 1, 1],
      data,
    };
  }

  return {
    title,
    size,
    tint: [
      Math.round(avgR * 120),
      Math.round(avgG * 120),
      Math.round(avgB * 120),
    ],
    table,
  };
}

/**
 * Deep-clones a timeline clip for Ctrl+C / Ctrl+V clip copy/paste at the target time/track.
 */
export function duplicateClipAtTime(
  clip: TimelineClip,
  targetStartMs: number,
  targetTrackId?: string
): TimelineClip {
  const clonedKeyframes: TimelineClip['keyframes'] = {};
  (Object.keys(clip.keyframes) as KeyframeProperty[]).forEach((prop) => {
    const arr = clip.keyframes[prop];
    if (arr) {
      clonedKeyframes[prop] = arr.map((k) => ({ ...k, id: makeId('kf') }));
    }
  });

  return {
    ...clip,
    id: makeId('clip'),
    trackId: targetTrackId ?? clip.trackId,
    label: clip.label.endsWith(' (Copy)') ? clip.label : `${clip.label} (Copy)`,
    startMs: Math.max(0, Math.round(targetStartMs)),
    speed: {
      ...clip.speed,
      curvePoints: clip.speed.curvePoints.map((pt) => ({ ...pt })),
    },
    transform: { ...clip.transform, mask: cloneClipMask(clip.transform.mask) },
    keyframes: clonedKeyframes,
    color: { ...clip.color },
    keying: { ...clip.keying },
    effects: clip.effects.map((fx) => ({ ...fx, id: makeId('fx') })),
    audio: { ...clip.audio },
    text: clip.text
      ? {
          ...clip.text,
          wordTimings: clip.text.wordTimings?.map((wt) => ({ ...wt })),
        }
      : undefined,
  };
}

/**
 * Allows only empty string, browser-local blob: URLs, or bundled /src/assets/ paths.
 * Blocks external http/https URLs, javascript:, and data: URIs from untrusted project JSON.
 */
export function isSafeMediaUrl(url: string): boolean {
  if (url === '') return true;
  if (url.startsWith('/src/assets/') && !url.includes('..')) return true;
  if (url.startsWith('blob:')) return true;
  return false;
}

/**
 * Validates and sanitizes an untrusted Cutbench project JSON payload (from file import or storage).
 */
export function validateAndSanitizeProject(raw: unknown): CutbenchProject {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid Cutbench project payload');
  }

  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== '1.0.0') {
    throw new Error('Unsupported project schemaVersion');
  }
  if (!Array.isArray(obj.tracks) || !Array.isArray(obj.clips) || !Array.isArray(obj.mediaBin)) {
    throw new Error('Missing required tracks, clips, or mediaBin arrays');
  }
  if (!obj.settings || typeof obj.settings !== 'object') {
    throw new Error('Missing project settings');
  }

  const rawSettings = obj.settings as Record<string, unknown>;
  const safeWidth = Math.max(
    128,
    Math.min(7680, Math.round(Number(rawSettings.width) || 1920))
  );
  const safeHeight = Math.max(
    128,
    Math.min(4320, Math.round(Number(rawSettings.height) || 1080))
  );
  const rawFps = Number(rawSettings.fps);
  const safeFps: 24 | 30 | 60 = rawFps === 24 || rawFps === 60 ? rawFps : 30;
  const rawSampleRate = Number(rawSettings.sampleRate);
  const safeSampleRate: 44100 | 48000 = rawSampleRate === 44100 ? 44100 : 48000;

  const sanitizedMediaBin = (obj.mediaBin as Array<Record<string, unknown>>)
    .filter((m) => m && typeof m === 'object' && typeof m.id === 'string')
    .map((m) => {
      const url = typeof m.sourceUrl === 'string' ? m.sourceUrl.trim() : '';
      const rawProxyUrl = typeof m.proxyUrl === 'string' ? m.proxyUrl.trim() : '';
      const thumb = typeof m.thumbnailUrl === 'string' ? m.thumbnailUrl.trim() : '';
      const safeThumb =
        thumb.startsWith('data:image/jpeg;base64,') || isSafeMediaUrl(thumb) ? thumb : undefined;
      return {
        ...(m as unknown as CutbenchProject['mediaBin'][number]),
        name: typeof m.name === 'string' ? m.name.slice(0, 120) : 'Untitled Media',
        sourceUrl: isSafeMediaUrl(url) ? url : '',
        proxyUrl: rawProxyUrl && isSafeMediaUrl(rawProxyUrl) ? rawProxyUrl : undefined,
        thumbnailUrl: safeThumb,
      };
    });

  const safeProject: CutbenchProject = {
    schemaVersion: '1.0.0',
    projectId: typeof obj.projectId === 'string' ? obj.projectId.slice(0, 64) : makeId('proj'),
    name: typeof obj.name === 'string' ? obj.name.slice(0, 120) : 'Imported Project',
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    settings: {
      aspectPreset:
        rawSettings.aspectPreset === '16:9' ||
        rawSettings.aspectPreset === '9:16' ||
        rawSettings.aspectPreset === '1:1' ||
        rawSettings.aspectPreset === '4:5' ||
        rawSettings.aspectPreset === 'custom'
          ? rawSettings.aspectPreset
          : '16:9',
      width: safeWidth,
      height: safeHeight,
      fps: safeFps,
      sampleRate: safeSampleRate,
      proxyMode:
        rawSettings.proxyMode === 'off' ||
        rawSettings.proxyMode === 'auto' ||
        rawSettings.proxyMode === 'always'
          ? rawSettings.proxyMode
          : 'auto',
      magneticTimeline: Boolean(rawSettings.magneticTimeline ?? true),
      snapEnabled: Boolean(rawSettings.snapEnabled ?? true),
      autoDucking: Boolean(rawSettings.autoDucking ?? false),
      masterVolumeDb:
        typeof rawSettings.masterVolumeDb === 'number' && Number.isFinite(rawSettings.masterVolumeDb)
          ? Math.max(-48, Math.min(12, rawSettings.masterVolumeDb))
          : 0,
      masterMuted: Boolean(rawSettings.masterMuted ?? false),
      workAreaInMs:
        typeof rawSettings.workAreaInMs === 'number' &&
        Number.isFinite(rawSettings.workAreaInMs) &&
        rawSettings.workAreaInMs >= 0
          ? Math.round(rawSettings.workAreaInMs)
          : null,
      workAreaOutMs:
        typeof rawSettings.workAreaOutMs === 'number' &&
        Number.isFinite(rawSettings.workAreaOutMs) &&
        rawSettings.workAreaOutMs > 0
          ? Math.round(rawSettings.workAreaOutMs)
          : null,
    },
    mediaBin: sanitizedMediaBin,
    tracks: (obj.tracks as CutbenchProject['tracks']).map((t) => ({
      ...t,
      eqLowDb:
        typeof t.eqLowDb === 'number' && Number.isFinite(t.eqLowDb)
          ? Math.max(-12, Math.min(12, t.eqLowDb))
          : 0,
      eqMidDb:
        typeof t.eqMidDb === 'number' && Number.isFinite(t.eqMidDb)
          ? Math.max(-12, Math.min(12, t.eqMidDb))
          : 0,
      eqHighDb:
        typeof t.eqHighDb === 'number' && Number.isFinite(t.eqHighDb)
          ? Math.max(-12, Math.min(12, t.eqHighDb))
          : 0,
      heightMode:
        t.heightMode === 'compact' || t.heightMode === 'standard' || t.heightMode === 'expanded'
          ? t.heightMode
          : 'standard',
      heightPx:
        typeof t.heightPx === 'number' && Number.isFinite(t.heightPx)
          ? clampTrackHeightPx(t.heightPx)
          : undefined,
    })),
    clips: (obj.clips as CutbenchProject['clips']).map((c) => ({
      ...c,
      audio: {
        ...c.audio,
        noiseReduction:
          typeof c.audio?.noiseReduction === 'number' && Number.isFinite(c.audio.noiseReduction)
            ? Math.max(0, Math.min(1, c.audio.noiseReduction))
            : 0,
        noiseProfile:
          c.audio?.noiseProfile === 'hum' ||
          c.audio?.noiseProfile === 'hiss' ||
          c.audio?.noiseProfile === 'wind'
            ? c.audio.noiseProfile
            : 'auto',
        vocalIsolation:
          typeof c.audio?.vocalIsolation === 'number' && Number.isFinite(c.audio.vocalIsolation)
            ? Math.max(0, Math.min(1, c.audio.vocalIsolation))
            : 0,
        vocalMode: c.audio?.vocalMode === 'remove' ? 'remove' : 'isolate',
      },
    })),
    markers: sanitizeMarkers(obj.markers),
    transcript:
      obj.transcript && typeof obj.transcript === 'object' && Array.isArray((obj.transcript as { words?: unknown }).words)
        ? (obj.transcript as CutbenchProject['transcript'])
        : { language: 'en', words: [] },
    brandKit:
      obj.brandKit && typeof obj.brandKit === 'object'
        ? (obj.brandKit as CutbenchProject['brandKit'])
        : {
            name: 'Studio Default',
            primaryColor: '#fafafa',
            accentColor: '#f59e0b',
            headingFont: 'Plus Jakarta Sans',
            bodyFont: 'DM Sans',
            watermarkFree: true,
          },
  };

  return safeProject;
}

export type KeyframeSnapSource = 'playhead' | 'marker' | 'keyframe' | 'clip-edge';

export interface KeyframeSnapTarget {
  timeMs: number;
  source: KeyframeSnapSource;
  label: string;
}

export interface KeyframeSnapResult {
  snappedLocalMs: number;
  snappedGlobalMs: number;
  target: KeyframeSnapTarget | null;
}

const KF_SNAP_PRIORITY: Record<KeyframeSnapSource, number> = {
  playhead: 4,
  marker: 3,
  keyframe: 2,
  'clip-edge': 1,
};

/**
 * Magnetically snaps a dragged keyframe's local clip time against global timeline
 * alignment targets (playhead, markers, other clip/same-clip keyframes, and clip edges).
 */
export function snapKeyframeTimeMs(params: {
  candidateLocalMs: number;
  clipId: string;
  clipStartMs: number;
  clipDurationMs: number;
  origKfTimeMs: number;
  clips: TimelineClip[];
  markers: Marker[];
  playheadMs: number;
  thresholdMs: number;
}): KeyframeSnapResult {
  const {
    candidateLocalMs,
    clipId,
    clipStartMs,
    clipDurationMs,
    origKfTimeMs,
    clips,
    markers,
    playheadMs,
    thresholdMs,
  } = params;

  const clampedLocal = Math.max(0, Math.min(clipDurationMs, candidateLocalMs));
  const candidateGlobal = clipStartMs + clampedLocal;
  const clipEndMs = clipStartMs + clipDurationMs;
  const targets: KeyframeSnapTarget[] = [];

  if (playheadMs >= clipStartMs - 1 && playheadMs <= clipEndMs + 1) {
    targets.push({ timeMs: playheadMs, source: 'playhead', label: 'Playhead' });
  }

  for (const mk of markers) {
    if (mk.timeMs >= clipStartMs - 1 && mk.timeMs <= clipEndMs + 1) {
      targets.push({
        timeMs: mk.timeMs,
        source: 'marker',
        label: mk.label || 'Marker',
      });
    }
  }

  for (const c of clips) {
    const cStart = c.startMs;
    const cEnd = c.startMs + c.durationMs;
    if (cStart >= clipStartMs - 1 && cStart <= clipEndMs + 1) {
      targets.push({
        timeMs: cStart,
        source: 'clip-edge',
        label: c.id === clipId ? 'Clip Start' : `${c.label} Start`,
      });
    }
    if (cEnd >= clipStartMs - 1 && cEnd <= clipEndMs + 1) {
      targets.push({
        timeMs: cEnd,
        source: 'clip-edge',
        label: c.id === clipId ? 'Clip End' : `${c.label} End`,
      });
    }

    for (const list of Object.values(c.keyframes)) {
      if (!list || list.length === 0) continue;
      for (const kf of list) {
        if (c.id === clipId && Math.abs(kf.timeMs - origKfTimeMs) <= 12) continue;
        const globalKfMs = c.startMs + kf.timeMs;
        if (globalKfMs >= clipStartMs - 1 && globalKfMs <= clipEndMs + 1) {
          targets.push({
            timeMs: globalKfMs,
            source: 'keyframe',
            label: c.id === clipId ? 'Keyframe' : `KF · ${c.label}`,
          });
        }
      }
    }
  }

  let bestTarget: KeyframeSnapTarget | null = null;
  let bestDist = thresholdMs;

  for (const target of targets) {
    const dist = Math.abs(target.timeMs - candidateGlobal);
    if (dist > thresholdMs) continue;
    if (
      !bestTarget ||
      dist < bestDist - 1 ||
      (Math.abs(dist - bestDist) <= 1 &&
        KF_SNAP_PRIORITY[target.source] > KF_SNAP_PRIORITY[bestTarget.source])
    ) {
      bestTarget = target;
      bestDist = dist;
    }
  }

  if (!bestTarget) {
    return {
      snappedLocalMs: Math.round(clampedLocal),
      snappedGlobalMs: Math.round(candidateGlobal),
      target: null,
    };
  }

  const snappedLocalMs = Math.max(
    0,
    Math.min(clipDurationMs, Math.round(bestTarget.timeMs - clipStartMs))
  );
  return {
    snappedLocalMs,
    snappedGlobalMs: Math.round(clipStartMs + snappedLocalMs),
    target: bestTarget,
  };
}

export type TimelineSnapSource = 'playhead' | 'marker' | 'beat' | 'keyframe' | 'clip-edge' | 'origin';

export interface TimelineSnapGuide {
  globalTimeMs: number;
  source: TimelineSnapSource;
  label: string;
}

const TL_SNAP_PRIORITY: Record<TimelineSnapSource, number> = {
  playhead: 5,
  marker: 4,
  beat: 3.5,
  'clip-edge': 3,
  keyframe: 2,
  origin: 1,
};

/**
 * Shared magnetic alignment solver for moving clips (testing both start and end edges)
 * or trimming a single clip edge against playhead, markers, other clip edges, keyframes, and 00:00.
 */
export function snapClipEdgeOrMoveMs(params: {
  mode: 'move' | 'trim-left' | 'trim-right';
  candidateStartMs: number;
  clipDurationMs: number;
  ignoreClipId: string;
  ignoreClipIds?: Set<string>;
  clips: TimelineClip[];
  markers: Marker[];
  beatTimesMs?: readonly number[];
  playheadMs: number;
  thresholdMs: number;
}): {
  snappedStartMs: number;
  snappedEdgeMs: number;
  guide: TimelineSnapGuide | null;
} {
  const {
    mode,
    candidateStartMs,
    clipDurationMs,
    ignoreClipId,
    ignoreClipIds,
    clips,
    markers,
    beatTimesMs,
    playheadMs,
    thresholdMs,
  } = params;

  const targets: Array<{ timeMs: number; source: TimelineSnapSource; label: string }> = [
    { timeMs: 0, source: 'origin', label: '00:00' },
    { timeMs: playheadMs, source: 'playhead', label: 'Playhead' },
  ];

  for (const mk of markers) {
    targets.push({
      timeMs: mk.timeMs,
      source: 'marker',
      label: mk.label || 'Marker',
    });
  }

  if (beatTimesMs && beatTimesMs.length > 0) {
    for (let i = 0; i < beatTimesMs.length; i++) {
      targets.push({
        timeMs: beatTimesMs[i],
        source: 'beat',
        label: 'Beat Grid',
      });
    }
  }

  for (const c of clips) {
    if (c.id === ignoreClipId || ignoreClipIds?.has(c.id)) continue;
    targets.push({
      timeMs: c.startMs,
      source: 'clip-edge',
      label: `${c.label} Start`,
    });
    targets.push({
      timeMs: c.startMs + c.durationMs,
      source: 'clip-edge',
      label: `${c.label} End`,
    });
    for (const list of Object.values(c.keyframes)) {
      if (!list || list.length === 0) continue;
      for (const kf of list) {
        targets.push({
          timeMs: c.startMs + kf.timeMs,
          source: 'keyframe',
          label: `KF · ${c.label}`,
        });
      }
    }
  }

  const probePoints: Array<{ valueMs: number; offsetFromStart: number }> =
    mode === 'move'
      ? [
          { valueMs: candidateStartMs, offsetFromStart: 0 },
          { valueMs: candidateStartMs + clipDurationMs, offsetFromStart: clipDurationMs },
        ]
      : mode === 'trim-left'
      ? [{ valueMs: candidateStartMs, offsetFromStart: 0 }]
      : [{ valueMs: candidateStartMs + clipDurationMs, offsetFromStart: clipDurationMs }];

  let bestDist = thresholdMs;
  let bestTarget: { timeMs: number; source: TimelineSnapSource; label: string } | null = null;
  let bestOffset = 0;

  for (const probe of probePoints) {
    for (const target of targets) {
      const dist = Math.abs(target.timeMs - probe.valueMs);
      if (dist > thresholdMs) continue;
      if (
        !bestTarget ||
        dist < bestDist - 1 ||
        (Math.abs(dist - bestDist) <= 1 &&
          TL_SNAP_PRIORITY[target.source] > TL_SNAP_PRIORITY[bestTarget.source])
      ) {
        bestDist = dist;
        bestTarget = target;
        bestOffset = probe.offsetFromStart;
      }
    }
  }

  if (!bestTarget) {
    const safeStart = Math.max(0, Math.round(candidateStartMs));
    return {
      snappedStartMs: safeStart,
      snappedEdgeMs: mode === 'trim-right' ? safeStart + clipDurationMs : safeStart,
      guide: null,
    };
  }

  const rawStart = bestTarget.timeMs - bestOffset;
  if (rawStart < 0 && mode === 'move') {
    return {
      snappedStartMs: 0,
      snappedEdgeMs: 0,
      guide: { globalTimeMs: 0, source: 'origin', label: '00:00' },
    };
  }

  const snappedStartMs = Math.max(0, Math.round(rawStart));
  return {
    snappedStartMs,
    snappedEdgeMs: Math.round(bestTarget.timeMs),
    guide: {
      globalTimeMs: Math.round(bestTarget.timeMs),
      source: bestTarget.source,
      label: bestTarget.label,
    },
  };
}

/**
 * Checks whether a clip originating on sourceKind can be dropped onto targetTrack.
 */
export function isTrackCompatibleForClip(
  sourceKind: TrackKind,
  targetTrack: Track
): boolean {
  return !targetTrack.locked && targetTrack.kind === sourceKind;
}

export const MIN_WORK_AREA_MS = 100;

export interface WorkAreaRange {
  inMs: number;
  outMs: number;
}

/**
 * Returns a valid normalized [inMs, outMs] work area range or null if unset/invalid.
 */
export function normalizeWorkArea(
  inMs: number | null | undefined,
  outMs: number | null | undefined,
  maxDurationMs: number
): WorkAreaRange | null {
  const safeMax = Math.max(MIN_WORK_AREA_MS, Math.round(maxDurationMs));
  if (
    typeof inMs !== 'number' ||
    typeof outMs !== 'number' ||
    !Number.isFinite(inMs) ||
    !Number.isFinite(outMs)
  ) {
    return null;
  }
  const clampedIn = Math.max(0, Math.min(safeMax - MIN_WORK_AREA_MS, Math.round(inMs)));
  const clampedOut = Math.max(clampedIn + MIN_WORK_AREA_MS, Math.min(safeMax, Math.round(outMs)));
  if (clampedOut <= clampedIn) return null;
  return { inMs: clampedIn, outMs: clampedOut };
}

/**
 * Sets either the In or Out point of the work area relative to existing points and timeline duration.
 */
export function setWorkAreaPoint(
  currentInMs: number | null | undefined,
  currentOutMs: number | null | undefined,
  edge: 'in' | 'out',
  timeMs: number,
  maxDurationMs: number
): WorkAreaRange {
  const safeMax = Math.max(MIN_WORK_AREA_MS, Math.round(maxDurationMs));
  const clampedT = Math.max(0, Math.min(safeMax, Math.round(timeMs)));

  if (edge === 'in') {
    const nextIn = Math.min(clampedT, safeMax - MIN_WORK_AREA_MS);
    const hasOut = typeof currentOutMs === 'number' && Number.isFinite(currentOutMs);
    const nextOut = hasOut
      ? Math.max(nextIn + MIN_WORK_AREA_MS, Math.min(safeMax, Math.round(currentOutMs!)))
      : safeMax;
    return { inMs: nextIn, outMs: nextOut };
  }

  const nextOut = Math.max(MIN_WORK_AREA_MS, clampedT);
  const hasIn = typeof currentInMs === 'number' && Number.isFinite(currentInMs);
  const nextIn = hasIn
    ? Math.max(0, Math.min(nextOut - MIN_WORK_AREA_MS, Math.round(currentInMs!)))
    : 0;
  return { inMs: nextIn, outMs: nextOut };
}

/**
 * Resolves the effective [startMs, endMs] export span from export config, work area, and timeline length.
 */
export function resolveExportRangeMs(
  projectDurationMs: number,
  workAreaInMs: number | null | undefined,
  workAreaOutMs: number | null | undefined,
  rangeMode?: 'full' | 'work-area' | 'custom',
  customStartMs?: number,
  customEndMs?: number
): {
  startMs: number;
  endMs: number;
  durationMs: number;
  isSubRange: boolean;
  label: string;
} {
  const safeDur = Math.max(MIN_WORK_AREA_MS, Math.round(projectDurationMs));
  if (rangeMode === 'work-area') {
    const wa = normalizeWorkArea(workAreaInMs, workAreaOutMs, safeDur);
    if (wa) {
      return {
        startMs: wa.inMs,
        endMs: wa.outMs,
        durationMs: wa.outMs - wa.inMs,
        isSubRange: wa.inMs > 0 || wa.outMs < safeDur,
        label: 'Work Area',
      };
    }
  }
  if (
    rangeMode === 'custom' &&
    typeof customStartMs === 'number' &&
    typeof customEndMs === 'number' &&
    Number.isFinite(customStartMs) &&
    Number.isFinite(customEndMs)
  ) {
    const startMs = Math.max(0, Math.min(safeDur - MIN_WORK_AREA_MS, Math.round(customStartMs)));
    const endMs = Math.max(startMs + MIN_WORK_AREA_MS, Math.min(safeDur, Math.round(customEndMs)));
    return {
      startMs,
      endMs,
      durationMs: endMs - startMs,
      isSubRange: startMs > 0 || endMs < safeDur,
      label: 'Custom Range',
    };
  }
  return {
    startMs: 0,
    endMs: safeDur,
    durationMs: safeDur,
    isSubRange: false,
    label: 'Full Timeline',
  };
}

/**
 * Selects all clips whose timeline interval and ordered track index intersect a marquee rectangle.
 * Skips locked tracks by default so locked layers stay protected during box selection.
 */
export function selectClipsInTimeTrackRect(params: {
  clips: TimelineClip[];
  tracks: Track[];
  minTimeMs: number;
  maxTimeMs: number;
  minTrackIdx: number;
  maxTrackIdx: number;
  includeLocked?: boolean;
}): string[] {
  const {
    clips,
    tracks,
    minTimeMs,
    maxTimeMs,
    minTrackIdx,
    maxTrackIdx,
    includeLocked = false,
  } = params;

  const tMin = Math.min(minTimeMs, maxTimeMs);
  const tMax = Math.max(minTimeMs, maxTimeMs);
  const rMin = Math.min(minTrackIdx, maxTrackIdx);
  const rMax = Math.max(minTrackIdx, maxTrackIdx);

  const ordered = [...tracks].sort((a, b) => a.order - b.order);
  const trackMeta = new Map<string, { idx: number; locked: boolean }>();
  ordered.forEach((t, idx) => {
    trackMeta.set(t.id, { idx, locked: t.locked });
  });

  const hits: string[] = [];
  for (const clip of clips) {
    const meta = trackMeta.get(clip.trackId);
    if (!meta) continue;
    if (!includeLocked && meta.locked) continue;
    if (meta.idx < rMin || meta.idx > rMax) continue;
    const cStart = clip.startMs;
    const cEnd = clip.startMs + clip.durationMs;
    if (cEnd > tMin && cStart < tMax) {
      hits.push(clip.id);
    }
  }
  return hits;
}

/**
 * Deep-captures reusable styling, grading, effects, audio, speed, and kinetic text style
 * attributes from a source clip for selective batch pasting.
 */
export function captureClipAttributes(clip: TimelineClip): CopiedClipAttributes {
  let textStyle: CopiedClipTextStyle | undefined;
  if (clip.text) {
    const { content: _c, wordTimings: _w, isCaption: _ic, ...rest } = clip.text;
    textStyle = { ...rest };
  }

  return {
    sourceClipId: clip.id,
    sourceLabel: clip.label,
    transform: {
      ...clip.transform,
      mask: cloneClipMask(clip.transform.mask),
    },
    color: {
      ...clip.color,
      lift: clip.color.lift ? { ...clip.color.lift } : undefined,
      gamma: clip.color.gamma ? { ...clip.color.gamma } : undefined,
      gain: clip.color.gain ? { ...clip.color.gain } : undefined,
      curves: clip.color.curves ? cloneToneCurves(clip.color.curves) : undefined,
      customLutTint: clip.color.customLutTint
        ? ([...clip.color.customLutTint] as [number, number, number])
        : clip.color.customLutTint,
      customLutTable: clip.color.customLutTable
        ? {
            ...clip.color.customLutTable,
            domainMin: [...clip.color.customLutTable.domainMin] as [number, number, number],
            domainMax: [...clip.color.customLutTable.domainMax] as [number, number, number],
            data: [...clip.color.customLutTable.data],
          }
        : clip.color.customLutTable,
    },
    effects: clip.effects.map((e) => ({ ...e })),
    keying: { ...clip.keying },
    audio: { ...clip.audio },
    speed: {
      ...clip.speed,
      curvePoints: clip.speed.curvePoints.map((pt) => ({ ...pt })),
    },
    textStyle,
  };
}

/**
 * Applies selected attribute categories from a copied snapshot across one or more target clips,
 * respecting locked tracks and preserving target text wording & word-sync timings.
 */
export function applyClipAttributesBatch(
  clips: TimelineClip[],
  targetClipIds: string[],
  copied: CopiedClipAttributes,
  selection: ClipAttributeSelection,
  tracks?: Track[]
): TimelineClip[] {
  const idSet = new Set(targetClipIds);
  if (idSet.size === 0) return clips;
  const lockedTrackIds = new Set(
    (tracks ?? []).filter((t) => t.locked).map((t) => t.id)
  );

  let changed = false;
  const nextClips = clips.map((c) => {
    if (!idSet.has(c.id) || lockedTrackIds.has(c.trackId)) return c;
    changed = true;
    const next: TimelineClip = { ...c };

    if (selection.transform) {
      next.transform = {
        ...copied.transform,
        mask: cloneClipMask(copied.transform.mask),
      };
    }
    if (selection.color) {
      next.color = {
        ...copied.color,
        lift: copied.color.lift ? { ...copied.color.lift } : undefined,
        gamma: copied.color.gamma ? { ...copied.color.gamma } : undefined,
        gain: copied.color.gain ? { ...copied.color.gain } : undefined,
        curves: copied.color.curves ? cloneToneCurves(copied.color.curves) : undefined,
        customLutTint: copied.color.customLutTint
          ? ([...copied.color.customLutTint] as [number, number, number])
          : copied.color.customLutTint,
        customLutTable: copied.color.customLutTable
          ? {
              ...copied.color.customLutTable,
              domainMin: [...copied.color.customLutTable.domainMin] as [number, number, number],
              domainMax: [...copied.color.customLutTable.domainMax] as [number, number, number],
              data: [...copied.color.customLutTable.data],
            }
          : copied.color.customLutTable,
      };
    }
    if (selection.effects) {
      next.effects = copied.effects.map((e) => ({ ...e, id: makeId('fx') }));
    }
    if (selection.keying) {
      next.keying = { ...copied.keying };
    }
    if (selection.audio) {
      next.audio = { ...copied.audio };
    }
    if (selection.speed) {
      next.speed = {
        ...copied.speed,
        curvePoints: copied.speed.curvePoints.map((pt) => ({ ...pt })),
      };
    }
    if (selection.text && copied.textStyle && c.text) {
      next.text = {
        ...copied.textStyle,
        content: c.text.content,
        wordTimings: c.text.wordTimings?.map((wt) => ({ ...wt })),
        isCaption: c.text.isCaption,
      };
    }

    return next;
  });

  return changed ? nextClips : clips;
}

/**
 * Deletes multiple clips simultaneously. When ripple is enabled, surviving clips on each track
 * shift left by the cumulative duration of deleted clips preceding them on the same track.
 */
export function deleteClipsBatch(
  clips: TimelineClip[],
  clipIds: string[],
  ripple: boolean,
  tracks?: Track[]
): TimelineClip[] {
  const lockedTrackIds = new Set(
    (tracks ?? []).filter((t) => t.locked).map((t) => t.id)
  );
  const deleteSet = new Set(
    clips
      .filter((c) => clipIds.includes(c.id) && !lockedTrackIds.has(c.trackId))
      .map((c) => c.id)
  );
  if (deleteSet.size === 0) return clips;

  const deletedClips = clips.filter((c) => deleteSet.has(c.id));
  const remaining = clips.filter((c) => !deleteSet.has(c.id));
  if (!ripple) return remaining;

  return remaining.map((c) => {
    const shiftLeft = deletedClips
      .filter((d) => d.trackId === c.trackId && d.startMs < c.startMs)
      .reduce((sum, d) => sum + d.durationMs, 0);
    if (shiftLeft <= 0) return c;
    return { ...c, startMs: Math.max(0, c.startMs - shiftLeft) };
  });
}

/**
 * Clones a group of selected clips while preserving their relative timeline spacing,
 * placing the earliest cloned clip at targetStartMs.
 */
export function duplicateClipsBatch(
  clips: TimelineClip[],
  clipIds: string[],
  targetStartMs: number
): { nextClips: TimelineClip[]; clonedIds: string[] } {
  const idSet = new Set(clipIds);
  const selected = clips.filter((c) => idSet.has(c.id));
  if (selected.length === 0) {
    return { nextClips: clips, clonedIds: [] };
  }

  const minStart = Math.min(...selected.map((c) => c.startMs));
  const baseTarget = Math.max(0, Math.round(targetStartMs));
  const cloned = selected.map((c) =>
    duplicateClipAtTime(c, baseTarget + (c.startMs - minStart), c.trackId)
  );
  return {
    nextClips: [...clips, ...cloned],
    clonedIds: cloned.map((c) => c.id),
  };
}

/**
 * Rigidly moves all unlocked selected clips together in time (and optionally vertically across
 * compatible unlocked tracks when every selected clip has a matching unlocked destination track).
 */
export function moveClipsBatch(params: {
  clips: TimelineClip[];
  selectedIds: string[];
  primaryClipId: string;
  requestedDeltaMs: number;
  trackDeltaIndex?: number;
  tracks: Track[];
  snapEnabled?: boolean;
  markers?: Marker[];
  beatTimesMs?: readonly number[];
  playheadMs?: number;
  thresholdMs?: number;
}): {
  clips: TimelineClip[];
  appliedDeltaMs: number;
  guide: TimelineSnapGuide | null;
} {
  const {
    clips,
    selectedIds,
    primaryClipId,
    requestedDeltaMs,
    trackDeltaIndex = 0,
    tracks,
    snapEnabled = false,
    markers = [],
    beatTimesMs,
    playheadMs = 0,
    thresholdMs = 120,
  } = params;

  const selectedSet = new Set(selectedIds);
  const lockedTrackIds = new Set(tracks.filter((t) => t.locked).map((t) => t.id));
  const unlockedSelected = clips.filter(
    (c) => selectedSet.has(c.id) && !lockedTrackIds.has(c.trackId)
  );
  if (unlockedSelected.length === 0) {
    return { clips, appliedDeltaMs: 0, guide: null };
  }

  const minAllowedDelta = -Math.min(...unlockedSelected.map((c) => c.startMs));
  const primary =
    unlockedSelected.find((c) => c.id === primaryClipId) ?? unlockedSelected[0];

  let deltaMs = Math.max(minAllowedDelta, Math.round(requestedDeltaMs));
  let guide: TimelineSnapGuide | null = null;

  if (snapEnabled) {
    const snapped = snapClipEdgeOrMoveMs({
      mode: 'move',
      candidateStartMs: primary.startMs + requestedDeltaMs,
      clipDurationMs: primary.durationMs,
      ignoreClipId: primary.id,
      ignoreClipIds: selectedSet,
      clips,
      markers,
      beatTimesMs,
      playheadMs,
      thresholdMs,
    });
    const snappedDelta = snapped.snappedStartMs - primary.startMs;
    if (snappedDelta >= minAllowedDelta) {
      deltaMs = snappedDelta;
      guide = snapped.guide;
    } else {
      deltaMs = minAllowedDelta;
      guide = null;
    }
  }

  const orderedTracks = [...tracks].sort((a, b) => a.order - b.order);
  const trackIdxById = new Map<string, number>();
  orderedTracks.forEach((t, i) => trackIdxById.set(t.id, i));

  let trackReassignment: Map<string, string> | null = null;
  if (trackDeltaIndex !== 0) {
    const candidateMap = new Map<string, string>();
    let allValid = true;
    for (const c of unlockedSelected) {
      const origIdx = trackIdxById.get(c.trackId);
      const origTrack = origIdx !== undefined ? orderedTracks[origIdx] : null;
      const nextIdx = origIdx !== undefined ? origIdx + trackDeltaIndex : -1;
      const nextTrack =
        nextIdx >= 0 && nextIdx < orderedTracks.length ? orderedTracks[nextIdx] : null;
      if (!origTrack || !nextTrack || !isTrackCompatibleForClip(origTrack.kind, nextTrack)) {
        allValid = false;
        break;
      }
      candidateMap.set(c.id, nextTrack.id);
    }
    if (allValid) {
      trackReassignment = candidateMap;
    }
  }

  const unlockedSet = new Set(unlockedSelected.map((c) => c.id));
  const nextClips = clips.map((c) => {
    if (!unlockedSet.has(c.id)) return c;
    return {
      ...c,
      startMs: Math.max(0, c.startMs + deltaMs),
      trackId: trackReassignment?.get(c.id) ?? c.trackId,
    };
  });

  return { clips: nextClips, appliedDeltaMs: deltaMs, guide };
}

/**
 * Batch aligns or sequentially packs selected unlocked clips.
 */
export function alignClipsBatch(
  clips: TimelineClip[],
  clipIds: string[],
  mode: 'starts' | 'ends' | 'playhead' | 'pack',
  playheadMs = 0,
  tracks?: Track[]
): TimelineClip[] {
  const idSet = new Set(clipIds);
  const lockedTrackIds = new Set(
    (tracks ?? []).filter((t) => t.locked).map((t) => t.id)
  );
  const selected = clips.filter((c) => idSet.has(c.id) && !lockedTrackIds.has(c.trackId));
  if (selected.length === 0) return clips;
  if (mode !== 'playhead' && selected.length < 2) return clips;

  const targetStartById = new Map<string, number>();

  if (mode === 'starts') {
    const earliest = Math.min(...selected.map((c) => c.startMs));
    selected.forEach((c) => targetStartById.set(c.id, earliest));
  } else if (mode === 'ends') {
    const latestEnd = Math.max(...selected.map((c) => c.startMs + c.durationMs));
    selected.forEach((c) => targetStartById.set(c.id, Math.max(0, latestEnd - c.durationMs)));
  } else if (mode === 'playhead') {
    const earliest = Math.min(...selected.map((c) => c.startMs));
    const shift = Math.max(0, Math.round(playheadMs)) - earliest;
    selected.forEach((c) => targetStartById.set(c.id, Math.max(0, c.startMs + shift)));
  } else if (mode === 'pack') {
    const byTrack = new Map<string, TimelineClip[]>();
    for (const c of selected) {
      const list = byTrack.get(c.trackId) ?? [];
      list.push(c);
      byTrack.set(c.trackId, list);
    }
    for (const list of byTrack.values()) {
      list.sort((a, b) => a.startMs - b.startMs);
      let cursor = list[0].startMs;
      for (const c of list) {
        targetStartById.set(c.id, cursor);
        cursor += c.durationMs;
      }
    }
  }

  return clips.map((c) =>
    targetStartById.has(c.id) ? { ...c, startMs: targetStartById.get(c.id)! } : c
  );
}

/**
 * Applies a pure clip updater across every selected clip on an unlocked track.
 */
export function batchUpdateClips(
  clips: TimelineClip[],
  clipIds: string[],
  updater: (clip: TimelineClip) => TimelineClip,
  tracks?: Track[]
): TimelineClip[] {
  const idSet = new Set(clipIds);
  if (idSet.size === 0) return clips;
  const lockedTrackIds = new Set(
    (tracks ?? []).filter((t) => t.locked).map((t) => t.id)
  );
  let changed = false;
  const next = clips.map((c) => {
    if (!idSet.has(c.id) || lockedTrackIds.has(c.trackId)) return c;
    const updated = updater(c);
    if (updated !== c) changed = true;
    return updated;
  });
  return changed ? next : clips;
}

export const MIN_TRACK_HEIGHT_PX = 28;
export const MAX_TRACK_HEIGHT_PX = 140;

export const TRACK_HEIGHT_PRESET_PX: Record<TrackHeightMode, number> = {
  compact: 38,
  standard: 54,
  expanded: 76,
};

/**
 * Clamps a numeric track height into the supported timeline pixel range.
 */
export function clampTrackHeightPx(heightPx: number): number {
  if (!Number.isFinite(heightPx)) return TRACK_HEIGHT_PRESET_PX.standard;
  return Math.max(MIN_TRACK_HEIGHT_PX, Math.min(MAX_TRACK_HEIGHT_PX, Math.round(heightPx)));
}

/**
 * Resolves the rendered height in pixels for a track, preferring custom heightPx when set.
 */
export function resolveTrackHeightPx(
  track: Pick<Track, 'heightMode' | 'heightPx'>
): number {
  if (typeof track.heightPx === 'number' && Number.isFinite(track.heightPx)) {
    return clampTrackHeightPx(track.heightPx);
  }
  return TRACK_HEIGHT_PRESET_PX[track.heightMode] ?? TRACK_HEIGHT_PRESET_PX.standard;
}

/**
 * Derives a legacy TrackHeightMode label from an exact pixel height.
 */
export function deriveTrackHeightMode(heightPx: number): TrackHeightMode {
  const clamped = clampTrackHeightPx(heightPx);
  if (clamped < 44) return 'compact';
  if (clamped >= 72) return 'expanded';
  return 'standard';
}

/**
 * Applies a continuous height zoom value to all tracks, all video/audio tracks, or a single track id.
 */
export function applyTrackHeightZoom(
  tracks: Track[],
  target: 'all' | 'video' | 'audio' | string,
  nextHeightPx: number
): Track[] {
  const clamped = clampTrackHeightPx(nextHeightPx);
  const nextMode = deriveTrackHeightMode(clamped);
  let changed = false;
  const nextTracks = tracks.map((t) => {
    const matches =
      target === 'all' ||
      (target === 'video' && t.kind === 'video') ||
      (target === 'audio' && t.kind === 'audio') ||
      t.id === target;
    if (!matches) return t;
    if (t.heightPx === clamped && t.heightMode === nextMode) return t;
    changed = true;
    return {
      ...t,
      heightPx: clamped,
      heightMode: nextMode,
    };
  });
  return changed ? nextTracks : tracks;
}




