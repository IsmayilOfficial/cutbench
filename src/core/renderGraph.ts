import { evaluateKeyframes, mapTimelineToSourceMs } from './keyframes';
import { cloneClipMask } from './mask';
import { computeKeyframeMotionVector, type FrameMotionVector } from './motionBlur';
import { findAdjacentClipPairs } from './transitions';
import type {
  BlendMode,
  ClipColorGrade,
  ClipEffect,
  ClipKeying,
  ClipMask,
  ClipTextSettings,
  MaskShape,
  MediaAsset,
  CutbenchProject,
  TimelineClip,
  TrackKind,
  TransitionKind,
} from './types';

export interface EvaluatedTransform {
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  opacity: number;
  blendMode: BlendMode;
  cropTop: number;
  cropRight: number;
  cropBottom: number;
  cropLeft: number;
  maskShape: MaskShape;
  maskFeather: number;
  mask?: ClipMask;
}

export interface RenderClipNode {
  clipId: string;
  trackId: string;
  trackKind: TrackKind;
  mediaId: string;
  mediaKind: MediaAsset['kind'] | 'text';
  mediaName: string;
  sourceUrl: string;
  synthPreset?: MediaAsset['synthPreset'];
  localTimeMs: number;
  sourceTimeMs: number;
  durationMs: number;
  transitionIn: TransitionKind;
  transitionKind: TransitionKind;
  transitionRole?: 'outgoing' | 'incoming';
  transitionProgress: number; // 0..1 when inside transition window, 1 otherwise
  transform: EvaluatedTransform;
  color: ClipColorGrade;
  keying: ClipKeying;
  effects: ClipEffect[];
  motionVector?: FrameMotionVector;
  text?: ClipTextSettings;
  stickerEmoji?: string;
}

export interface RenderFrameGraph {
  width: number;
  height: number;
  fps: number;
  playheadMs: number;
  nodes: RenderClipNode[];
}

function evaluateClipTransform(clip: TimelineClip, localMs: number): EvaluatedTransform {
  return {
    x: evaluateKeyframes(clip.keyframes.x, localMs, clip.transform.x),
    y: evaluateKeyframes(clip.keyframes.y, localMs, clip.transform.y),
    scale: evaluateKeyframes(clip.keyframes.scale, localMs, clip.transform.scale),
    rotationDeg: evaluateKeyframes(
      clip.keyframes.rotationDeg,
      localMs,
      clip.transform.rotationDeg
    ),
    opacity: Math.max(
      0,
      Math.min(1, evaluateKeyframes(clip.keyframes.opacity, localMs, clip.transform.opacity))
    ),
    blendMode: clip.transform.blendMode,
    cropTop: clip.transform.cropTop,
    cropRight: clip.transform.cropRight,
    cropBottom: clip.transform.cropBottom,
    cropLeft: clip.transform.cropLeft,
    maskShape: clip.transform.maskShape,
    maskFeather: clip.transform.maskFeather,
    mask: cloneClipMask(clip.transform.mask),
  };
}

function createRenderNode(
  clip: TimelineClip,
  trackKind: TrackKind,
  mediaMap: Map<string, MediaAsset>,
  localTimeMs: number,
  transitionKind: TransitionKind,
  transitionProgress: number,
  width: number,
  height: number,
  fps: number,
  transitionRole?: 'outgoing' | 'incoming'
): RenderClipNode {
  const asset = mediaMap.get(clip.mediaId);
  const enabledEffects = clip.effects.filter((fx) => fx.enabled);
  const mbFx = enabledEffects.find((fx) => fx.kind === 'motion-blur');
  const motionVector =
    mbFx && mbFx.intensity > 0
      ? computeKeyframeMotionVector(clip, localTimeMs, width, height, fps, mbFx.intensity)
      : undefined;
  return {
    clipId: clip.id,
    trackId: clip.trackId,
    trackKind,
    mediaId: clip.mediaId,
    mediaKind: clip.text || clip.stickerEmoji ? 'text' : asset?.kind ?? 'video',
    mediaName: asset?.name ?? clip.label,
    sourceUrl: asset?.sourceUrl ?? '',
    synthPreset: asset?.synthPreset,
    localTimeMs,
    sourceTimeMs: mapTimelineToSourceMs(clip, localTimeMs),
    durationMs: clip.durationMs,
    transitionIn: clip.transitionIn,
    transitionKind,
    transitionRole,
    transitionProgress,
    transform: evaluateClipTransform(clip, localTimeMs),
    color: clip.color,
    keying: clip.keying,
    effects: enabledEffects,
    motionVector,
    text: clip.text,
    stickerEmoji: clip.stickerEmoji,
  };
}

