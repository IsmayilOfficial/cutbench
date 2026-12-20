# Cutbench — Non-Linear Video Editor

Live Web App: [https://cutbench.ai.studio](https://cutbench.ai.studio)

**Cutbench** is an original, local-first, watermark-free non-linear video editor designed to pair beginner-friendly speed (in the spirit of CapCut Desktop) with pro-grade editing controls (inspired by Adobe Premiere Pro). It launches clean and uncluttered for quick social cuts, and expands on demand into an **Advanced** workspace with a Bezier keyframe graph editor, live color scopes, speed ramping curves, chroma key, multi-track audio mixing, and transcript-driven editing.

---

## Screenshots

### 1. Studio Workspace (Beginner Mode · Dark Theme)
Clean 5-zone layout: Top Bar (mode switch, aspect presets, undo/redo, export), Left Asset Dock, Aspect-Locked Canvas Preview, Right Inspector, and Bottom Multi-Track Timeline with thumbnails, waveforms, and markers.

![Cutbench Beginner Workspace](docs/screenshots/workspace-beginner.png)

### 2. Advanced Mode · Vertical 9:16, TikTok Safe Zones, Live Scopes & Bezier Keyframes
Switching to **Advanced** reveals `Roll`, `Slip`, `Slide`, and `Compound` timeline tools, speed-ramp presets (`Hero Ramp`, `Bullet Time`, `Jump Cut Surge`), the interactive SVG **Bezier Keyframe Graph**, and real-time **Histogram / Waveform / Vectorscope** color scopes alongside platform safe-zone overlays.

![Cutbench Advanced Workspace with Safe Zones and Live Scopes](docs/screenshots/workspace-advanced-scopes.png)

### 3. Text-Based Editing (Transcript Cuts) & Chroma Keying
In the **Script** panel, clicking any word jumps the playhead directly to that moment; clicking **Cut Fillers** (or any word's trash icon) slices the corresponding clip span and ripples downstream clips on the timeline. The **Key/FX** panel provides live green-screen **Chroma Key** (tolerance + spill suppression), **AI Matte** person cutout, masks, blend modes, and effect stacking.

![Cutbench Transcript Editing and Chroma Keying](docs/screenshots/transcript-and-keying.png)

### 4. Watermark-Free Export Queue
Delivery presets for **YouTube (1080p/4K)**, **TikTok (9:16)**, **Instagram Reels**, and **Custom** targets, hardware encoder options (`H.264 NVENC/MF`, `H.265`, `AV1 SVT-AV1`, `ProRes 422`, `VP9/WebM`), EBU R128 loudness normalization (`-14` / `-16 LUFS`), and a cancellable background export queue producing real downloadable `.webm`, `.png`, `.wav`, or frame-sequence files with zero watermark.

![Cutbench Export Modal and Queue](docs/screenshots/export-modal.png)

---

## Key Features Implemented

- **Project & Media Bin**:
  - Import local video, audio, and image files (`MP4`, `MOV`, `MKV`, `AVI`, `MP3`, `WAV`, `PNG`, `JPG`, `GIF`) via picker or drag-and-drop, plus shipped sample media for immediate editing.
  - Project aspect-ratio presets (`16:9`, `9:16`, `1:1`, `4:5`, `Custom`) and frame rates (`24`, `30`, `60 fps`).
  - Unlimited-depth **Undo / Redo**, 30-second **Autosave** (`localStorage`), crash-recovery restore banner on relaunch, and `.cutbench.json` project save/load.
- **Multi-Track Non-Linear Timeline**:
  - Track types: `video`, `audio`, `text`, `sticker`, and `adjustment`.
  - Per-track **Mute**, **Solo**, **Lock**, volume fader, and height cycling (`compact` / `standard` / `expanded` for waveforms & thumbnails).
  - Editing tools: **Select**, **Razor/Split**, **Ripple**, **Roll**, **Slip**, **Slide**, **Magnetic Snapping**, **Close Gaps**, **Freeze Frame**, **Reverse**, **Compound / Nest & Unnest**, and **User / Beat Markers**.
- **Real-Time Canvas Preview & Scopes**:
  - Live multi-track Canvas 2D compositor with keyframe interpolation, speed-curve time mapping, transitions (`Cross Dissolve`, `Fade Black`, `Slide Left`, `Whip Pan`, `Zoom Cut`), masks (`Rectangle`, `Circle`, `Ellipse`), blend modes, `.cube` 3D LUT parsing, and social safe-zone guides (`TikTok`, `Reels`, `Shorts`, `Broadcast`).
  - Live pixel-sampled **Histogram**, **Luma Waveform**, and **RGB Vectorscope** in Advanced mode, plus a lightweight **Proxy: Auto / On** preview scale mode and full-screen preview.
- **Audio & Text-Based Editing**:
  - Web Audio real-time track mixer, original CC0 procedural audio beds & SFX, live microphone **Voiceover Recorder** with level meter, **Beat-Sync Marker** generator, auto-ducking toggle, and PCM `.wav` export.
  - Premiere-style **Script** panel with word-level search, playhead jump, one-click filler removal (`Cut Fillers`), **Auto-Captions**, and `.srt` / `.vtt` import and export.
- **Customization & Accessibility**:
  - Rebindable keyboard shortcuts with **CapCut-Style** and **Premiere-Style** presets.
  - Three themes: **Studio Dark** (default), **Daylight Light**, and **High Contrast**.

---

## Architecture & Tech Stack

### Workspace Module Layout

```text
src/
├── core/
│   ├── types.ts           # Canonical CutbenchProject (schema v1.0.0) & UI types
│   ├── timeline.ts        # Pure timeline ops (snap, split, ripple/roll/slip/slide, compound, SRT/LUT)
│   ├── keyframes.ts       # Cubic Bezier Newton-Raphson solver & speed-curve integrator
│   ├── history.ts         # Unlimited-depth immutable undo/redo history store
│   ├── defaults.ts        # Initial project, LUT presets, FX presets, CapCut/Premiere keymaps
│   └── timeline.test.ts   # Deterministic node:test unit test suite
├── engine/
│   ├── compositor.ts      # Multi-track HTML5 Canvas 2D compositor, chroma key, masks, safe zones
│   ├── scopes.ts          # Real-time Histogram, Luma Waveform & RGB Vectorscope analyzer
│   ├── audioEngine.ts     # Web Audio mixer, CC0 audio synthesis, mic recorder, WAV encoder
│   └── exporter.ts        # Non-watermarked export queue (WebM, PNG, WAV, Image Sequence)
└── components/
    ├── TopBar.tsx         # Project header, Beginner/Advanced switch, Aspect/FPS, Undo/Redo, Export
    ├── LeftDock.tsx       # Media Bin, Effects/LUTs, Text/Stickers, Audio/VO, Script/Captions
    ├── PreviewStage.tsx   # Aspect-locked Canvas player, transport controls, Safe Zones, Scopes
    ├── InspectorPanel.tsx # Transform, Speed Curves, Bezier Graph, Color/LUT, Keying/FX, Mixer
    ├── TimelinePanel.tsx  # Multi-track lanes, trim handles, waveforms, markers, playhead scrubber
    ├── ExportModal.tsx    # Social/4K presets, hardware codec targets, LUFS, export queue
    └── ShortcutsModal.tsx # Rebindable shortcuts (CapCut/Premiere), themes, privacy/licensing info
```

### Target Windows 10/11 Desktop Architecture & Licensing
- **Desktop Shell**: **Tauri v2 (Rust + Windows WebView2)** (~120 MB idle RAM on 4 GB RAM laptops, vs ~450 MB for Electron).
- **Media Engine**: **LGPL v2.1 dynamic FFmpeg** (`--disable-gpl --disable-nonfree`) inside an isolated child decoder worker so malformed media cannot crash the UI, paired with Windows **MediaFoundation / NVENC / Intel QSV / AMD AMF** hardware encoders and BSD-licensed software fallbacks (`OpenH264`, `SVT-AV1`, `libvpx`, `libopus`).
- **On-Device AI**: `whisper.cpp` (MIT) for offline multi-language transcription and **ONNX Runtime + DirectML** (MIT) for local background segmentation and speech enhancement, with zero background cloud uploads.

---

## Build, Test & Run

### Prerequisites
- Node.js 20+ and npm

### Commands

```bash
# 1. Install dependencies
npm install

# 2. Run unit tests (timeline ops, Bezier keyframes, speed curves, transcript cuts, SRT/LUT, undo/redo)
npx --yes tsx --test src/core/timeline.test.ts

# 3. Type-check
npm run lint

# 4. Run development server (http://localhost:3000)
npm run dev

# 5. Build production bundle
npm run build
```

---

## Quick Demo Script

1. **Playback & Trim**: Press `Space` (or click **Play**) to watch the multi-track sequence (`V1` City Skyline -> Coastal Aerial, `V2` Director Green Screen, `T1` Animated Title, `A1` CC0 Synth Bed). Scrub the ruler, select a clip, and click **Split**, **Freeze**, or **Reverse**.
2. **Text-Based Editing**: Open the **Script** tab in the left dock, click any word to seek, or click **Cut Fillers** to automatically remove `um` / `uh` from the timeline.
3. **Advanced Tools**: Switch the top-bar toggle to **Advanced** to unlock **Roll / Slip / Slide / Compound** timeline tools, **Bezier Graph** keyframe editing, **Speed Ramp** curves, **Track Audio Mixer**, and live **Scopes**.
4. **Chroma Key**: Scrub to `00:00:08:26`, select **Director Green Screen** on `V2`, open **Key/FX**, and click **Chroma** to key out the green studio backdrop live.
5. **Export**: Click **Export**, choose **TikTok 9:16** or **YouTube 1080p/4K**, select **Video (WebM)** or **Current Frame Still (PNG)**, and click **Add to Export Queue** to render and download cleanly without a watermark.

---

## Known Limitations (Browser Preview vs Native Windows Binary)

- **Video Container Encoding**: In the browser runtime, video export uses `Canvas.captureStream` + `MediaRecorder` (`.webm`); native `H.264` / `H.265` / `ProRes` / `AV1` hardware encoding (`NVENC` / `QSV` / `AMF`) runs inside the Windows Tauri + LGPL FFmpeg worker.
- **Offline AI Models**: Browser runtime demonstrates transcript-driven timeline editing and real-time chroma/radial matting; full 50–99 language `whisper.cpp` and DirectML ONNX segmentation weights run inside the native Windows build.
- **Session File Links**: Locally imported `blob:` media files cannot persist across full browser tab closures via `localStorage` alone and require re-import after closing the tab.
