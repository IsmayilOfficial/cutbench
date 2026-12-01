import React from 'react';
import { GripVertical, Layers, Palette, Plus, Search, Sparkles } from 'lucide-react';
import { BUILTIN_LUTS, EFFECT_PRESETS } from '../core/defaults';
import {
  EFFECT_CHAIN_PRESETS,
  type EffectChainPreset,
  type EffectPresetCategory,
} from '../core/effectPresets';
import { isSafeMediaUrl } from '../core/timeline';
import type { ClipEffect, MediaAsset } from '../core/types';

interface EffectsGalleryProps {
  selectedClipId: string | null;
  previewAsset?: MediaAsset;
  applyMode: 'replace' | 'append';
  onChangeApplyMode: (mode: 'replace' | 'append') => void;
  onApplyEffectChain: (preset: EffectChainPreset, mode: 'replace' | 'append') => void;
  onApplyEffect: (kind: ClipEffect['kind'], label: string, intensity: number) => void;
  onApplyLut: (lutId: string | null) => void;
}

const CATEGORIES: Array<{ id: EffectPresetCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'color-grade', label: 'Grades' },
  { id: 'cinematic', label: 'Cinema' },
  { id: 'stylized', label: 'Look' },
  { id: 'vfx', label: 'VFX' },
];

