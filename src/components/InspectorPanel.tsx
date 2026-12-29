import React from 'react';
import {
  Circle,
  ClipboardCopy,
  ClipboardPaste,
  Diamond,
  Palette,
  PanelRightClose,
  PenTool,
  Plus,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  clampEqDb,
  computeEqResponseDb,
  hasActiveTrackEq,
  TRACK_EQ_PRESETS,
} from '../core/audioMix';
import { CHROMA_KEY_PRESETS } from '../core/chromaKey';
import { createDefaultToneCurves } from '../core/colorGrade';
import { BUILTIN_LUTS, createDefaultKeying } from '../core/defaults';
import { evaluateKeyframes } from '../core/keyframes';
import {
  applyKineticPresetToText,
  KARAOKE_MODE_LABELS,
  KINETIC_FONT_OPTIONS,
  KINETIC_TEXT_PRESETS,
  resolveWordTimings,
  TEXT_ANIMATION_IN_LABELS,
  TEXT_ANIMATION_OUT_LABELS,
} from '../core/kineticText';
import {
  clampNormalized,
  createDefaultMask,
  createDefaultMaskPoints,
  insertMaskPointOnLongestEdge,
  resolveClipMask,
} from '../core/mask';
import { computeKeyframeMotionVector } from '../core/motionBlur';
import { makeId, parseCubeLut } from '../core/timeline';
import { applyTransformKeyframedUpdate } from '../core/transformGizmo';
import type { CutbenchAudioEngine } from '../engine/audioEngine';
import { AudioIsolationPanel } from './AudioIsolationPanel';
import { AudioMixerPanel } from './AudioMixerPanel';
import { ColorWheelsInspector } from './ColorWheelsInspector';
import { KeyframeGraphEditor } from './KeyframeGraphEditor';
import { LutGridInspector } from './LutGridInspector';
import { PasteAttributesDialog } from './PasteAttributesDialog';
import { SmartAutoCutPanel } from './SmartAutoCutPanel';
import { SpeedRampEditor } from './SpeedRampEditor';
import { ToneCurvesInspector } from './ToneCurvesInspector';
import { VectorscopeInspector } from './VectorscopeInspector';
import type {
  SmartCutOptions,
  SmartCutPlanSummary,
} from '../core/smartCut';
import type {
  BlendMode,
  ClipAttributeSelection,
  ClipMask,
  CopiedClipAttributes,
  CutbenchProject,
  EasingType,
  KaraokeHighlightMode,
  KeyframeProperty,
  MaskShape,
  TextAnimationIn,
  TextAnimationOut,
  TimelineClip,
  WorkspaceMode,
} from '../core/types';

export type InspectorTab = 'basic' | 'keyframes' | 'color' | 'mask' | 'keying' | 'audio';

interface InspectorPanelProps {
  project: CutbenchProject;
  selectedClip: TimelineClip | null;
  selectedClipIds?: string[];
  playheadMs: number;
  workspaceMode: WorkspaceMode;
  hasCopiedAttributes: boolean;
  copiedAttributes?: CopiedClipAttributes | null;
  isMaskEditing: boolean;
  onToggleMaskEditing: (active: boolean) => void;
  onJumpToTime: (ms: number) => void;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onUpdateProjectSettings: (updater: (p: CutbenchProject) => CutbenchProject) => void;
  onCopyAttributes: (clip: TimelineClip) => void;
  onPasteAttributes: (clipId: string, selection?: ClipAttributeSelection, targetIds?: string[]) => void;
  onBatchSetSpeedRate?: (targetIds: string[], rate: number) => void;
  onAlignSelectedClips?: (mode: 'starts' | 'ends' | 'playhead' | 'pack') => void;
  onCompoundSelected?: () => void;
  onShowNotice?: (msg: string) => void;
  previewCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  rawThumbCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  previewFrameTick?: number;
  stageCompareEnabled?: boolean;
  onToggleStageCompare?: () => void;
  isPlaying?: boolean;
  audioEngine?: CutbenchAudioEngine | null;
  onOpenAudioMixer?: () => void;
  widthPx?: number;
  onResizeWidth?: (widthPx: number) => void;
  isOpen?: boolean;
  onClose?: () => void;
  requestedTab?: { tab: InspectorTab; nonce: number } | null;
  smartCutScope?: 'clip' | 'sequence';
  onChangeSmartCutScope?: (scope: 'clip' | 'sequence') => void;
  smartCutOptions?: SmartCutOptions;
  onChangeSmartCutOptions?: (next: SmartCutOptions) => void;
  smartCutPlan?: SmartCutPlanSummary;
  smartCutDisabledIds?: Set<string>;
  onToggleSmartCutRegion?: (regionId: string) => void;
  onResetSmartCutDisabled?: () => void;
  showSmartCutTimelinePreview?: boolean;
  onToggleSmartCutTimelinePreview?: () => void;
  onApplySmartCut?: () => void;
  onTabChange?: (tab: InspectorTab) => void;
}

