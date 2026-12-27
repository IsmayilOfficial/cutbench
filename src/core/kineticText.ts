import type {
  ClipTextSettings,
  KaraokeHighlightMode,
  TextAnimationIn,
  TextAnimationOut,
  TextWordTiming,
} from './types';

export const KINETIC_FONT_OPTIONS: ReadonlyArray<string> = [
  'Plus Jakarta Sans',
  'DM Sans',
  'Inter',
  'JetBrains Mono',
  'Georgia',
  'Impact',
];

export interface KineticTextPreset {
  id: string;
  name: string;
  subtitle: string;
  patch: Partial<ClipTextSettings>;
}

export const KINETIC_TEXT_PRESETS: ReadonlyArray<KineticTextPreset> = [
  {
    id: 'viral-karaoke',
    name: 'Viral Karaoke',
    subtitle: 'Word-pop + amber pill highlight',
    patch: {
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 52,
      fontWeight: '700',
      fill: '#ffffff',
      strokeColor: '#09090b',
      strokeWidth: 5,
      shadow: true,
      backgroundBox: false,
      backgroundColor: 'rgba(9,9,11,0.72)',
      animationIn: 'word-pop',
      animationOut: 'fade',
      animDurationMs: 320,
      karaokeMode: 'pill',
      highlightColor: '#f59e0b',
      highlightTextColor: '#09090b',
      pillBgColor: '#f59e0b',
      pillBgGradientColor: '#fb923c',
      pillGradientEnabled: false,
      pillRadiusPx: 10,
      gradientEnabled: false,
      gradientColor: '#fde047',
      gradientAngleDeg: 90,
      glowEnabled: false,
      glowColor: '#f59e0b',
      glowBlurPx: 14,
      glowActiveOnly: true,
      uppercase: true,
      letterSpacingPx: 1,
      boxRadiusPx: 10,
      presetId: 'viral-karaoke',
    },
  },
  {
    id: 'bold-hook',
    name: 'Bold Hook',
    subtitle: 'Punchy pop entrance + thick stroke',
    patch: {
      fontFamily: 'Impact',
      fontSize: 68,
      fontWeight: '700',
      fill: '#ffffff',
      strokeColor: '#09090b',
      strokeWidth: 7,
      shadow: true,
      backgroundBox: false,
      backgroundColor: 'rgba(9,9,11,0.72)',
      animationIn: 'pop',
      animationOut: 'pop-out',
      animDurationMs: 340,
      karaokeMode: 'none',
      highlightColor: '#f59e0b',
      highlightTextColor: '#09090b',
      pillBgColor: '#f59e0b',
      pillBgGradientColor: '#fb923c',
      pillGradientEnabled: false,
      pillRadiusPx: 10,
      gradientEnabled: false,
      gradientColor: '#fde047',
      gradientAngleDeg: 90,
      glowEnabled: false,
      glowColor: '#f59e0b',
      glowBlurPx: 14,
      glowActiveOnly: false,
      uppercase: true,
      letterSpacingPx: 2,
      boxRadiusPx: 10,
      presetId: 'bold-hook',
    },
  },
  {
    id: 'creator-highlight',
    name: 'Sky Neon',
    subtitle: 'Bounce entrance + active sky glow',
    patch: {
      fontFamily: 'Plus Jakarta Sans',
      fontSize: 50,
      fontWeight: '700',
      fill: '#f4f4f5',
      strokeColor: '#09090b',
      strokeWidth: 4,
      shadow: true,
      backgroundBox: true,
      backgroundColor: 'rgba(9,9,11,0.78)',
      animationIn: 'bounce',
      animationOut: 'fade',
      animDurationMs: 420,
      karaokeMode: 'highlight',
      highlightColor: '#38bdf8',
      highlightTextColor: '#38bdf8',
      pillBgColor: '#38bdf8',
      pillBgGradientColor: '#818cf8',
      pillGradientEnabled: false,
      pillRadiusPx: 10,
      gradientEnabled: false,
      gradientColor: '#38bdf8',
      gradientAngleDeg: 90,
      glowEnabled: true,
      glowColor: '#38bdf8',
      glowBlurPx: 16,
      glowActiveOnly: true,
      uppercase: false,
      letterSpacingPx: 0,
      boxRadiusPx: 12,
      presetId: 'creator-highlight',
    },
  },
  {
    id: 'typewriter-note',
    name: 'Typewriter',
    subtitle: 'Character reveal + underline accent',
    patch: {
      fontFamily: 'JetBrains Mono',
      fontSize: 40,
      fontWeight: '600',
      fill: '#fafafa',
      strokeColor: '#09090b',
      strokeWidth: 0,
      shadow: true,
      backgroundBox: true,
      backgroundColor: 'rgba(9,9,11,0.84)',
      animationIn: 'typewriter',
      animationOut: 'fade',
      animDurationMs: 650,
      karaokeMode: 'underline',
      highlightColor: '#10b981',
      highlightTextColor: '#10b981',
      pillBgColor: '#10b981',
      pillBgGradientColor: '#06b6d4',
      pillGradientEnabled: false,
      pillRadiusPx: 8,
      gradientEnabled: false,
      gradientColor: '#10b981',
      gradientAngleDeg: 90,
      glowEnabled: false,
      glowColor: '#10b981',
      glowBlurPx: 12,
      glowActiveOnly: true,
      uppercase: false,
      letterSpacingPx: 1,
      boxRadiusPx: 8,
      presetId: 'typewriter-note',
    },
  },
  {
    id: 'editorial-lower',
    name: 'Editorial',
    subtitle: 'Clean slide-left + frosted plate',
    patch: {
      fontFamily: 'DM Sans',
      fontSize: 44,
      fontWeight: '600',
      fill: '#fafafa',
      strokeColor: '#09090b',
      strokeWidth: 0,
      shadow: false,
      backgroundBox: true,
      backgroundColor: 'rgba(9,9,11,0.72)',
      animationIn: 'slide-left',
      animationOut: 'slide-down',
      animDurationMs: 380,
      karaokeMode: 'none',
      highlightColor: '#f59e0b',
      highlightTextColor: '#09090b',
      pillBgColor: '#f59e0b',
      pillBgGradientColor: '#fb923c',
      pillGradientEnabled: false,
      pillRadiusPx: 8,
      gradientEnabled: false,
      gradientColor: '#f59e0b',
      gradientAngleDeg: 90,
      glowEnabled: false,
      glowColor: '#ffffff',
      glowBlurPx: 12,
      glowActiveOnly: false,
      uppercase: false,
      letterSpacingPx: 0,
      boxRadiusPx: 8,
      presetId: 'editorial-lower',
    },
  },
  {
    id: 'clean-caption',
    name: 'Lyric Gradient',
    subtitle: 'Progressive gradient lyric fill',
    patch: {
      fontFamily: 'Inter',
      fontSize: 44,
      fontWeight: '700',
      fill: '#ffffff',
      strokeColor: '#09090b',
      strokeWidth: 4,
      shadow: true,
      backgroundBox: true,
      backgroundColor: 'rgba(9,9,11,0.74)',
      animationIn: 'fade',
      animationOut: 'fade',
      animDurationMs: 260,
      karaokeMode: 'fill',
      highlightColor: '#f59e0b',
      highlightTextColor: '#f59e0b',
      pillBgColor: '#f59e0b',
      pillBgGradientColor: '#f43f5e',
      pillGradientEnabled: false,
      pillRadiusPx: 10,
      gradientEnabled: true,
      gradientColor: '#fde047',
      gradientAngleDeg: 90,
      glowEnabled: false,
      glowColor: '#f59e0b',
      glowBlurPx: 14,
      glowActiveOnly: true,
      uppercase: false,
      letterSpacingPx: 0,
      boxRadiusPx: 12,
      presetId: 'clean-caption',
    },
  },
];

