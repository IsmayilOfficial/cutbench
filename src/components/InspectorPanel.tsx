import React from 'react';
import {
  ClipboardCopy,
  ClipboardPaste,
  Diamond,
  Palette,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import { CHROMA_KEY_PRESETS } from '../core/chromaKey';
import { BUILTIN_LUTS, createDefaultKeying } from '../core/defaults';
import { makeId, parseCubeLut } from '../core/timeline';
import type {
  BlendMode,
  CutbenchProject,
  EasingType,
  KeyframeProperty,
  MaskShape,
  TimelineClip,
  WorkspaceMode,
} from '../core/types';

export type InspectorTab = 'basic' | 'keyframes' | 'color' | 'keying' | 'audio';

interface InspectorPanelProps {
  project: CutbenchProject;
  selectedClip: TimelineClip | null;
  playheadMs: number;
  workspaceMode: WorkspaceMode;
  hasCopiedAttributes: boolean;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onUpdateProjectSettings: (updater: (p: CutbenchProject) => CutbenchProject) => void;
  onCopyAttributes: (clip: TimelineClip) => void;
  onPasteAttributes: (clipId: string) => void;
}

const SPEED_CURVE_PRESETS = [
  { label: 'Flat 1x', pts: [] },
  {
    label: 'Hero Ramp',
    pts: [
      { tNorm: 0, rate: 2.5 },
      { tNorm: 0.35, rate: 0.45 },
      { tNorm: 0.7, rate: 0.45 },
      { tNorm: 1, rate: 2.5 },
    ],
  },
  {
    label: 'Bullet Time',
    pts: [
      { tNorm: 0, rate: 1.5 },
      { tNorm: 0.4, rate: 0.25 },
      { tNorm: 0.65, rate: 0.25 },
      { tNorm: 1, rate: 1.5 },
    ],
  },
  {
    label: 'Jump Cut Surge',
    pts: [
      { tNorm: 0, rate: 0.8 },
      { tNorm: 0.5, rate: 3.2 },
      { tNorm: 1, rate: 1.0 },
    ],
  },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  selectedClip,
  playheadMs,
  workspaceMode,
  hasCopiedAttributes,
  onUpdateClip,
  onUpdateProjectSettings,
  onCopyAttributes,
  onPasteAttributes,
}) => {
  const [activeTab, setActiveTab] = React.useState<InspectorTab>('basic');
  const [kfProperty, setKfProperty] = React.useState<KeyframeProperty>('scale');
  const [kfEasing, setKfEasing] = React.useState<EasingType>('easeInOut');
  const [bezierCtrl, setBezierCtrl] = React.useState<[number, number, number, number]>([
    0.42, 0, 0.58, 1,
  ]);
  const cubeInputRef = React.useRef<HTMLInputElement>(null);

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode; advancedOnly?: boolean }> = [
    { id: 'basic', label: 'Basic', icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'keyframes', label: 'Graph', icon: <Diamond className="w-3.5 h-3.5" />, advancedOnly: true },
    { id: 'color', label: 'Color', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'keying', label: 'Key/FX', icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'audio', label: 'Audio', icon: <Volume2 className="w-3.5 h-3.5" /> },
  ];

  const visibleTabs = tabs.filter(
    (t) => workspaceMode === 'advanced' || !t.advancedOnly
  );

  React.useEffect(() => {
    if (workspaceMode === 'beginner' && activeTab === 'keyframes') {
      setActiveTab('basic');
    }
  }, [workspaceMode, activeTab]);

  if (!selectedClip) {
    return (
      <aside className="w-80 shrink-0 border-l border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-4 flex flex-col justify-between hc-surface hc-border">
        <div className="space-y-3">
          <h2 className="font-display text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            Inspector
          </h2>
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

  return (
    <aside
      aria-label="Clip properties inspector"
      className="w-80 shrink-0 border-l border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 flex flex-col min-h-0 hc-surface hc-border"
    >
      {/* Inspector Header + Copy/Paste */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between gap-2 shrink-0">
        <span className="text-xs font-semibold truncate">{selectedClip.label}</span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Copy clip attributes"
            aria-label="Copy clip attributes"
            onClick={() => onCopyAttributes(selectedClip)}
            className="p-1 rounded text-zinc-500 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <ClipboardCopy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasCopiedAttributes}
            title="Paste clip attributes"
            aria-label="Paste clip attributes"
            onClick={() => onPasteAttributes(selectedClip.id)}
            className="p-1 rounded text-zinc-500 hover:text-amber-500 disabled:opacity-35 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inspector Tabs */}
      <div className="flex border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shrink-0">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`flex-1 py-2 text-[11px] font-medium flex items-center justify-center gap-1 border-b-2 transition-colors whitespace-nowrap ${
              activeTab === t.id
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
        {activeTab === 'basic' && (
          <>
            {selectedClip.text && (
              <div className="space-y-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                <h3 className="font-semibold text-zinc-800 dark:text-zinc-200">
                  Text Content
                </h3>
                <textarea
                  rows={2}
                  aria-label="Text clip content"
                  value={selectedClip.text.content}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      label: e.target.value.slice(0, 24) || 'Text',
                      text: c.text ? { ...c.text, content: e.target.value } : undefined,
                    }))
                  }
                  className="w-full p-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs outline-none focus:border-amber-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-500">Size</span>
                    <input
                      type="number"
                      min={16}
                      max={160}
                      value={selectedClip.text.fontSize}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, fontSize: Number(e.target.value) } : undefined,
                        }))
                      }
                      className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono-tabular"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-500">Color</span>
                    <input
                      type="color"
                      value={selectedClip.text.fill}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          text: c.text ? { ...c.text, fill: e.target.value } : undefined,
                        }))
                      }
                      className="w-full h-7 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                    />
                  </label>
                </div>
              </div>
            )}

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
                <div className="flex justify-between">
                  <span className="text-zinc-500">Scale</span>
                  <span className="font-mono-tabular">
                    {Math.round(selectedClip.transform.scale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3}
                  step={0.02}
                  value={selectedClip.transform.scale}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, scale: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Pos X</span>
                    <span className="font-mono-tabular">
                      {Math.round(selectedClip.transform.x * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.8}
                    max={0.8}
                    step={0.02}
                    value={selectedClip.transform.x}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, x: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </label>
                <label className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Pos Y</span>
                    <span className="font-mono-tabular">
                      {Math.round(selectedClip.transform.y * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.8}
                    max={0.8}
                    step={0.02}
                    value={selectedClip.transform.y}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, y: Number(e.target.value) },
                      }))
                    }
                    className="w-full accent-amber-500"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Rotation</span>
                  <span className="font-mono-tabular">{selectedClip.transform.rotationDeg}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={selectedClip.transform.rotationDeg}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, rotationDeg: Number(e.target.value) },
                    }))
                  }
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
            </div>

            {/* Speed & Speed Curve Presets */}
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-800 dark:text-zinc-200">Speed</h3>
                <span className="font-mono-tabular text-amber-500">
                  {selectedClip.speed.rate.toFixed(2)}x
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
                    speed: { ...c.speed, rate: nextRate },
                  }));
                }}
                className="w-full accent-amber-500"
              />
              {workspaceMode === 'advanced' && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SPEED_CURVE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            speed: { ...c.speed, curvePoints: preset.pts },
                          }))
                        }
                        className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 text-[11px] text-left"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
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
                </>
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

        {activeTab === 'keyframes' && workspaceMode === 'advanced' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Bezier Keyframe Graph</h3>
              <button
                type="button"
                onClick={addKeyframeAtPlayhead}
                className="px-2 py-1 rounded bg-amber-500 text-zinc-950 font-semibold text-[11px] flex items-center gap-1"
              >
                <Diamond className="w-3 h-3" />
                <span>Add Keyframe</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Keyframe property"
                value={kfProperty}
                onChange={(e) => setKfProperty(e.target.value as KeyframeProperty)}
                className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
              >
                <option value="scale">Scale</option>
                <option value="x">Position X</option>
                <option value="y">Position Y</option>
                <option value="rotationDeg">Rotation</option>
                <option value="opacity">Opacity</option>
                <option value="blur">Blur FX</option>
              </select>

              <select
                aria-label="Keyframe easing preset"
                value={kfEasing}
                onChange={(e) => setKfEasing(e.target.value as EasingType)}
                className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-[11px]"
              >
                <option value="linear">Linear</option>
                <option value="easeIn">Ease In</option>
                <option value="easeOut">Ease Out</option>
                <option value="easeInOut">Ease In-Out</option>
                <option value="bezier">Custom Bezier</option>
                <option value="hold">Hold</option>
              </select>
            </div>

            {/* Interactive SVG Cubic Bezier Curve Preview */}
            <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-950 p-2">
              <svg viewBox="0 0 120 80" className="w-full h-24">
                <line x1="10" y1="70" x2="110" y2="10" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
                <path
                  d={`M 10 70 C ${10 + bezierCtrl[0] * 100} ${70 - bezierCtrl[1] * 60}, ${
                    10 + bezierCtrl[2] * 100
                  } ${70 - bezierCtrl[3] * 60}, 110 10`}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2.5"
                />
                <circle cx={10 + bezierCtrl[0] * 100} cy={70 - bezierCtrl[1] * 60} r="3.5" fill="#38bdf8" />
                <circle cx={10 + bezierCtrl[2] * 100} cy={70 - bezierCtrl[3] * 60} r="3.5" fill="#38bdf8" />
              </svg>
              {kfEasing === 'bezier' && (
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <label className="text-[10px] text-zinc-400">
                    Handle In X
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={bezierCtrl[0]}
                      onChange={(e) =>
                        setBezierCtrl([Number(e.target.value), bezierCtrl[1], bezierCtrl[2], bezierCtrl[3]])
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                  <label className="text-[10px] text-zinc-400">
                    Handle Out X
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={bezierCtrl[2]}
                      onChange={(e) =>
                        setBezierCtrl([bezierCtrl[0], bezierCtrl[1], Number(e.target.value), bezierCtrl[3]])
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-1">
              {currentKfs.length === 0 ? (
                <p className="text-[11px] text-zinc-500">
                  No keyframes on {kfProperty}. Scrub playhead and click Add Keyframe.
                </p>
              ) : (
                currentKfs.map((kf) => (
                  <div
                    key={kf.id}
                    className="px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex items-center justify-between"
                  >
                    <span className="font-mono-tabular text-[11px]">
                      {(kf.timeMs / 1000).toFixed(2)}s → {kf.value.toFixed(2)} ({kf.easing})
                    </span>
                    <button
                      type="button"
                      aria-label="Delete keyframe"
                      onClick={() =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          keyframes: {
                            ...c.keyframes,
                            [kfProperty]: (c.keyframes[kfProperty] ?? []).filter((x) => x.id !== kf.id),
                          },
                        }))
                      }
                      className="text-zinc-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'color' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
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
                      lutId: null,
                      lutIntensity: 0.85,
                      customLutName: null,
                      customLutTint: null,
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

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">3D LUT (.cube)</span>
                <input
                  ref={cubeInputRef}
                  type="file"
                  accept=".cube"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    const parsed = parseCubeLut(text);
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: {
                        ...c.color,
                        customLutName: parsed.title,
                        customLutTint: parsed.tint,
                      },
                    }));
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => cubeInputRef.current?.click()}
                  className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 hover:border-amber-500 text-[11px] flex items-center gap-1"
                >
                  <Upload className="w-3 h-3" />
                  <span>Load .cube</span>
                </button>
              </div>
              <select
                aria-label="Built-in LUT preset"
                value={selectedClip.color.lutId ?? ''}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    color: { ...c.color, lutId: e.target.value || null },
                  }))
                }
                className="w-full px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs"
              >
                <option value="">No Built-in LUT</option>
                {BUILTIN_LUTS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.category})
                  </option>
                ))}
              </select>
              {selectedClip.color.customLutName && (
                <p className="text-[11px] text-amber-500">
                  Active .cube: {selectedClip.color.customLutName}
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'keying' && (
          <div className="space-y-3" data-testid="inspector-keying-panel">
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
              <h4 className="font-semibold">Mask & Blend Mode</h4>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Mask shape"
                  value={selectedClip.transform.maskShape}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, maskShape: e.target.value as MaskShape },
                    }))
                  }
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
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="space-y-3">
            <h3 className="font-semibold">Audio & Loudness</h3>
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

            <label className="flex items-center justify-between pt-1">
              <span className="text-zinc-500">Enhance Speech (On-Device)</span>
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
              <span className="text-zinc-500">Auto-Duck Under Voice</span>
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

            {workspaceMode === 'advanced' && (
              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                <h4 className="font-semibold">Track Audio Mixer</h4>
                {project.tracks
                  .filter((t) => t.kind === 'audio' || t.kind === 'video')
                  .map((tr) => (
                    <div key={tr.id} className="space-y-0.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="truncate">{tr.name}</span>
                        <span className="font-mono-tabular">{tr.volumeDb} dB</span>
                      </div>
                      <input
                        type="range"
                        min={-36}
                        max={6}
                        value={tr.volumeDb}
                        onChange={(e) =>
                          onUpdateProjectSettings((p) => ({
                            ...p,
                            tracks: p.tracks.map((t) =>
                              t.id === tr.id ? { ...t, volumeDb: Number(e.target.value) } : t
                            ),
                          }))
                        }
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
