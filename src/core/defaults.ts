import { createDefaultMask } from './mask';
import type {
  ClipColorGrade,
  ClipEffect,
  ClipKeying,
  ClipTransform,
  CutbenchProject,
  ShortcutMap,
  ShortcutPreset,
  TimelineClip,
} from './types';

export const SAMPLE_IMAGES = {
  city: '/src/assets/images/sample_city_timelapse_1795975696335.jpg',
  studio: '/src/assets/images/sample_creator_studio_1795975696453.jpg',
  coastal: '/src/assets/images/sample_coastal_drone_1795975695729.jpg',
};

export const BUILTIN_LUTS: Array<{
  id: string;
  name: string;
  category: string;
  tint: [number, number, number];
  contrastBoost: number;
  saturationBoost: number;
}> = [
  { id: 'lut_teal_amber', name: 'Nordic Dusk', category: 'Cinematic', tint: [14, -4, -14], contrastBoost: 14, saturationBoost: 8 },
  { id: 'lut_filmic_matte', name: 'Matte Print 2383', category: 'Film', tint: [8, 6, -6], contrastBoost: 18, saturationBoost: -8 },
  { id: 'lut_crisp_day', name: 'Daylight Clean', category: 'Creator', tint: [-4, 4, 8], contrastBoost: 10, saturationBoost: 14 },
  { id: 'lut_silver_mono', name: 'Silver Halide B&W', category: 'Monochrome', tint: [0, 0, 0], contrastBoost: 24, saturationBoost: -100 },
];

export const EFFECT_PRESETS: Array<{
  kind: ClipEffect['kind'];
  label: string;
  defaultIntensity: number;
}> = [
  { kind: 'motion-blur', label: 'Directional Motion Blur', defaultIntensity: 0.65 },
  { kind: 'vignette', label: 'Optical Vignette', defaultIntensity: 0.45 },
  { kind: 'blur', label: 'Gaussian Soft Blur', defaultIntensity: 0.35 },
  { kind: 'glow', label: 'Halation Bloom', defaultIntensity: 0.4 },
  { kind: 'shake', label: 'Handheld Micro Shake', defaultIntensity: 0.3 },
  { kind: 'glitch', label: 'Signal Scan Glitch', defaultIntensity: 0.4 },
  { kind: 'grain', label: '35mm Film Grain', defaultIntensity: 0.35 },
  { kind: 'duotone', label: 'Amber & Slate Duotone', defaultIntensity: 0.55 },
];

export const SHORTCUT_PRESETS: Record<ShortcutPreset, ShortcutMap> = {
  capcut: {
    playPause: 'Space',
    shuttleBack: 'J',
    shuttleStop: 'K',
    shuttleForward: 'L',
    frameBack: 'ArrowLeft',
    frameForward: 'ArrowRight',
    split: 'S',
    copyClip: 'Ctrl+C',
    pasteClip: 'Ctrl+V',
    delete: 'Delete',
    rippleDelete: 'Shift+Delete',
    undo: 'Ctrl+Z',
    redo: 'Ctrl+Y',
    addMarker: 'M',
    toggleSnap: 'N',
    fullscreen: 'F',
    export: 'Ctrl+E',
  },
  premiere: {
    playPause: 'Space',
    shuttleBack: 'J',
    shuttleStop: 'K',
    shuttleForward: 'L',
    frameBack: 'ArrowLeft',
    frameForward: 'ArrowRight',
    split: 'Ctrl+K',
    copyClip: 'Ctrl+C',
    pasteClip: 'Ctrl+V',
    delete: 'Backspace',
    rippleDelete: 'Shift+Delete',
    undo: 'Ctrl+Z',
    redo: 'Ctrl+Y',
    addMarker: 'M',
    toggleSnap: 'S',
    fullscreen: 'Shift+F',
    export: 'Ctrl+M',
  },
};

export function createDefaultTransform(): ClipTransform {
  return {
    x: 0,
    y: 0,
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
  };
}

