import React from 'react';
import {
  Captions,
  Film,
  Mic,
  Music,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import { formatTimecode, isSafeMediaUrl } from '../core/timeline';
import type { EffectChainPreset } from '../core/effectPresets';
import type {
  ClipEffect,
  CutbenchProject,
  MediaAsset,
  TransitionKind,
} from '../core/types';
import { EffectsGallery } from './EffectsGallery';
import { TransitionsPanel } from './TransitionsPanel';

export type LeftDockTab = 'media' | 'audio' | 'text' | 'effects' | 'transitions' | 'script';

interface LeftDockProps {
  activeTab: LeftDockTab;
  onChangeTab: (tab: LeftDockTab) => void;
  project: CutbenchProject;
  selectedClipId: string | null;
  onImportFiles: (files: FileList | File[]) => void;
  onPickLocalFs?: () => void;
  supportsFsAccess?: boolean;
  onToggleAssetProxy?: (assetId: string) => void;
  onRunWhisperWorker?: () => void;
  isTranscribingWhisper?: boolean;
  onAddAssetToTimeline: (asset: MediaAsset) => void;
  onApplyEffectChain: (preset: EffectChainPreset, mode: 'replace' | 'append') => void;
  onApplyEffect: (kind: ClipEffect['kind'], label: string, intensity: number) => void;
  onApplyTransition: (kind: TransitionKind, durationMs?: number) => void;
  onApplyTransitionBetweenClips: (
    fromClipId: string,
    toClipId: string,
    kind: TransitionKind,
    durationMs?: number
  ) => void;
  onJumpToCut: (toClipId: string, timeMs: number) => void;
  onApplyLut: (lutId: string | null) => void;
  onAddTextTemplate: (
    title: string,
    content: string,
    style: 'hook' | 'lower-third' | 'caption' | 'brand'
  ) => void;
  onAddSticker: (emoji: string) => void;
  onAutoGenerateCaptions: () => void;
  onExportSrt: () => void;
  onExportVtt: () => void;
  onImportSrt: (file: File) => void;
  onJumpToTime: (ms: number) => void;
  onDeleteTranscriptWord: (wordIds: string[]) => void;
  onDeleteAllFillers: () => void;
  onGenerateBeatMarkers: () => void;
  isRecordingVo: boolean;
  voLevel: number;
  onToggleVoiceover: () => void;
  onApplyBrandKit: () => void;
}

const STICKERS = ['🎬', '✨', '🔥', '➡️', '⭐', '🎯'];

export const LeftDock: React.FC<LeftDockProps> = ({
  activeTab,
  onChangeTab,
  project,
  selectedClipId,
  onImportFiles,
  onPickLocalFs,
  supportsFsAccess,
  onToggleAssetProxy,
  onRunWhisperWorker,
  isTranscribingWhisper,
  onAddAssetToTimeline,
  onApplyEffectChain,
  onApplyEffect,
  onApplyTransition,
  onApplyTransitionBetweenClips,
  onJumpToCut,
  onApplyLut,
  onAddTextTemplate,
  onAddSticker,
  onAutoGenerateCaptions,
  onExportSrt,
  onExportVtt,
  onImportSrt,
  onJumpToTime,
  onDeleteTranscriptWord,
  onDeleteAllFillers,
  onGenerateBeatMarkers,
  isRecordingVo,
  voLevel,
  onToggleVoiceover,
  onApplyBrandKit,
}) => {
  const [mediaQuery, setMediaQuery] = React.useState('');
  const [transcriptQuery, setTranscriptQuery] = React.useState('');
  const [effectApplyMode, setEffectApplyMode] = React.useState<'replace' | 'append'>('replace');
  const [isDraggingOver, setIsDraggingOver] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const srtRef = React.useRef<HTMLInputElement>(null);

  const selectedVisualAsset = React.useMemo(() => {
    const selected = project.clips.find((c) => c.id === selectedClipId);
    if (selected) {
      const m = project.mediaBin.find((a) => a.id === selected.mediaId);
      if (m && m.kind !== 'audio') return m;
    }
    return project.mediaBin.find((a) => a.kind !== 'audio');
  }, [project.clips, project.mediaBin, selectedClipId]);

  const filteredMedia = project.mediaBin.filter((m) =>
    m.name.toLowerCase().includes(mediaQuery.toLowerCase())
  );

  const filteredWords = project.transcript.words.filter((w) =>
    w.text.toLowerCase().includes(transcriptQuery.toLowerCase())
  );

  const tabs: Array<{ id: LeftDockTab; label: string; icon: React.ReactNode }> = [
    { id: 'media', label: 'Media', icon: <Film className="w-3.5 h-3.5" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'effects', label: 'Effects', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'transitions', label: 'Trans', icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'script', label: 'Script', icon: <Captions className="w-3.5 h-3.5" /> },
  ];

  return (
    <aside className="w-72 shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 flex flex-col min-h-0 hc-surface hc-border">
      {/* Vertical/Top Dock Tab Strip */}
      <nav
        aria-label="Asset browser tabs"
        className="grid grid-cols-6 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shrink-0"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeTab(tab.id)}
            className={`py-2.5 flex flex-col items-center justify-center gap-1 text-[11px] font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'border-amber-500 text-amber-600 dark:text-amber-400 bg-zinc-50 dark:bg-zinc-900/60'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {/* Dock Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {activeTab === 'media' && (
          <>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".mp4,.mov,.webm,.mp3,.wav,.png,.jpg,.jpeg,.gif,video/*,audio/*,image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onImportFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOver(false);
                if (e.dataTransfer.files.length > 0) {
                  onImportFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-lg border border-dashed p-3 text-center transition-colors ${
                isDraggingOver
                  ? 'border-amber-500 bg-amber-500/10'
                  : 'border-zinc-300 dark:border-zinc-700 bg-white/60 dark:bg-zinc-950/60'
              }`}
            >
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    supportsFsAccess && onPickLocalFs ? onPickLocalFs() : fileRef.current?.click()
                  }
                  className="flex-1 py-1.5 px-2.5 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Media</span>
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Drop MP4, MOV, WebM, MP3, WAV, PNG, JPG, GIF
              </p>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
              <input
                type="text"
                aria-label="Filter media bin"
                value={mediaQuery}
                onChange={(e) => setMediaQuery(e.target.value)}
                placeholder="Search media bin..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {filteredMedia.map((asset) => (
                <div
                  key={asset.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-cutbench-asset', asset.id);
                  }}
                  className="group rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden flex flex-col"
                >
                  <div className="aspect-video bg-zinc-900 relative overflow-hidden">
                    {asset.kind !== 'audio' &&
                    (asset.kind === 'image'
                      ? asset.thumbnailUrl || asset.sourceUrl
                      : asset.thumbnailUrl) &&
                    ((asset.thumbnailUrl?.startsWith('data:image/jpeg;base64,') ||
                      isSafeMediaUrl(
                        asset.kind === 'image'
                          ? asset.thumbnailUrl || asset.sourceUrl
                          : asset.thumbnailUrl!
                      ))) ? (
                      <img
                        src={
                          asset.kind === 'image'
                            ? asset.thumbnailUrl || asset.sourceUrl
                            : asset.thumbnailUrl!
                        }
                        alt={asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-amber-400">
                        {asset.kind === 'audio' ? (
                          <Music className="w-5 h-5" />
                        ) : (
                          <Film className="w-5 h-5" />
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label={`Add ${asset.name} to timeline`}
                      onClick={() => onAddAssetToTimeline(asset)}
                      className="absolute bottom-1.5 right-1.5 p-1 rounded bg-amber-500 text-zinc-950 opacity-95 hover:bg-amber-400 shadow"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="p-1.5">
                    <p
                      title={asset.name}
                      className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate"
                    >
                      {asset.name}
                    </p>
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[10px] text-zinc-500 font-mono-tabular whitespace-nowrap">
                        {(asset.durationMs / 1000).toFixed(1)}s ·{' '}
                        {Math.max(asset.width, asset.height) >= 2560
                          ? '4K'
                          : asset.kind}
                      </p>
                      {onToggleAssetProxy && (asset.kind === 'video' || asset.proxyUrl || asset.proxyStatus === 'generating' || asset.proxyStatus === 'queued') && (
                        <button
                          type="button"
                          data-testid={`proxy-toggle-${asset.id}`}
                          title={
                            asset.proxyStatus === 'generating' || asset.proxyStatus === 'queued'
                              ? 'Generating 540p background proxy...'
                              : asset.proxyGenerated && asset.proxyUrl
                              ? `Using ${asset.proxyWidth ?? ''}×${asset.proxyHeight ?? 540} proxy (click to use original)`
                              : 'Using original source (click to generate/enable 540p proxy)'
                          }
                          onClick={() => onToggleAssetProxy(asset.id)}
                          className={`text-[9px] px-1 rounded border shrink-0 font-mono-tabular ${
                            asset.proxyStatus === 'generating' || asset.proxyStatus === 'queued'
                              ? 'border-amber-500/70 text-amber-400 bg-amber-500/10'
                              : asset.proxyGenerated
                              ? 'border-amber-500/60 text-amber-500 bg-amber-500/10'
                              : 'border-zinc-700 text-zinc-500 hover:text-zinc-300'
                          }`}
                        >
                          {asset.proxyStatus === 'generating'
                            ? `${asset.proxyProgress ?? 0}%`
                            : asset.proxyStatus === 'queued'
                            ? 'Wait'
                            : asset.proxyGenerated && asset.proxyUrl
                            ? `${asset.proxyHeight ?? 540}p`
                            : asset.proxyGenerated
                            ? 'Proxy'
                            : 'Orig'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Brand Kit
                </span>
                <span className="text-[11px] text-zinc-500">{project.brandKit.name}</span>
              </div>
              <button
                type="button"
                onClick={onApplyBrandKit}
                className="w-full py-1.5 px-3 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:border-amber-500 transition-colors"
              >
                Apply Brand Kit to Titles
              </button>
            </div>
          </>
        )}

        {activeTab === 'effects' && (
          <EffectsGallery
            selectedClipId={selectedClipId}
            previewAsset={selectedVisualAsset}
            applyMode={effectApplyMode}
            onChangeApplyMode={setEffectApplyMode}
            onApplyEffectChain={onApplyEffectChain}
            onApplyEffect={onApplyEffect}
            onApplyLut={onApplyLut}
          />
        )}

        {activeTab === 'transitions' && (
          <TransitionsPanel
            project={project}
            selectedClipId={selectedClipId}
            onApplyTransition={onApplyTransition}
            onApplyTransitionBetweenClips={onApplyTransitionBetweenClips}
            onJumpToCut={onJumpToCut}
          />
        )}

        {activeTab === 'text' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-2">
                Title Templates
              </h3>
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onAddTextTemplate('Bold Hook', 'WATCH THIS NEXT', 'hook')
                  }
                  className="w-full text-left p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500 text-xs"
                >
                  <div className="font-semibold">Bold Hook Headline</div>
                  <div className="text-[11px] text-zinc-500">Pop animation · Thick stroke</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAddTextTemplate('Lower Third', 'Maya Lin · Cinematographer', 'lower-third')
                  }
                  className="w-full text-left p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500 text-xs"
                >
                  <div className="font-semibold">Editorial Lower Third</div>
                  <div className="text-[11px] text-zinc-500">Slide-up · Translucent plate</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAddTextTemplate('Minimal Caption', 'Clean creator subtitle', 'caption')
                  }
                  className="w-full text-left p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500 text-xs"
                >
                  <div className="font-semibold">Creator Caption Style</div>
                  <div className="text-[11px] text-zinc-500">High contrast · Bottom third</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAddTextTemplate('Brand Title', project.brandKit.name.toUpperCase(), 'brand')
                  }
                  className="w-full text-left p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500 text-xs"
                >
                  <div className="font-semibold">Brand Kit Title</div>
                  <div className="text-[11px] text-zinc-500">Uses saved brand font & accent</div>
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-2">
                Stickers & Pointers
              </h3>
              <div className="grid grid-cols-6 gap-1.5">
                {STICKERS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`Add sticker ${emoji}`}
                    onClick={() => onAddSticker(emoji)}
                    className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500 text-base flex items-center justify-center"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="space-y-4">
            <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Voiceover Recorder</span>
                <span className="text-[11px] text-zinc-500 font-mono-tabular">
                  {isRecordingVo ? 'REC LIVE' : '48 kHz'}
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-75"
                  style={{ width: `${Math.min(100, Math.round(voLevel * 100))}%` }}
                />
              </div>
              <button
                type="button"
                onClick={onToggleVoiceover}
                className={`w-full py-1.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  isRecordingVo
                    ? 'bg-red-600 text-white hover:bg-red-500'
                    : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:opacity-90'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{isRecordingVo ? 'Stop & Add to Timeline' : 'Record Voiceover'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Beat Detection & Royalty-Free Beds
              </h3>
              <button
                type="button"
                onClick={onGenerateBeatMarkers}
                className="w-full py-2 px-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500 text-xs font-medium text-left"
              >
                Detect Beats & Place Beat-Sync Markers
              </button>
              {project.mediaBin
                .filter((m) => m.kind === 'audio')
                .map((audio) => (
                  <button
                    key={audio.id}
                    type="button"
                    onClick={() => onAddAssetToTimeline(audio)}
                    className="w-full py-2 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-amber-500 text-xs flex items-center justify-between"
                  >
                    <span className="truncate">{audio.name}</span>
                    <Plus className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  </button>
                ))}
            </div>
          </div>
        )}

        {activeTab === 'script' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={isTranscribingWhisper}
                onClick={onRunWhisperWorker}
                className="py-1.5 px-2 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
              >
                {isTranscribingWhisper ? 'Transcribing...' : 'Whisper Worker'}
              </button>
              <button
                type="button"
                onClick={onAutoGenerateCaptions}
                className="py-1.5 px-2 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-semibold whitespace-nowrap"
              >
                Auto-Captions
              </button>
            </div>
            <button
              type="button"
              onClick={onDeleteAllFillers}
              className="w-full py-1.5 px-2.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:border-red-500 hover:text-red-400 whitespace-nowrap"
            >
              Cut All Filler Words
            </button>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
              <input
                type="text"
                aria-label="Search transcript"
                value={transcriptQuery}
                onChange={(e) => setTranscriptQuery(e.target.value)}
                placeholder="Jump to spoken word..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 outline-none focus:border-amber-500"
              />
            </div>

            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Click a word to jump playhead. Click the trash icon to ripple-cut that moment from the timeline.
            </p>

            <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
              {filteredWords.map((w) => (
                <div
                  key={w.id}
                  className={`px-2 py-1.5 rounded border text-xs flex items-center justify-between gap-2 ${
                    w.deleted
                      ? 'opacity-40 line-through border-zinc-200 dark:border-zinc-800'
                      : w.isFiller
                      ? 'border-amber-500/40 bg-amber-500/5'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onJumpToTime(w.startMs)}
                    className="text-left flex-1 min-w-0 flex items-center gap-2"
                  >
                    <span className="font-mono-tabular text-[10px] text-zinc-500 shrink-0">
                      {formatTimecode(w.startMs, project.settings.fps).slice(3)}
                    </span>
                    <span className="truncate font-medium">{w.text}</span>
                    {w.isFiller && (
                      <span className="text-[10px] text-amber-500 shrink-0">filler</span>
                    )}
                  </button>
                  {!w.deleted && (
                    <button
                      type="button"
                      aria-label={`Cut word ${w.text}`}
                      onClick={() => onDeleteTranscriptWord([w.id])}
                      className="p-1 rounded text-zinc-400 hover:text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-3 gap-1.5">
              <input
                ref={srtRef}
                type="file"
                accept=".srt,.vtt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportSrt(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => srtRef.current?.click()}
                className="py-1.5 px-2 rounded border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium hover:border-amber-500"
              >
                Import SRT
              </button>
              <button
                type="button"
                onClick={onExportSrt}
                className="py-1.5 px-2 rounded border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium hover:border-amber-500"
              >
                Export SRT
              </button>
              <button
                type="button"
                onClick={onExportVtt}
                className="py-1.5 px-2 rounded border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium hover:border-amber-500"
              >
                Export VTT
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