const INSPECTOR_TAB_ORDER: InspectorTab[] = [
  'basic',
  'keyframes',
  'color',
  'mask',
  'keying',
  'audio',
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  selectedClip,
  selectedClipIds = [],
  playheadMs,
  workspaceMode,
  hasCopiedAttributes,
  copiedAttributes = null,
  isMaskEditing,
  onToggleMaskEditing,
  onJumpToTime,
  onUpdateClip,
  onUpdateProjectSettings,
  onCopyAttributes,
  onPasteAttributes,
  onBatchSetSpeedRate,
  onAlignSelectedClips,
  onCompoundSelected,
  onShowNotice,
  previewCanvasRef,
  rawThumbCanvasRef,
  previewFrameTick,
  stageCompareEnabled,
  onToggleStageCompare,
  isPlaying = false,
  audioEngine = null,
  onOpenAudioMixer,
  widthPx = 320,
  onResizeWidth,
  isOpen = true,
  onClose,
  requestedTab = null,
  smartCutScope = 'clip',
  onChangeSmartCutScope,
  smartCutOptions,
  onChangeSmartCutOptions,
  smartCutPlan,
  smartCutDisabledIds,
  onToggleSmartCutRegion,
  onResetSmartCutDisabled,
  showSmartCutTimelinePreview = true,
  onToggleSmartCutTimelinePreview,
  onApplySmartCut,
  onTabChange,
}) => {
  const [showPasteAttrDialog, setShowPasteAttrDialog] = React.useState(false);
  const [{ tab: activeTab, dir: tabSlideDir }, setTabState] = React.useState<{
    tab: InspectorTab;
    dir: 'forward' | 'backward';
  }>({ tab: 'basic', dir: 'forward' });

  const switchToTab = React.useCallback((nextTab: InspectorTab) => {
    setTabState((prev) => {
      if (prev.tab === nextTab) return prev;
      const prevIdx = INSPECTOR_TAB_ORDER.indexOf(prev.tab);
      const nextIdx = INSPECTOR_TAB_ORDER.indexOf(nextTab);
      return {
        tab: nextTab,
        dir: nextIdx >= prevIdx ? 'forward' : 'backward',
      };
    });
  }, []);

  React.useEffect(() => {
    if (requestedTab) {
      switchToTab(requestedTab.tab);
    }
  }, [requestedTab, switchToTab]);

  React.useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);
  const [kfProperty, setKfProperty] = React.useState<KeyframeProperty>('scale');
  const [kfEasing, setKfEasing] = React.useState<EasingType>('easeInOut');
  const [bezierCtrl, setBezierCtrl] = React.useState<[number, number, number, number]>([
    0.42, 0, 0.58, 1,
  ]);
  const cubeInputRef = React.useRef<HTMLInputElement>(null);
  const resizeDragRef = React.useRef<{ startX: number; startWidth: number } | null>(null);
  const [isResizingWidth, setIsResizingWidth] = React.useState(false);
  const clampedWidth = Math.max(280, Math.min(520, widthPx));

  React.useEffect(() => {
    if (!onResizeWidth) return;
    const onMouseMove = (e: MouseEvent) => {
      const st = resizeDragRef.current;
      if (!st) return;
      const dx = st.startX - e.clientX;
      const next = Math.max(280, Math.min(520, Math.round(st.startWidth + dx)));
      onResizeWidth(next);
    };
    const onMouseUp = () => {
      if (resizeDragRef.current) {
        resizeDragRef.current = null;
        setIsResizingWidth(false);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [onResizeWidth]);

  const resizeHandle = onResizeWidth && isOpen ? (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize inspector width"
      data-testid="inspector-resize-handle"
      title="Drag to resize inspector width (double-click to reset)"
      onMouseDown={(e) => {
        e.preventDefault();
        resizeDragRef.current = {
          startX: e.clientX,
          startWidth: clampedWidth,
        };
        setIsResizingWidth(true);
      }}
      onDoubleClick={() => onResizeWidth(320)}
      className="absolute -left-1 top-0 bottom-0 w-2 cursor-col-resize z-20 group flex items-center justify-center"
    >
      <span className="w-[2px] h-14 rounded-full bg-transparent group-hover:bg-amber-500/80 transition-colors" />
    </div>
  ) : null;

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode; advancedOnly?: boolean }> = [
    { id: 'basic', label: 'Basic', icon: <Sliders className="w-3 h-3" /> },
    { id: 'keyframes', label: 'Graph', icon: <Diamond className="w-3 h-3" /> },
    { id: 'color', label: 'Color', icon: <Palette className="w-3 h-3" /> },
    { id: 'mask', label: 'Mask', icon: <PenTool className="w-3 h-3" /> },
    { id: 'keying', label: 'Key/FX', icon: <Wand2 className="w-3 h-3" /> },
    { id: 'audio', label: 'Audio', icon: <Volume2 className="w-3 h-3" /> },
  ];

  const visibleTabs = tabs.filter(
    (t) => workspaceMode === 'advanced' || !t.advancedOnly
  );

  React.useEffect(() => {
    if (activeTab !== 'mask' && isMaskEditing) {
      onToggleMaskEditing(false);
    }
  }, [activeTab, isMaskEditing, onToggleMaskEditing]);

  const activeTabIndex = Math.max(
    0,
    visibleTabs.findIndex((t) => t.id === activeTab)
  );

  const drawerTransitionClasses = isResizingWidth
    ? 'transition-none'
    : 'transition-[width,opacity,transform] duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none';

  const drawerStyle: React.CSSProperties = {
    width: isOpen ? `${clampedWidth}px` : '0px',
    opacity: isOpen ? 1 : 0,
    transform: isOpen ? 'translate3d(0, 0, 0)' : 'translate3d(16px, 0, 0)',
    pointerEvents: isOpen ? 'auto' : 'none',
  };

  if (!selectedClip) {
    return (
      <aside
        aria-label="Clip properties inspector"
        aria-hidden={!isOpen}
        data-testid="inspector-panel"
        data-open={isOpen ? 'true' : 'false'}
        style={drawerStyle}
        className={`relative shrink-0 bg-zinc-50 dark:bg-zinc-900/70 flex flex-col min-h-0 hc-surface hc-border ${drawerTransitionClasses} ${
          isOpen
            ? 'border-l border-zinc-200 dark:border-zinc-800'
            : 'border-l-0 overflow-hidden'
        }`}
      >
        {resizeHandle}
        <div className="cb-panel-fade-in h-full p-4 flex flex-col justify-between min-w-[260px]">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Inspector
              </h2>
              {onClose && (
                <button
                  type="button"
                  data-testid="inspector-collapse-btn"
                  title="Hide Inspector"
                  aria-label="Hide Inspector"
                  onClick={onClose}
                  className="p-1 rounded text-zinc-500 hover:text-amber-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                >
                  <PanelRightClose className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Select any video, audio, or text clip on the timeline to adjust transform, speed, color grading, chroma key, or keyframes.
            </p>
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-500">Canvas</span>
                <span className="font-mono-tabular">
                  {project.settings.width} x {project.settings.height}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Magnetic Timeline</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProjectSettings((p) => ({
                      ...p,
                      settings: {
                        ...p.settings,
                        magneticTimeline: !p.settings.magneticTimeline,
                      },
                    }))
                  }
                  className="text-amber-500 font-medium"
                >
                  {project.settings.magneticTimeline ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </div>
          <div className="text-[11px] text-zinc-500 border-t border-zinc-200 dark:border-zinc-800 pt-3">
            Tip: Switch to <strong className="text-zinc-300">Advanced</strong> in the top bar for the Bezier Graph Editor, Scopes, and Mixer.
          </div>
        </div>
      </aside>
    );
  }

  const localTimeMs = Math.max(0, Math.min(selectedClip.durationMs, playheadMs - selectedClip.startMs));

  const getCurrentPropDefault = (prop: KeyframeProperty): number => {
    switch (prop) {
      case 'x':
        return selectedClip.transform.x;
      case 'y':
        return selectedClip.transform.y;
      case 'scale':
        return selectedClip.transform.scale;
      case 'rotationDeg':
        return selectedClip.transform.rotationDeg;
      case 'opacity':
        return selectedClip.transform.opacity;
      case 'volumeDb':
        return selectedClip.audio.volumeDb;
      case 'blur':
        return 0;
      case 'vignette':
        return 0.35;
    }
  };

  const addKeyframeAtPlayhead = () => {
    onUpdateClip(selectedClip.id, (c) => {
      const existing = c.keyframes[kfProperty] ?? [];
      const filtered = existing.filter((k) => Math.abs(k.timeMs - localTimeMs) > 40);
      return {
        ...c,
        keyframes: {
          ...c.keyframes,
          [kfProperty]: [
            ...filtered,
            {
              id: makeId('kf'),
              timeMs: Math.round(localTimeMs),
              value: getCurrentPropDefault(kfProperty),
              easing: kfEasing,
              bezier: kfEasing === 'bezier' ? bezierCtrl : undefined,
            },
          ].sort((a, b) => a.timeMs - b.timeMs),
        },
      };
    });
  };

  const currentKfs = selectedClip.keyframes[kfProperty] ?? [];
  const motionBlurFx = selectedClip.effects.find((f) => f.kind === 'motion-blur');
  const liveMotionVector = computeKeyframeMotionVector(
    selectedClip,
    localTimeMs,
    project.settings.width,
    project.settings.height,
    project.settings.fps,
    motionBlurFx?.intensity ?? 0.65
  );

  const toggleTransformKeyframe = (
    prop: 'x' | 'y' | 'scale' | 'rotationDeg',
    currentVal: number
  ) => {
    onUpdateClip(selectedClip.id, (c) => {
      const existing = c.keyframes[prop] ?? [];
      const atPlayhead = existing.find((k) => Math.abs(k.timeMs - localTimeMs) <= 40);
      if (atPlayhead) {
        return {
          ...c,
          keyframes: {
            ...c.keyframes,
            [prop]: existing.filter((k) => k.id !== atPlayhead.id),
          },
        };
      }
      return {
        ...c,
        keyframes: {
          ...c.keyframes,
          [prop]: [
            ...existing,
            {
              id: makeId('kf'),
              timeMs: Math.round(localTimeMs),
              value: currentVal,
              easing: 'easeInOut' as const,
            },
          ].sort((a, b) => a.timeMs - b.timeMs),
        },
      };
    });
  };

  const updateTransformProp = (
    prop: 'x' | 'y' | 'scale' | 'rotationDeg',
    nextVal: number
  ) => {
    onUpdateClip(selectedClip.id, (c) =>
      applyTransformKeyframedUpdate(c, localTimeMs, { [prop]: nextVal })
    );
  };

  const evalScale = evaluateKeyframes(
    selectedClip.keyframes.scale,
    localTimeMs,
    selectedClip.transform.scale
  );
  const evalX = evaluateKeyframes(
    selectedClip.keyframes.x,
    localTimeMs,
    selectedClip.transform.x
  );
  const evalY = evaluateKeyframes(
    selectedClip.keyframes.y,
    localTimeMs,
    selectedClip.transform.y
  );
  const evalRot = evaluateKeyframes(
    selectedClip.keyframes.rotationDeg,
    localTimeMs,
    selectedClip.transform.rotationDeg
  );

  const hasKfAtPlayhead = (prop: 'x' | 'y' | 'scale' | 'rotationDeg') =>
    (selectedClip.keyframes[prop] ?? []).some((k) => Math.abs(k.timeMs - localTimeMs) <= 40);

  return (
    <aside
      aria-label="Clip properties inspector"
      aria-hidden={!isOpen}
      data-testid="inspector-panel"
      data-open={isOpen ? 'true' : 'false'}
      style={drawerStyle}
      className={`relative shrink-0 bg-zinc-50 dark:bg-zinc-900/70 flex flex-col min-h-0 hc-surface hc-border ${drawerTransitionClasses} ${
        isOpen
          ? 'border-l border-zinc-200 dark:border-zinc-800'
          : 'border-l-0 overflow-hidden'
      }`}
    >
      {resizeHandle}
      {/* Inspector Header + Copy/Paste */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex items-center gap-1.5">
          <span className="text-xs font-semibold truncate">{selectedClip.label}</span>
          {selectedClipIds.length >= 2 && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[9px] font-mono-tabular font-semibold shrink-0">
              +{selectedClipIds.length - 1}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Copy clip attributes"
            aria-label="Copy clip attributes"
            onClick={() => onCopyAttributes(selectedClip)}
            className="p-1 rounded text-zinc-500 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <ClipboardCopy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasCopiedAttributes}
            title={
              selectedClipIds.length >= 2
                ? `Paste attributes selectively to ${selectedClipIds.length} clips`
                : 'Paste clip attributes...'
            }
            aria-label="Paste clip attributes"
            onClick={() => {
              if (copiedAttributes) {
                setShowPasteAttrDialog(true);
              } else {
                onPasteAttributes(selectedClip.id);
              }
            }}
            className="p-1 rounded text-zinc-500 hover:text-amber-500 disabled:opacity-35 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
          </button>
          {onClose && (
            <button
              type="button"
              data-testid="inspector-collapse-btn"
              title="Hide Inspector"
              aria-label="Hide Inspector"
              onClick={onClose}
              className="p-1 rounded text-zinc-500 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {selectedClipIds.length >= 2 && (
        <div
          data-testid="inspector-batch-banner"
          className="px-3 py-2 border-b border-amber-500/30 bg-amber-500/10 text-[10px] space-y-1.5 shrink-0"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-500">
              Batch Edit ({selectedClipIds.length} clips)
            </span>
            {onCompoundSelected && (
              <button
                type="button"
                onClick={onCompoundSelected}
                className="px-1.5 py-0.5 rounded border border-amber-500/50 hover:bg-amber-500/20 text-amber-400 font-medium"
              >
                Compound
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {onAlignSelectedClips && (
              <>
                <button
                  type="button"
                  onClick={() => onAlignSelectedClips('starts')}
                  className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 hover:border-amber-500 bg-white/70 dark:bg-zinc-900/80"
                >
                  Align Starts
                </button>
                <button
                  type="button"
                  onClick={() => onAlignSelectedClips('pack')}
                  className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 hover:border-amber-500 bg-white/70 dark:bg-zinc-900/80"
                >
                  Pack
                </button>
              </>
            )}
            {onBatchSetSpeedRate &&
              [0.5, 1, 2].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onBatchSetSpeedRate(selectedClipIds, r)}
                  className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 hover:border-amber-500 bg-white/70 dark:bg-zinc-900/80 font-mono-tabular"
                >
                  {r}x
                </button>
              ))}
            {hasCopiedAttributes && (
              <button
                type="button"
                onClick={() => setShowPasteAttrDialog(true)}
                className="px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 font-semibold hover:bg-amber-400"
              >
                Paste Attrs...
              </button>
            )}
          </div>
        </div>
      )}

      {/* Inspector Tabs with Spring Active Pill & Sliding Underline Indicator */}
      <div
        role="tablist"
        aria-label="Inspector property tabs"
        className="relative flex border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shrink-0"
      >
        <div
          aria-hidden="true"
          data-testid="inspector-tab-active-pill"
          style={{
            width: `${100 / Math.max(1, visibleTabs.length)}%`,
            transform: `translate3d(${activeTabIndex * 100}%, 0, 0)`,
          }}
          className="pointer-events-none absolute inset-y-1 left-0 px-0.5 transition-transform duration-[280ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none"
        >
          <div className="w-full h-full rounded bg-amber-500/10 dark:bg-amber-400/10" />
        </div>
        {visibleTabs.map((t) => {
          const isTabActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isTabActive}
              data-testid={`inspector-tab-${t.id}`}
              onClick={() => {
                switchToTab(t.id);
                if (t.id === 'mask') {
                  onToggleMaskEditing(true);
                }
              }}
              className={`relative z-10 flex-1 py-2 px-1 text-[10.5px] font-medium flex items-center justify-center gap-1 transition-all duration-150 active:scale-95 whitespace-nowrap shrink-0 motion-reduce:transition-none motion-reduce:active:scale-100 ${
                isTabActive
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span
                className={`inline-flex transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none ${
                  isTabActive ? 'scale-110 -translate-y-[0.5px]' : 'scale-100'
                }`}
              >
                {t.icon}
              </span>
              <span>{t.label}</span>
            </button>
          );
        })}
        <div
          aria-hidden="true"
          data-testid="inspector-tab-indicator"
          style={{
            width: `${100 / Math.max(1, visibleTabs.length)}%`,
            transform: `translate3d(${activeTabIndex * 100}%, 0, 0)`,
          }}
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.45)] transition-transform duration-[280ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none"
        />
      </div>

      {/* Inspector Body with Directional Spring + Fade Tab Transitions */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 text-xs">
        <div
          key={activeTab}
          role="tabpanel"
          aria-label={`${activeTab} properties`}
          data-testid={`inspector-tab-body-${activeTab}`}
          data-transition-dir={tabSlideDir}
          className={`space-y-4 cb-tab-stagger ${
            tabSlideDir === 'backward' ? 'cb-tab-enter-backward' : 'cb-tab-enter-forward'
          }`}
        >
        {activeTab === 'basic' && (
          <>
            {selectedClip.text && (() => {
              const t = selectedClip.text;
              const karaokeMode = t.karaokeMode ?? 'none';
              const animDurationMs = t.animDurationMs ?? 360;
              const wordTimings = resolveWordTimings(t, selectedClip.durationMs);
              const activeWordIdx = wordTimings.findIndex(
                (w) => localTimeMs >= w.startOffsetMs && localTimeMs <= w.endOffsetMs
              );
              const captionCount = project.clips.filter((c) => c.text?.isCaption).length;

              return (
                <div
                  data-testid="inspector-kinetic-text"
                  className="space-y-3 pb-3 border-b border-zinc-200 dark:border-zinc-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <h3 className="font-semibold text-zinc-800 dark:text-zinc-200">
                        Kinetic Title & Captions
                      </h3>
                    </div>
                    <button
                      type="button"
                      aria-pressed={Boolean(t.isCaption)}
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, isCaption: !c.text.isCaption } : undefined,
                        }))
                      }
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                        t.isCaption
                          ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                      }`}
                    >
                      {t.isCaption ? 'Caption' : 'Title'}
                    </button>
                  </div>

                  {/* Kinetic Presets */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Presets
                      </span>
                      {captionCount > 1 && t.isCaption && (
                        <button
                          type="button"
                          data-testid="apply-caption-style-all"
                          onClick={() => {
                            onUpdateProjectSettings((p) => ({
                              ...p,
                              clips: p.clips.map((c) =>
                                c.text?.isCaption
                                  ? {
                                      ...c,
                                      text: {
                                        ...c.text,
                                        fontFamily: t.fontFamily,
                                        fontSize: t.fontSize,
                                        fontWeight: t.fontWeight,
                                        fill: t.fill,
                                        strokeColor: t.strokeColor,
                                        strokeWidth: t.strokeWidth,
                                        shadow: t.shadow,
                                        backgroundBox: t.backgroundBox,
                                        backgroundColor: t.backgroundColor,
                                        animationIn: t.animationIn,
                                        animationOut: t.animationOut,
                                        animDurationMs: t.animDurationMs,
                                        karaokeMode: t.karaokeMode,
                                        highlightColor: t.highlightColor,
                                        highlightTextColor: t.highlightTextColor,
                                        pillBgColor: t.pillBgColor,
                                        pillBgGradientColor: t.pillBgGradientColor,
                                        pillGradientEnabled: t.pillGradientEnabled,
                                        pillRadiusPx: t.pillRadiusPx,
                                        gradientEnabled: t.gradientEnabled,
                                        gradientColor: t.gradientColor,
                                        gradientAngleDeg: t.gradientAngleDeg,
                                        glowEnabled: t.glowEnabled,
                                        glowColor: t.glowColor,
                                        glowBlurPx: t.glowBlurPx,
                                        glowActiveOnly: t.glowActiveOnly,
                                        letterSpacingPx: t.letterSpacingPx,
                                        uppercase: t.uppercase,
                                        boxRadiusPx: t.boxRadiusPx,
                                        presetId: t.presetId,
                                      },
                                    }
                                  : c
                              ),
                            }));
                            onShowNotice?.(`Applied caption style to all ${captionCount} captions`);
                          }}
                          className="text-[10px] font-medium text-amber-500 hover:underline"
                        >
                          Sync All Captions ({captionCount})
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {KINETIC_TEXT_PRESETS.map((preset) => {
                        const isActivePreset = t.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`kinetic-preset-${preset.id}`}
                            title={preset.subtitle}
                            onClick={() =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                text: c.text ? applyKineticPresetToText(c.text, preset.id) : undefined,
                              }))
                            }
                            className={`px-1.5 py-1 rounded border text-left transition-colors ${
                              isActivePreset
                                ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:border-amber-500/60'
                            }`}
                          >
                            <div className="text-[10px] font-semibold truncate">{preset.name}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Text Content & Case */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-zinc-500">Content</span>
                      <button
                        type="button"
                        aria-pressed={Boolean(t.uppercase)}
                        title="Toggle UPPERCASE display"
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, uppercase: !c.text.uppercase } : undefined,
                          }))
                        }
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-tabular font-semibold ${
                          t.uppercase
                            ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                        }`}
                      >
                        AA
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      aria-label="Text clip content"
                      value={t.content}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          label: e.target.value.slice(0, 24) || 'Text',
                          text: c.text ? { ...c.text, content: e.target.value } : undefined,
                        }))
                      }
                      className="w-full p-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs outline-none focus:border-amber-500"
                    />
                  </div>

                  {/* Typography */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-500">Font</span>
                      <select
                        aria-label="Text font family"
                        value={t.fontFamily}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, fontFamily: e.target.value } : undefined,
                          }))
                        }
                        className="w-full h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
                      >
                        {KINETIC_FONT_OPTIONS.map((font) => (
                          <option key={font} value={font}>
                            {font}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-500">Weight</span>
                      <select
                        aria-label="Text font weight"
                        value={t.fontWeight}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text
                              ? { ...c.text, fontWeight: e.target.value as '500' | '600' | '700' }
                              : undefined,
                          }))
                        }
                        className="w-full h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
                      >
                        <option value="500">Medium (500)</option>
                        <option value="600">Semibold (600)</option>
                        <option value="700">Bold (700)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>Size</span>
                        <span className="font-mono-tabular">{t.fontSize}px</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Text font size"
                        min={18}
                        max={140}
                        step={1}
                        value={t.fontSize}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, fontSize: Number(e.target.value) } : undefined,
                          }))
                        }
                        className="w-full accent-amber-500"
                      />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>Tracking</span>
                        <span className="font-mono-tabular">{t.letterSpacingPx ?? 0}px</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Text letter spacing"
                        min={-2}
                        max={16}
                        step={1}
                        value={t.letterSpacingPx ?? 0}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text
                              ? { ...c.text, letterSpacingPx: Number(e.target.value) }
                              : undefined,
                          }))
                        }
                        className="w-full accent-amber-500"
                      />
                    </label>
                  </div>

                  {/* Fill, Gradient, Stroke & Outline Glow */}
                  <div className="grid grid-cols-3 gap-2 items-end">
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-500">Fill</span>
                      <input
                        type="color"
                        aria-label="Text fill color"
                        value={t.fill}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text
                              ? { ...c.text, fill: e.target.value, presetId: undefined }
                              : undefined,
                          }))
                        }
                        className="w-full h-7 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-500">Stroke</span>
                      <input
                        type="color"
                        aria-label="Text stroke color"
                        value={t.strokeColor}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text
                              ? { ...c.text, strokeColor: e.target.value, presetId: undefined }
                              : undefined,
                          }))
                        }
                        className="w-full h-7 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                      />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>Outline</span>
                        <span className="font-mono-tabular">{t.strokeWidth}px</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Text stroke width"
                        min={0}
                        max={12}
                        step={1}
                        value={t.strokeWidth}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text
                              ? { ...c.text, strokeWidth: Number(e.target.value), presetId: undefined }
                              : undefined,
                          }))
                        }
                        className="w-full accent-amber-500"
                      />
                    </label>
                  </div>

                  {/* Gradient Fill & Outline Glow Toggles */}
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <button
                      type="button"
                      data-testid="toggle-text-gradient"
                      aria-pressed={Boolean(t.gradientEnabled)}
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text
                            ? {
                                ...c.text,
                                gradientEnabled: !c.text.gradientEnabled,
                                gradientColor: c.text.gradientColor ?? '#fde047',
                                gradientAngleDeg: c.text.gradientAngleDeg ?? 90,
                                presetId: undefined,
                              }
                            : undefined,
                        }))
                      }
                      className={`px-2 py-1 rounded border flex items-center justify-between transition-colors ${
                        t.gradientEnabled
                          ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      <span>Gradient Fill</span>
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-black/25 shrink-0"
                        style={{
                          background: `linear-gradient(${t.gradientAngleDeg ?? 90}deg, ${t.fill}, ${t.gradientColor ?? '#fde047'})`,
                        }}
                      />
                    </button>
                    <button
                      type="button"
                      data-testid="toggle-outline-glow"
                      aria-pressed={Boolean(t.glowEnabled)}
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text
                            ? {
                                ...c.text,
                                glowEnabled: !c.text.glowEnabled,
                                glowColor: c.text.glowColor ?? c.text.highlightColor ?? '#f59e0b',
                                glowBlurPx: c.text.glowBlurPx ?? 14,
                                presetId: undefined,
                              }
                            : undefined,
                        }))
                      }
                      className={`px-2 py-1 rounded border flex items-center justify-between transition-colors ${
                        t.glowEnabled
                          ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium'
                          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      <span>Outline Glow</span>
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: t.glowColor ?? t.highlightColor ?? '#f59e0b',
                          boxShadow: t.glowEnabled
                            ? `0 0 6px ${t.glowColor ?? t.highlightColor ?? '#f59e0b'}`
                            : undefined,
                        }}
                      />
                    </button>
                  </div>

                  {t.gradientEnabled && (
                    <div
                      data-testid="text-gradient-controls"
                      className="p-2 rounded border border-zinc-200/80 dark:border-zinc-800/80 bg-white/60 dark:bg-zinc-950/60 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5">
                          <span className="text-[10px] text-zinc-500">End Stop</span>
                          <input
                            type="color"
                            aria-label="Gradient end color"
                            data-testid="text-gradient-color"
                            value={t.gradientColor ?? '#fde047'}
                            onChange={(e) =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                text: c.text
                                  ? { ...c.text, gradientColor: e.target.value, presetId: undefined }
                                  : undefined,
                              }))
                            }
                            className="w-7 h-5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                          />
                        </label>
                        <div className="flex items-center gap-1">
                          {[0, 45, 90, 135].map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              onClick={() =>
                                onUpdateClip(selectedClip.id, (c) => ({
                                  ...c,
                                  text: c.text
                                    ? { ...c.text, gradientAngleDeg: deg, presetId: undefined }
                                    : undefined,
                                }))
                              }
                              className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-tabular ${
                                (t.gradientAngleDeg ?? 90) === deg
                                  ? 'border-amber-500 bg-amber-500/15 text-amber-500 font-semibold'
                                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                              }`}
                            >
                              {deg}°
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {t.glowEnabled && (
                    <div
                      data-testid="text-glow-controls"
                      className="p-2 rounded border border-zinc-200/80 dark:border-zinc-800/80 bg-white/60 dark:bg-zinc-950/60 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5">
                          <span className="text-[10px] text-zinc-500">Glow</span>
                          <input
                            type="color"
                            aria-label="Outline glow color"
                            data-testid="text-glow-color"
                            value={t.glowColor ?? t.highlightColor ?? '#f59e0b'}
                            onChange={(e) =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                text: c.text
                                  ? { ...c.text, glowColor: e.target.value, presetId: undefined }
                                  : undefined,
                              }))
                            }
                            className="w-7 h-5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                          />
                        </label>
                        <div className="flex items-center gap-1">
                          {['#f59e0b', '#38bdf8', '#ec4899', '#10b981', '#ffffff'].map(
                            (hex) => (
                              <button
                                key={hex}
                                type="button"
                                aria-label={`Glow preset ${hex}`}
                                onClick={() =>
                                  onUpdateClip(selectedClip.id, (c) => ({
                                    ...c,
                                    text: c.text
                                      ? { ...c.text, glowColor: hex, presetId: undefined }
                                      : undefined,
                                  }))
                                }
                                style={{ backgroundColor: hex }}
                                className={`w-3.5 h-3.5 rounded-sm border ${
                                  (t.glowColor ?? '').toLowerCase() === hex
                                    ? 'border-white ring-1 ring-amber-400'
                                    : 'border-black/30'
                                }`}
                              />
                            )
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="flex-1 space-y-0.5">
                          <div className="flex justify-between text-[10px] text-zinc-500">
                            <span>Glow Radius</span>
                            <span className="font-mono-tabular">{t.glowBlurPx ?? 14}px</span>
                          </div>
                          <input
                            type="range"
                            aria-label="Outline glow blur radius"
                            data-testid="text-glow-blur"
                            min={2}
                            max={36}
                            step={1}
                            value={t.glowBlurPx ?? 14}
                            onChange={(e) =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                text: c.text
                                  ? { ...c.text, glowBlurPx: Number(e.target.value), presetId: undefined }
                                  : undefined,
                              }))
                            }
                            className="w-full accent-amber-500"
                          />
                        </label>
                        {karaokeMode !== 'none' && (
                          <button
                            type="button"
                            data-testid="toggle-glow-active-only"
                            aria-pressed={Boolean(t.glowActiveOnly)}
                            onClick={() =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                text: c.text
                                  ? {
                                      ...c.text,
                                      glowActiveOnly: !c.text.glowActiveOnly,
                                      presetId: undefined,
                                    }
                                  : undefined,
                              }))
                            }
                            className={`px-1.5 py-1 rounded border text-[9px] font-medium shrink-0 ${
                              t.glowActiveOnly
                                ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                                : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                            }`}
                          >
                            {t.glowActiveOnly ? 'Active Word' : 'All Words'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={t.shadow}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, shadow: e.target.checked } : undefined,
                          }))
                        }
                        className="accent-amber-500"
                      />
                      <span>Drop Shadow</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={t.backgroundBox}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            text: c.text ? { ...c.text, backgroundBox: e.target.checked } : undefined,
                          }))
                        }
                        className="accent-amber-500"
                      />
                      <span>Plate Box</span>
                    </label>
                    {t.backgroundBox && (
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-zinc-500">Radius</span>
                        <input
                          type="number"
                          aria-label="Plate box corner radius"
                          min={0}
                          max={28}
                          value={t.boxRadiusPx ?? 10}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              text: c.text
                                ? { ...c.text, boxRadiusPx: Number(e.target.value) }
                                : undefined,
                            }))
                          }
                          className="w-12 px-1 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono-tabular text-[10px]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Kinetic Motion Controls */}
                  <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Kinetic Motion
                      </span>
                      <span className="text-[10px] font-mono-tabular text-amber-500">
                        {animDurationMs}ms
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[10px] text-zinc-500">Entrance</span>
                        <select
                          aria-label="Text entrance animation"
                          data-testid="text-animation-in-select"
                          value={t.animationIn}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              text: c.text
                                ? {
                                    ...c.text,
                                    animationIn: e.target.value as TextAnimationIn,
                                    presetId: undefined,
                                  }
                                : undefined,
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
                        >
                          {(Object.keys(TEXT_ANIMATION_IN_LABELS) as TextAnimationIn[]).map(
                            (key) => (
                              <option key={key} value={key}>
                                {TEXT_ANIMATION_IN_LABELS[key]}
                              </option>
                            )
                          )}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] text-zinc-500">Exit</span>
                        <select
                          aria-label="Text exit animation"
                          data-testid="text-animation-out-select"
                          value={t.animationOut}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              text: c.text
                                ? {
                                    ...c.text,
                                    animationOut: e.target.value as TextAnimationOut,
                                    presetId: undefined,
                                  }
                                : undefined,
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
                        >
                          {(Object.keys(TEXT_ANIMATION_OUT_LABELS) as TextAnimationOut[]).map(
                            (key) => (
                              <option key={key} value={key}>
                                {TEXT_ANIMATION_OUT_LABELS[key]}
                              </option>
                            )
                          )}
                        </select>
                      </label>
                    </div>
                    <input
                      type="range"
                      aria-label="Kinetic animation duration"
                      min={120}
                      max={1000}
                      step={20}
                      value={animDurationMs}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text
                            ? { ...c.text, animDurationMs: Number(e.target.value) }
                            : undefined,
                        }))
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>

                  {/* Karaoke Word Highlighting */}
                  <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Karaoke Word Sync
                      </span>
                      <span className="text-[10px] font-mono-tabular text-zinc-400">
                        {wordTimings.length} word{wordTimings.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {(Object.keys(KARAOKE_MODE_LABELS) as KaraokeHighlightMode[]).map(
                        (mode) => (
                          <button
                            key={mode}
                            type="button"
                            data-testid={`karaoke-mode-${mode}`}
                            aria-pressed={karaokeMode === mode}
                            onClick={() =>
                              onUpdateClip(selectedClip.id, (c) => ({
                                ...c,
                                text: c.text
                                  ? {
                                      ...c.text,
                                      karaokeMode: mode,
                                      highlightColor: c.text.highlightColor ?? '#f59e0b',
                                      highlightTextColor:
                                        c.text.highlightTextColor ??
                                        (mode === 'pill' ? '#09090b' : '#f59e0b'),
                                      presetId: undefined,
                                    }
                                  : undefined,
                              }))
                            }
                            className={`px-1 py-1 rounded border text-[9.5px] font-medium truncate ${
                              karaokeMode === mode
                                ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                            }`}
                          >
                            {KARAOKE_MODE_LABELS[mode]}
                          </button>
                        )
                      )}
                    </div>

                    {karaokeMode !== 'none' && (
                      <div className="space-y-2">
                        {karaokeMode === 'pill' ? (
                          <div
                            data-testid="karaoke-pill-controls"
                            className="p-2 rounded border border-zinc-200/80 dark:border-zinc-800/80 bg-white/60 dark:bg-zinc-950/60 space-y-2"
                          >
                            <div className="grid grid-cols-2 gap-2">
                              <label className="space-y-1">
                                <span className="text-[10px] text-zinc-500">Pill Bg Color</span>
                                <input
                                  type="color"
                                  aria-label="Karaoke active pill background color"
                                  data-testid="karaoke-pill-bg-color"
                                  value={t.pillBgColor ?? t.highlightColor ?? '#f59e0b'}
                                  onChange={(e) =>
                                    onUpdateClip(selectedClip.id, (c) => ({
                                      ...c,
                                      text: c.text
                                        ? {
                                            ...c.text,
                                            pillBgColor: e.target.value,
                                            highlightColor: e.target.value,
                                            presetId: undefined,
                                          }
                                        : undefined,
                                    }))
                                  }
                                  className="w-full h-6 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-[10px] text-zinc-500">Pill Text</span>
                                <input
                                  type="color"
                                  aria-label="Karaoke active pill text color"
                                  data-testid="karaoke-pill-text-color"
                                  value={t.highlightTextColor ?? '#09090b'}
                                  onChange={(e) =>
                                    onUpdateClip(selectedClip.id, (c) => ({
                                      ...c,
                                      text: c.text
                                        ? {
                                            ...c.text,
                                            highlightTextColor: e.target.value,
                                            presetId: undefined,
                                          }
                                        : undefined,
                                    }))
                                  }
                                  className="w-full h-6 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                                />
                              </label>
                            </div>

                            {/* Quick Pill Background Swatches */}
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[9.5px] text-zinc-500">Swatches</span>
                              <div className="flex items-center gap-1">
                                {[
                                  '#f59e0b',
                                  '#10b981',
                                  '#3b82f6',
                                  '#ec4899',
                                  '#8b5cf6',
                                  '#ef4444',
                                  '#18181b',
                                ].map((hex) => (
                                  <button
                                    key={hex}
                                    type="button"
                                    aria-label={`Pill color swatch ${hex}`}
                                    onClick={() =>
                                      onUpdateClip(selectedClip.id, (c) => ({
                                        ...c,
                                        text: c.text
                                          ? {
                                              ...c.text,
                                              pillBgColor: hex,
                                              highlightColor: hex,
                                              highlightTextColor:
                                                hex === '#18181b' || hex === '#8b5cf6' || hex === '#3b82f6'
                                                  ? '#ffffff'
                                                  : '#09090b',
                                              presetId: undefined,
                                            }
                                          : undefined,
                                      }))
                                    }
                                    style={{ backgroundColor: hex }}
                                    className={`w-4 h-4 rounded-sm border ${
                                      (t.pillBgColor ?? t.highlightColor ?? '#f59e0b').toLowerCase() ===
                                      hex
                                        ? 'border-white ring-1 ring-amber-400'
                                        : 'border-black/30'
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>

                            {/* Pill Gradient + Corner Radius */}
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/70">
                              <label className="flex items-center gap-1.5 text-[10px] text-zinc-600 dark:text-zinc-300">
                                <input
                                  type="checkbox"
                                  data-testid="karaoke-pill-gradient-toggle"
                                  checked={Boolean(t.pillGradientEnabled)}
                                  onChange={(e) =>
                                    onUpdateClip(selectedClip.id, (c) => ({
                                      ...c,
                                      text: c.text
                                        ? {
                                            ...c.text,
                                            pillGradientEnabled: e.target.checked,
                                            pillBgGradientColor:
                                              c.text.pillBgGradientColor ?? '#fb923c',
                                            presetId: undefined,
                                          }
                                        : undefined,
                                    }))
                                  }
                                  className="accent-amber-500"
                                />
                                <span>Pill Gradient</span>
                              </label>
                              {t.pillGradientEnabled ? (
                                <input
                                  type="color"
                                  aria-label="Pill gradient secondary color"
                                  data-testid="karaoke-pill-gradient-color"
                                  value={t.pillBgGradientColor ?? '#fb923c'}
                                  onChange={(e) =>
                                    onUpdateClip(selectedClip.id, (c) => ({
                                      ...c,
                                      text: c.text
                                        ? {
                                            ...c.text,
                                            pillBgGradientColor: e.target.value,
                                            presetId: undefined,
                                          }
                                        : undefined,
                                    }))
                                  }
                                  className="w-7 h-5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                                />
                              ) : (
                                <span className="text-[9.5px] font-mono-tabular text-zinc-400">
                                  Radius {t.pillRadiusPx ?? 10}px
                                </span>
                              )}
                            </div>

                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[9.5px] text-zinc-500">
                                <span>Pill Corner Radius</span>
                                <span className="font-mono-tabular">{t.pillRadiusPx ?? 10}px</span>
                              </div>
                              <input
                                type="range"
                                aria-label="Karaoke pill corner radius"
                                data-testid="karaoke-pill-radius"
                                min={0}
                                max={22}
                                step={1}
                                value={t.pillRadiusPx ?? 10}
                                onChange={(e) =>
                                  onUpdateClip(selectedClip.id, (c) => ({
                                    ...c,
                                    text: c.text
                                      ? {
                                          ...c.text,
                                          pillRadiusPx: Number(e.target.value),
                                          presetId: undefined,
                                        }
                                      : undefined,
                                  }))
                                }
                                className="w-full accent-amber-500"
                              />
                            </label>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex-1 space-y-1">
                              <span className="text-[10px] text-zinc-500">Highlight Accent</span>
                              <input
                                type="color"
                                aria-label="Karaoke highlight accent color"
                                value={t.highlightColor ?? '#f59e0b'}
                                onChange={(e) =>
                                  onUpdateClip(selectedClip.id, (c) => ({
                                    ...c,
                                    text: c.text
                                      ? { ...c.text, highlightColor: e.target.value }
                                      : undefined,
                                  }))
                                }
                                className="w-full h-6 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                              />
                            </label>
                          </div>
                        )}

                        {wordTimings.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {wordTimings.map((wt, idx) => (
                              <button
                                key={`${wt.text}-${idx}`}
                                type="button"
                                title={`Jump to "${wt.text}" (${(wt.startOffsetMs / 1000).toFixed(2)}s)`}
                                onClick={() =>
                                  onJumpToTime(selectedClip.startMs + wt.startOffsetMs + 5)
                                }
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                                  idx === activeWordIdx
                                    ? 'border-amber-500 bg-amber-500 text-zinc-950 font-semibold'
                                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 hover:border-amber-500'
                                }`}
                              >
                                {wt.text}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-800 dark:text-zinc-200">Transform</h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: {
                        ...c.transform,
                        x: 0,
                        y: 0,
                        scale: 1,
                        rotationDeg: 0,
                        opacity: 1,
                      },
                    }))
                  }
                  className="text-[11px] text-zinc-500 hover:text-amber-500"
                >
                  Reset
                </button>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500">Scale</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-tabular">
                      {Math.round(evalScale * 100)}%
                    </span>
                    <button
                      type="button"
                      aria-label="Toggle Scale keyframe"
                      title="Toggle Scale keyframe at playhead"
                      onClick={() => toggleTransformKeyframe('scale', evalScale)}
                      className={`p-0.5 rounded ${
                        hasKfAtPlayhead('scale')
                          ? 'text-amber-500'
                          : (selectedClip.keyframes.scale?.length ?? 0) > 0
                          ? 'text-amber-400/60 hover:text-amber-500'
                          : 'text-zinc-500 hover:text-amber-500'
                      }`}
                    >
                      <Diamond className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Transform scale"
                  min={0.2}
                  max={3}
                  step={0.02}
                  value={evalScale}
                  onChange={(e) => updateTransformProp('scale', Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-500">Pos X</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono-tabular">
                        {Math.round(evalX * 100)}%
                      </span>
                      <button
                        type="button"
                        aria-label="Toggle Pos X keyframe"
                        title="Toggle Pos X keyframe at playhead"
                        onClick={() => toggleTransformKeyframe('x', evalX)}
                        className={`p-0.5 rounded ${
                          hasKfAtPlayhead('x')
                            ? 'text-amber-500'
                            : (selectedClip.keyframes.x?.length ?? 0) > 0
                            ? 'text-amber-400/60 hover:text-amber-500'
                            : 'text-zinc-500 hover:text-amber-500'
                        }`}
                      >
                        <Diamond className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Transform Pos X"
                    min={-0.8}
                    max={0.8}
                    step={0.02}
                    value={evalX}
                    onChange={(e) => updateTransformProp('x', Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-500">Pos Y</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono-tabular">
                        {Math.round(evalY * 100)}%
                      </span>
                      <button
                        type="button"
                        aria-label="Toggle Pos Y keyframe"
                        title="Toggle Pos Y keyframe at playhead"
                        onClick={() => toggleTransformKeyframe('y', evalY)}
                        className={`p-0.5 rounded ${
                          hasKfAtPlayhead('y')
                            ? 'text-amber-500'
                            : (selectedClip.keyframes.y?.length ?? 0) > 0
                            ? 'text-amber-400/60 hover:text-amber-500'
                            : 'text-zinc-500 hover:text-amber-500'
                        }`}
                      >
                        <Diamond className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Transform Pos Y"
                    min={-0.8}
                    max={0.8}
                    step={0.02}
                    value={evalY}
                    onChange={(e) => updateTransformProp('y', Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500">Rotation</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-tabular">{Math.round(evalRot)}°</span>
                    <button
                      type="button"
                      aria-label="Toggle Rotation keyframe"
                      title="Toggle Rotation keyframe at playhead"
                      onClick={() => toggleTransformKeyframe('rotationDeg', evalRot)}
                      className={`p-0.5 rounded ${
                        hasKfAtPlayhead('rotationDeg')
                          ? 'text-amber-500'
                          : (selectedClip.keyframes.rotationDeg?.length ?? 0) > 0
                          ? 'text-amber-400/60 hover:text-amber-500'
                          : 'text-zinc-500 hover:text-amber-500'
                      }`}
                    >
                      <Diamond className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Transform rotation"
                  min={-180}
                  max={180}
                  step={1}
                  value={evalRot}
                  onChange={(e) => updateTransformProp('rotationDeg', Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Opacity</span>
                  <span className="font-mono-tabular">
                    {Math.round(selectedClip.transform.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedClip.transform.opacity}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, opacity: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              {/* Keyframe-Driven Directional Motion Blur */}
              <div
                data-testid="inspector-motion-blur"
                className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                    Motion Blur
                  </span>
                  <button
                    type="button"
                    data-testid="toggle-motion-blur"
                    aria-pressed={Boolean(motionBlurFx?.enabled)}
                    onClick={() =>
                      onUpdateClip(selectedClip.id, (c) => {
                        const existing = c.effects.find((f) => f.kind === 'motion-blur');
                        if (existing) {
                          return {
                            ...c,
                            effects: c.effects.map((f) =>
                              f.id === existing.id ? { ...f, enabled: !f.enabled } : f
                            ),
                          };
                        }
                        return {
                          ...c,
                          effects: [
                            ...c.effects,
                            {
                              id: makeId('fx'),
                              kind: 'motion-blur',
                              label: 'Directional Motion Blur',
                              enabled: true,
                              intensity: 0.65,
                            },
                          ],
                        };
                      })
                    }
                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold transition-colors ${
                      motionBlurFx?.enabled
                        ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                        : 'border-zinc-300 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {motionBlurFx?.enabled ? 'On' : 'Off'}
                  </button>
                </div>

                {motionBlurFx?.enabled && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-zinc-500">
                      <span>Shutter Blur</span>
                      <span className="font-mono-tabular text-amber-500">
                        {Math.round(motionBlurFx.intensity * 360)}° ·{' '}
                        {liveMotionVector.magnitudePx >= 1
                          ? `${liveMotionVector.magnitudePx.toFixed(1)} px/f (${liveMotionVector.angleDeg}°)`
                          : liveMotionVector.hasKeyframeMotion
                          ? '0.0 px/f'
                          : 'Needs keyframes'}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Motion blur shutter intensity"
                      min={0}
                      max={1}
                      step={0.05}
                      value={motionBlurFx.intensity}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          effects: c.effects.map((f) =>
                            f.id === motionBlurFx.id
                              ? { ...f, intensity: Number(e.target.value) }
                              : f
                          ),
                        }))
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Speed & Interactive Speed Ramp Curve */}
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-800 dark:text-zinc-200">Speed</h3>
                <span className="font-mono-tabular text-amber-500">
                  {selectedClip.speed.curvePoints.length >= 2
                    ? 'Ramp'
                    : `${selectedClip.speed.rate.toFixed(2)}x`}
                </span>
              </div>
              <input
                type="range"
                aria-label="Clip playback speed"
                min={0.25}
                max={4}
                step={0.05}
                value={selectedClip.speed.rate}
                onChange={(e) => {
                  const nextRate = Number(e.target.value);
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    speed: { ...c.speed, rate: nextRate, curvePoints: [] },
                  }));
                }}
                className="w-full accent-amber-500"
              />
              <SpeedRampEditor
                clip={selectedClip}
                playheadMs={playheadMs}
                onJumpToTime={onJumpToTime}
                onUpdateClip={onUpdateClip}
                onShowNotice={onShowNotice}
              />
              {workspaceMode === 'advanced' && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-zinc-500">Slow-Mo Mode</span>
                  <select
                    aria-label="Slow motion frame interpolation"
                    value={selectedClip.speed.interpolation}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        speed: {
                          ...c.speed,
                          interpolation: e.target.value as 'nearest' | 'blend' | 'optical_flow',
                        },
                      }))
                    }
                    className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
                  >
                    <option value="nearest">Frame Sampling</option>
                    <option value="blend">Frame Blending</option>
                    <option value="optical_flow">Optical Flow</option>
                  </select>
                </div>
              )}
              <label className="flex items-center justify-between">
                <span className="text-zinc-500">Keep Audio Pitch</span>
                <input
                  type="checkbox"
                  checked={selectedClip.speed.pitchCorrection}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      speed: { ...c.speed, pitchCorrection: e.target.checked },
                    }))
                  }
                  className="accent-amber-500"
                />
              </label>
            </div>
          </>
        )}

        {activeTab === 'keyframes' && (
          <KeyframeGraphEditor
            selectedClip={selectedClip}
            playheadMs={playheadMs}
            kfProperty={kfProperty}
            onChangeProperty={setKfProperty}
            kfEasing={kfEasing}
            onChangeEasing={setKfEasing}
            bezierCtrl={bezierCtrl}
            onChangeBezier={setBezierCtrl}
            onJumpToTime={onJumpToTime}
            onUpdateClip={onUpdateClip}
            onShowNotice={onShowNotice}
          />
        )}

        {activeTab === 'color' && (
          <div className="space-y-3 cb-tab-stagger">
            <VectorscopeInspector
              previewCanvasRef={previewCanvasRef}
              rawCanvasRef={rawThumbCanvasRef}
              previewFrameTick={previewFrameTick}
            />
            <div className="flex items-center justify-between pt-1">
              <h3 className="font-semibold">Color Grading</h3>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    color: {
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
                      curves: createDefaultToneCurves(),
                      lutId: null,
                      lutIntensity: 0.85,
                      customLutName: null,
                      customLutTint: null,
                      customLutTable: null,
                    },
                  }))
                }
                className="text-[11px] text-zinc-500 hover:text-amber-500"
              >
                Reset
              </button>
            </div>

            {(
              [
                ['exposure', 'Exposure'],
                ['contrast', 'Contrast'],
                ['saturation', 'Saturation'],
                ['temperature', 'Temperature'],
                ['tint', 'Tint'],
                ['highlights', 'Highlights'],
                ['shadows', 'Shadows'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="block space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500">{label}</span>
                  <span className="font-mono-tabular">{selectedClip.color[field]}</span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={selectedClip.color[field]}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, [field]: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </label>
            ))}

            <ColorWheelsInspector
              selectedClip={selectedClip}
              onUpdateClip={onUpdateClip}
            />

            <ToneCurvesInspector
              selectedClip={selectedClip}
              previewCanvasRef={previewCanvasRef}
              previewFrameTick={previewFrameTick}
              onUpdateClip={onUpdateClip}
            />

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <LutGridInspector
                project={project}
                selectedClip={selectedClip}
                rawCanvasRef={rawThumbCanvasRef}
                previewCanvasRef={previewCanvasRef}
                previewFrameTick={previewFrameTick}
                stageCompareEnabled={stageCompareEnabled}
                onToggleStageCompare={onToggleStageCompare}
                onUpdateClip={onUpdateClip}
                onShowNotice={onShowNotice ?? (() => {})}
              />
            </div>
          </div>
        )}

        {activeTab === 'mask' && (() => {
          const resolvedMask = resolveClipMask(selectedClip.transform);
          const isPlayheadOnClip =
            playheadMs >= selectedClip.startMs &&
            playheadMs <= selectedClip.startMs + selectedClip.durationMs;

          const updateMask = (updater: (cur: ClipMask) => ClipMask) => {
            onUpdateClip(selectedClip.id, (c) => {
              const nextMask = updater(resolveClipMask(c.transform));
              return {
                ...c,
                transform: {
                  ...c.transform,
                  maskShape: nextMask.shape,
                  maskFeather: nextMask.featherPx,
                  mask: nextMask,
                },
              };
            });
          };

          const selectMaskShape = (shape: MaskShape) => {
            if (shape !== 'none') {
              onToggleMaskEditing(true);
              if (!isPlayheadOnClip) {
                onJumpToTime(selectedClip.startMs + Math.round(selectedClip.durationMs * 0.5));
              }
            }
            updateMask((cur) => ({
              ...cur,
              shape,
              points:
                shape === 'none'
                  ? []
                  : createDefaultMaskPoints(shape),
            }));
          };

          return (
            <div className="space-y-3 cb-tab-stagger" data-testid="inspector-mask-panel">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-800 dark:text-zinc-200">
                  Path Mask
                </h3>
                {resolvedMask.shape !== 'none' && (
                  <button
                    type="button"
                    data-testid="clear-mask-btn"
                    onClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: {
                          ...c.transform,
                          maskShape: 'none',
                          maskFeather: 0,
                          mask: createDefaultMask(),
                        },
                      }))
                    }
                    className="text-[11px] text-zinc-500 hover:text-amber-500"
                  >
                    Clear
                  </button>
                )}
              </div>

              {!isPlayheadOnClip && (
                <div className="p-2 rounded border border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-700 dark:text-zinc-300">
                    Move playhead onto clip to draw on preview.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToTime(selectedClip.startMs + Math.round(selectedClip.durationMs * 0.5))
                    }
                    className="px-2 py-0.5 rounded bg-amber-500 text-zinc-950 font-semibold shrink-0"
                  >
                    Seek
                  </button>
                </div>
              )}

              {/* Shape Presets */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-500">Mask Shape</span>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    data-testid="mask-shape-none"
                    onClick={() => selectMaskShape('none')}
                    className={`py-1.5 px-2 rounded border text-[11px] font-medium ${
                      resolvedMask.shape === 'none'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    None
                  </button>
                  <button
                    type="button"
                    data-testid="mask-shape-rectangle"
                    onClick={() => selectMaskShape('rectangle')}
                    className={`py-1.5 px-2 rounded border text-[11px] font-medium flex items-center justify-center gap-1 ${
                      resolvedMask.shape === 'rectangle'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Square className="w-3 h-3" />
                    <span>Rect</span>
                  </button>
                  <button
                    type="button"
                    data-testid="mask-shape-ellipse"
                    onClick={() => selectMaskShape('ellipse')}
                    className={`py-1.5 px-2 rounded border text-[11px] font-medium flex items-center justify-center gap-1 ${
                      resolvedMask.shape === 'ellipse' || resolvedMask.shape === 'circle'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Circle className="w-3 h-3" />
                    <span>Ellipse</span>
                  </button>
                </div>
              </div>

              {/* Reveal vs Hide Mode */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-500">Mask Mode</span>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    data-testid="mask-mode-reveal"
                    onClick={() => updateMask((cur) => ({ ...cur, mode: 'reveal' }))}
                    className={`py-1.5 px-2 rounded border text-[11px] font-medium ${
                      resolvedMask.mode === 'reveal'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    Reveal Inside
                  </button>
                  <button
                    type="button"
                    data-testid="mask-mode-hide"
                    onClick={() => updateMask((cur) => ({ ...cur, mode: 'hide' }))}
                    className={`py-1.5 px-2 rounded border text-[11px] font-medium ${
                      resolvedMask.mode === 'hide'
                        ? 'border-red-500 bg-red-500/15 text-red-400'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    Hide Inside
                  </button>
                </div>
              </div>

              {/* Preview Draw Overlay Toggle */}
              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                    Preview Handles
                  </span>
                  <button
                    type="button"
                    data-testid="toggle-mask-draw"
                    aria-pressed={isMaskEditing}
                    onClick={() => {
                      const next = !isMaskEditing;
                      onToggleMaskEditing(next);
                      if (next && !isPlayheadOnClip) {
                        onJumpToTime(
                          selectedClip.startMs + Math.round(selectedClip.durationMs * 0.5)
                        );
                      }
                    }}
                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold transition-colors ${
                      isMaskEditing
                        ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                        : 'border-zinc-300 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {isMaskEditing ? 'On' : 'Off'}
                  </button>
                </div>
                <p className="text-[10px] text-zinc-500 leading-snug">
                  Drag across the preview to draw a mask, or drag any amber path point to reshape.
                </p>
              </div>

              {resolvedMask.shape !== 'none' && (
                <>
                  {/* Feather & Opacity */}
                  <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                    <label className="block space-y-0.5">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Edge Feather</span>
                        <span className="font-mono-tabular">{resolvedMask.featherPx} px</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Mask feather"
                        min={0}
                        max={60}
                        step={1}
                        value={resolvedMask.featherPx}
                        onChange={(e) =>
                          updateMask((cur) => ({
                            ...cur,
                            featherPx: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-amber-500"
                      />
                    </label>

                    <label className="block space-y-0.5">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">Mask Strength</span>
                        <span className="font-mono-tabular">
                          {Math.round(resolvedMask.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Mask strength"
                        min={0}
                        max={1}
                        step={0.02}
                        value={resolvedMask.opacity}
                        onChange={(e) =>
                          updateMask((cur) => ({
                            ...cur,
                            opacity: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-amber-500"
                      />
                    </label>
                  </div>

                  {/* Path Points Editor */}
                  <div
                    className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2"
                    data-testid="mask-points-list"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                        Path Points ({resolvedMask.points.length})
                      </span>
                      <button
                        type="button"
                        data-testid="add-mask-point-btn"
                        onClick={() =>
                          updateMask((cur) => ({
                            ...cur,
                            points: insertMaskPointOnLongestEdge(cur.points, cur.shape),
                          }))
                        }
                        className="px-2 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 hover:border-amber-500 text-[10px] font-medium flex items-center gap-1"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Add Point</span>
                      </button>
                    </div>

                    <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
                      {resolvedMask.points.map((pt, idx) => (
                        <div
                          key={pt.id}
                          className="grid grid-cols-[24px_1fr_1fr_20px] items-center gap-1.5 text-[10px]"
                        >
                          <span className="font-mono-tabular text-zinc-500">P{idx + 1}</span>
                          <label className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                            <span className="text-zinc-400">X</span>
                            <input
                              type="number"
                              aria-label={`Point ${idx + 1} X percent`}
                              min={-25}
                              max={125}
                              step={1}
                              value={Math.round(pt.x * 100)}
                              onChange={(e) => {
                                const nextX = clampNormalized(Number(e.target.value) / 100);
                                updateMask((cur) => ({
                                  ...cur,
                                  points: cur.points.map((p, i) =>
                                    i === idx ? { ...p, x: nextX } : p
                                  ),
                                }));
                              }}
                              className="w-full bg-transparent outline-none font-mono-tabular text-right"
                            />
                          </label>
                          <label className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                            <span className="text-zinc-400">Y</span>
                            <input
                              type="number"
                              aria-label={`Point ${idx + 1} Y percent`}
                              min={-25}
                              max={125}
                              step={1}
                              value={Math.round(pt.y * 100)}
                              onChange={(e) => {
                                const nextY = clampNormalized(Number(e.target.value) / 100);
                                updateMask((cur) => ({
                                  ...cur,
                                  points: cur.points.map((p, i) =>
                                    i === idx ? { ...p, y: nextY } : p
                                  ),
                                }));
                              }}
                              className="w-full bg-transparent outline-none font-mono-tabular text-right"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={resolvedMask.points.length <= 3}
                            aria-label={`Delete point ${idx + 1}`}
                            onClick={() =>
                              updateMask((cur) => ({
                                ...cur,
                                points: cur.points.filter((_, i) => i !== idx),
                              }))
                            }
                            className="p-0.5 text-zinc-400 hover:text-red-500 disabled:opacity-25"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {activeTab === 'keying' && (
          <div className="space-y-3 cb-tab-stagger" data-testid="inspector-keying-panel">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Chroma Key &amp; AI Cutout</h3>
              {selectedClip.keying.mode === 'chroma' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      keying: { ...createDefaultKeying(), mode: 'chroma' },
                    }))
                  }
                  className="text-[11px] text-zinc-500 hover:text-amber-500"
                >
                  Reset Key
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['none', 'Off'],
                  ['chroma', 'Chroma Key'],
                  ['ai_person', 'AI Matte'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      keying: { ...c.keying, mode },
                    }))
                  }
                  className={`py-1.5 rounded border text-[11px] font-medium ${
                    selectedClip.keying.mode === mode
                      ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {selectedClip.keying.mode === 'chroma' && (
              <div
                className="space-y-2.5 p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                data-testid="chroma-key-controls"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500">Key Color</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tabular text-[10px] text-zinc-400 uppercase">
                        {selectedClip.keying.chromaColor}
                      </span>
                      <input
                        type="color"
                        aria-label="Chroma key color"
                        value={selectedClip.keying.chromaColor}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            keying: { ...c.keying, chromaColor: e.target.value },
                          }))
                        }
                        className="h-6 w-10 rounded border border-zinc-700 cursor-pointer bg-transparent"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CHROMA_KEY_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            keying: { ...c.keying, chromaColor: preset.color },
                          }))
                        }
                        className={`px-1.5 py-1 rounded border text-[10px] font-medium flex items-center justify-center gap-1 ${
                          selectedClip.keying.chromaColor.toLowerCase() === preset.color
                            ? 'border-amber-500 text-amber-500 bg-amber-500/10'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                          style={{ backgroundColor: preset.color }}
                        />
                        <span className="truncate">{preset.label.split(' ')[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Threshold</span>
                    <span className="font-mono-tabular">{selectedClip.keying.tolerance}</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Chroma key threshold"
                    min={5}
                    max={140}
                    value={selectedClip.keying.tolerance}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        keying: { ...c.keying, tolerance: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Spill Suppression</span>
                    <span className="font-mono-tabular">
                      {Math.round(selectedClip.keying.spillSuppression * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Chroma key spill suppression"
                    min={0}
                    max={1}
                    step={0.05}
                    value={selectedClip.keying.spillSuppression}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        keying: { ...c.keying, spillSuppression: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Edge Feather</span>
                    <span className="font-mono-tabular">
                      {selectedClip.keying.edgeFeather} px
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Chroma key edge feather"
                    min={0}
                    max={10}
                    step={0.5}
                    value={selectedClip.keying.edgeFeather}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        keying: { ...c.keying, edgeFeather: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </label>
              </div>
            )}

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold">Mask &amp; Blend Mode</h4>
                <button
                  type="button"
                  onClick={() => {
                    switchToTab('mask');
                    onToggleMaskEditing(true);
                  }}
                  className="text-[10px] text-amber-500 hover:underline font-medium"
                >
                  Open Mask Tool
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Mask shape"
                  value={resolveClipMask(selectedClip.transform).shape}
                  onChange={(e) => {
                    const shape = e.target.value as MaskShape;
                    onUpdateClip(selectedClip.id, (c) => {
                      const cur = resolveClipMask(c.transform);
                      return {
                        ...c,
                        transform: {
                          ...c.transform,
                          maskShape: shape,
                          mask: {
                            ...cur,
                            shape,
                            points:
                              shape === 'none' ? [] : createDefaultMaskPoints(shape),
                          },
                        },
                      };
                    });
                  }}
                  className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
                >
                  <option value="none">No Mask</option>
                  <option value="rectangle">Rectangle</option>
                  <option value="circle">Circle</option>
                  <option value="ellipse">Ellipse</option>
                </select>
                <select
                  aria-label="Blend mode"
                  value={selectedClip.transform.blendMode}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, blendMode: e.target.value as BlendMode },
                    }))
                  }
                  className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
                >
                  <option value="normal">Normal</option>
                  <option value="multiply">Multiply</option>
                  <option value="screen">Screen</option>
                  <option value="overlay">Overlay</option>
                  <option value="darken">Darken</option>
                  <option value="lighten">Lighten</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold">Applied Effects ({selectedClip.effects.length})</h4>
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              </div>
              {selectedClip.effects.length === 0 ? (
                <p className="text-[11px] text-zinc-500">
                  Add filters from the FX tab on the left dock.
                </p>
              ) : (
                selectedClip.effects.map((fx) => (
                  <div
                    key={fx.id}
                    className="p-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 font-medium">
                        <input
                          type="checkbox"
                          checked={fx.enabled}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, (c) => ({
                              ...c,
                              effects: c.effects.map((x) =>
                                x.id === fx.id ? { ...x, enabled: e.target.checked } : x
                              ),
                            }))
                          }
                          className="accent-amber-500"
                        />
                        <span>{fx.label}</span>
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove ${fx.label}`}
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            effects: c.effects.filter((x) => x.id !== fx.id),
                          }))
                        }
                        className="text-zinc-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={fx.intensity}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          effects: c.effects.map((x) =>
                            x.id === fx.id ? { ...x, intensity: Number(e.target.value) } : x
                          ),
                        }))
                      }
                      className="w-full accent-amber-500"
                    />
                    {fx.kind === 'motion-blur' && (
                      <div className="flex justify-between text-[10px] text-zinc-500 font-mono-tabular">
                        <span>Shutter {Math.round(fx.intensity * 360)}°</span>
                        <span className="text-amber-500">
                          {liveMotionVector.magnitudePx >= 1
                            ? `${liveMotionVector.magnitudePx.toFixed(1)} px/f · ${liveMotionVector.angleDeg}°`
                            : liveMotionVector.hasKeyframeMotion
                            ? '0.0 px/f'
                            : 'Add Transform keyframes'}
                        </span>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="space-y-3 cb-tab-stagger">
            <h3 className="font-semibold">Audio &amp; Loudness</h3>
            {smartCutOptions &&
              smartCutPlan &&
              onChangeSmartCutScope &&
              onChangeSmartCutOptions &&
              onToggleSmartCutRegion &&
              onResetSmartCutDisabled &&
              onToggleSmartCutTimelinePreview &&
              onApplySmartCut && (
                <SmartAutoCutPanel
                  project={project}
                  selectedClip={selectedClip}
                  scope={smartCutScope}
                  onChangeScope={onChangeSmartCutScope}
                  options={smartCutOptions}
                  onChangeOptions={onChangeSmartCutOptions}
                  plan={smartCutPlan}
                  disabledRegionIds={smartCutDisabledIds ?? new Set()}
                  onToggleRegion={onToggleSmartCutRegion}
                  onResetDisabledRegions={onResetSmartCutDisabled}
                  showTimelinePreview={showSmartCutTimelinePreview}
                  onToggleTimelinePreview={onToggleSmartCutTimelinePreview}
                  onJumpToTime={onJumpToTime}
                  onApplyAutoCut={onApplySmartCut}
                />
              )}
            <label className="block space-y-1">
              <div className="flex justify-between">
                <span className="text-zinc-500">Clip Gain</span>
                <span className="font-mono-tabular">
                  {selectedClip.audio.volumeDb > 0 ? '+' : ''}
                  {selectedClip.audio.volumeDb} dB
                </span>
              </div>
              <input
                type="range"
                min={-36}
                max={12}
                step={1}
                value={selectedClip.audio.volumeDb}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    audio: { ...c.audio, volumeDb: Number(e.target.value) },
                  }))
                }
                className="w-full accent-amber-500"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-zinc-500">Fade In (ms)</span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step={100}
                  value={selectedClip.audio.fadeInMs}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      audio: { ...c.audio, fadeInMs: Number(e.target.value) },
                    }))
                  }
                  className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono-tabular"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-500">Fade Out (ms)</span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step={100}
                  value={selectedClip.audio.fadeOutMs}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      audio: { ...c.audio, fadeOutMs: Number(e.target.value) },
                    }))
                  }
                  className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono-tabular"
                />
              </label>
            </div>

            <AudioIsolationPanel
              selectedClip={selectedClip}
              sampleRate={project.settings.sampleRate}
              onUpdateClip={onUpdateClip}
            />

            <label className="flex items-center justify-between pt-1">
              <div>
                <div className="text-zinc-700 dark:text-zinc-200">Enhance Speech</div>
                <div className="text-[10px] text-zinc-500 font-mono-tabular">
                  90 Hz HP + 3.2 kHz Clarity
                </div>
              </div>
              <input
                type="checkbox"
                checked={selectedClip.audio.enhanceSpeech}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    audio: { ...c.audio, enhanceSpeech: e.target.checked },
                  }))
                }
                className="accent-amber-500"
              />
            </label>

            <label className="flex items-center justify-between">
              <div>
                <div className="text-zinc-700 dark:text-zinc-200">Auto-Duck Under Voice</div>
                <div className="text-[10px] text-zinc-500">
                  Ducks music during overlapping speech
                </div>
              </div>
              <input
                type="checkbox"
                checked={project.settings.autoDucking}
                onChange={(e) =>
                  onUpdateProjectSettings((p) => ({
                    ...p,
                    settings: { ...p.settings, autoDucking: e.target.checked },
                  }))
                }
                className="accent-amber-500"
              />
            </label>

            {(() => {
              const clipTrack = project.tracks.find((t) => t.id === selectedClip.trackId);
              if (!clipTrack || (clipTrack.kind !== 'audio' && clipTrack.kind !== 'video')) {
                return null;
              }
              const low = clampEqDb(clipTrack.eqLowDb);
              const mid = clampEqDb(clipTrack.eqMidDb);
              const high = clampEqDb(clipTrack.eqHighDb);
              const eqActive = hasActiveTrackEq(low, mid, high);

              const width = 220;
              const height = 56;
              const minLog = Math.log10(30);
              const maxLog = Math.log10(18000);
              const samples = 44;
              const points: string[] = [];
              for (let i = 0; i <= samples; i++) {
                const frac = i / samples;
                const freq = Math.pow(10, minLog + frac * (maxLog - minLog));
                const db = computeEqResponseDb(freq, low, mid, high, project.settings.sampleRate);
                const x = (frac * width).toFixed(1);
                const y = (height / 2 - (Math.max(-14, Math.min(14, db)) / 14) * (height / 2 - 4)).toFixed(1);
                points.push(`${x},${y}`);
              }
              const polyline = points.join(' ');
              const fillPath = `M0,${height / 2} L${points.join(' L')} L${width},${height / 2} Z`;

              return (
                <div
                  className="p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/70 space-y-2"
                  data-testid="inspector-track-eq"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold truncate">
                      Track EQ · {clipTrack.name}
                    </span>
                    <button
                      type="button"
                      disabled={!eqActive}
                      onClick={() =>
                        onUpdateProjectSettings((p) => ({
                          ...p,
                          tracks: p.tracks.map((t) =>
                            t.id === clipTrack.id
                              ? { ...t, eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 }
                              : t
                          ),
                        }))
                      }
                      className="text-[10px] font-medium text-zinc-500 hover:text-amber-500 disabled:opacity-40"
                    >
                      Flat
                    </button>
                  </div>

                  {/* Mini SVG Frequency Response Curve */}
                  <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="w-full h-14 rounded bg-zinc-100 dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-zinc-800"
                    aria-label="Track 3-band EQ response curve"
                  >
                    <line
                      x1={0}
                      y1={height / 2}
                      x2={width}
                      y2={height / 2}
                      stroke="currentColor"
                      strokeOpacity={0.2}
                      strokeDasharray="3 3"
                    />
                    {[120, 1000, 6000].map((hz) => {
                      const gx = ((Math.log10(hz) - minLog) / (maxLog - minLog)) * width;
                      return (
                        <line
                          key={hz}
                          x1={gx}
                          y1={0}
                          x2={gx}
                          y2={height}
                          stroke="currentColor"
                          strokeOpacity={0.1}
                        />
                      );
                    })}
                    <path d={fillPath} fill={eqActive ? 'rgba(245,158,11,0.16)' : 'rgba(113,113,122,0.12)'} />
                    <polyline
                      points={polyline}
                      fill="none"
                      stroke={eqActive ? '#f59e0b' : '#71717a'}
                      strokeWidth={1.75}
                      strokeLinejoin="round"
                    />
                  </svg>

                  {/* Preset Buttons */}
                  <div className="grid grid-cols-4 gap-1">
                    {TRACK_EQ_PRESETS.map((preset) => {
                      const isMatch =
                        Math.abs(low - preset.eqLowDb) < 0.05 &&
                        Math.abs(mid - preset.eqMidDb) < 0.05 &&
                        Math.abs(high - preset.eqHighDb) < 0.05;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            onUpdateProjectSettings((p) => ({
                              ...p,
                              tracks: p.tracks.map((t) =>
                                t.id === clipTrack.id
                                  ? {
                                      ...t,
                                      eqLowDb: preset.eqLowDb,
                                      eqMidDb: preset.eqMidDb,
                                      eqHighDb: preset.eqHighDb,
                                    }
                                  : t
                              ),
                            }))
                          }
                          className={`py-0.5 rounded border text-[10px] font-medium transition-colors ${
                            isMatch
                              ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Band Sliders */}
                  <div className="space-y-1.5 text-[10px]">
                    {(
                      [
                        { key: 'eqLowDb', label: 'Low', freq: '120 Hz', value: low },
                        { key: 'eqMidDb', label: 'Mid', freq: '1 kHz', value: mid },
                        { key: 'eqHighDb', label: 'High', freq: '6 kHz', value: high },
                      ] as const
                    ).map((band) => (
                      <div key={band.key} className="flex items-center gap-2">
                        <span className="w-16 shrink-0 text-zinc-500">
                          {band.label}{' '}
                          <span className="text-[9px] text-zinc-400 font-mono-tabular">
                            {band.freq}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={0.5}
                          value={band.value}
                          onDoubleClick={() =>
                            onUpdateProjectSettings((p) => ({
                              ...p,
                              tracks: p.tracks.map((t) =>
                                t.id === clipTrack.id ? { ...t, [band.key]: 0 } : t
                              ),
                            }))
                          }
                          onChange={(e) =>
                            onUpdateProjectSettings((p) => ({
                              ...p,
                              tracks: p.tracks.map((t) =>
                                t.id === clipTrack.id
                                  ? { ...t, [band.key]: Number(e.target.value) }
                                  : t
                              ),
                            }))
                          }
                          aria-label={`${clipTrack.name} ${band.label} EQ`}
                          className="flex-1 min-w-0 accent-amber-500 h-1"
                        />
                        <span className="w-11 text-right font-mono-tabular text-zinc-700 dark:text-zinc-300 shrink-0">
                          {band.value > 0 ? '+' : ''}
                          {Number.isInteger(band.value) ? band.value : band.value.toFixed(1)} dB
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <AudioMixerPanel
              project={project}
              playheadMs={playheadMs}
              isPlaying={isPlaying}
              audioEngine={audioEngine}
              variant="compact"
              masterVolumeDb={project.settings.masterVolumeDb ?? 0}
              masterMuted={project.settings.masterMuted ?? false}
              onChangeMasterVolume={(db) =>
                onUpdateProjectSettings((p) => ({
                  ...p,
                  settings: { ...p.settings, masterVolumeDb: db },
                }))
              }
              onToggleMasterMute={() =>
                onUpdateProjectSettings((p) => ({
                  ...p,
                  settings: {
                    ...p.settings,
                    masterMuted: !(p.settings.masterMuted ?? false),
                  },
                }))
              }
              onUpdateTrack={(trackId, updater) =>
                onUpdateProjectSettings((p) => ({
                  ...p,
                  tracks: p.tracks.map((t) => (t.id === trackId ? updater(t) : t)),
                }))
              }
              onResetAllTracks={() =>
                onUpdateProjectSettings((p) => ({
                  ...p,
                  settings: { ...p.settings, masterVolumeDb: 0, masterMuted: false },
                  tracks: p.tracks.map((t) =>
                    t.kind === 'audio' || t.kind === 'video'
                      ? {
                          ...t,
                          volumeDb: 0,
                          pan: 0,
                          eqLowDb: 0,
                          eqMidDb: 0,
                          eqHighDb: 0,
                          muted: false,
                          solo: false,
                        }
                      : t
                  ),
                }))
              }
              onOpenConsole={onOpenAudioMixer}
            />
          </div>
        )}
        </div>
      </div>

      <PasteAttributesDialog
        isOpen={showPasteAttrDialog}
        copied={copiedAttributes}
        targetClips={
          selectedClipIds.length >= 2
            ? project.clips.filter((c) => selectedClipIds.includes(c.id))
            : [selectedClip]
        }
        onApply={(selection) => {
          const targets =
            selectedClipIds.length >= 2 ? selectedClipIds : [selectedClip.id];
          onPasteAttributes(selectedClip.id, selection, targets);
          setShowPasteAttrDialog(false);
        }}
        onClose={() => setShowPasteAttrDialog(false)}
      />
    </aside>
  );
};
