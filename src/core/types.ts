export type AspectPreset = '16:9' | '9:16' | '1:1' | '4:5' | 'custom';
export type SafeZonePreset = 'none' | 'tiktok' | 'reels' | 'shorts' | 'broadcast';
export type WorkspaceMode = 'beginner' | 'advanced';
export type ThemeMode = 'dark' | 'light' | 'high-contrast';
export type EditTool = 'select' | 'razor' | 'ripple' | 'roll' | 'slip' | 'slide';

export type TrackKind = 'video' | 'audio' | 'text' | 'sticker' | 'adjustment';
export type TrackHeightMode = 'compact' | 'standard' | 'expanded';

export type EasingType = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bezier' | 'hold';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';
export type MaskShape = 'none' | 'rectangle' | 'circle' | 'ellipse';
export type TransitionKind =
  | 'none'
  | 'cross-dissolve'
  | 'fade-black'
  | 'wipe-left'
  | 'wipe-right'
  | 'wipe-up'
  | 'slide-left'
  | 'slide-right'
  | 'zoom-cut'
  | 'whip-pan';

export interface Keyframe {
  id: string;
  timeMs: number; // offset relative to clip start
  value: number;
  easing: EasingType;
  bezier?: [number, number, number, number]; // [x1, y1, x2, y2]
}

export type KeyframeProperty =
  | 'x'
  | 'y'
  | 'scale'
  | 'rotationDeg'
  | 'opacity'
  | 'volumeDb'
  | 'blur'
  | 'vignette';

export interface SpeedCurvePoint {
  tNorm: number; // 0..1 across clip
  rate: number;  // 0.25..8
}

export interface ClipSpeedConfig {
  rate: number;
  pitchCorrection: boolean;
  interpolation: 'nearest' | 'blend' | 'optical_flow';
  curvePoints: SpeedCurvePoint[];
}

export interface MaskPoint {
  id: string;
  x: number; // normalized 0..1 relative to clip frame width (0 = left, 1 = right)
  y: number; // normalized 0..1 relative to clip frame height (0 = top, 1 = bottom)
}

export interface ClipMask {
  shape: MaskShape;
  mode: 'reveal' | 'hide';
  featherPx: number; // 0..60 px
  opacity: number; // 0..1
  points: MaskPoint[];
}

export interface ClipTransform {
  x: number; // normalized offset -1..1 relative to canvas width
  y: number; // normalized offset -1..1 relative to canvas height
  scale: number; // 1 = 100%
  rotationDeg: number;
  opacity: number; // 0..1
  blendMode: BlendMode;
  cropTop: number;    // 0..0.45
  cropRight: number;  // 0..0.45
  cropBottom: number; // 0..0.45
  cropLeft: number;   // 0..0.45
  maskShape: MaskShape;
  maskFeather: number; // 0..40 px
  mask?: ClipMask;
}

export interface ColorWheelBalance {
  r: number;    // -1..1 chromatic offset
  g: number;    // -1..1 chromatic offset
  b: number;    // -1..1 chromatic offset
  luma: number; // -1..1 luminance shift
}

export interface CubeLutTable {
  title: string;
  size: number;
  originalSize?: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Flattened RGB triplets of length size^3 * 3 in .cube order (R varies fastest, B slowest). */
  data: number[];
}

export type ToneCurveChannel = 'luma' | 'r' | 'g' | 'b';

export interface ToneCurvePoint {
  x: number; // 0..1 input
  y: number; // 0..1 output
}

export interface ToneCurves {
  luma: ToneCurvePoint[];
  r: ToneCurvePoint[];
  g: ToneCurvePoint[];
  b: ToneCurvePoint[];
}

export interface ClipColorGrade {
  exposure: number;    // -100..100
  contrast: number;    // -100..100
  saturation: number;  // -100..100
  temperature: number; // -100..100
  tint: number;        // -100..100
  highlights: number;  // -100..100
  shadows: number;     // -100..100
  lift?: ColorWheelBalance;
  gamma?: ColorWheelBalance;
  gain?: ColorWheelBalance;
  curves?: ToneCurves;
  lutId: string | null;
  lutIntensity: number; // 0..1
  customLutName?: string | null;
  customLutTint?: [number, number, number] | null;
  customLutTable?: CubeLutTable | null;
}

export interface ClipKeying {
  mode: 'none' | 'chroma' | 'ai_person';
  chromaColor: string;
  tolerance: number;        // 5..120
  spillSuppression: number; // 0..1
  edgeFeather: number;      // 0..10
}