export function createDefaultColor(): ClipColorGrade {
  return {
    exposure: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    tint: 0,
    highlights: 0,
    shadows: 0,
    lift: { r: 0, g: 0, b: 0, luma: 0 },
    gamma: { r: 0, g: 0, b: 0, luma: 0 },
    gain: { r: 0, g: 0, b: 0, luma: 0 },
    curves: {
      luma: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      b: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    },
    lutId: null,
    lutIntensity: 0.85,
    customLutName: null,
    customLutTint: null,
    customLutTable: null,
  };
}

export function createDefaultKeying(): ClipKeying {
  return {
    mode: 'none',
    chromaColor: '#22c55e',
    tolerance: 44,
    spillSuppression: 0.6,
    edgeFeather: 2,
  };
}

export function createClipFromDefaults(
  partial: Partial<TimelineClip> & Pick<TimelineClip, 'id' | 'trackId' | 'mediaId' | 'label' | 'startMs' | 'durationMs'>
): TimelineClip {
  return {
    sourceInMs: 0,
    sourceOutMs: partial.durationMs,
    reversed: false,
    freezeFrameMs: null,
    transitionIn: 'none',
    transitionDurationMs: 450,
    speed: {
      rate: 1,
      pitchCorrection: true,
      interpolation: 'blend',
      curvePoints: [],
    },
    transform: createDefaultTransform(),
    keyframes: {},
    color: createDefaultColor(),
    keying: createDefaultKeying(),
    effects: [],
    audio: {
      volumeDb: 0,
      fadeInMs: 150,
      fadeOutMs: 200,
      noiseReduction: 0,
      noiseProfile: 'auto',
      vocalIsolation: 0,
      vocalMode: 'isolate',
      enhanceSpeech: false,
      duckTarget: false,
    },
    ...partial,
  };
}

function makeWavePeaks(seed: number, count = 48): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const isPause =
      (i >= Math.floor(count * 0.22) && i <= Math.floor(count * 0.29)) ||
      (i >= Math.floor(count * 0.62) && i <= Math.floor(count * 0.7));
    if (isPause) {
      const quiet = 0.015 + 0.02 * Math.abs(Math.sin(i * 1.7 + seed));
      out.push(Number(quiet.toFixed(3)));
      continue;
    }
    const v =
      0.28 +
      0.45 * Math.abs(Math.sin(i * 0.43 + seed)) +
      0.22 * Math.abs(Math.cos(i * 1.17 + seed * 2));
    out.push(Number(Math.min(1, v).toFixed(2)));
  }
  return out;
}