/**
 * Pure render graph builder: converts project + playhead timestamp into a deterministic
 * ordered node list with evaluated keyframes, speed curves, and two-clip transitions.
 */
export function buildRenderGraph(
  project: CutbenchProject,
  playheadMs: number
): RenderFrameGraph {
  const orderedTracks = [...project.tracks].sort((a, b) => a.order - b.order);
  const trackMap = new Map(orderedTracks.map((t) => [t.id, t]));
  const mediaMap = new Map(project.mediaBin.map((m) => [m.id, m]));

  const adjacentPairs = findAdjacentClipPairs(project.clips);
  const outgoingByToClipId = new Map<string, TimelineClip>();
  for (const pair of adjacentPairs) {
    outgoingByToClipId.set(pair.toClip.id, pair.fromClip);
  }

  const activeClips = project.clips
    .filter((c) => {
      const tr = trackMap.get(c.trackId);
      if (!tr || tr.muted || tr.kind === 'audio') return false;
      return playheadMs >= c.startMs && playheadMs <= c.startMs + c.durationMs;
    })
    .sort((a, b) => {
      const ta = trackMap.get(a.trackId)?.order ?? 0;
      const tb = trackMap.get(b.trackId)?.order ?? 0;
      if (tb !== ta) return tb - ta;
      return a.startMs - b.startMs;
    });

  // Suppress outgoing clips that share the exact cut frame with an active transitioning incoming clip
  const suppressedAsOutgoing = new Set<string>();
  const activeOutgoingPartners = new Map<string, TimelineClip>();

  for (const clip of activeClips) {
    const localTimeMs = Math.max(0, playheadMs - clip.startMs);
    const trWindow = Math.max(1, clip.transitionDurationMs);
    if (clip.transitionIn !== 'none' && localTimeMs < trWindow) {
      const partner = outgoingByToClipId.get(clip.id);
      if (partner) {
        activeOutgoingPartners.set(clip.id, partner);
        suppressedAsOutgoing.add(partner.id);
      }
    }
  }

  const nodes: RenderClipNode[] = [];

  for (const clip of activeClips) {
    if (suppressedAsOutgoing.has(clip.id)) continue;
    const track = trackMap.get(clip.trackId);
    if (!track) continue;

    const localTimeMs = Math.max(0, playheadMs - clip.startMs);
    const trWindow = Math.max(1, clip.transitionDurationMs);
    const inTransition = clip.transitionIn !== 'none' && localTimeMs < trWindow;
    const transitionProgress = inTransition
      ? Math.max(0, Math.min(1, localTimeMs / trWindow))
      : 1;

    const outgoingPartner = activeOutgoingPartners.get(clip.id);
    if (inTransition && outgoingPartner) {
      nodes.push(
        createRenderNode(
          outgoingPartner,
          track.kind,
          mediaMap,
          outgoingPartner.durationMs,
          clip.transitionIn,
          transitionProgress,
          project.settings.width,
          project.settings.height,
          project.settings.fps,
          'outgoing'
        )
      );
    }

    nodes.push(
      createRenderNode(
        clip,
        track.kind,
        mediaMap,
        localTimeMs,
        inTransition ? clip.transitionIn : 'none',
        transitionProgress,
        project.settings.width,
        project.settings.height,
        project.settings.fps,
        inTransition ? 'incoming' : undefined
      )
    );
  }

  return {
    width: project.settings.width,
    height: project.settings.height,
    fps: project.settings.fps,
    playheadMs,
    nodes,
  };
}