export interface ClipEffect {
  id: string;
  kind:
    | 'blur'
    | 'glow'
    | 'vignette'
    | 'shake'
    | 'glitch'
    | 'grain'
    | 'duotone'
    | 'motion-blur';
  label: string;
  enabled: boolean;
  intensity: number; // 0..1
}

export type NoiseReductionProfile = 'auto' | 'hum' | 'hiss' | 'wind';
export type VocalIsolationMode = 'isolate' | 'remove';

export interface ClipAudioSettings {
  volumeDb: number; // -48..+12
  fadeInMs: number;
  fadeOutMs: number;
  noiseReduction: number; // 0..1
  noiseProfile?: NoiseReductionProfile;
  vocalIsolation?: number; // 0..1
  vocalMode?: VocalIsolationMode;
  enhanceSpeech: boolean;
  duckTarget: boolean;
}

export type TextAnimationIn =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'slide-left'
  | 'pop'
  | 'bounce'
  | 'typewriter'
  | 'word-pop';

export type TextAnimationOut = 'none' | 'fade' | 'slide-down' | 'pop-out';

export type KaraokeHighlightMode = 'none' | 'pill' | 'highlight' | 'underline' | 'fill';

export interface TextWordTiming {
  text: string;
  startOffsetMs: number;
  endOffsetMs: number;
}

export interface ClipTextSettings {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: '500' | '600' | '700';
  fill: string;
  strokeColor: string;
  strokeWidth: number;
  shadow: boolean;
  backgroundBox: boolean;
  backgroundColor: string;
  animationIn: TextAnimationIn;
  animationOut: TextAnimationOut;
  animDurationMs?: number;
  karaokeMode?: KaraokeHighlightMode;
  highlightColor?: string;
  highlightTextColor?: string;
  pillBgColor?: string;
  pillBgGradientColor?: string;
  pillGradientEnabled?: boolean;
  pillRadiusPx?: number;
  gradientEnabled?: boolean;
  gradientColor?: string;
  gradientAngleDeg?: number;
  glowEnabled?: boolean;
  glowColor?: string;
  glowBlurPx?: number;
  glowActiveOnly?: boolean;
  letterSpacingPx?: number;
  uppercase?: boolean;
  boxRadiusPx?: number;
  wordTimings?: TextWordTiming[];
  presetId?: string;
  isCaption?: boolean;
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: 'video' | 'audio' | 'image' | 'compound';
  sourceUrl: string;
  thumbnailUrl?: string;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  aiGenerated?: boolean;
  synthPreset?: 'ambient' | 'beat' | 'whoosh' | 'city-motion' | 'coastal-motion';
  waveformPeaks: number[];
  fileSizeBytes?: number;
  estimatedBitrateMbps?: number;
  proxyGenerated?: boolean;
  proxyUrl?: string;
  proxyWidth?: number;
  proxyHeight?: number;
  proxyFileSizeBytes?: number;
  proxyStatus?: 'none' | 'queued' | 'generating' | 'ready' | 'error';
  proxyProgress?: number;
  proxyError?: string;
  compoundClips?: TimelineClip[];
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  order: number;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  volumeDb: number;
  pan: number; // -1..1
  eqLowDb?: number; // -12..+12 dB low shelf (120 Hz)
  eqMidDb?: number; // -12..+12 dB peaking (1 kHz)
  eqHighDb?: number; // -12..+12 dB high shelf (6 kHz)
  heightMode: TrackHeightMode;
  heightPx?: number; // optional custom height in pixels (28..140)
}

export interface TimelineClip {
  id: string;
  trackId: string;
  mediaId: string;
  label: string;
  startMs: number;
  durationMs: number;
  sourceInMs: number;
  sourceOutMs: number;
  reversed: boolean;
  freezeFrameMs: number | null;
  transitionIn: TransitionKind;
  transitionDurationMs: number;
  speed: ClipSpeedConfig;
  transform: ClipTransform;
  keyframes: Partial<Record<KeyframeProperty, Keyframe[]>>;
  color: ClipColorGrade;
  keying: ClipKeying;
  effects: ClipEffect[];
  audio: ClipAudioSettings;
  text?: ClipTextSettings;
  stickerEmoji?: string;
}

export type ClipAttributeCategory =
  | 'transform'
  | 'color'
  | 'effects'
  | 'keying'
  | 'audio'
  | 'speed'
  | 'text';

export type ClipAttributeSelection = Partial<Record<ClipAttributeCategory, boolean>>;

