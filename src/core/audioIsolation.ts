import type {
  ClipAudioSettings,
  NoiseReductionProfile,
  VocalIsolationMode,
} from './types';

export interface AudioIsolationPreset {
  id: 'off' | 'voice_clean' | 'podcast' | 'studio' | 'karaoke';
  label: string;
  noiseReduction: number;
  noiseProfile: NoiseReductionProfile;
  vocalIsolation: number;
  vocalMode: VocalIsolationMode;
}

export const AUDIO_ISOLATION_PRESETS: AudioIsolationPreset[] = [
  {
    id: 'off',
    label: 'Off',
    noiseReduction: 0,
    noiseProfile: 'auto',
    vocalIsolation: 0,
    vocalMode: 'isolate',
  },
  {
    id: 'voice_clean',
    label: 'Clean',
    noiseReduction: 0.55,
    noiseProfile: 'auto',
    vocalIsolation: 0.45,
    vocalMode: 'isolate',
  },
  {
    id: 'podcast',
    label: 'Podcast',
    noiseReduction: 0.75,
    noiseProfile: 'hiss',
    vocalIsolation: 0.8,
    vocalMode: 'isolate',
  },
  {
    id: 'studio',
    label: 'Studio',
    noiseReduction: 0.4,
    noiseProfile: 'hum',
    vocalIsolation: 0.65,
    vocalMode: 'isolate',
  },
  {
    id: 'karaoke',
    label: 'Karaoke',
    noiseReduction: 0.15,
    noiseProfile: 'auto',
    vocalIsolation: 0.9,
    vocalMode: 'remove',
  },
];

export const NOISE_PROFILE_OPTIONS: Array<{
  id: NoiseReductionProfile;
  label: string;
  shortLabel: string;
}> = [
  { id: 'auto', label: 'Auto Broadband', shortLabel: 'Auto' },
  { id: 'hum', label: '60 Hz Hum', shortLabel: '60Hz Hum' },
  { id: 'hiss', label: 'Room Hiss', shortLabel: 'Hiss' },
  { id: 'wind', label: 'Wind Rumble', shortLabel: 'Wind' },
];