export function createInitialProject(): CutbenchProject {
  return {
    schemaVersion: '1.0.0',
    projectId: 'proj_cutbench_demo_01',
    name: 'City Dusk & Coastal Reel',
    updatedAt: new Date().toISOString(),
    settings: {
      aspectPreset: '16:9',
      width: 1920,
      height: 1080,
      fps: 30,
      sampleRate: 48000,
      proxyMode: 'auto',
      magneticTimeline: true,
      snapEnabled: true,
      autoDucking: false,
      masterVolumeDb: 0,
      masterMuted: false,
    },
    mediaBin: [
      {
        id: 'media_city',
        name: 'City Skyline Dusk.mp4',
        kind: 'video',
        sourceUrl: SAMPLE_IMAGES.city,
        durationMs: 5000,
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: false,
        synthPreset: 'city-motion',
        waveformPeaks: [],
      },
      {
        id: 'media_studio',
        name: 'Director Green Screen.mp4',
        kind: 'video',
        sourceUrl: SAMPLE_IMAGES.studio,
        durationMs: 4500,
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: true,
        waveformPeaks: makeWavePeaks(1.4),
      },
      {
        id: 'media_coastal',
        name: 'Coastal Cliff Aerial.mp4',
        kind: 'video',
        sourceUrl: SAMPLE_IMAGES.coastal,
        durationMs: 4500,
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: false,
        synthPreset: 'coastal-motion',
        waveformPeaks: [],
      },
      {
        id: 'media_music_bed',
        name: 'Horizon Pulse (CC0 Synth).wav',
        kind: 'audio',
        sourceUrl: '',
        durationMs: 12000,
        width: 0,
        height: 0,
        fps: 30,
        hasAudio: true,
        synthPreset: 'ambient',
        waveformPeaks: makeWavePeaks(3.2, 72),
      },
      {
        id: 'media_whoosh',
        name: 'Transition Air Whoosh.wav',
        kind: 'audio',
        sourceUrl: '',
        durationMs: 900,
        width: 0,
        height: 0,
        fps: 30,
        hasAudio: true,
        synthPreset: 'whoosh',
        waveformPeaks: makeWavePeaks(5.7, 24),
      },
    ],
    tracks: [
      {
        id: 'track_t1',
        kind: 'text',
        name: 'T1 Titles & Captions',
        order: 0,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        heightMode: 'compact',
      },
      {
        id: 'track_v2',
        kind: 'video',
        name: 'V2 Overlay / Key',
        order: 1,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        heightMode: 'standard',
      },
      {
        id: 'track_v1',
        kind: 'video',
        name: 'V1 Main Video',
        order: 2,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        heightMode: 'standard',
      },
      {
        id: 'track_a1',
        kind: 'audio',
        name: 'A1 Music & Voice',
        order: 3,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: -2,
        pan: 0,
        heightMode: 'standard',
      },
    ],
    clips: [
      createClipFromDefaults({
        id: 'clip_city_1',
        trackId: 'track_v1',
        mediaId: 'media_city',
        label: 'City Skyline Dusk',
        startMs: 0,
        durationMs: 4200,
        sourceInMs: 0,
        sourceOutMs: 4200,
        keyframes: {
          scale: [
            { id: 'kf_1', timeMs: 0, value: 1.0, easing: 'easeInOut' },
            { id: 'kf_2', timeMs: 4200, value: 1.08, easing: 'linear' },
          ],
        },
        effects: [
          { id: 'fx_1', kind: 'vignette', label: 'Optical Vignette', enabled: true, intensity: 0.35 },
        ],
      }),
      createClipFromDefaults({
        id: 'clip_coastal_2',
        trackId: 'track_v1',
        mediaId: 'media_coastal',
        label: 'Coastal Cliff Aerial',
        startMs: 4200,
        durationMs: 4200,
        sourceInMs: 0,
        sourceOutMs: 4200,
        transitionIn: 'cross-dissolve',
        transitionDurationMs: 600,
      }),
      createClipFromDefaults({
        id: 'clip_studio_v2',
        trackId: 'track_v2',
        mediaId: 'media_studio',
        label: 'Director Green Screen',
        startMs: 8400,
        durationMs: 3200,
        sourceInMs: 0,
        sourceOutMs: 3200,
        transitionIn: 'slide-left',
        transitionDurationMs: 450,
      }),
      createClipFromDefaults({
        id: 'clip_title_1',
        trackId: 'track_t1',
        mediaId: 'media_city',
        label: 'Opening Title',
        startMs: 300,
        durationMs: 3200,
        sourceInMs: 0,
        sourceOutMs: 3200,
        transform: {
          ...createDefaultTransform(),
          y: 0.25,
        },
        text: {
          content: 'GOLDEN HOUR IN THE CITY',
          fontFamily: 'Plus Jakarta Sans',
          fontSize: 54,
          fontWeight: '700',
          fill: '#fafafa',
          strokeColor: '#09090b',
          strokeWidth: 4,
          shadow: true,
          backgroundBox: true,
          backgroundColor: 'rgba(9, 9, 11, 0.55)',
          animationIn: 'slide-up',
          animationOut: 'fade',
        },
      }),
      createClipFromDefaults({
        id: 'clip_music_1',
        trackId: 'track_a1',
        mediaId: 'media_music_bed',
        label: 'Horizon Pulse (CC0 Synth)',
        startMs: 0,
        durationMs: 11600,
        sourceInMs: 0,
        sourceOutMs: 11600,
        audio: {
          volumeDb: -3,
          fadeInMs: 600,
          fadeOutMs: 900,
          noiseReduction: 0,
          noiseProfile: 'auto',
          vocalIsolation: 0,
          vocalMode: 'isolate',
          enhanceSpeech: false,
          duckTarget: true,
        },
      }),
    ],
    markers: [
      { id: 'mk_1', timeMs: 4200, label: 'Scene Cut', kind: 'user', color: '#f59e0b' },
      { id: 'mk_2', timeMs: 8400, label: 'Studio Entry', kind: 'beat', color: '#38bdf8' },
    ],
    transcript: {
      language: 'en',
      words: [
        { id: 'w1', clipId: 'clip_city_1', text: 'Welcome', startMs: 200, endMs: 650, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w2', clipId: 'clip_city_1', text: 'to', startMs: 660, endMs: 850, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w3', clipId: 'clip_city_1', text: 'the', startMs: 860, endMs: 1020, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w4', clipId: 'clip_city_1', text: 'um', startMs: 1050, endMs: 1450, speaker: 'Speaker 1', isFiller: true, deleted: false },
        { id: 'w5', clipId: 'clip_city_1', text: 'evening', startMs: 1480, endMs: 2000, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w6', clipId: 'clip_city_1', text: 'skyline', startMs: 2020, endMs: 2650, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w7', clipId: 'clip_city_1', text: 'cut.', startMs: 2680, endMs: 3150, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w8', clipId: 'clip_coastal_2', text: 'Next,', startMs: 4350, endMs: 4750, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w9', clipId: 'clip_coastal_2', text: 'we', startMs: 4760, endMs: 4950, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w10', clipId: 'clip_coastal_2', text: 'fly', startMs: 4960, endMs: 5300, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w11', clipId: 'clip_coastal_2', text: 'over', startMs: 5320, endMs: 5700, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w12', clipId: 'clip_coastal_2', text: 'uh', startMs: 5720, endMs: 6150, speaker: 'Speaker 1', isFiller: true, deleted: false },
        { id: 'w13', clipId: 'clip_coastal_2', text: 'the', startMs: 6180, endMs: 6350, speaker: 'Speaker 1', isFiller: false, deleted: false },
        { id: 'w14', clipId: 'clip_coastal_2', text: 'coastline.', startMs: 6360, endMs: 7100, speaker: 'Speaker 1', isFiller: false, deleted: false },
      ],
    },
    brandKit: {
      name: 'Studio Monochrome + Amber',
      primaryColor: '#fafafa',
      accentColor: '#f59e0b',
      headingFont: 'Plus Jakarta Sans',
      bodyFont: 'DM Sans',
      watermarkFree: true,
    },
  };
}

export function createBlankProject(name = 'Untitled Sequence'): CutbenchProject {
  return {
    schemaVersion: '1.0.0',
    projectId: `proj_${Math.random().toString(36).slice(2, 9)}`,
    name,
    updatedAt: new Date().toISOString(),
    settings: {
      aspectPreset: '16:9',
      width: 1920,
      height: 1080,
      fps: 30,
      sampleRate: 48000,
      proxyMode: 'auto',
      magneticTimeline: true,
      snapEnabled: true,
      autoDucking: false,
      masterVolumeDb: 0,
      masterMuted: false,
    },
    mediaBin: [],
    tracks: [
      {
        id: 'track_t1',
        kind: 'text',
        name: 'T1 Titles',
        order: 0,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        heightMode: 'compact',
      },
      {
        id: 'track_v1',
        kind: 'video',
        name: 'V1 Video',
        order: 1,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        heightMode: 'standard',
      },
      {
        id: 'track_a1',
        kind: 'audio',
        name: 'A1 Audio',
        order: 2,
        muted: false,
        solo: false,
        locked: false,
        volumeDb: 0,
        pan: 0,
        heightMode: 'standard',
      },
    ],
    clips: [],
    markers: [],
    transcript: {
      language: 'en',
      words: [],
    },
    brandKit: {
      name: 'Studio Monochrome + Amber',
      primaryColor: '#fafafa',
      accentColor: '#f59e0b',
      headingFont: 'Plus Jakarta Sans',
      bodyFont: 'DM Sans',
      watermarkFree: true,
    },
  };
}
