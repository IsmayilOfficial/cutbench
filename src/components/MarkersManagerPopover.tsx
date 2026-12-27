import React from 'react';
import {
  Activity,
  Bookmark,
  Check,
  Copy,
  Download,
  Flag,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildYouTubeChaptersText,
  DEFAULT_MARKER_COLOR_BY_KIND,
  exportMarkersAsCsv,
  exportMarkersAsJson,
  filterMarkers,
  formatYouTubeTimestamp,
  MARKER_COLOR_PALETTE,
  sortMarkers,
} from '../core/markers';
import { formatTimecode } from '../core/timeline';
import type { Marker } from '../core/types';

interface MarkersManagerPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  markers: Marker[];
  fps: number;
  projectName: string;
  playheadMs: number;
  focusedMarkerId?: string | null;
  onSeek: (ms: number) => void;
  onAddMarker: (kind?: Marker['kind']) => void;
  onUpdateMarker: (
    markerId: string,
    patch: Partial<Pick<Marker, 'label' | 'kind' | 'color' | 'timeMs'>>
  ) => void;
  onDeleteMarker: (markerId: string) => void;
  onDeleteBeatMarkers: () => void;
  onExportDownload: (content: string, filename: string, mime: string) => void;
  onNotify?: (msg: string) => void;
}

interface MarkerRowProps {
  marker: Marker;
  fps: number;
  isAtPlayhead: boolean;
  isFocused: boolean;
  isPaletteOpen: boolean;
  onTogglePalette: () => void;
  onSeek: (ms: number) => void;
  onUpdate: (
    patch: Partial<Pick<Marker, 'label' | 'kind' | 'color' | 'timeMs'>>
  ) => void;
  onDelete: () => void;
}

