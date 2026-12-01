# Cutbench Project JSON Schema (`v1.0.0`)

Cutbench persists non-destructive projects in IndexedDB (`cutbench-local-db` → `projects`) and exports portable `.cutbench.json` files validated against [`src/core/projectSchema.ts`](../src/core/projectSchema.ts).

## Top-Level Structure

| Field | Type | Description |
| :--- | :--- | :--- |
| `schemaVersion` | `"1.0.0"` | Strict schema version validated on import and IndexedDB recovery. |
| `projectId` | `string` | Unique project identifier (key in IndexedDB `projects` object store). |
| `name` | `string` | Human-readable sequence title (max 120 chars). |
| `updatedAt` | `string` | ISO-8601 UTC timestamp updated on every command and 30 s autosave. |
| `settings` | `ProjectSettings` | Canvas dimensions, aspect preset (`16:9`, `9:16`, `1:1`, `4:5`, `custom`), fps (`24\|30\|60`), snap, magnetic mode. |
| `mediaBin` | `MediaAsset[]` | Imported video, audio, image, and compound assets with safe `blob:`/`/src/assets/` URIs, thumbnails, duration, and Worker-computed `waveformPeaks`. |
| `tracks` | `Track[]` | Ordered tracks (`video`, `audio`, `text`, `sticker`, `adjustment`) with `muted`, `solo`, `locked`, and height mode. |
| `clips` | `TimelineClip[]` | Non-destructive timeline clip references (`startMs`, `durationMs`, `sourceInMs`, `sourceOutMs`, `reversed`, `freezeFrameMs`, `speed`). |
| `markers` | `Marker[]` | User, beat, and chapter timeline markers. |
| `transcript` | `{ language, words }` | Word-level timed transcript linked to clips. |
| `brandKit` | `BrandKit` | Saved brand colors and typography (`watermarkFree: true`). |

## Security & Validation Rules

All loaded `.cutbench.json` files and IndexedDB snapshots pass through `validateAndSanitizeProject()` (`src/core/timeline.ts`):
- Rejects malformed payloads or unsupported `schemaVersion`.
- Clamps `width` (`128..7680`), `height` (`128..4320`), `fps` (`24|30|60`), and `sampleRate` (`44100|48000`).
- Strips untrusted external URLs (`http:`, `https:`, `javascript:`) via `isSafeMediaUrl()`.

## Milestone Extension Hooks

- **Milestone 2 (Export)**: Optional per-project render queue profiles and encoder presets (`ExportConfig` in `src/core/types.ts`).
- **Milestone 3 (Keyframes & Effects)**: Extended Bezier keyframe curves (`clip.keyframes`) and GPU effect stacks (`clip.effects`).