export type CopiedClipTextStyle = Omit<ClipTextSettings, 'content' | 'wordTimings' | 'isCaption'>;

export interface CopiedClipAttributes {
  sourceClipId: string;
  sourceLabel: string;
  transform: ClipTransform;
  color: ClipColorGrade;
  effects: ClipEffect[];
  keying: ClipKeying;
  audio: ClipAudioSettings;
  speed: ClipSpeedConfig;
  textStyle?: CopiedClipTextStyle;
}

export interface Marker {
  id: string;
  timeMs: number;
  label: string;
  kind: 'user' | 'beat' | 'chapter';
  color: string;
}

export interface TranscriptWord {
  id: string;
  clipId: string;
  text: string;
  startMs: number;
  endMs: number;
  speaker: string;
  isFiller: boolean;
  deleted: boolean;
}

export interface BrandKit {
  name: string;
  primaryColor: string;
  accentColor: string;
  headingFont: string;
  bodyFont: string;
  watermarkFree: true;
}

export interface ProjectSettings {
  aspectPreset: AspectPreset;
  width: number;
  height: number;
  fps: 24 | 30 | 60;
  sampleRate: 44100 | 48000;
  proxyMode: 'off' | 'auto' | 'always';
  magneticTimeline: boolean;
  snapEnabled: boolean;
  autoDucking: boolean;
  masterVolumeDb?: number;
  masterMuted?: boolean;
  workAreaInMs?: number | null;
  workAreaOutMs?: number | null;
}

export interface CutbenchProject {
  schemaVersion: '1.0.0';
  projectId: string;
  name: string;
  updatedAt: string;
  settings: ProjectSettings;
  mediaBin: MediaAsset[];
  tracks: Track[];
  clips: TimelineClip[];
  markers: Marker[];
  transcript: {
    language: string;
    words: TranscriptWord[];
  };
  brandKit: BrandKit;
}

export type ShortcutPreset = 'capcut' | 'premiere';

export type ShortcutAction =
  | 'playPause'
  | 'shuttleBack'
  | 'shuttleStop'
  | 'shuttleForward'
  | 'frameBack'
  | 'frameForward'
  | 'split'
  | 'copyClip'
  | 'pasteClip'
  | 'delete'
  | 'rippleDelete'
  | 'undo'
  | 'redo'
  | 'addMarker'
  | 'toggleSnap'
  | 'fullscreen'
  | 'export';

export type ShortcutMap = Record<ShortcutAction, string>;

// TODO(Milestone 2: Export): Extend ExportConfig for desktop FFmpeg NVENC/QSV/AMF IPC profiles.
// TODO(Milestone 3: Keyframes & Effects): Extend ClipEffect/Keyframe graph evaluation in renderGraph.ts.
export interface ExportConfig {
  preset: 'tiktok' | 'youtube' | 'instagram' | 'custom';
  format:
    | 'video-mp4'
    | 'video-webm'
    | 'still-png'
    | 'audio-wav'
    | 'image-gif'
    | 'image-sequence';
  codecLabel: 'H.264 (NVENC/MF)' | 'H.265 (HEVC)' | 'AV1 (SVT-AV1)' | 'ProRes 422' | 'VP9 / WebM';
  width: number;
  height: number;
  fps: 24 | 30 | 60;
  bitrateMbps: number;
  normalizeLufs: boolean;
  targetLufs: -14 | -16;
  rangeMode?: 'full' | 'work-area' | 'custom';
  rangeStartMs?: number;
  rangeEndMs?: number;
  gifFps?: 8 | 10 | 12 | 15 | 24;
  gifWidth?: 320 | 480 | 640 | 720;
  gifLoop?: boolean;
}

export interface ExportJob {
  id: string;
  filename: string;
  presetLabel: string;
  format: ExportConfig['format'];
  config: ExportConfig;
  status: 'queued' | 'rendering' | 'completed' | 'cancelled' | 'error';
  progress: number; // 0..100
  codecUsed?: string;
  fallbackNotice?: string;
  downloadUrl?: string;
  fileSizeBytes?: number;
  errorMessage?: string;
  createdAt: string;
}

export interface ProxyJob {
  id: string;
  mediaId: string;
  assetName: string;
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
  estimatedBitrateMbps?: number;
  status: 'queued' | 'generating' | 'completed' | 'cancelled' | 'error';
  progress: number; // 0..100
  codecUsed?: string;
  proxySizeBytes?: number;
  errorMessage?: string;
  createdAt: string;
}