export function clampUnit01(value: number | undefined | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function resolveNoiseProfile(profile: unknown): NoiseReductionProfile {
  if (profile === 'hum' || profile === 'hiss' || profile === 'wind') return profile;
  return 'auto';
}

export function resolveVocalMode(mode: unknown): VocalIsolationMode {
  return mode === 'remove' ? 'remove' : 'isolate';
}

export function hasActiveAudioIsolation(audio: ClipAudioSettings): boolean {
  return clampUnit01(audio.noiseReduction) > 0.01 || clampUnit01(audio.vocalIsolation) > 0.01;
}

export type IsolationBiquadType =
  | 'highpass'
  | 'lowpass'
  | 'peaking'
  | 'lowshelf'
  | 'highshelf';

export interface IsolationBiquadSpec {
  type: IsolationBiquadType;
  freqHz: number;
  gainDb: number;
  q: number;
}

export interface IsolationBiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface IsolationBiquadState {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

function makeBiquadState(): IsolationBiquadState {
  return { x1: 0, x2: 0, y1: 0, y2: 0 };
}

export function computeIsolationBiquadCoeffs(
  spec: IsolationBiquadSpec,
  sampleRate: number
): IsolationBiquadCoeffs {
  const safeSr = Math.max(8000, sampleRate);
  const f = Math.max(15, Math.min(safeSr * 0.45, spec.freqHz));
  const w0 = (2 * Math.PI * f) / safeSr;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const safeQ = Math.max(0.1, spec.q);
  const A = Math.pow(10, spec.gainDb / 40);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (spec.type === 'highpass') {
    const alpha = sinw0 / (2 * safeQ);
    b0 = (1 + cosw0) / 2;
    b1 = -(1 + cosw0);
    b2 = (1 + cosw0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw0;
    a2 = 1 - alpha;
  } else if (spec.type === 'lowpass') {
    const alpha = sinw0 / (2 * safeQ);
    b0 = (1 - cosw0) / 2;
    b1 = 1 - cosw0;
    b2 = (1 - cosw0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosw0;
    a2 = 1 - alpha;
  } else if (spec.type === 'peaking') {
    const alpha = sinw0 / (2 * safeQ);
    b0 = 1 + alpha * A;
    b1 = -2 * cosw0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosw0;
    a2 = 1 - alpha / A;
  } else if (spec.type === 'lowshelf') {
    const alpha = (sinw0 / 2) * Math.sqrt(2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - (A - 1) * cosw0 + twoSqrtAAlpha);
    b1 = 2 * A * (A - 1 - (A + 1) * cosw0);
    b2 = A * (A + 1 - (A - 1) * cosw0 - twoSqrtAAlpha);
    a0 = A + 1 + (A - 1) * cosw0 + twoSqrtAAlpha;
    a1 = -2 * (A - 1 + (A + 1) * cosw0);
    a2 = A + 1 + (A - 1) * cosw0 - twoSqrtAAlpha;
  } else {
    // highshelf
    const alpha = (sinw0 / 2) * Math.sqrt(2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 + (A - 1) * cosw0 + twoSqrtAAlpha);
    b1 = -2 * A * (A - 1 + (A + 1) * cosw0);
    b2 = A * (A + 1 + (A - 1) * cosw0 - twoSqrtAAlpha);
    a0 = A + 1 - (A - 1) * cosw0 + twoSqrtAAlpha;
    a1 = 2 * (A - 1 - (A + 1) * cosw0);
    a2 = A + 1 - (A - 1) * cosw0 - twoSqrtAAlpha;
  }

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function processSampleBiquad(
  sample: number,
  coeffs: IsolationBiquadCoeffs,
  state: IsolationBiquadState
): number {
  const out =
    coeffs.b0 * sample +
    coeffs.b1 * state.x1 +
    coeffs.b2 * state.x2 -
    coeffs.a1 * state.y1 -
    coeffs.a2 * state.y2;
  state.x2 = state.x1;
  state.x1 = sample;
  state.y2 = state.y1;
  state.y1 = Number.isFinite(out) ? out : 0;
  return state.y1;
}

function magDbAtFreq(
  coeffs: IsolationBiquadCoeffs,
  freqHz: number,
  sampleRate: number
): number {
  const w = (2 * Math.PI * Math.max(10, Math.min(sampleRate * 0.48, freqHz))) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);

  const nRe = coeffs.b0 + coeffs.b1 * c1 + coeffs.b2 * c2;
  const nIm = -(coeffs.b1 * s1 + coeffs.b2 * s2);
  const dRe = 1 + coeffs.a1 * c1 + coeffs.a2 * c2;
  const dIm = -(coeffs.a1 * s1 + coeffs.a2 * s2);

  const numSq = nRe * nRe + nIm * nIm;
  const denSq = Math.max(1e-12, dRe * dRe + dIm * dIm);
  return 10 * Math.log10(Math.max(1e-12, numSq / denSq));
}

/**
 * Builds the deterministic biquad stage list for the active Noise Reduction profile & intensity.
 */
export function buildNoiseFilterSpecs(
  amount01: number,
  profile: NoiseReductionProfile
): IsolationBiquadSpec[] {
  const amt = clampUnit01(amount01);
  if (amt <= 0.01) return [];

  if (profile === 'hum') {
    return [
      { type: 'highpass', freqHz: 72 + amt * 18, gainDb: 0, q: Math.SQRT1_2 },
      { type: 'peaking', freqHz: 60, gainDb: -20 * amt, q: 5.5 + amt * 3.5 },
      { type: 'peaking', freqHz: 120, gainDb: -15 * amt, q: 6.5 + amt * 3.5 },
      { type: 'highshelf', freqHz: 7500, gainDb: -4 * amt, q: Math.SQRT1_2 },
    ];
  }
  if (profile === 'hiss') {
    return [
      { type: 'highpass', freqHz: 75, gainDb: 0, q: Math.SQRT1_2 },
      { type: 'highshelf', freqHz: 4200, gainDb: -14 * amt, q: Math.SQRT1_2 },
      { type: 'peaking', freqHz: 7800, gainDb: -4.5 * amt, q: 0.9 },
    ];
  }
  if (profile === 'wind') {
    const cutHz = 105 + amt * 75;
    return [
      { type: 'highpass', freqHz: cutHz, gainDb: 0, q: Math.SQRT1_2 },
      { type: 'highpass', freqHz: cutHz, gainDb: 0, q: Math.SQRT1_2 },
      { type: 'lowshelf', freqHz: 210, gainDb: -7 * amt, q: Math.SQRT1_2 },
    ];
  }

  // 'auto': balanced broadband clean-up
  return [
    { type: 'highpass', freqHz: 65 + amt * 35, gainDb: 0, q: Math.SQRT1_2 },
    { type: 'peaking', freqHz: 230, gainDb: -2.5 * amt, q: 1.0 },
    { type: 'highshelf', freqHz: 5600, gainDb: -9 * amt, q: Math.SQRT1_2 },
  ];
}

/**
 * Builds speech-band biquad stages for Mid-channel vocal shaping in Vocal Isolation mode.
 */
export function buildVocalBandSpecs(
  amount01: number,
  mode: VocalIsolationMode
): IsolationBiquadSpec[] {
  const amt = clampUnit01(amount01);
  if (amt <= 0.01) return [];

  if (mode === 'remove') {
    // Isolates the center speech band (130 Hz - 6.2 kHz) to subtract from Mid while preserving bass & air
    return [
      { type: 'highpass', freqHz: 130, gainDb: 0, q: Math.SQRT1_2 },
      { type: 'lowpass', freqHz: 6200, gainDb: 0, q: Math.SQRT1_2 },
    ];
  }

  // 'isolate': clean center voice focus (HP 105 Hz, presence +3.5 dB @ 2.6 kHz, LP ~7.2 kHz)
  return [
    { type: 'highpass', freqHz: 80 + amt * 30, gainDb: 0, q: Math.SQRT1_2 },
    { type: 'peaking', freqHz: 2600, gainDb: 3.5 * amt, q: 0.95 },
    { type: 'lowpass', freqHz: 11000 - amt * 3800, gainDb: 0, q: Math.SQRT1_2 },
  ];
}

/**
 * Evaluates the frequency response (dB) at `freqHz` for the Noise Reduction curve preview.
 */
export function computeNoiseReductionCurveDb(
  freqHz: number,
  noiseReduction: number,
  profile: NoiseReductionProfile,
  sampleRate = 48000
): number {
  const specs = buildNoiseFilterSpecs(noiseReduction, profile);
  let db = 0;
  for (const s of specs) {
    db += magDbAtFreq(computeIsolationBiquadCoeffs(s, sampleRate), freqHz, sampleRate);
  }
  return Math.max(-24, Math.min(12, db));
}

/**
 * Evaluates the Mid/Vocal stem frequency response (dB) at `freqHz` for the Vocal Isolation curve preview.
 */
export function computeVocalIsolationCurveDb(
  freqHz: number,
  vocalIsolation: number,
  mode: VocalIsolationMode,
  sampleRate = 48000
): number {
  const amt = clampUnit01(vocalIsolation);
  if (amt <= 0.01) return 0;

  if (mode === 'remove') {
    const specs = buildVocalBandSpecs(amt, 'remove');
    // Transfer magnitude of vocal band extracted from Mid
    let bandDb = 0;
    for (const s of specs) {
      bandDb += magDbAtFreq(computeIsolationBiquadCoeffs(s, sampleRate), freqHz, sampleRate);
    }
    const bandGain = Math.min(1, Math.pow(10, bandDb / 20));
    const remainingMidGain = Math.max(0.05, 1 - amt * 0.95 * bandGain);
    return Math.max(-24, Math.min(12, 20 * Math.log10(remainingMidGain)));
  }

  const specs = buildVocalBandSpecs(amt, 'isolate');
  let shapedDb = 0;
  for (const s of specs) {
    shapedDb += magDbAtFreq(computeIsolationBiquadCoeffs(s, sampleRate), freqHz, sampleRate);
  }
  const shapedLin = Math.pow(10, shapedDb / 20);
  const blendedLin = Math.max(0.05, (1 - amt) + amt * shapedLin);
  return Math.max(-24, Math.min(12, 20 * Math.log10(blendedLin)));
}

export interface AudioIsolationMetrics {
  noiseFloorSuppressionDb: number;
  sideAttenuationDb: number;
  vocalBandRejectionDb: number;
  gateThresholdDb: number;
}

export function estimateAudioIsolationMetrics(
  audio: ClipAudioSettings
): AudioIsolationMetrics {
  const nr = clampUnit01(audio.noiseReduction);
  const vi = clampUnit01(audio.vocalIsolation);
  const mode = resolveVocalMode(audio.vocalMode);

  const gateThresholdDb = nr <= 0.01 ? -60 : Math.round(-56 + nr * 28);
  const noiseFloorSuppressionDb = nr <= 0.01 ? 0 : Math.round(-(nr * 22));
  const sideScale = mode === 'isolate' ? Math.max(0.08, 1 - vi * 0.92) : 1;
  const sideAttenuationDb =
    vi <= 0.01 || mode !== 'isolate' ? 0 : Math.round(20 * Math.log10(sideScale));
  const vocalBandRejectionDb =
    vi <= 0.01 || mode !== 'remove'
      ? 0
      : Math.round(20 * Math.log10(Math.max(0.05, 1 - vi * 0.95)));

  return {
    noiseFloorSuppressionDb,
    sideAttenuationDb,
    vocalBandRejectionDb,
    gateThresholdDb,
  };
}

export interface ClipAudioIsolationProcessor {
  processStereoSample: (inL: number, inR: number) => [number, number];
}

/**
 * Stateful real-time / offline stereo processor performing:
 * 1. Adaptive envelope downward noise gate / expander + profile spectral filtering
 * 2. Mid/Side (M/S) stereo decomposition + vocal-band focus / karaoke cancellation
 */
export function createClipAudioIsolationProcessor(
  audio: ClipAudioSettings,
  sampleRate: number
): ClipAudioIsolationProcessor | null {
  const nr = clampUnit01(audio.noiseReduction);
  const vi = clampUnit01(audio.vocalIsolation);
  if (nr <= 0.01 && vi <= 0.01) return null;

  const profile = resolveNoiseProfile(audio.noiseProfile);
  const vocalMode = resolveVocalMode(audio.vocalMode);

  const noiseCoeffs = buildNoiseFilterSpecs(nr, profile).map((s) =>
    computeIsolationBiquadCoeffs(s, sampleRate)
  );
  const noiseStatesL = noiseCoeffs.map(() => makeBiquadState());
  const noiseStatesR = noiseCoeffs.map(() => makeBiquadState());

  const vocalCoeffs = buildVocalBandSpecs(vi, vocalMode).map((s) =>
    computeIsolationBiquadCoeffs(s, sampleRate)
  );
  const vocalMidStates = vocalCoeffs.map(() => makeBiquadState());

  // Adaptive downward expander parameters
  const threshLin = Math.pow(10, (-56 + nr * 28) / 20);
  const attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.005));
  const releaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.085));
  const minFloorGain = Math.max(0.06, 1 - nr * 0.92);
  let env = 0;
  let gateGain = 1;

  const sideGain = vocalMode === 'isolate' ? Math.max(0.08, 1 - vi * 0.92) : 1;
  const isolateBlend = vi;
  const removeAmount = vi * 0.95;

  return {
    processStereoSample(inL: number, inR: number): [number, number] {
      let sL = inL;
      let sR = inR;

      // 1. Noise Reduction: profile filter chain + smooth downward expander
      if (nr > 0.01) {
        for (let i = 0; i < noiseCoeffs.length; i++) {
          sL = processSampleBiquad(sL, noiseCoeffs[i], noiseStatesL[i]);
          sR = processSampleBiquad(sR, noiseCoeffs[i], noiseStatesR[i]);
        }

        const absPeak = Math.max(Math.abs(sL), Math.abs(sR));
        const coeff = absPeak > env ? attackCoeff : releaseCoeff;
        env = coeff * env + (1 - coeff) * absPeak;

        // Soft-knee downward expansion below adaptive threshold
        let targetGate = 1;
        if (env < threshLin && threshLin > 1e-6) {
          const ratioBelow = Math.max(0, Math.min(1, env / threshLin));
          const curved = Math.pow(ratioBelow, 1 + nr * 1.8);
          targetGate = minFloorGain + (1 - minFloorGain) * curved;
        }
        gateGain = 0.94 * gateGain + 0.06 * targetGate;
        sL *= gateGain;
        sR *= gateGain;
      }

      // 2. Vocal Isolation via Mid/Side stereo decomposition + speech-band focus
      if (vi > 0.01) {
        const mid = 0.5 * (sL + sR);
        const side = 0.5 * (sL - sR);
        let filteredMid = mid;
        for (let i = 0; i < vocalCoeffs.length; i++) {
          filteredMid = processSampleBiquad(filteredMid, vocalCoeffs[i], vocalMidStates[i]);
        }

        if (vocalMode === 'isolate') {
          const outMid = (1 - isolateBlend) * mid + isolateBlend * filteredMid;
          const outSide = side * sideGain;
          sL = outMid + outSide;
          sR = outMid - outSide;
        } else {
          // Karaoke / vocal removal: subtract center speech band while preserving sub-bass, air, and stereo sides
          const outMid = mid - removeAmount * filteredMid;
          sL = outMid + side;
          sR = outMid - side;
        }
      }

      return [sL, sR];
    },
  };
}

/**
 * Pure convenience helper applying noise reduction & vocal isolation to a stereo pair of Float32Arrays.
 */
export function processAudioIsolationBuffers(
  left: Float32Array,
  right: Float32Array,
  audio: ClipAudioSettings,
  sampleRate = 48000
): { left: Float32Array; right: Float32Array } {
  const len = Math.min(left.length, right.length);
  const outL = new Float32Array(left);
  const outR = new Float32Array(right);
  const proc = createClipAudioIsolationProcessor(audio, sampleRate);
  if (!proc) return { left: outL, right: outR };

  for (let i = 0; i < len; i++) {
    const [l, r] = proc.processStereoSample(outL[i], outR[i]);
    outL[i] = l;
    outR[i] = r;
  }
  return { left: outL, right: outR };
}