export const EffectsGallery: React.FC<EffectsGalleryProps> = ({
  selectedClipId,
  previewAsset,
  applyMode,
  onChangeApplyMode,
  onApplyEffectChain,
  onApplyEffect,
  onApplyLut,
}) => {
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState<EffectPresetCategory>('all');

  const safePreviewSrc =
    previewAsset &&
    (previewAsset.thumbnailUrl || previewAsset.sourceUrl) &&
    (previewAsset.thumbnailUrl?.startsWith('data:image/jpeg;base64,') ||
      isSafeMediaUrl(previewAsset.thumbnailUrl || previewAsset.sourceUrl))
      ? previewAsset.thumbnailUrl || previewAsset.sourceUrl
      : null;

  const normalizedQuery = query.trim().toLowerCase();

  const filteredChains = EFFECT_CHAIN_PRESETS.filter((preset) => {
    const matchesCat = category === 'all' || preset.category === category;
    const matchesSearch =
      !normalizedQuery ||
      preset.name.toLowerCase().includes(normalizedQuery) ||
      preset.description.toLowerCase().includes(normalizedQuery) ||
      preset.effects.some((fx) => fx.label.toLowerCase().includes(normalizedQuery));
    return matchesCat && matchesSearch;
  });

  const filteredSingles = EFFECT_PRESETS.filter(
    (fx) => !normalizedQuery || fx.label.toLowerCase().includes(normalizedQuery)
  );

  const filteredLuts = BUILTIN_LUTS.filter(
    (lut) =>
      !normalizedQuery ||
      lut.name.toLowerCase().includes(normalizedQuery) ||
      lut.category.toLowerCase().includes(normalizedQuery)
  );

  return (
    <div className="space-y-3" data-testid="effects-gallery">
      {/* Search + Mode Header */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
          <input
            type="text"
            aria-label="Search effects gallery"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search grades & FX chains..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 outline-none focus:border-amber-500"
          />
        </div>

        {/* Category Filter Bar */}
        <div
          role="tablist"
          aria-label="Effect preset categories"
          className="grid grid-cols-5 gap-1 p-0.5 rounded-md bg-zinc-200/70 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              onClick={() => setCategory(cat.id)}
              className={`py-1 text-[10px] font-medium rounded transition-colors ${
                category === cat.id
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400 px-0.5">
          <span className="flex items-center gap-1">
            <Layers className="w-3 h-3 text-amber-500" />
            <span>Drag onto timeline clip or click</span>
          </span>
          <div className="flex items-center rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-0.5">
            {(['replace', 'append'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeApplyMode(m)}
                title={
                  m === 'replace'
                    ? 'Replace existing clip effects & color grade'
                    : 'Stack preset onto existing clip effects'
                }
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${
                  applyMode === m
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                    : 'text-zinc-500'
                }`}
              >
                {m === 'replace' ? 'Replace' : 'Stack'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Curated Effect Chains & Color Grading Presets */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Effect Chains &amp; Grades</span>
          </h3>
          <span className="text-[10px] text-zinc-500 font-mono-tabular">
            {filteredChains.length} presets
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2">
          {filteredChains.map((preset) => (
            <div
              key={preset.id}
              draggable
              data-testid={`effect-chain-card-${preset.id}`}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData('application/x-cutbench-effect-chain', preset.id);
                e.dataTransfer.setData('application/x-cutbench-apply-mode', applyMode);
              }}
              className="group rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500/70 transition-colors overflow-hidden cursor-grab active:cursor-grabbing"
            >
              {/* Live Swatch Preview Header */}
              <div
                className="h-14 relative overflow-hidden bg-zinc-900"
                style={{ backgroundImage: preset.previewGradient }}
              >
                {safePreviewSrc && (
                  <img
                    src={safePreviewSrc}
                    alt=""
                    referrerPolicy="no-referrer"
                    style={{ filter: preset.previewCssFilter }}
                    className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <div className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-mono-tabular text-zinc-200 border border-white/10">
                  <GripVertical className="w-2.5 h-2.5 text-amber-400" />
                  <span>{preset.badge}</span>
                </div>
                <button
                  type="button"
                  disabled={!selectedClipId}
                  aria-label={`Apply ${preset.name}`}
                  onClick={() => onApplyEffectChain(preset, applyMode)}
                  className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-zinc-950 text-[10px] font-semibold flex items-center gap-1 shadow"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>Apply</span>
                </button>
                <p className="absolute bottom-1.5 left-2 right-16 text-[11px] font-semibold text-white truncate">
                  {preset.name}
                </p>
              </div>

              {/* Description + Node Chain Chips */}
              <div className="p-2 space-y-1.5">
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                  {preset.description}
                </p>
                <div className="flex flex-wrap gap-1">
                  {preset.colorPatch?.lutId && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20 text-[9px] font-medium">
                      LUT Grade
                    </span>
                  )}
                  {preset.effects.map((fx, idx) => (
                    <span
                      key={`${preset.id}-${fx.kind}-${idx}`}
                      className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 text-[9px]"
                    >
                      {fx.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Individual Draggable Video Filters */}
      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
        <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
          Single Video Filters (Draggable)
        </h3>
        <div className="grid grid-cols-1 gap-1">
          {filteredSingles.map((fx) => (
            <button
              key={fx.kind}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData(
                  'application/x-cutbench-single-effect',
                  JSON.stringify(fx)
                );
              }}
              onClick={() => selectedClipId && onApplyEffect(fx.kind, fx.label, fx.defaultIntensity)}
              className="w-full text-left px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500/60 text-xs flex items-center justify-between cursor-grab active:cursor-grabbing"
            >
              <span className="flex items-center gap-1.5">
                <GripVertical className="w-3 h-3 text-zinc-500" />
                <span>{fx.label}</span>
              </span>
              <Plus className={`w-3.5 h-3.5 ${selectedClipId ? 'text-amber-500' : 'text-zinc-600'}`} />
            </button>
          ))}
        </div>
      </div>

      {/* Built-in Color LUTs (Draggable) */}
      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
        <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
          <Palette className="w-3.5 h-3.5 text-sky-400" />
          <span>Built-in Color LUTs (Draggable)</span>
        </h3>
        <div className="grid grid-cols-1 gap-1">
          <button
            type="button"
            disabled={!selectedClipId}
            onClick={() => onApplyLut(null)}
            className="w-full text-left px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs disabled:opacity-45"
          >
            None (Neutral Rec.709)
          </button>
          {filteredLuts.map((lut) => (
            <button
              key={lut.id}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData('application/x-cutbench-lut', lut.id);
              }}
              onClick={() => selectedClipId && onApplyLut(lut.id)}
              className="w-full text-left px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500/60 text-xs flex items-center justify-between cursor-grab active:cursor-grabbing"
            >
              <span className="flex items-center gap-1.5">
                <GripVertical className="w-3 h-3 text-zinc-500" />
                <span>{lut.name}</span>
              </span>
              <span className="text-[10px] text-zinc-500">{lut.category}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
