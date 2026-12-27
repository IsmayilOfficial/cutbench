import type { Marker } from './types';

function formatMarkerTimecode(ms: number, fps: number = 30): string {
  const safeMs = Math.max(0, ms);
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const remainderMs = safeMs % 1000;
  const frame = Math.min(Math.max(1, fps) - 1, Math.floor((remainderMs / 1000) * fps));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frame)}`;
}

export const MARKER_COLOR_PALETTE: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#38bdf8', name: 'Sky' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#f43f5e', name: 'Rose' },
  { hex: '#a855f7', name: 'Violet' },
  { hex: '#a1a1aa', name: 'Slate' },
];

export const DEFAULT_MARKER_COLOR_BY_KIND: Record<Marker['kind'], string> = {
  user: '#f59e0b',
  chapter: '#10b981',
  beat: '#38bdf8',
};

export function sortMarkers(markers: readonly Marker[]): Marker[] {
  return markers
    .map((m, idx) => ({ m, idx }))
    .sort((a, b) => a.m.timeMs - b.m.timeMs || a.idx - b.idx)
    .map(({ m }) => m);
}

export function sanitizeMarkers(raw: unknown): Marker[] {
  if (!Array.isArray(raw)) return [];
  const validKinds = new Set<Marker['kind']>(['user', 'beat', 'chapter']);
  const out: Marker[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<Marker>;
    const kind: Marker['kind'] =
      typeof rec.kind === 'string' && validKinds.has(rec.kind as Marker['kind'])
        ? (rec.kind as Marker['kind'])
        : 'user';
    const timeMs =
      typeof rec.timeMs === 'number' && Number.isFinite(rec.timeMs)
        ? Math.max(0, Math.round(rec.timeMs))
        : 0;
    const id =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim()
        : `mk_san_${i + 1}`;
    const label =
      typeof rec.label === 'string' && rec.label.trim().length > 0
        ? rec.label.trim()
        : kind === 'chapter'
        ? `Chapter ${out.length + 1}`
        : kind === 'beat'
        ? `Beat ${out.length + 1}`
        : `Marker ${out.length + 1}`;
    const color =
      typeof rec.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rec.color.trim())
        ? rec.color.trim()
        : DEFAULT_MARKER_COLOR_BY_KIND[kind];
    out.push({ id, timeMs, label, kind, color });
  }
  return sortMarkers(out);
}

export function findAdjacentMarker(
  markers: readonly Marker[],
  currentMs: number,
  direction: 'prev' | 'next'
): Marker | null {
  const sorted = sortMarkers(markers);
  if (sorted.length === 0) return null;

  if (direction === 'next') {
    return sorted.find((m) => m.timeMs > currentMs + 30) ?? null;
  }

  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].timeMs < currentMs - 250) {
      return sorted[i];
    }
  }
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].timeMs < currentMs - 30) {
      return sorted[i];
    }
  }
  return null;
}

export function filterMarkers(
  markers: readonly Marker[],
  query: string,
  kindFilter: 'all' | Marker['kind'],
  colorFilter: string | 'all' = 'all'
): Marker[] {
  const q = query.trim().toLowerCase();
  const c = colorFilter.trim().toLowerCase();
  return sortMarkers(markers).filter((m) => {
    if (kindFilter !== 'all' && m.kind !== kindFilter) return false;
    if (c !== 'all' && m.color.toLowerCase() !== c) return false;
    if (!q) return true;
    return (
      m.label.toLowerCase().includes(q) ||
      m.kind.toLowerCase().includes(q) ||
      formatYouTubeTimestamp(m.timeMs).includes(q)
    );
  });
}

export function formatYouTubeTimestamp(ms: number): string {
  const safeMs = Math.max(0, Number.isFinite(ms) ? ms : 0);
  const totalSec = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function buildYouTubeChaptersText(
  markers: readonly Marker[],
  scope: 'chapters' | 'all' = 'chapters'
): string {
  const filtered = sortMarkers(markers).filter((m) =>
    scope === 'chapters' ? m.kind === 'chapter' : true
  );
  if (filtered.length === 0) return '';

  const seenSeconds = new Set<number>();
  const lines: string[] = [];
  for (const mk of filtered) {
    const wholeSec = Math.floor(Math.max(0, mk.timeMs) / 1000);
    if (seenSeconds.has(wholeSec)) continue;
    seenSeconds.add(wholeSec);
    const cleanLabel = mk.label.trim() || (mk.kind === 'chapter' ? 'Chapter' : 'Marker');
    lines.push(`${formatYouTubeTimestamp(mk.timeMs)} ${cleanLabel}`);
  }
  return lines.join('\n');
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportMarkersAsCsv(
  markers: readonly Marker[],
  fps: number
): string {
  const sorted = sortMarkers(markers);
  const header = 'Timecode,TimeMs,Seconds,Kind,Label,Color';
  const rows = sorted.map((m) => {
    const tc = formatMarkerTimecode(m.timeMs, fps);
    const secs = (m.timeMs / 1000).toFixed(3);
    return [
      escapeCsvCell(tc),
      String(Math.round(m.timeMs)),
      secs,
      escapeCsvCell(m.kind),
      escapeCsvCell(m.label),
      escapeCsvCell(m.color),
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export function exportMarkersAsJson(
  markers: readonly Marker[],
  projectName: string
): string {
  const sorted = sortMarkers(markers);
  const chapterCount = sorted.filter((m) => m.kind === 'chapter').length;
  return JSON.stringify(
    {
      projectName,
      exportedAt: new Date().toISOString(),
      chapterCount,
      markerCount: sorted.length,
      youtubeChapters: buildYouTubeChaptersText(sorted, 'chapters'),
      markers: sorted,
    },
    null,
    2
  );
}