export const TEXT_ANIMATION_IN_LABELS: Record<TextAnimationIn, string> = {
  none: 'None',
  fade: 'Fade',
  'slide-up': 'Slide Up',
  'slide-left': 'Slide Left',
  pop: 'Pop',
  bounce: 'Bounce',
  typewriter: 'Typewriter',
  'word-pop': 'Word Pop',
};

export const TEXT_ANIMATION_OUT_LABELS: Record<TextAnimationOut, string> = {
  none: 'None',
  fade: 'Fade',
  'slide-down': 'Slide Down',
  'pop-out': 'Pop Out',
};

export const KARAOKE_MODE_LABELS: Record<KaraokeHighlightMode, string> = {
  none: 'Off',
  pill: 'Active Pill',
  highlight: 'Word Color',
  underline: 'Underline',
  fill: 'Lyric Fill',
};

export function applyKineticPresetToText(
  text: ClipTextSettings,
  presetId: string
): ClipTextSettings {
  const preset = KINETIC_TEXT_PRESETS.find((p) => p.id === presetId);
  if (!preset) return text;
  return {
    ...text,
    ...preset.patch,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

function easeInCubic(t: number): number {
  const c = clamp01(t);
  return c * c * c;
}

function easeOutBack(t: number): number {
  const c = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function easeOutBounce(t: number): number {
  let x = clamp01(t);
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) {
    return n1 * x * x;
  } else if (x < 2 / d1) {
    x -= 1.5 / d1;
    return n1 * x * x + 0.75;
  } else if (x < 2.5 / d1) {
    x -= 2.25 / d1;
    return n1 * x * x + 0.9375;
  } else {
    x -= 2.625 / d1;
    return n1 * x * x + 0.984375;
  }
}

export function resolveDisplayContent(text: ClipTextSettings): string {
  const raw = text.content ?? '';
  return text.uppercase ? raw.toUpperCase() : raw;
}

/**
 * Resolves per-word timing offsets within [0, clipDurationMs].
 * Uses explicit wordTimings when the token sequence still matches content; otherwise
 * distributes durations proportionally by word character weight across the clip.
 */
export function resolveWordTimings(
  text: ClipTextSettings,
  clipDurationMs: number
): TextWordTiming[] {
  const safeDur = Math.max(100, clipDurationMs);
  const display = resolveDisplayContent(text).trim();
  if (!display) return [];

  const tokens = display.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  if (text.wordTimings && text.wordTimings.length === tokens.length) {
    const matchesTokens = text.wordTimings.every(
      (wt, i) =>
        (text.uppercase ? wt.text.toUpperCase() : wt.text) === tokens[i]
    );
    if (matchesTokens) {
      return text.wordTimings.map((wt, i) => {
        const startOffsetMs = Math.max(0, Math.min(safeDur - 20, Math.round(wt.startOffsetMs)));
        const endOffsetMs = Math.max(
          startOffsetMs + 20,
          Math.min(safeDur, Math.round(wt.endOffsetMs))
        );
        return {
          text: tokens[i],
          startOffsetMs,
          endOffsetMs,
        };
      });
    }
  }

  const weights = tokens.map((tok) => Math.max(2, tok.length));
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  let cursor = 0;
  return tokens.map((tok, i) => {
    const share = (weights[i] / totalWeight) * safeDur;
    const startOffsetMs = Math.round(cursor);
    cursor += share;
    const endOffsetMs = i === tokens.length - 1 ? Math.round(safeDur) : Math.round(cursor);
    return {
      text: tok,
      startOffsetMs,
      endOffsetMs: Math.max(startOffsetMs + 10, endOffsetMs),
    };
  });
}

export interface KineticWordEvaluation {
  text: string;
  index: number;
  startOffsetMs: number;
  endOffsetMs: number;
  visibleChars: number;
  visibleProgress: number;
  wordScale: number;
  wordAlpha: number;
  isActive: boolean;
  isSpoken: boolean;
}

export interface KineticEnvelopeEvaluation {
  alpha: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  activeWordIndex: number;
  words: KineticWordEvaluation[];
}

export function evaluateKineticText(
  text: ClipTextSettings,
  localTimeMs: number,
  clipDurationMs: number
): KineticEnvelopeEvaluation {
  const safeDur = Math.max(100, clipDurationMs);
  const tMs = Math.max(0, Math.min(safeDur, localTimeMs));
  const baseAnimDur = Math.max(
    120,
    Math.min(1200, Math.round(text.animDurationMs ?? 360))
  );
  const animInDur = Math.min(baseAnimDur, Math.max(100, safeDur * 0.6));
  const animOutDur = Math.min(baseAnimDur * 0.85, Math.max(100, safeDur * 0.4));

  const inP = clamp01(tMs / animInDur);
  const outStart = Math.max(0, safeDur - animOutDur);
  const outP = tMs > outStart ? clamp01((tMs - outStart) / animOutDur) : 0;

  let alpha = 1;
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;

  switch (text.animationIn) {
    case 'fade':
      alpha *= easeOutCubic(inP);
      break;
    case 'slide-up':
      offsetY += (1 - easeOutCubic(inP)) * 34;
      alpha *= clamp01(inP * 1.45);
      break;
    case 'slide-left':
      offsetX += (1 - easeOutCubic(inP)) * 46;
      alpha *= clamp01(inP * 1.45);
      break;
    case 'pop':
      scale *= 0.72 + easeOutBack(inP) * 0.28;
      alpha *= clamp01(inP * 1.7);
      break;
    case 'bounce': {
      const b = easeOutBounce(inP);
      scale *= 0.6 + b * 0.4;
      offsetY += (1 - b) * -22;
      alpha *= clamp01(inP * 1.9);
      break;
    }
    case 'typewriter':
    case 'word-pop':
    case 'none':
    default:
      break;
  }

  switch (text.animationOut) {
    case 'fade':
      alpha *= 1 - easeInCubic(outP);
      break;
    case 'slide-down':
      offsetY += easeInCubic(outP) * 30;
      alpha *= 1 - easeInCubic(outP);
      break;
    case 'pop-out':
      scale *= 1 - easeInCubic(outP) * 0.24;
      alpha *= 1 - easeInCubic(outP);
      break;
    case 'none':
    default:
      break;
  }

  const wordTimings = resolveWordTimings(text, safeDur);
  const karaokeMode = text.karaokeMode ?? 'none';

  let activeWordIndex = -1;
  if (wordTimings.length > 0) {
    for (let i = 0; i < wordTimings.length; i++) {
      if (tMs >= wordTimings[i].startOffsetMs && tMs <= wordTimings[i].endOffsetMs) {
        activeWordIndex = i;
        break;
      }
    }
    if (activeWordIndex === -1 && tMs >= wordTimings[wordTimings.length - 1].endOffsetMs) {
      activeWordIndex = wordTimings.length - 1;
    }
  }

  const totalChars = wordTimings.reduce((sum, w) => sum + w.text.length, 0);
  const typeRevealDur = Math.max(
    animInDur,
    Math.min(safeDur * 0.85, Math.max(420, totalChars * 38))
  );
  const typeCharsAllowed =
    text.animationIn === 'typewriter'
      ? Math.max(1, Math.round(clamp01(tMs / typeRevealDur) * totalChars))
      : totalChars;

  const wordPopSpanMs = Math.max(
    animInDur,
    Math.min(safeDur * 0.72, Math.max(240, wordTimings.length * 130))
  );
  const wordPopStepMs =
    wordTimings.length > 1 ? wordPopSpanMs / wordTimings.length : wordPopSpanMs;

  let charCursor = 0;
  const words: KineticWordEvaluation[] = wordTimings.map((wt, index) => {
    const isActive = index === activeWordIndex;
    const isSpoken = tMs >= wt.endOffsetMs;

    let visibleChars = wt.text.length;
    if (text.animationIn === 'typewriter') {
      const remaining = Math.max(0, typeCharsAllowed - charCursor);
      visibleChars = Math.min(wt.text.length, remaining);
    }
    charCursor += wt.text.length;

    let wordScale = 1;
    let wordAlpha = 1;
    let visibleProgress = 1;

    if (text.animationIn === 'word-pop') {
      const triggerMs =
        karaokeMode !== 'none' && text.wordTimings && text.wordTimings.length === wordTimings.length
          ? Math.max(0, wt.startOffsetMs - 40)
          : index * wordPopStepMs;
      const wp = clamp01((tMs - triggerMs) / Math.max(140, Math.min(260, wordPopStepMs * 1.3)));
      visibleProgress = wp;
      wordScale = wp <= 0 ? 0.55 : 0.65 + easeOutBack(wp) * 0.35;
      wordAlpha = clamp01(wp * 1.8);
    } else if (text.animationIn === 'typewriter') {
      visibleProgress = wt.text.length > 0 ? visibleChars / wt.text.length : 1;
      wordAlpha = visibleChars > 0 ? 1 : 0;
    }

    if (isActive && (karaokeMode === 'pill' || karaokeMode === 'highlight')) {
      wordScale *= 1.07;
    }
    if (karaokeMode === 'fill' && !isActive && !isSpoken) {
      wordAlpha *= 0.65;
    }

    return {
      text: wt.text,
      index,
      startOffsetMs: wt.startOffsetMs,
      endOffsetMs: wt.endOffsetMs,
      visibleChars,
      visibleProgress,
      wordScale,
      wordAlpha,
      isActive,
      isSpoken,
    };
  });

  return {
    alpha: clamp01(alpha),
    offsetX,
    offsetY,
    scale,
    activeWordIndex,
    words,
  };
}

interface LayoutLine {
  words: Array<KineticWordEvaluation & { widthPx: number }>;
  widthPx: number;
}

function layoutTextLines(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  displayRaw: string,
  words: KineticWordEvaluation[],
  maxLineWidth: number,
  spaceWidth: number
): LayoutLine[] {
  const paragraphs = displayRaw.split(/\r?\n/);
  const lines: LayoutLine[] = [];
  let wordPtr = 0;

  for (const para of paragraphs) {
    const paraTokens = para.trim().split(/\s+/).filter(Boolean);
    if (paraTokens.length === 0) continue;

    let currentWords: Array<KineticWordEvaluation & { widthPx: number }> = [];
    let currentWidth = 0;

    for (let i = 0; i < paraTokens.length; i++) {
      const wEval = words[wordPtr++];
      if (!wEval) continue;
      const wPx = ctx.measureText(wEval.text).width;
      const nextWidth =
        currentWords.length === 0 ? wPx : currentWidth + spaceWidth + wPx;

      if (currentWords.length > 0 && nextWidth > maxLineWidth) {
        lines.push({ words: currentWords, widthPx: currentWidth });
        currentWords = [{ ...wEval, widthPx: wPx }];
        currentWidth = wPx;
      } else {
        currentWords.push({ ...wEval, widthPx: wPx });
        currentWidth = nextWidth;
      }
    }

    if (currentWords.length > 0) {
      lines.push({ words: currentWords, widthPx: currentWidth });
    }
  }

  return lines;
}

export interface PillBackdropSpec {
  primaryColor: string;
  secondaryColor: string;
  useGradient: boolean;
  radiusPx: number;
}

export interface WordFillSpec {
  isGradient: boolean;
  startColor: string;
  endColor: string;
  angleDeg: number;
}

export interface WordGlowSpec {
  enabled: boolean;
  color: string;
  blurPx: number;
}

export function computeLinearGradientVector(
  width: number,
  height: number,
  angleDeg: number
): { x0: number; y0: number; x1: number; y1: number } {
  const rad = ((angleDeg % 360) * Math.PI) / 180;
  const dx = Math.cos(rad) * (Math.max(4, width) / 2);
  const dy = Math.sin(rad) * (Math.max(4, height) / 2);
  return {
    x0: -dx,
    y0: -dy,
    x1: dx,
    y1: dy,
  };
}

export function resolvePillBackdropSpec(
  text: ClipTextSettings,
  scaleFactor = 1
): PillBackdropSpec {
  const primaryColor = text.pillBgColor ?? text.highlightColor ?? '#f59e0b';
  const secondaryColor = text.pillBgGradientColor ?? '#fb923c';
  const baseRadius = Math.max(0, Math.min(24, text.pillRadiusPx ?? 10));
  return {
    primaryColor,
    secondaryColor,
    useGradient: Boolean(text.pillGradientEnabled),
    radiusPx: Math.round(baseRadius * scaleFactor),
  };
}

export function resolveWordFillSpec(
  text: ClipTextSettings,
  word: Pick<KineticWordEvaluation, 'isActive' | 'isSpoken'>
): WordFillSpec {
  const karaokeMode = text.karaokeMode ?? 'none';
  const highlightColor = text.highlightColor ?? '#f59e0b';
  const highlightTextColor =
    text.highlightTextColor ?? (karaokeMode === 'pill' ? '#09090b' : highlightColor);
  const gradientColor = text.gradientColor ?? '#fde047';
  const angleDeg = text.gradientAngleDeg ?? 90;

  if (karaokeMode === 'pill' && word.isActive) {
    return {
      isGradient: false,
      startColor: highlightTextColor,
      endColor: highlightTextColor,
      angleDeg,
    };
  }

  if (karaokeMode === 'highlight' && word.isActive) {
    return {
      isGradient: Boolean(text.gradientEnabled),
      startColor: highlightColor,
      endColor: gradientColor,
      angleDeg,
    };
  }

  if (karaokeMode === 'fill' && (word.isActive || word.isSpoken)) {
    return {
      isGradient: Boolean(text.gradientEnabled),
      startColor: highlightColor,
      endColor: gradientColor,
      angleDeg,
    };
  }

  return {
    isGradient: Boolean(text.gradientEnabled),
    startColor: text.fill,
    endColor: gradientColor,
    angleDeg,
  };
}

export function resolveWordGlowSpec(
  text: ClipTextSettings,
  word: Pick<KineticWordEvaluation, 'isActive'>,
  scaleFactor = 1
): WordGlowSpec {
  const enabled = Boolean(text.glowEnabled) && (!text.glowActiveOnly || word.isActive);
  const color = text.glowColor ?? text.highlightColor ?? '#f59e0b';
  const baseBlur = Math.max(2, Math.min(40, text.glowBlurPx ?? 14));
  return {
    enabled,
    color,
    blurPx: Math.max(2, Math.round(baseBlur * scaleFactor)),
  };
}

/**
 * Shared Canvas 2D renderer for kinetic titles & animated karaoke captions.
 * Safe to invoke from both main-thread CanvasRenderingContext2D and Web Worker OffscreenCanvasRenderingContext2D.
 */
export function renderKineticTextToCanvas(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  text: ClipTextSettings,
  localTimeMs: number,
  clipDurationMs: number,
  canvasWidth: number
): void {
  const displayRaw = resolveDisplayContent(text);
  if (!displayRaw.trim()) return;

  const evalState = evaluateKineticText(text, localTimeMs, clipDurationMs);
  if (evalState.alpha <= 0.005 || evalState.words.length === 0) return;

  const scaleFactor = canvasWidth / 1920;
  const fontPx = Math.max(16, Math.round(text.fontSize * scaleFactor));
  const lineHeightPx = Math.round(fontPx * 1.32);

  ctx.save();
  ctx.globalAlpha *= evalState.alpha;
  ctx.scale(evalState.scale, evalState.scale);
  ctx.translate(evalState.offsetX * scaleFactor, evalState.offsetY * scaleFactor);

  ctx.font = `${text.fontWeight} ${fontPx}px "${text.fontFamily}", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const spacingPx = Math.round((text.letterSpacingPx ?? 0) * scaleFactor);
  if ('letterSpacing' in ctx) {
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${spacingPx}px`;
  }

  const maxLineWidth = Math.max(120, canvasWidth * 0.84);
  const spaceWidth = Math.max(4, ctx.measureText(' ').width);
  const lines = layoutTextLines(ctx, displayRaw, evalState.words, maxLineWidth, spaceWidth);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const widestLine = lines.reduce((m, l) => Math.max(m, l.widthPx), 0);
  const padX = Math.max(18, Math.round(fontPx * 0.52));
  const padY = Math.max(10, Math.round(fontPx * 0.34));
  const boxW = Math.min(canvasWidth * 0.92, widestLine + padX * 2);
  const boxH = Math.max(32, lines.length * lineHeightPx + padY * 2);
  const boxRadius = Math.max(0, Math.round((text.boxRadiusPx ?? 10) * scaleFactor));

  if (text.backgroundBox) {
    ctx.save();
    ctx.fillStyle = text.backgroundColor;
    ctx.beginPath();
    ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, boxRadius);
    ctx.fill();
    ctx.restore();
  }

  const karaokeMode = text.karaokeMode ?? 'none';
  const highlightColor = text.highlightColor ?? '#f59e0b';
  const pillSpec = resolvePillBackdropSpec(text, scaleFactor);
  const scaledStroke = Math.max(0, text.strokeWidth * scaleFactor);

  const totalTextHeight = (lines.length - 1) * lineHeightPx;
  const startY = -totalTextHeight / 2;

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const lineY = startY + li * lineHeightPx;
    let cursorX = -line.widthPx / 2;

    for (let wi = 0; wi < line.words.length; wi++) {
      const w = line.words[wi];
      const wordCenterX = cursorX + w.widthPx / 2;
      cursorX += w.widthPx + spaceWidth;

      if (w.wordAlpha <= 0.01 || w.visibleChars <= 0) continue;

      const drawText =
        w.visibleChars < w.text.length ? w.text.slice(0, w.visibleChars) : w.text;

      ctx.save();
      ctx.globalAlpha *= w.wordAlpha;
      ctx.translate(wordCenterX, lineY);
      if (w.wordScale !== 1) {
        ctx.scale(w.wordScale, w.wordScale);
      }

      const glowSpec = resolveWordGlowSpec(text, w, scaleFactor);

      // Active Karaoke Pill Backdrop
      if (karaokeMode === 'pill' && w.isActive) {
        const pillPadX = Math.max(6, Math.round(fontPx * 0.2));
        const pillPadY = Math.max(3, Math.round(fontPx * 0.12));
        const pillW = w.widthPx + pillPadX * 2;
        const pillH = fontPx * 1.18 + pillPadY;

        ctx.save();
        if (glowSpec.enabled) {
          ctx.shadowColor = glowSpec.color;
          ctx.shadowBlur = glowSpec.blurPx;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
        }
        if (pillSpec.useGradient) {
          const g = ctx.createLinearGradient(-pillW / 2, -pillH / 2, pillW / 2, pillH / 2);
          g.addColorStop(0, pillSpec.primaryColor);
          g.addColorStop(1, pillSpec.secondaryColor);
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = pillSpec.primaryColor;
        }
        ctx.beginPath();
        ctx.roundRect(
          -pillW / 2,
          -pillH / 2,
          pillW,
          pillH,
          Math.max(2, pillSpec.radiusPx)
        );
        ctx.fill();
        ctx.restore();
      }

      if (glowSpec.enabled && !(karaokeMode === 'pill' && w.isActive)) {
        ctx.shadowColor = glowSpec.color;
        ctx.shadowBlur = glowSpec.blurPx;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else if (text.shadow && !(karaokeMode === 'pill' && w.isActive)) {
        ctx.shadowColor = 'rgba(0,0,0,0.68)';
        ctx.shadowBlur = Math.max(3, Math.round(12 * scaleFactor));
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.max(1, Math.round(3 * scaleFactor));
      }

      if (scaledStroke > 0 && !(karaokeMode === 'pill' && w.isActive)) {
        ctx.strokeStyle = text.strokeColor;
        ctx.lineWidth = scaledStroke;
        ctx.lineJoin = 'round';
        ctx.strokeText(drawText, 0, 0);
      }

      const fillSpec = resolveWordFillSpec(text, w);
      if (fillSpec.isGradient) {
        const gVec = computeLinearGradientVector(
          Math.max(12, w.widthPx),
          fontPx,
          fillSpec.angleDeg
        );
        const grad = ctx.createLinearGradient(gVec.x0, gVec.y0, gVec.x1, gVec.y1);
        grad.addColorStop(0, fillSpec.startColor);
        grad.addColorStop(1, fillSpec.endColor);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = fillSpec.startColor;
      }
      ctx.fillText(drawText, 0, 0);

      // Active Karaoke Underline Bar
      if (karaokeMode === 'underline' && w.isActive) {
        ctx.shadowColor = glowSpec.enabled ? glowSpec.color : 'transparent';
        ctx.shadowBlur = glowSpec.enabled ? Math.round(glowSpec.blurPx * 0.7) : 0;
        ctx.fillStyle = highlightColor;
        const barH = Math.max(2, Math.round(fontPx * 0.09));
        ctx.beginPath();
        ctx.roundRect(-w.widthPx / 2, fontPx * 0.56, w.widthPx, barH, barH / 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  ctx.restore();
}
