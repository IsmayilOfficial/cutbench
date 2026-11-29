# Security Summary

**Reviewed Files**: 20
**Issues Resolved**: 1

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Untrusted Project Import & Media URLs | `src/core/timeline.ts`, `src/App.tsx`, `src/engine/audioEngine.ts`, `src/engine/compositor.ts`, `src/components/LeftDock.tsx` | 805 / 586 / 54 / 28 / 209 | Imported `.cutbench.json` project files and saved snapshots were accepted with minimal checks, allowing unverified `sourceUrl` schemes or extreme canvas dimensions to reach `fetch()` and media tags. | Medium | Fixed | Added `validateAndSanitizeProject` and `isSafeMediaUrl` to restrict media URLs to local `blob:` or bundled `/src/assets/` paths, clamp canvas dimensions, and reject malformed project payloads. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `.env.example`, `src/`, `vite.config.ts` | Zero hardcoded API keys, tokens, or `VITE_*` secret environment variables exist in client code; the app runs purely client-side with no backend endpoints or external API routes exposing credentials. |
| Dependency Supply Chain | `package.json`, `bun.lock` | Lockfile dependency audit (`bun audit`) checked 261 packages and found 0 known vulnerabilities. |
| Safe Text & UI Rendering | `src/components/*` | All project titles, clip labels, transcripts, and captions render via standard React JSX bindings with no raw HTML injection or dynamic script evaluation. |
| Untrusted File & Storage Input | `src/core/timeline.ts`, `src/App.tsx`, `src/engine/audioEngine.ts`, `src/engine/compositor.ts`, `src/components/LeftDock.tsx` | Project imports and recovery snapshots pass through `validateAndSanitizeProject`, and every media fetch, preload, and thumbnail render enforces `isSafeMediaUrl`. |

## PoC Verification

### Untrusted Project JSON Media URL & Canvas Size Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Imported Project Schema & Media URLs |
| Impact | Medium |
| Affected File | `src/App.tsx:586`, `src/core/timeline.ts:805`, `src/engine/audioEngine.ts:54` |
| Test Scenario | Importing a crafted `.cutbench.json` file containing `sourceUrl: "http://169.254.169.254/latest/meta-data/"`, `sourceUrl: "javascript:alert(1)"`, and oversized canvas dimensions `width: 999999, height: -50`. |

#### How It Was Fixed
Project files and autosave recovery payloads are now parsed through `validateAndSanitizeProject` (`src/core/timeline.ts:815`), which checks required fields, clamps canvas dimensions to `[128..7680]` × `[128..4320]`, and strips any `mediaBin[].sourceUrl` that fails `isSafeMediaUrl` (`src/core/timeline.ts:805`). Every downstream media consumer (`src/engine/audioEngine.ts:54`, `src/engine/compositor.ts:28`, and `src/components/LeftDock.tsx:209`) also checks `isSafeMediaUrl` before fetching or binding `src`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Crafted `.cutbench.json` payload enters `onLoadProjectFile` at `src/App.tsx:586` (or autosave recovery at `src/App.tsx:167`). | Input enters validation boundary |
| 2 | `validateAndSanitizeProject` at `src/core/timeline.ts:815` clamps `width` to `7680` and `height` to `128`, then evaluates each `mediaBin[].sourceUrl` with `isSafeMediaUrl` at `src/core/timeline.ts:852`. | Both `http://169.254.169.254/latest/meta-data/` and `javascript:alert(1)` fail the check and are replaced with `""` |
| 3 | If an unvalidated asset object reaches `getOrCreateAssetBuffer` (`src/engine/audioEngine.ts:54`), `preloadMediaAsset` (`src/engine/compositor.ts:28`), or Media Bin thumbnails (`src/components/LeftDock.tsx:209`), the `isSafeMediaUrl` guard skips outbound `fetch()` and blocks binding unsafe `src` attributes. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Untrusted project imports and stored snapshots can no longer trigger outbound requests to arbitrary URLs, execute unsafe URI schemes, or allocate extreme canvas dimensions.
