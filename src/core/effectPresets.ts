import { createDefaultColor } from './defaults';
import { makeId } from './timeline';
import type {
  ClipColorGrade,
  ClipEffect,
  TimelineClip,
  TransitionKind,
} from './types';

export type EffectPresetCategory = 'all' | 'color-grade' | 'cinematic' | 'stylized' | 'vfx';

export interface EffectChainPreset {
  id: string;
  name: string;
  category: Exclude<EffectPresetCategory, 'all'>;
  description: string;
  previewGradient: string;
  previewCssFilter: string;
  badge: string;
  colorPatch?: Partial<ClipColorGrade>;
  effects: Array<{
    kind: ClipEffect['kind'];
    label: string;
    intensity: number;
  }>;
  transitionIn?: TransitionKind;
}

export const EFFECT_CHAIN_PRESETS: EffectChainPreset[] = [
  {
    id: 'chain_teal_amber',
    name: 'Teal & Amber Cinema',
    category: 'color-grade',
    description: 'Nordic Dusk LUT + warm highlight push, crisp contrast & subtle grain',
    previewGradient: 'linear-gradient(135deg, #0f172a 0%, #0e7490 45%, #d97706 100%)',
    previewCssFilter: 'contrast(1.18) saturate(1.12) sepia(0.12)',
    badge: 'Color + 2 FX',
    colorPatch: {
      lutId: 'lut_teal_amber',
      lutIntensity: 0.9,
      contrast: 16,
      saturation: 10,
      temperature: 12,
      shadows: -8,
    },
    effects: [
      { kind: 'vignette', label: 'Optical Vignette', intensity: 0.35 },
      { kind: 'grain', label: '35mm Film Grain', intensity: 0.25 },
    ],
  },
  {
    id: 'chain_matte_2383',
    name: 'Matte Print 2383',
    category: 'color-grade',
    description: 'Lifted film blacks, rolled highlights, Kodak-inspired matte print curve',
    previewGradient: 'linear-gradient(135deg, #27272a 0%, #57534e 55%, #b45309 100%)',
    previewCssFilter: 'contrast(1.15) saturate(0.88) brightness(0.98)',
    badge: 'Color + Grain',
    colorPatch: {
      lutId: 'lut_filmic_matte',
      lutIntensity: 0.95,
      contrast: 18,
      highlights: -14,
      shadows: 14,
      saturation: -10,
    },
    effects: [
      { kind: 'grain', label: '35mm Film Grain', intensity: 0.4 },
    ],
  },
  {
    id: 'chain_noir_silver',
    name: 'Noir Silver Halide',
    category: 'color-grade',
    description: 'High-contrast monochrome grade with deep vignette & silver grain',
    previewGradient: 'linear-gradient(135deg, #09090b 0%, #52525b 55%, #e4e4e7 100%)',
    previewCssFilter: 'grayscale(1) contrast(1.38) brightness(0.96)',
    badge: 'Mono Grade',
    colorPatch: {
      lutId: 'lut_silver_mono',
      lutIntensity: 1,
      saturation: -100,
      contrast: 32,
      highlights: 12,
      shadows: -18,
    },
    effects: [
      { kind: 'vignette', label: 'Optical Vignette', intensity: 0.58 },
      { kind: 'grain', label: '35mm Film Grain', intensity: 0.45 },
    ],
  },
  {
    id: 'chain_crisp_creator',
    name: 'Crisp Creator HDR',
    category: 'color-grade',
    description: 'Clean daylight punch, vibrant skin & sky separation, soft highlight bloom',
    previewGradient: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 50%, #fde68a 100%)',
    previewCssFilter: 'brightness(1.08) contrast(1.14) saturate(1.22)',
    badge: 'Color + Bloom',
    colorPatch: {
      lutId: 'lut_crisp_day',
      lutIntensity: 0.85,
      exposure: 8,
      contrast: 12,
      saturation: 18,
      highlights: 8,
    },
    effects: [
      { kind: 'glow', label: 'Halation Bloom', intensity: 0.28 },
    ],
  },
  {
    id: 'chain_anamorphic_dream',
    name: 'Anamorphic Dream',
    category: 'cinematic',
    description: 'Halation glow, dreamy optical edge falloff & warm dusk diffusion',
    previewGradient: 'linear-gradient(135deg, #312e81 0%, #9333ea 50%, #f59e0b 100%)',
    previewCssFilter: 'brightness(1.06) contrast(1.08) blur(0.6px)',
    badge: '3-Step Chain',
    colorPatch: {
      temperature: 16,
      contrast: 8,
      saturation: 6,
      highlights: 10,
    },
    effects: [
      { kind: 'glow', label: 'Halation Bloom', intensity: 0.55 },
      { kind: 'vignette', label: 'Optical Vignette', intensity: 0.42 },
      { kind: 'blur', label: 'Gaussian Soft Blur', intensity: 0.16 },
    ],
  },
  {
    id: 'chain_vhs_glitch',
    name: 'VHS Signal Glitch',
    category: 'vfx',
    description: 'Scanline tear, camera micro-shake, heavy film grain & punchy contrast',
    previewGradient: 'linear-gradient(135deg, #09090b 0%, #06b6d4 45%, #f43f5e 100%)',
    previewCssFilter: 'contrast(1.25) saturate(0.85) hue-rotate(-8deg)',
    badge: 'VFX Chain',
    colorPatch: {
      contrast: 22,
      saturation: -14,
      tint: -12,
    },
    effects: [
      { kind: 'glitch', label: 'Signal Scan Glitch', intensity: 0.68 },
      { kind: 'shake', label: 'Handheld Micro Shake', intensity: 0.4 },
      { kind: 'grain', label: '35mm Film Grain', intensity: 0.52 },
    ],
  },
  {
    id: 'chain_golden_duotone',
    name: 'Amber Duotone Pulse',
    category: 'stylized',
    description: 'Signature amber-slate color wash with dramatic vignette & highlight bloom',
    previewGradient: 'linear-gradient(135deg, #18181b 0%, #b45309 55%, #fbbf24 100%)',
    previewCssFilter: 'sepia(0.45) contrast(1.25) saturate(1.3)',
    badge: 'Stylized Look',
    colorPatch: {
      contrast: 22,
      temperature: 20,
      shadows: -10,
    },
    effects: [
      { kind: 'duotone', label: 'Amber & Slate Duotone', intensity: 0.65 },
      { kind: 'vignette', label: 'Optical Vignette', intensity: 0.48 },
      { kind: 'glow', label: 'Halation Bloom', intensity: 0.35 },
    ],
  },
  {
    id: 'chain_kinetic_motion',
    name: 'Kinetic Motion Blur',
    category: 'vfx',
    description: 'Keyframe-driven shutter streak & directional velocity blur for smooth pans and zooms',
    previewGradient: 'linear-gradient(135deg, #0f172a 0%, #2563eb 50%, #38bdf8 100%)',
    previewCssFilter: 'contrast(1.14) saturate(1.1) blur(0.8px)',
    badge: 'Vector Blur',
    colorPatch: {
      contrast: 10,
      saturation: 8,
    },
    effects: [
      { kind: 'motion-blur', label: 'Directional Motion Blur', intensity: 0.75 },
      { kind: 'vignette', label: 'Optical Vignette', intensity: 0.32 },
    ],
  },
  {
    id: 'chain_action_impact',
    name: 'Action Whip Impact',
    category: 'vfx',
    description: 'Dynamic whip-pan entry, directional motion blur, micro-shake & contrast vignette',
    previewGradient: 'linear-gradient(135deg, #450a0a 0%, #dc2626 50%, #f97316 100%)',
    previewCssFilter: 'contrast(1.2) saturate(1.18)',
    badge: 'Motion + FX',
    colorPatch: {
      contrast: 14,
      saturation: 12,
    },
    effects: [
      { kind: 'motion-blur', label: 'Directional Motion Blur', intensity: 0.7 },
      { kind: 'shake', label: 'Handheld Micro Shake', intensity: 0.55 },
      { kind: 'vignette', label: 'Optical Vignette', intensity: 0.4 },
    ],
    transitionIn: 'whip-pan',
  },
];

export function applyEffectChainToClip(
  clip: TimelineClip,
  preset: EffectChainPreset,
  mode: 'replace' | 'append' = 'replace'
): TimelineClip {
  const nextEffects: ClipEffect[] = preset.effects.map((fx) => ({
    id: makeId('fx'),
    kind: fx.kind,
    label: fx.label,
    enabled: true,
    intensity: fx.intensity,
  }));

  const mergedEffects =
    mode === 'append' ? [...clip.effects, ...nextEffects] : nextEffects;

  const baseColor = mode === 'replace' ? createDefaultColor() : clip.color;
  const nextColor: ClipColorGrade = preset.colorPatch
    ? {
        ...baseColor,
        ...preset.colorPatch,
        customLutName: mode === 'replace' ? null : clip.color.customLutName,
        customLutTint: mode === 'replace' ? null : clip.color.customLutTint,
      }
    : baseColor;

  return {
    ...clip,
    color: nextColor,
    effects: mergedEffects,
    transitionIn: preset.transitionIn ?? clip.transitionIn,
  };
}