const MarkerRow: React.FC<MarkerRowProps> = ({
  marker,
  fps,
  isAtPlayhead,
  isFocused,
  isPaletteOpen,
  onTogglePalette,
  onSeek,
  onUpdate,
  onDelete,
}) => {
  const [draftLabel, setDraftLabel] = React.useState(marker.label);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    setDraftLabel(marker.label);
  }, [marker.label]);

  React.useEffect(() => {
    if (isFocused && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isFocused]);

  const commitLabel = () => {
    const trimmed = draftLabel.trim();
    if (trimmed && trimmed !== marker.label) {
      onUpdate({ label: trimmed });
    } else if (!trimmed) {
      setDraftLabel(marker.label);
    }
  };

  return (
    <div
      data-testid={`marker-row-${marker.id}`}
      className={`px-2.5 py-1.5 border-b border-zinc-200/80 dark:border-zinc-800/80 transition-colors ${
        isAtPlayhead
          ? 'bg-amber-500/10'
          : isFocused
          ? 'bg-sky-500/10'
          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
      }`}
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          title="Change marker color"
          aria-label={`Color for ${marker.label}`}
          onClick={onTogglePalette}
          style={{ backgroundColor: marker.color }}
          className={`w-3 h-3 rounded-[2px] shrink-0 border border-black/30 dark:border-white/30 ${
            isPaletteOpen ? 'ring-2 ring-amber-400' : ''
          }`}
        />

        <button
          type="button"
          title={`Jump playhead to ${formatTimecode(marker.timeMs, fps)}`}
          onClick={() => onSeek(marker.timeMs)}
          className={`px-1.5 py-0.5 rounded font-mono-tabular text-[10px] shrink-0 border ${
            isAtPlayhead
              ? 'border-amber-500 bg-amber-500/20 text-amber-500 dark:text-amber-300 font-semibold'
              : 'border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-500'
          }`}
        >
          {formatYouTubeTimestamp(marker.timeMs)}
        </button>

        <input
          ref={inputRef}
          type="text"
          aria-label={`Label for marker at ${formatYouTubeTimestamp(marker.timeMs)}`}
          value={draftLabel}
          onChange={(e) => setDraftLabel(e.target.value)}
          onBlur={commitLabel}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitLabel();
              (e.currentTarget as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              setDraftLabel(marker.label);
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          className="flex-1 min-w-0 h-6 px-1.5 rounded bg-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800/70 focus:bg-white dark:focus:bg-zinc-950 border border-transparent focus:border-amber-500 text-[11px] font-medium text-zinc-900 dark:text-zinc-100 outline-none"
        />

        <select
          aria-label={`Kind for ${marker.label}`}
          value={marker.kind}
          onChange={(e) => {
            const nextKind = e.target.value as Marker['kind'];
            const patch: Partial<Pick<Marker, 'kind' | 'color'>> = { kind: nextKind };
            if (marker.color === DEFAULT_MARKER_COLOR_BY_KIND[marker.kind]) {
              patch.color = DEFAULT_MARKER_COLOR_BY_KIND[nextKind];
            }
            onUpdate(patch);
          }}
          className={`h-6 px-1 rounded border text-[10px] font-medium shrink-0 bg-white dark:bg-zinc-950 ${
            marker.kind === 'chapter'
              ? 'border-emerald-500/60 text-emerald-600 dark:text-emerald-400'
              : marker.kind === 'beat'
              ? 'border-sky-500/60 text-sky-600 dark:text-sky-400'
              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          <option value="user">Marker</option>
          <option value="chapter">Chapter</option>
          <option value="beat">Beat</option>
        </select>

        <button
          type="button"
          aria-label={`Delete ${marker.label}`}
          title="Delete marker"
          onClick={onDelete}
          className="p-1 rounded text-zinc-400 hover:text-red-500 hover:bg-red-500/10 shrink-0"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>

      {isPaletteOpen && (
        <div className="mt-1.5 pl-4 flex items-center gap-1.5">
          <span className="text-[10px] text-zinc-400">Color:</span>
          {MARKER_COLOR_PALETTE.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              title={swatch.name}
              aria-label={`${swatch.name} color`}
              onClick={() => {
                onUpdate({ color: swatch.hex });
                onTogglePalette();
              }}
              style={{ backgroundColor: swatch.hex }}
              className={`w-4 h-4 rounded-[2px] border border-black/30 dark:border-white/30 ${
                marker.color.toLowerCase() === swatch.hex.toLowerCase()
                  ? 'ring-2 ring-amber-400 scale-110'
                  : 'opacity-85 hover:opacity-100'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const MarkersManagerPopover: React.FC<MarkersManagerPopoverProps> = ({
  isOpen,
  onClose,
  markers,
  fps,
  projectName,
  playheadMs,
  focusedMarkerId,
  onSeek,
  onAddMarker,
  onUpdateMarker,
  onDeleteMarker,
  onDeleteBeatMarkers,
  onExportDownload,
  onNotify,
}) => {
  const [query, setQuery] = React.useState('');
  const [kindFilter, setKindFilter] = React.useState<'all' | Marker['kind']>('all');
  const [colorFilter, setColorFilter] = React.useState<string | 'all'>('all');
  const [paletteMarkerId, setPaletteMarkerId] = React.useState<string | null>(null);
  const [ytScope, setYtScope] = React.useState<'chapters' | 'all'>('chapters');
  const [copiedYt, setCopiedYt] = React.useState(false);

  const sortedMarkers = React.useMemo(() => sortMarkers(markers), [markers]);
  const filteredMarkers = React.useMemo(
    () => filterMarkers(sortedMarkers, query, kindFilter, colorFilter),
    [sortedMarkers, query, kindFilter, colorFilter]
  );

  const counts = React.useMemo(() => {
    let chapter = 0;
    let user = 0;
    let beat = 0;
    const byColor = new Map<string, number>();
    for (const m of sortedMarkers) {
      if (m.kind === 'chapter') chapter++;
      else if (m.kind === 'beat') beat++;
      else user++;
      const hex = m.color.toLowerCase();
      byColor.set(hex, (byColor.get(hex) ?? 0) + 1);
    }
    return { all: sortedMarkers.length, chapter, user, beat, byColor };
  }, [sortedMarkers]);

  const hasActiveFilters =
    query.trim().length > 0 || kindFilter !== 'all' || colorFilter !== 'all';

  const resetFilters = () => {
    setQuery('');
    setKindFilter('all');
    setColorFilter('all');
  };

  React.useEffect(() => {
    if (!isOpen) return;
    if (counts.chapter === 0 && counts.all > 0) {
      setYtScope('all');
    } else if (counts.chapter > 0) {
      setYtScope('chapters');
    }
  }, [isOpen, counts.chapter, counts.all]);

  if (!isOpen) return null;

  const ytPreviewText = buildYouTubeChaptersText(sortedMarkers, ytScope);
  const ytLineCount = ytPreviewText ? ytPreviewText.split('\n').length : 0;
  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'cutbench';

  const handleCopyYoutube = async () => {
    if (!ytPreviewText) return;
    try {
      await navigator.clipboard.writeText(ytPreviewText);
      setCopiedYt(true);
      onNotify?.(`Copied ${ytLineCount} YouTube timestamp${ytLineCount === 1 ? '' : 's'}`);
      setTimeout(() => setCopiedYt(false), 1800);
    } catch {
      onNotify?.('Clipboard unavailable — download YT .txt instead');
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Markers and Chapters Manager"
      data-testid="markers-manager-popover"
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute bottom-[calc(100%+6px)] right-3 z-50 w-[476px] max-w-[calc(100vw-1.5rem)] rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden hc-surface hc-border"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Bookmark className="w-3.5 h-3.5 text-amber-500" />
          <span className="text-xs font-semibold">Markers & Chapters</span>
          <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
            {counts.all}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="markers-add-user-btn"
            title="Add marker at playhead (M)"
            onClick={() => onAddMarker('user')}
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[10px] font-medium flex items-center gap-1"
          >
            <Bookmark className="w-3 h-3 text-amber-500" />
            <span>+ Marker</span>
          </button>
          <button
            type="button"
            data-testid="markers-add-chapter-btn"
            title="Add YouTube chapter at playhead (Shift+M)"
            onClick={() => onAddMarker('chapter')}
            className="px-2 py-1 rounded border border-emerald-500/50 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium flex items-center gap-1"
          >
            <Flag className="w-3 h-3" />
            <span>+ Chapter</span>
          </button>
          {counts.beat > 0 && (
            <button
              type="button"
              data-testid="markers-clear-beats-btn"
              title="Remove all auto-detected beat markers"
              onClick={onDeleteBeatMarkers}
              className="px-1.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:border-red-500 hover:text-red-500 text-[10px] text-zinc-500"
            >
              Clear Beats
            </button>
          )}
          <button
            type="button"
            aria-label="Close markers manager"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Search, Category Chips & Color Filters */}
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Filter markers"
              placeholder="Filter by label, note, or time..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full h-6 pl-6 pr-6 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-[11px] outline-none focus:border-amber-500"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => setQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              data-testid="markers-reset-filters-btn"
              onClick={resetFilters}
              className="h-6 px-2 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[10px] font-medium text-zinc-500 hover:text-amber-500 shrink-0"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          {/* Category Filter Chips */}
          <div
            role="group"
            aria-label="Filter markers by category"
            className="flex items-center gap-1 flex-wrap"
          >
            <button
              type="button"
              data-testid="marker-category-chip-all"
              aria-pressed={kindFilter === 'all'}
              onClick={() => setKindFilter('all')}
              className={`px-2 py-0.5 rounded border text-[10px] font-medium flex items-center gap-1 ${
                kindFilter === 'all'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              <span>All</span>
              <span className="font-mono-tabular opacity-75">{counts.all}</span>
            </button>

            <button
              type="button"
              data-testid="marker-category-chip-chapter"
              aria-pressed={kindFilter === 'chapter'}
              onClick={() =>
                setKindFilter((curr) => (curr === 'chapter' ? 'all' : 'chapter'))
              }
              className={`px-2 py-0.5 rounded border text-[10px] font-medium flex items-center gap-1 ${
                kindFilter === 'chapter'
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-emerald-500/60'
              }`}
            >
              <Flag className="w-2.5 h-2.5 text-emerald-500" />
              <span>Chapters</span>
              <span className="font-mono-tabular opacity-75">{counts.chapter}</span>
            </button>

            <button
              type="button"
              data-testid="marker-category-chip-user"
              aria-pressed={kindFilter === 'user'}
              onClick={() =>
                setKindFilter((curr) => (curr === 'user' ? 'all' : 'user'))
              }
              className={`px-2 py-0.5 rounded border text-[10px] font-medium flex items-center gap-1 ${
                kindFilter === 'user'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-amber-500/60'
              }`}
            >
              <Bookmark className="w-2.5 h-2.5 text-amber-500" />
              <span>User Notes</span>
              <span className="font-mono-tabular opacity-75">{counts.user}</span>
            </button>

            <button
              type="button"
              data-testid="marker-category-chip-beat"
              aria-pressed={kindFilter === 'beat'}
              onClick={() =>
                setKindFilter((curr) => (curr === 'beat' ? 'all' : 'beat'))
              }
              className={`px-2 py-0.5 rounded border text-[10px] font-medium flex items-center gap-1 ${
                kindFilter === 'beat'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-400'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-sky-500/60'
              }`}
            >
              <Activity className="w-2.5 h-2.5 text-sky-500" />
              <span>Beats</span>
              <span className="font-mono-tabular opacity-75">{counts.beat}</span>
            </button>
          </div>

          {/* Color Filter Swatches */}
          <div
            role="group"
            aria-label="Filter markers by color"
            className="flex items-center gap-1 shrink-0"
          >
            <button
              type="button"
              data-testid="marker-color-filter-all"
              aria-pressed={colorFilter === 'all'}
              title="Show all marker colors"
              onClick={() => setColorFilter('all')}
              className={`px-1.5 py-0.5 rounded border text-[9px] font-medium ${
                colorFilter === 'all'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Any
            </button>
            {MARKER_COLOR_PALETTE.map((swatch) => {
              const isSelected = colorFilter.toLowerCase() === swatch.hex.toLowerCase();
              const colorCount = counts.byColor.get(swatch.hex.toLowerCase()) ?? 0;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  data-testid={`marker-color-filter-${swatch.name.toLowerCase()}`}
                  aria-label={`Filter by ${swatch.name} color (${colorCount})`}
                  aria-pressed={isSelected}
                  title={`${swatch.name} (${colorCount})`}
                  onClick={() =>
                    setColorFilter((curr) =>
                      curr.toLowerCase() === swatch.hex.toLowerCase() ? 'all' : swatch.hex
                    )
                  }
                  style={{ backgroundColor: swatch.hex }}
                  className={`w-3.5 h-3.5 rounded-[2px] border border-black/30 dark:border-white/30 flex items-center justify-center transition-transform ${
                    isSelected
                      ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-white dark:ring-offset-zinc-900 scale-110'
                      : colorCount === 0
                      ? 'opacity-30 hover:opacity-75'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  {isSelected && <Check className="w-2.5 h-2.5 text-zinc-950 stroke-[3]" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Marker List */}
      <div className="max-h-56 overflow-y-auto divide-y-0">
        {filteredMarkers.length === 0 ? (
          <div className="px-4 py-6 text-center text-[11px] text-zinc-500 space-y-2">
            <p>
              {sortedMarkers.length === 0
                ? 'No markers yet. Press M for a marker or Shift+M for a chapter at the playhead.'
                : 'No markers match the active category, color, or search filter.'}
            </p>
            {sortedMarkers.length > 0 && hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-[10px] font-medium text-zinc-700 dark:text-zinc-300"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          filteredMarkers.map((mk) => (
            <MarkerRow
              key={mk.id}
              marker={mk}
              fps={fps}
              isAtPlayhead={Math.abs(mk.timeMs - playheadMs) <= 120}
              isFocused={focusedMarkerId === mk.id}
              isPaletteOpen={paletteMarkerId === mk.id}
              onTogglePalette={() =>
                setPaletteMarkerId((prev) => (prev === mk.id ? null : mk.id))
              }
              onSeek={onSeek}
              onUpdate={(patch) => onUpdateMarker(mk.id, patch)}
              onDelete={() => onDeleteMarker(mk.id)}
            />
          ))
        )}
      </div>

      {/* Chapter / Timestamp Export Footer */}
      <div className="px-3 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/80 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <div className="flex items-center gap-1.5 text-zinc-500">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              YouTube Scope:
            </span>
            <button
              type="button"
              onClick={() => setYtScope('chapters')}
              className={`px-1.5 py-0.5 rounded border ${
                ytScope === 'chapters'
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
              }`}
            >
              Chapters ({counts.chapter})
            </button>
            <button
              type="button"
              onClick={() => setYtScope('all')}
              className={`px-1.5 py-0.5 rounded border ${
                ytScope === 'all'
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
              }`}
            >
              All ({counts.all})
            </button>
          </div>
          <span className="font-mono-tabular text-zinc-400">
            {ytLineCount} line{ytLineCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            data-testid="markers-copy-yt-btn"
            disabled={!ytPreviewText}
            onClick={() => void handleCopyYoutube()}
            className="flex-1 px-2 py-1 rounded border border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-40 text-amber-600 dark:text-amber-400 text-[11px] font-medium flex items-center justify-center gap-1"
          >
            {copiedYt ? (
              <Check className="w-3 h-3 text-emerald-500" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copiedYt ? 'Copied Timestamps' : 'Copy YouTube Chapters'}</span>
          </button>

          <button
            type="button"
            data-testid="markers-export-txt-btn"
            disabled={!ytPreviewText}
            onClick={() => {
              onExportDownload(ytPreviewText, `${slug}-chapters.txt`, 'text/plain');
              onNotify?.(`Exported ${slug}-chapters.txt`);
            }}
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            <span>YT .txt</span>
          </button>

          <button
            type="button"
            data-testid="markers-export-csv-btn"
            disabled={counts.all === 0}
            onClick={() => {
              onExportDownload(
                exportMarkersAsCsv(sortedMarkers, fps),
                `${slug}-markers.csv`,
                'text/csv'
              );
              onNotify?.(`Exported ${slug}-markers.csv`);
            }}
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium"
          >
            .csv
          </button>

          <button
            type="button"
            data-testid="markers-export-json-btn"
            disabled={counts.all === 0}
            onClick={() => {
              onExportDownload(
                exportMarkersAsJson(sortedMarkers, projectName),
                `${slug}-chapters.json`,
                'application/json'
              );
              onNotify?.(`Exported ${slug}-chapters.json`);
            }}
            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 disabled:opacity-40 text-[11px] font-medium"
          >
            .json
          </button>
        </div>
      </div>
    </div>
  );
};
