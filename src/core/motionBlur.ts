import { evaluateKeyframes } from './keyframes';
import type { TimelineClip } from './types';

export interface MotionSampleStep {
  dxPx: number;
  dyPx: number;
  scaleDelta: number;
  rotationDeltaDeg: number;
  weight: number;
}

export interface FrameMotionVector {
  dxPx: number;
  dyPx: number;
  dScale: number;
  dRotationDeg: number;
  magnitudePx: number;
  angleRad: number;
  angleDeg: number;
  bridgeBlurPx: number;
  hasKeyframeMotion: boolean;
  samples: MotionSampleStep[];
}

export const MOTION_BLUR_TAP_COUNT = 8; // 1/8 = 0.125 exact binary weight for additive accumulation

export function hasTransformKeyframes(clip: TimelineClip): boolean {
  const kf = clip.keyframes;
  return Boolean(
    (kf.x && kf.x.length >= 2) ||
      (kf.y && kf.y.length >= 2) ||
      (kf.scale && kf.scale.length >= 2) ||
      (kf.rotationDeg && kf.rotationDeg.length >= 2)
  );
}

/**
 * Evaluates a clip's per-frame transformation velocity vector from successive keyframes
 * over a centered shutter interval around `localTimeMs` and builds directional blur taps.
 */
export function computeKeyframeMotionVector(
  clip: TimelineClip,
  localTimeMs: number,
  width: number,
  height: number,
  fps: number,
  intensity: number
): FrameMotionVector {
  const clampedIntensity = Math.max(0, Math.min(1, intensity));
  const keyframesActive = hasTransformKeyframes(clip);

  if (clampedIntensity <= 0.001 || !keyframesActive || clip.durationMs <= 1) {
    return {
      dxPx: 0,
      dyPx: 0,
      dScale: 0,
      dRotationDeg: 0,
      magnitudePx: 0,
      angleRad: 0,
      angleDeg: 0,
      bridgeBlurPx: 0,
      hasKeyframeMotion: keyframesActive,
      samples: [
        {
          dxPx: 0,
          dyPx: 0,
          scaleDelta: 0,
          rotationDeltaDeg: 0,
          weight: 1,
        },
      ],
    };
  }

  const safeFps = Math.max(1, fps || 30);
  const frameMs = 1000 / safeFps;
  const halfWindow = frameMs * 0.5;
  const tCenter = Math.max(0, Math.min(clip.durationMs, localTimeMs));
  const t0 = Math.max(0, tCenter - halfWindow);
  const t1 = Math.min(clip.durationMs, tCenter + halfWindow);
  const span = t1 - t0;
  const normFactor = span > 0.01 ? frameMs / span : 0;

  const x0 = evaluateKeyframes(clip.keyframes.x, t0, clip.transform.x);
  const x1 = evaluateKeyframes(clip.keyframes.x, t1, clip.transform.x);
  const y0 = evaluateKeyframes(clip.keyframes.y, t0, clip.transform.y);
  const y1 = evaluateKeyframes(clip.keyframes.y, t1, clip.transform.y);
  const s0 = evaluateKeyframes(clip.keyframes.scale, t0, clip.transform.scale);
  const s1 = evaluateKeyframes(clip.keyframes.scale, t1, clip.transform.scale);
  const r0 = evaluateKeyframes(clip.keyframes.rotationDeg, t0, clip.transform.rotationDeg);
  const r1 = evaluateKeyframes(clip.keyframes.rotationDeg, t1, clip.transform.rotationDeg);

  // intensity 0.5 => 1.0x frame delta (180-deg shutter), 1.0 => 2.0x (360-deg shutter)
  const shutterScale = clampedIntensity * 2;
  const dxPx = (x1 - x0) * normFactor * width * shutterScale;
  const dyPx = (y1 - y0) * normFactor * height * shutterScale;
  const dScale = (s1 - s0) * normFactor * shutterScale;
  const dRotationDeg = (r1 - r0) * normFactor * shutterScale;

  const refRadius = Math.min(width, height) * 0.3;
  const rotArcPx = Math.abs((dRotationDeg * Math.PI) / 180) * refRadius;
  const scaleRadialPx = Math.abs(dScale) * (Math.min(width, height) * 0.25);
  const magnitudePx = Math.hypot(dxPx, dyPx) + rotArcPx + scaleRadialPx;

  const angleRad = Math.atan2(dyPx, dxPx);
  const angleDeg = Math.round((angleRad * 180) / Math.PI);

  if (magnitudePx < 1.0) {
    return {
      dxPx,
      dyPx,
      dScale,
      dRotationDeg,
      magnitudePx,
      angleRad,
      angleDeg,
      bridgeBlurPx: 0,
      hasKeyframeMotion: true,
      samples: [
        {
          dxPx: 0,
          dyPx: 0,
          scaleDelta: 0,
          rotationDeltaDeg: 0,
          weight: 1,
        },
      ],
    };
  }

  const tapCount = magnitudePx > 28 ? 16 : MOTION_BLUR_TAP_COUNT;
  const weight = 1 / tapCount;
  const samples: MotionSampleStep[] = [];
  for (let i = 0; i < tapCount; i++) {
    const u = i / (tapCount - 1) - 0.5;
    samples.push({
      dxPx: dxPx * u,
      dyPx: dyPx * u,
      scaleDelta: dScale * u,
      rotationDeltaDeg: dRotationDeg * u,
      weight,
    });
  }

  const tapSpacingPx = magnitudePx / Math.max(1, tapCount - 1);
  const bridgeBlurPx =
    tapSpacingPx > 2.0 ? Math.min(5.0, (tapSpacingPx - 2.0) * 0.5) : 0;

  return {
    dxPx,
    dyPx,
    dScale,
    dRotationDeg,
    magnitudePx,
    angleRad,
    angleDeg,
    bridgeBlurPx,
    hasKeyframeMotion: true,
    samples,
  };
}
