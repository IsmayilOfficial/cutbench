import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignClipsBatch,
  applyClipAttributesBatch,
  applyTrackHeightZoom,
  batchUpdateClips,
  captureClipAttributes,
  clampTrackHeightPx,
  createCompoundClip,
  createFreezeFrame,
  deleteClip,
  deleteClipsBatch,
  deriveTrackHeightMode,
  deleteGapsOnTrack,
  deleteTranscriptWords,
  duplicateClipAtTime,
  duplicateClipsBatch,
  formatTimecode,
  generateCaptionClipsFromTranscript,
  generateSrtFromProject,
  generateVttFromProject,
  getAspectDimensions,
  isSafeMediaUrl,
  isTrackCompatibleForClip,
  moveClipsBatch,
  normalizeWorkArea,
  parseCubeLut,
  parseSrtToTextClips,
  resolveExportRangeMs,
  resolveTrackHeightPx,
  selectClipsInTimeTrackRect,
  setWorkAreaPoint,
  slideClip,
  slipClip,
  snapClipEdgeOrMoveMs,
  snapKeyframeTimeMs,
  snapTimeMs,
  splitClipAtTime,
  toggleReverseClip,
  trimClipEdge,
  unnestCompoundClip,
  validateAndSanitizeProject,
} from './timeline';
import {
  createBlankProject,
  createInitialProject,
  SHORTCUT_PRESETS,
} from './defaults';
import { CUTBENCH_PROJECT_JSON_SCHEMA } from './projectSchema';
import { Mp4TimestampNormalizer, type NormalizedMuxSample } from './muxerTiming';
import { computeScopesFromRgba } from '../engine/scopes';
import {
  buildFilterString,
  summarizeClipGradeAndEffects,
} from '../engine/compositor';
import {
  applyPixelColorGrade,
  areToneCurvesNeutral,
  buildCurveLut256,
  createDefaultToneCurves,
  evaluateMonotoneCurve,
  hasPixelColorGrade,
  isCurveNeutral,
} from './colorGrade';
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import {
  computeClampedBatchDeltaMs,
  computeEffectiveAverageSpeed,
  deleteClipKeyframesBatch,
  deleteSpeedCurvePoint,
  evaluateKeyframes,
  insertSpeedCurvePoint,
  mapTimelineToSourceMs,
  moveSpeedCurvePoint,
  retimeClipKeyframesBatch,
  selectItemsInRect,
  solveCubicBezier,
} from './keyframes';
import {
  buildYouTubeChaptersText,
  exportMarkersAsCsv,
  exportMarkersAsJson,
  filterMarkers,
  findAdjacentMarker,
  formatYouTubeTimestamp,
  sortMarkers,
} from './markers';
import {
  buildBeatGridLines,
  buildBeatMarkersFromDetection,
  detectBeatsFromEnvelope,
  detectProjectBeats,
  snapTimeToBeatTimesMs,
} from './beatDetect';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history';
import {
  applySmartCutPlan,
  buildSmartCutPlan,
  clampSmartCutOptions,
  dbToLinearAmp,
  DEFAULT_SMART_CUT_OPTIONS,
  detectClipFillerRegions,
  detectClipSilenceRegions,
  linearAmpToDb,
  mergeSmartCutRegions,
  sliceClipExcludingRanges,
} from './smartCut';
import {
  createCommandHistory,
  createDeleteClipCommand,
  createSplitClipCommand,
  executeCommand,
  redoCommand,
  undoCommand,
} from './commands';
import { buildRenderGraph } from './renderGraph';
import {
  applyLufsNormalization,
  buildVolumeAutomationGeometry,
  clampClipFades,
  clampVolumeBezier,
  clearClipVolumeAutomation,
  computeDuckIntervals,
  computeEqResponseDb,
  computeFadeEnvelope,
  computeIntegratedLufs,
  DUCK_GAIN_SCALE,
  encodeWavFromStereoPcm,
  evaluateClipVolumeDbAtMs,
  formatVolumeDb,
  formatVolumeEasingLabel,
  getSegmentBezierHandleFracs,
  getVolumeEasingBezier,
  hasVolumeAutomation,
  isClipDuckedAtTime,
  mixProjectAudioBuffers,
  moveVolumeKeyframe,
  normYToVolumeDb,
  removeVolumeKeyframe,
  sampleClipWaveformBars,
  setAllVolumeKeyframesEasing,
  setVolumeKeyframeEasing,
  shiftClipVolumeFromBase,
  updateSegmentBezierFromHandleFrac,
  upsertVolumeKeyframe,
  VOLUME_EASING_PRESETS,
  volumeDbToNormY,
} from './audioMix';
import {
  AUDIO_ISOLATION_PRESETS,
  clampUnit01,
  computeNoiseReductionCurveDb,
  computeVocalIsolationCurveDb,
  estimateAudioIsolationMetrics,
  processAudioIsolationBuffers,
} from './audioIsolation';
import { encodeGif89a } from './gifEncoder';
import {
  applyEffectChainToClip,
  EFFECT_CHAIN_PRESETS,
} from './effectPresets';
import { applyChromaKeyToRgba } from './chromaKey';
import {
  applyTransitionBetweenClips,
  computeTransitionCompositing,
  findAdjacentClipPairs,
  findNearestAdjacentPairAtTime,
} from './transitions';
import {
  computeProxyDimensions,
  estimateAssetBitrateMbps,
  isHighBitrateOr4KAsset,
  shouldUseProxyPlayback,
} from './proxy';
import { computeKeyframeMotionVector, MOTION_BLUR_TAP_COUNT } from './motionBlur';
import {
  buildSvgMaskPath,
  computeMaskSegments,
  createMaskPointsFromBounds,
  insertMaskPointOnLongestEdge,
  isPointInMaskPolygon,
  projectToClipNormalized,
  resolveClipMask,
} from './mask';
import {
  applyTransformKeyframedUpdate,
  computeClipGizmoBox,
  hitTestClipAtPoint,
  snapClipRotation,
  snapClipTranslation,
} from './transformGizmo';
import {
  applyKineticPresetToText,
  computeLinearGradientVector,
  evaluateKineticText,
  KINETIC_TEXT_PRESETS,
  resolvePillBackdropSpec,
  resolveWordFillSpec,
  resolveWordGlowSpec,
  resolveWordTimings,
} from './kineticText';

test('formatTimecode formats hours, minutes, seconds, and frames accurately', () => {
  assert.equal(formatTimecode(0, 30), '00:00:00:00');
  assert.equal(formatTimecode(1500, 30), '00:00:01:15');
  assert.equal(formatTimecode(62500, 30), '00:01:02:15');
});

test('magnetic snapping locks onto clip edges, markers, and playhead within threshold', () => {
  const proj = createInitialProject();
  const snapToEdge = snapTimeMs(4140, proj.clips, proj.markers, 9000, 'clip_city_1', 140);
  assert.equal(snapToEdge.snappedMs, 4200);
  assert.equal(snapToEdge.snapLineMs, 4200);

  const noSnap = snapTimeMs(2200, proj.clips, proj.markers, 9000, 'clip_city_1', 100);
  assert.equal(noSnap.snappedMs, 2200);
  assert.equal(noSnap.snapLineMs, null);
});

test('splitClipAtTime divides clip, source bounds, and keyframes cleanly', () => {
  const proj = createInitialProject();
  const next = splitClipAtTime(proj.clips, 'clip_city_1', 2100);
  const splitParts = next.filter((c) => c.trackId === 'track_v1' && c.startMs < 4200);
  assert.equal(splitParts.length, 2);
  assert.equal(splitParts[0].durationMs, 2100);
  assert.equal(splitParts[1].startMs, 2100);
  assert.equal(splitParts[1].durationMs, 2100);
  assert.equal(splitParts[1].keyframes.scale?.[0].timeMs, 2100);
});

test('ripple, roll, slip, and slide edit operations maintain timeline invariants', () => {
  const proj = createInitialProject();

  // Ripple right trim shrinks clip_city_1 by 500ms and pulls clip_coastal_2 left by 500ms
  const rippled = trimClipEdge(proj.clips, 'clip_city_1', 'right', -500, 'ripple');
  const c1 = rippled.find((c) => c.id === 'clip_city_1')!;
  const c2 = rippled.find((c) => c.id === 'clip_coastal_2')!;
  assert.equal(c1.durationMs, 3700);
  assert.equal(c2.startMs, 3700);

  // Roll edit moves cut point between c1 and c2 without changing total duration
  const rolled = trimClipEdge(proj.clips, 'clip_city_1', 'right', 300, 'roll');
  const rc1 = rolled.find((c) => c.id === 'clip_city_1')!;
  const rc2 = rolled.find((c) => c.id === 'clip_coastal_2')!;
  assert.equal(rc1.durationMs, 4500);
  assert.equal(rc2.startMs, 4500);
  assert.equal(rc2.durationMs, 3900);

  // Slip edit shifts source bounds while keeping timeline start/duration identical
  const slipped = slipClip(proj.clips, 'clip_city_1', 400, 5000);
  const sc1 = slipped.find((c) => c.id === 'clip_city_1')!;
  assert.equal(sc1.startMs, 0);
  assert.equal(sc1.durationMs, 4200);
  assert.equal(sc1.sourceInMs, 400);
  assert.equal(sc1.sourceOutMs, 4600);

  // Slide edit moves clip_coastal_2 earlier while trimming clip_city_1
  const slid = slideClip(proj.clips, 'clip_coastal_2', -400);
  assert.equal(slid.find((c) => c.id === 'clip_coastal_2')!.startMs, 3800);
  assert.equal(slid.find((c) => c.id === 'clip_city_1')!.durationMs, 3800);
});

test('deleteClip with ripple, deleteGapsOnTrack, freezeFrame, reverse, and compound/unnest', () => {
  const proj = createInitialProject();

  const rippleDeleted = deleteClip(proj.clips, 'clip_city_1', true);
  assert.equal(rippleDeleted.find((c) => c.id === 'clip_coastal_2')!.startMs, 0);

  const gapped = deleteClip(proj.clips, 'clip_city_1', false);
  assert.equal(gapped.find((c) => c.id === 'clip_coastal_2')!.startMs, 4200);
  const gapRemoved = deleteGapsOnTrack(gapped, 'track_v1');
  assert.equal(gapRemoved.find((c) => c.id === 'clip_coastal_2')!.startMs, 0);

  const frozen = createFreezeFrame(proj.clips, 'clip_city_1', 1500, 2000);
  const freezeNode = frozen.find((c) => c.freezeFrameMs !== null);
  assert.ok(freezeNode);
  assert.equal(freezeNode.durationMs, 2000);

  const reversed = toggleReverseClip(proj.clips, 'clip_city_1');
  const revClip = reversed.find((c) => c.id === 'clip_city_1')!;
  assert.equal(revClip.reversed, true);
  assert.equal(mapTimelineToSourceMs(revClip, 0), revClip.sourceOutMs);

  const compounded = createCompoundClip(proj, ['clip_city_1', 'clip_coastal_2'], 'Combo');
  const cmpClip = compounded.clips.find((c) => c.label === 'Combo');
  assert.ok(cmpClip);
  const unnested = unnestCompoundClip(compounded, cmpClip.id);
  assert.equal(unnested.clips.filter((c) => c.trackId === 'track_v1').length, 2);
});

test('Bezier keyframe evaluation and speed curve integration', () => {
  const mid = solveCubicBezier(0.5, 0.42, 0, 0.58, 1);
  assert.ok(Math.abs(mid - 0.5) < 0.02);

  const val = evaluateKeyframes(
    [
      { id: 'a', timeMs: 0, value: 100, easing: 'linear' },
      { id: 'b', timeMs: 1000, value: 200, easing: 'linear' },
    ],
    250,
    0
  );
  assert.equal(val, 125);
});

test('text-based editing deletes filler words and cuts timeline accordingly', () => {
  const proj = createInitialProject();
  const initialTotalV1 = proj.clips
    .filter((c) => c.trackId === 'track_v1')
    .reduce((acc, c) => acc + c.durationMs, 0);

  const edited = deleteTranscriptWords(proj, ['w4', 'w12']);
  const afterTotalV1 = edited.clips
    .filter((c) => c.trackId === 'track_v1')
    .reduce((acc, c) => acc + c.durationMs, 0);

  assert.ok(afterTotalV1 < initialTotalV1);
  assert.equal(edited.transcript.words.find((w) => w.id === 'w4')?.deleted, true);
  assert.equal(edited.transcript.words.find((w) => w.id === 'w12')?.deleted, true);
});

test('SRT, VTT, and .cube LUT parsers work round-trip', () => {
  const proj = createInitialProject();
  const srt = generateSrtFromProject(proj);
  assert.ok(srt.includes('GOLDEN HOUR IN THE CITY'));
  const vtt = generateVttFromProject(proj);
  assert.ok(vtt.startsWith('WEBVTT'));

  const parsedClips = parseSrtToTextClips(srt, 'track_t1', 'media_city');
  assert.equal(parsedClips.length, 1);
  assert.equal(parsedClips[0].text?.content, 'GOLDEN HOUR IN THE CITY');

  const sampleCube = `TITLE "Warm Film"\nLUT_3D_SIZE 2\n0.1 0.0 0.0\n0.9 0.8 0.7`;
  const lut = parseCubeLut(sampleCube);
  assert.equal(lut.title, 'Warm Film');
  assert.equal(lut.size, 2);

  // Full 2x2x2 3D LUT with domain bounds and trilinear lookup
  const fullCube = [
    'TITLE "Invert Warm 2"',
    'LUT_3D_SIZE 2',
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
    // b=0, g=0, r=0..1
    '0.0 0.0 0.0',
    '1.0 0.2 0.0',
    // b=0, g=1, r=0..1
    '0.0 1.0 0.0',
    '1.0 1.0 0.0',
    // b=1, g=0, r=0..1
    '0.0 0.0 1.0',
    '1.0 0.2 1.0',
    // b=1, g=1, r=0..1
    '0.0 1.0 1.0',
    '1.0 1.0 1.0',
  ].join('\n');
  const fullLut = parseCubeLut(fullCube);
  assert.ok(fullLut.table);
  assert.equal(fullLut.table.size, 2);
  assert.equal(fullLut.table.data.length, 24);
});

test('unlimited undo/redo history preserves states accurately', () => {
  let h = createHistory(1);
  h = pushHistory(h, 2);
  h = pushHistory(h, 3);
  assert.equal(h.present, 3);

  h = undoHistory(h);
  assert.equal(h.present, 2);
  h = undoHistory(h);
  assert.equal(h.present, 1);
  h = redoHistory(h);
  assert.equal(h.present, 2);
  h = pushHistory(h, 99);
  assert.equal(h.future.length, 0);
  assert.equal(h.present, 99);
});

test('isSafeMediaUrl blocks external, script, and traversal URLs while permitting safe local assets', () => {
  assert.equal(isSafeMediaUrl(''), true);
  assert.equal(isSafeMediaUrl('blob:http://localhost:3000/9f1c2e3a'), true);
  assert.equal(isSafeMediaUrl('/src/assets/images/sample_city_timelapse_1795975696335.jpg'), true);

  assert.equal(isSafeMediaUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeMediaUrl('https://evil.example/track.mp3'), false);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeMediaUrl('/src/assets/../../etc/passwd'), false);
});

test('validateAndSanitizeProject strips unsafe media URLs, clamps canvas dimensions, and rejects malformed payloads', () => {
  const base = createInitialProject();
  const crafted = {
    ...base,
    settings: {
      ...base.settings,
      width: 999999,
      height: -50,
    },
    mediaBin: [
      {
        ...base.mediaBin[0],
        sourceUrl: 'http://169.254.169.254/latest/meta-data/',
      },
      {
        ...base.mediaBin[1],
        sourceUrl: 'javascript:alert(1)',
      },
      {
        ...base.mediaBin[2],
        sourceUrl: '/src/assets/images/sample_coastal_drone_1795975695729.jpg',
      },
    ],
  };

  const sanitized = validateAndSanitizeProject(crafted);
  assert.equal(sanitized.settings.width, 7680);
  assert.equal(sanitized.settings.height, 128);
  assert.equal(sanitized.mediaBin[0].sourceUrl, '');
  assert.equal(sanitized.mediaBin[1].sourceUrl, '');
  assert.equal(
    sanitized.mediaBin[2].sourceUrl,
    '/src/assets/images/sample_coastal_drone_1795975695729.jpg'
  );

  assert.throws(() => validateAndSanitizeProject({ schemaVersion: '9.9.9' }));
  assert.throws(() => validateAndSanitizeProject(null));
});

test('command-based undo/redo executes, reverts, and replays split and delete commands', () => {
  const initial = createInitialProject();
  const initialCount = initial.clips.length;
  let cmdHist = createCommandHistory(initial);

  cmdHist = executeCommand(cmdHist, createSplitClipCommand('clip_city_1', 2000));
  assert.equal(cmdHist.present.clips.length, initialCount + 1);
  assert.equal(cmdHist.past[0].label, 'Split Clip');

  cmdHist = executeCommand(cmdHist, createDeleteClipCommand('clip_coastal_2', true));
  assert.equal(cmdHist.present.clips.length, initialCount);

  cmdHist = undoCommand(cmdHist);
  assert.equal(cmdHist.present.clips.length, initialCount + 1);

  cmdHist = undoCommand(cmdHist);
  assert.equal(cmdHist.present.clips.length, initialCount);

  cmdHist = redoCommand(cmdHist);
  assert.equal(cmdHist.present.clips.length, initialCount + 1);
});

test('buildRenderGraph evaluates ordered active nodes, keyframes, and transitions deterministically', () => {
  const proj = createInitialProject();
  const graph = buildRenderGraph(proj, 1500);
  assert.equal(graph.width, proj.settings.width);
  assert.equal(graph.height, proj.settings.height);
  assert.ok(graph.nodes.length >= 2);
  const cityNode = graph.nodes.find((n) => n.clipId === 'clip_city_1');
  assert.ok(cityNode);
  assert.equal(cityNode.localTimeMs, 1500);
  assert.ok(cityNode.transform.scale >= 1);
});

test('Milestone 1 clip copy/paste, blank project, aspect presets, shortcut presets, and schema', () => {
  const proj = createInitialProject();
  const pasted = duplicateClipAtTime(proj.clips[0], 6500);
  assert.notEqual(pasted.id, proj.clips[0].id);
  assert.equal(pasted.startMs, 6500);
  assert.ok(pasted.label.includes('(Copy)'));

  const blank = createBlankProject('Test Sequence');
  assert.equal(blank.name, 'Test Sequence');
  assert.equal(blank.clips.length, 0);
  assert.equal(blank.tracks.length, 3);
  assert.deepEqual(getAspectDimensions('9:16'), { width: 1080, height: 1920 });
  assert.deepEqual(getAspectDimensions('custom', 1200, 1500), { width: 1200, height: 1500 });

  assert.equal(SHORTCUT_PRESETS.capcut.split, 'S');
  assert.equal(SHORTCUT_PRESETS.capcut.shuttleBack, 'J');
  assert.equal(SHORTCUT_PRESETS.capcut.shuttleStop, 'K');
  assert.equal(SHORTCUT_PRESETS.capcut.shuttleForward, 'L');
  assert.equal(SHORTCUT_PRESETS.premiere.split, 'Ctrl+K');
  assert.equal(CUTBENCH_PROJECT_JSON_SCHEMA.properties.schemaVersion.const, '1.0.0');
});

test('Mp4TimestampNormalizer handles non-zero offsets and B-frame reordering without muxer errors', () => {
  const runSequence = (chunkPtsUs: number[]) => {
    const normalizer = new Mp4TimestampNormalizer(8);
    const target = new Mp4Target();
    const muxer = new Mp4Muxer({
      target,
      video: { codec: 'avc', width: 640, height: 360, frameRate: 60 },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    const out: NormalizedMuxSample[] = [];
    for (let i = 0; i < chunkPtsUs.length; i++) {
      normalizer.recordSubmittedTimestamp(Math.round((i * 1_000_000) / 60));
    }

    for (let i = 0; i < chunkPtsUs.length; i++) {
      const normalized = normalizer.pushChunk({
        data: new Uint8Array([0, 0, 0, 1, 0x65]),
        type: i === 0 ? 'key' : 'delta',
        timestampUs: chunkPtsUs[i],
        durationUs: 16667,
        meta:
          i === 0
            ? {
                decoderConfig: {
                  codec: 'avc1.4d002a',
                  codedWidth: 640,
                  codedHeight: 360,
                },
              }
            : undefined,
      });
      for (const s of normalized) {
        out.push(s);
        muxer.addVideoChunkRaw(
          s.data,
          s.type,
          s.timestampUs,
          s.durationUs,
          s.meta,
          s.compositionTimeOffsetUs
        );
      }
    }

    for (const s of normalizer.flush()) {
      out.push(s);
      muxer.addVideoChunkRaw(
        s.data,
        s.type,
        s.timestampUs,
        s.durationUs,
        s.meta,
        s.compositionTimeOffsetUs
      );
    }

    muxer.finalize();
    assert.ok(target.buffer.byteLength > 0);
    return out;
  };

  // Exact reported browser B-frame + non-zero first DTS sequence (60fps)
  const bFrameSamples = runSequence([
    16667, 50001, 33334, 83335, 66668, 116669, 100002, 150003, 133336, 183337,
  ]);
  assert.equal(bFrameSamples[0].decodeTimestampUs, 0);
  for (let i = 1; i < bFrameSamples.length; i++) {
    assert.ok(bFrameSamples[i].decodeTimestampUs > bFrameSamples[i - 1].decodeTimestampUs);
    assert.ok(bFrameSamples[i].compositionTimeOffsetUs >= 0);
  }

  // Unshifted B-frame sequence (I P B P B)
  const unshiftedBFrames = runSequence([0, 33333, 16667, 66667, 50000]);
  assert.equal(unshiftedBFrames[0].decodeTimestampUs, 0);
  for (const s of unshiftedBFrames) {
    assert.ok(s.compositionTimeOffsetUs >= 0);
  }

  // Standard monotonic non-zero offset sequence
  const offsetMonotonic = runSequence([16667, 33334, 50001, 66668]);
  assert.equal(offsetMonotonic.length, 4);
  assert.equal(offsetMonotonic[0].compositionTimeOffsetUs, 0);
});

test('audioMix computes LUFS, normalizes to -14 LUFS with -1 dBTP ceiling, mixes timeline tracks, and encodes WAV', async () => {
  const sr = 48000;
  const len = sr; // 1 second
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const val = Math.sin(2 * Math.PI * 440 * (i / sr)) * 0.08;
    left[i] = val;
    right[i] = val;
  }

  const initialLufs = computeIntegratedLufs(left, right, sr);
  assert.ok(initialLufs < -16 && initialLufs > -40);

  const normStats = applyLufsNormalization(left, right, sr, -14);
  assert.ok(Math.abs(normStats.outputLufs - (-14)) < 1.2);
  for (let i = 0; i < len; i++) {
    assert.ok(Math.abs(left[i]) <= 0.98 && Math.abs(right[i]) <= 0.98);
  }

  const proj = createInitialProject();
  const audioAsset = proj.mediaBin.find((m) => m.kind === 'audio' && m.hasAudio);
  assert.ok(audioAsset);
  const decoded = new Map([
    [
      audioAsset.id,
      {
        left: new Float32Array(sr).fill(0.2),
        right: new Float32Array(sr).fill(0.2),
        sampleRate: sr,
      },
    ],
  ]);
  const mixed = mixProjectAudioBuffers(proj, 2000, decoded, sr);
  assert.equal(mixed.left.length, sr * 2);

  const wavBlob = encodeWavFromStereoPcm(mixed.left, mixed.right, sr);
  assert.equal(wavBlob.type, 'audio/wav');
  const header = new Uint8Array(await wavBlob.slice(0, 12).arrayBuffer());
  assert.equal(String.fromCharCode(...header.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...header.slice(8, 12)), 'WAVE');
});

test('encodeGif89a outputs valid GIF89a header, Netscape loop block, LZW image data, and trailer', () => {
  const w = 16;
  const h = 16;
  const frame1 = new Uint8ClampedArray(w * h * 4);
  const frame2 = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    frame1[i * 4] = 245;
    frame1[i * 4 + 1] = 158;
    frame1[i * 4 + 2] = 11;
    frame1[i * 4 + 3] = 255;

    frame2[i * 4] = 34;
    frame2[i * 4 + 1] = 197;
    frame2[i * 4 + 2] = 94;
    frame2[i * 4 + 3] = 255;
  }

  const gif = encodeGif89a(
    [
      { width: w, height: h, data: frame1 },
      { width: w, height: h, data: frame2 },
    ],
    10
  );
  assert.equal(String.fromCharCode(...gif.slice(0, 6)), 'GIF89a');
  assert.equal(gif[gif.length - 1], 0x3b);
  assert.ok(gif.length > 800);
});

test('applyEffectChainToClip applies color grade and multi-effect chain in replace and append modes', () => {
  const proj = createInitialProject();
  const baseClip = proj.clips[0];
  const tealAmber = EFFECT_CHAIN_PRESETS.find((p) => p.id === 'chain_teal_amber')!;
  const vhsGlitch = EFFECT_CHAIN_PRESETS.find((p) => p.id === 'chain_vhs_glitch')!;

  const replaced = applyEffectChainToClip(baseClip, tealAmber, 'replace');
  assert.equal(replaced.color.lutId, 'lut_teal_amber');
  assert.equal(replaced.color.contrast, 16);
  assert.equal(replaced.effects.length, 2);
  assert.equal(replaced.effects[0].kind, 'vignette');
  assert.equal(replaced.effects[1].kind, 'grain');

  const stacked = applyEffectChainToClip(replaced, vhsGlitch, 'append');
  assert.equal(stacked.effects.length, 5);
  assert.equal(stacked.color.lutId, 'lut_teal_amber');
  assert.equal(stacked.color.contrast, 22);
});

test('applyChromaKeyToRgba removes green and blue screen backdrops and suppresses channel spill', () => {
  // Green screen: [green backdrop, foreground skin, green-tinted spill edge]
  const greenPixels = new Uint8ClampedArray([
    34, 197, 94, 255,
    210, 155, 130, 255,
    110, 175, 110, 255,
  ]);
  applyChromaKeyToRgba(greenPixels, 3, 1, {
    mode: 'chroma',
    chromaColor: '#22c55e',
    tolerance: 45,
    spillSuppression: 1,
    edgeFeather: 2,
  });
  assert.equal(greenPixels[3], 0); // green backdrop keyed out
  assert.equal(greenPixels[7], 255); // foreground preserved
  assert.ok(greenPixels[9] < 175); // green spill suppressed on third pixel

  // Blue screen: [blue backdrop, foreground warm object, blue-tinted spill pixel]
  const bluePixels = new Uint8ClampedArray([
    37, 99, 235, 255,
    220, 140, 80, 255,
    110, 115, 165, 255,
  ]);
  applyChromaKeyToRgba(bluePixels, 3, 1, {
    mode: 'chroma',
    chromaColor: '#2563eb',
    tolerance: 45,
    spillSuppression: 1,
    edgeFeather: 2,
  });
  assert.equal(bluePixels[3], 0); // blue backdrop keyed out
  assert.equal(bluePixels[7], 255); // foreground preserved
  assert.ok(bluePixels[10] < 165); // blue spill suppressed
});

test('transitions helpers find adjacent pairs, apply/clear seam transitions, and compute dissolve/wipe/slide states', () => {
  const proj = createInitialProject();
  const pairs = findAdjacentClipPairs(proj.clips);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].fromClip.id, 'clip_city_1');
  assert.equal(pairs[0].toClip.id, 'clip_coastal_2');
  assert.equal(pairs[0].cutTimeMs, 4200);

  const nearest = findNearestAdjacentPairAtTime(proj.clips, 'track_v1', 4350);
  assert.ok(nearest);
  assert.equal(nearest.toClip.id, 'clip_coastal_2');

  const withWipe = applyTransitionBetweenClips(
    proj.clips,
    'clip_city_1',
    'clip_coastal_2',
    'wipe-left',
    750
  );
  const updatedTo = withWipe.find((c) => c.id === 'clip_coastal_2')!;
  assert.equal(updatedTo.transitionIn, 'wipe-left');
  assert.equal(updatedTo.transitionDurationMs, 750);

  // Non-adjacent track clips should be left unchanged
  const unchanged = applyTransitionBetweenClips(
    proj.clips,
    'clip_city_1',
    'clip_studio_v2',
    'slide-left',
    500
  );
  assert.equal(
    unchanged.find((c) => c.id === 'clip_studio_v2')!.transitionIn,
    'slide-left'
  );

  // Compositing math checks at midpoint (p = 0.5)
  const wipeOut = computeTransitionCompositing('wipe-left', 0.5, 'outgoing', 1280, 720);
  const wipeIn = computeTransitionCompositing('wipe-left', 0.5, 'incoming', 1280, 720);
  assert.equal(wipeOut.alphaMultiplier, 1);
  assert.deepEqual(wipeIn.clipRect, { x: 0, y: 0, w: 640, h: 720 });

  const slideOut = computeTransitionCompositing('slide-left', 0.5, 'outgoing', 1000, 500);
  const slideIn = computeTransitionCompositing('slide-left', 0.5, 'incoming', 1000, 500);
  assert.equal(slideOut.offsetX, -500);
  assert.equal(slideIn.offsetX, 500);

  const slideRightOut = computeTransitionCompositing('slide-right', 0.5, 'outgoing', 1000, 500);
  const slideRightIn = computeTransitionCompositing('slide-right', 0.5, 'incoming', 1000, 500);
  assert.equal(slideRightOut.offsetX, 500);
  assert.equal(slideRightIn.offsetX, -500);

  const fadeOutEarly = computeTransitionCompositing('fade-black', 0.25, 'outgoing', 1280, 720);
  const fadeInEarly = computeTransitionCompositing('fade-black', 0.25, 'incoming', 1280, 720);
  assert.equal(fadeOutEarly.alphaMultiplier, 0.5);
  assert.equal(fadeInEarly.alphaMultiplier, 0);

  // buildRenderGraph emits paired outgoing + incoming nodes inside transition window & deduplicates seam
  const wipeProj = { ...proj, clips: withWipe };
  const seamGraph = buildRenderGraph(wipeProj, 4200);
  const seamV1 = seamGraph.nodes.filter((n) => n.trackId === 'track_v1');
  assert.equal(seamV1.length, 2);
  assert.equal(seamV1[0].clipId, 'clip_city_1');
  assert.equal(seamV1[0].transitionRole, 'outgoing');
  assert.equal(seamV1[1].clipId, 'clip_coastal_2');
  assert.equal(seamV1[1].transitionRole, 'incoming');
  assert.equal(seamV1[1].transitionKind, 'wipe-left');

  const midGraph = buildRenderGraph(wipeProj, 4575);
  const midV1 = midGraph.nodes.filter((n) => n.trackId === 'track_v1');
  assert.equal(midV1.length, 2);
  assert.equal(midV1[0].transitionRole, 'outgoing');
  assert.equal(midV1[1].transitionRole, 'incoming');
  assert.ok(Math.abs(midV1[1].transitionProgress - 0.5) < 0.01);
});

test('proxy qualification detects 4K/high-bitrate assets, scales to 540p, and bypasses proxies during export', () => {
  // 25 MB across 5s = 40 Mbps
  assert.equal(estimateAssetBitrateMbps(25_000_000, 5000), 40);
  assert.equal(estimateAssetBitrateMbps(0, 5000), 0);

  // 4K UHD video qualifies
  assert.equal(
    isHighBitrateOr4KAsset({ kind: 'video', width: 3840, height: 2160, estimatedBitrateMbps: 12 }),
    true
  );
  // High-bitrate 1080p video (>= 20 Mbps) qualifies
  assert.equal(
    isHighBitrateOr4KAsset({ kind: 'video', width: 1920, height: 1080, estimatedBitrateMbps: 35 }),
    true
  );
  // Standard lightweight 1080p clip does not trigger auto proxy
  assert.equal(
    isHighBitrateOr4KAsset({
      kind: 'video',
      width: 1920,
      height: 1080,
      estimatedBitrateMbps: 8,
      fileSizeBytes: 5_000_000,
    }),
    false
  );
  // 4K still image qualifies; audio never qualifies
  assert.equal(isHighBitrateOr4KAsset({ kind: 'image', width: 4096, height: 2160 }), true);
  assert.equal(isHighBitrateOr4KAsset({ kind: 'audio', width: 0, height: 0 }), false);

  // 16:9 4K -> 960x540; 9:16 4K -> 540x960
  assert.deepEqual(computeProxyDimensions(3840, 2160), { width: 960, height: 540 });
  assert.deepEqual(computeProxyDimensions(2160, 3840), { width: 540, height: 960 });

  const proxiedAsset = { proxyGenerated: true, proxyUrl: 'blob:http://localhost:3000/proxy-540p' };
  assert.equal(shouldUseProxyPlayback(proxiedAsset, 'auto', false), true);
  assert.equal(shouldUseProxyPlayback(proxiedAsset, 'off', false), false);
  // Exports pass preferOriginalSource = true so full-res source is always preserved
  assert.equal(shouldUseProxyPlayback(proxiedAsset, 'always', true), false);
});

test('computeKeyframeMotionVector derives per-frame directional vectors across keyframes and populates renderGraph', () => {
  const proj = createInitialProject();
  const baseClip = proj.clips[0];

  // Static clip without multi-keyframe transform motion returns 0 velocity and single pass
  const staticClip = { ...baseClip, keyframes: {} };
  const staticVec = computeKeyframeMotionVector(staticClip, 500, 1920, 1080, 30, 0.75);
  assert.equal(staticVec.hasKeyframeMotion, false);
  assert.equal(staticVec.magnitudePx, 0);
  assert.equal(staticVec.samples.length, 1);

  // Linear horizontal + vertical pan: x from -0.25 to +0.25 over 1000ms at 30fps, intensity 0.5 (1x shutter)
  // Expect dxPerFrame = (0.5 / 30) * 1920 = 32 px/frame
  const panClip = {
    ...baseClip,
    durationMs: 1000,
    keyframes: {
      x: [
        { id: 'kx1', timeMs: 0, value: -0.25, easing: 'linear' as const },
        { id: 'kx2', timeMs: 1000, value: 0.25, easing: 'linear' as const },
      ],
      y: [
        { id: 'ky1', timeMs: 0, value: 0, easing: 'linear' as const },
        { id: 'ky2', timeMs: 1000, value: 0, easing: 'linear' as const },
      ],
    },
  };
  const linearVec = computeKeyframeMotionVector(panClip, 500, 1920, 1080, 30, 0.5);
  assert.equal(linearVec.hasKeyframeMotion, true);
  assert.ok(Math.abs(linearVec.dxPx - 32) < 0.2);
  assert.ok(Math.abs(linearVec.dyPx) < 0.01);
  assert.equal(linearVec.angleDeg, 0);
  assert.equal(linearVec.samples.length, 16);
  const weightSum = linearVec.samples.reduce((s, t) => s + t.weight, 0);
  assert.ok(Math.abs(weightSum - 1) < 1e-6);
  // Moderate velocity (intensity 0.25 -> 16 px/f <= 28) uses 8 taps
  const moderateVec = computeKeyframeMotionVector(panClip, 500, 1920, 1080, 30, 0.25);
  assert.equal(moderateVec.samples.length, MOTION_BLUR_TAP_COUNT);

  // Eased curve + rotation/scale: peak velocity at 500ms must exceed velocity near 30ms endpoint
  const easedClip = {
    ...baseClip,
    durationMs: 1000,
    keyframes: {
      x: [
        { id: 'ex1', timeMs: 0, value: -0.3, easing: 'easeInOut' as const },
        { id: 'ex2', timeMs: 1000, value: 0.3, easing: 'linear' as const },
      ],
      rotationDeg: [
        { id: 'er1', timeMs: 0, value: -30, easing: 'easeInOut' as const },
        { id: 'er2', timeMs: 1000, value: 30, easing: 'linear' as const },
      ],
    },
  };
  const edgeVec = computeKeyframeMotionVector(easedClip, 40, 1920, 1080, 30, 0.75);
  const midVec = computeKeyframeMotionVector(easedClip, 500, 1920, 1080, 30, 0.75);
  assert.ok(midVec.magnitudePx > edgeVec.magnitudePx * 3);
  assert.ok(midVec.dRotationDeg > 1);
  assert.ok(midVec.bridgeBlurPx > 0);

  // buildRenderGraph attaches motionVector only when motion-blur effect is enabled
  const mbProj = {
    ...proj,
    clips: proj.clips.map((c) =>
      c.id === 'clip_city_1'
        ? {
            ...panClip,
            effects: [
              ...c.effects,
              {
                id: 'fx_mb_test',
                kind: 'motion-blur' as const,
                label: 'Directional Motion Blur',
                enabled: true,
                intensity: 0.5,
              },
            ],
          }
        : c
    ),
  };
  const graph = buildRenderGraph(mbProj, 500);
  const node = graph.nodes.find((n) => n.clipId === 'clip_city_1')!;
  assert.ok(node.motionVector);
  assert.ok(Math.abs(node.motionVector.dxPx - 32) < 0.2);
});

test('mask path geometry generates rectangular/elliptical path points, Bezier tangents, and renderGraph nodes', () => {
  // Rectangle creates 4 corner path points
  const rectPts = createMaskPointsFromBounds('rectangle', 0.2, 0.25, 0.8, 0.75);
  assert.equal(rectPts.length, 4);
  assert.deepEqual(
    rectPts.map((p) => [Number(p.x.toFixed(2)), Number(p.y.toFixed(2))]),
    [
      [0.2, 0.25],
      [0.8, 0.25],
      [0.8, 0.75],
      [0.2, 0.75],
    ]
  );
  assert.equal(isPointInMaskPolygon(0.5, 0.5, rectPts), true);
  assert.equal(isPointInMaskPolygon(0.1, 0.5, rectPts), false);

  const expandedRect = insertMaskPointOnLongestEdge(rectPts);
  assert.equal(expandedRect.length, 5);

  // Ellipse creates 4 cardinal points with exact cubic Bezier curve segments
  const ellipsePts = createMaskPointsFromBounds('ellipse', 0.2, 0.2, 0.8, 0.8);
  assert.equal(ellipsePts.length, 4);
  const ellipseMask = {
    shape: 'ellipse' as const,
    mode: 'hide' as const,
    featherPx: 12,
    opacity: 1,
    points: ellipsePts,
  };
  const segs = computeMaskSegments(ellipseMask, 1000, 1000, true);
  assert.ok(segs);
  assert.equal(segs.segments.length, 4);
  assert.equal(segs.segments[0].kind, 'cubic');
  const svgD = buildSvgMaskPath(ellipseMask, 1920, 1080);
  assert.ok(svgD.startsWith('M '));
  assert.ok(svgD.includes(' C '));
  assert.ok(svgD.endsWith('Z'));

  // Inverse projection under 90-degree rotated, translated, scaled clip
  const unproj = projectToClipNormalized(
    1920 * 0.5,
    1080 * 0.5 + 108,
    { x: 0, y: 0, scale: 1, rotationDeg: 90 },
    1920,
    1080
  );
  // 90 deg rotation maps clip +X (right) to screen +Y (down), so +108px Y maps to u > 0.5, v = 0.5
  assert.ok(unproj.u > 0.54 && unproj.u < 0.57);
  assert.ok(Math.abs(unproj.v - 0.5) < 0.005);

  // Legacy maskShape fallback & buildRenderGraph propagation
  const legacyResolved = resolveClipMask({ maskShape: 'ellipse', maskFeather: 8 });
  assert.equal(legacyResolved.shape, 'ellipse');
  assert.equal(legacyResolved.points.length, 4);
  assert.equal(legacyResolved.featherPx, 8);

  const proj = createInitialProject();
  const maskedProj = {
    ...proj,
    clips: proj.clips.map((c) =>
      c.id === 'clip_city_1'
        ? {
            ...c,
            transform: {
              ...c.transform,
              maskShape: 'ellipse' as const,
              maskFeather: 12,
              mask: ellipseMask,
            },
          }
        : c
    ),
  };
  const graph = buildRenderGraph(maskedProj, 500);
  const node = graph.nodes.find((n) => n.clipId === 'clip_city_1')!;
  assert.equal(node.transform.mask?.mode, 'hide');
  assert.equal(node.transform.mask?.points.length, 4);
});

test('transformGizmo computes clip bounds, center/safe-zone snapping, cardinal/15-deg rotation, foreground hit-test, and keyframed edits', () => {
  const proj = createInitialProject();
  const titleClip = proj.clips.find((c) => c.id === 'clip_title_1')!;
  const videoClip = proj.clips.find((c) => c.id === 'clip_city_1')!;

  // 1. Text clip gizmo box sits at y = 0.25 -> cy = 810 on 1920x1080
  const titleBox = computeClipGizmoBox(titleClip, 700, 1920, 1080, 620);
  assert.equal(titleBox.isText, true);
  assert.equal(titleBox.cx, 960);
  assert.equal(titleBox.cy, 810);
  assert.ok(titleBox.scaledW >= 620 && titleBox.scaledW <= 1920 * 0.88);

  // 2. Hit testing at playhead=1000ms prioritizes foreground title over background video
  const hitTitle = hitTestClipAtPoint(
    proj.clips,
    proj.tracks,
    1000,
    960,
    810,
    1920,
    1080,
    () => 620
  );
  assert.equal(hitTitle?.id, 'clip_title_1');

  const hitBgVideo = hitTestClipAtPoint(
    proj.clips,
    proj.tracks,
    1000,
    960,
    200,
    1920,
    1080,
    () => 620
  );
  assert.equal(hitBgVideo?.id, 'clip_city_1');

  // 3. Center X & Center Y snap guides lock within threshold
  const centerSnap = snapClipTranslation({
    candidateCx: 960 + 8,
    candidateCy: 540 - 7,
    scaledW: 400,
    scaledH: 90,
    rotationDeg: 0,
    width: 1920,
    height: 1080,
    safeZone: 'none',
    snapEnabled: true,
  });
  assert.equal(centerSnap.snappedCx, 960);
  assert.equal(centerSnap.snappedCy, 540);
  assert.deepEqual(
    centerSnap.activeGuides.map((g) => g.label),
    ['Center X', 'Center Y']
  );

  // 4. TikTok Safe Zone snaps clip top edge to 12% vertical safe margin
  const safeTopY = 1080 * 0.12;
  const safeSnap = snapClipTranslation({
    candidateCx: 600,
    candidateCy: safeTopY + 50 + 6,
    scaledW: 300,
    scaledH: 100,
    rotationDeg: 0,
    width: 1920,
    height: 1080,
    safeZone: 'tiktok',
    snapEnabled: true,
  });
  assert.equal(safeSnap.snappedCy, safeTopY + 50);
  assert.ok(safeSnap.activeGuides.some((g) => g.label === 'Safe Top'));

  // 5. Cardinal & 15-deg Shift rotation snapping
  assert.equal(snapClipRotation(1.8, false, true).angleDeg, 0);
  assert.equal(snapClipRotation(-88.2, false, true).angleDeg, -90);
  assert.equal(snapClipRotation(37, true, true).angleDeg, 30);
  assert.equal(snapClipRotation(41, true, true).angleDeg, 45);

  // 6. Keyframed property update writes a keyframe when keyframes exist, and updates static otherwise
  const updatedKeyframed = applyTransformKeyframedUpdate(videoClip, 2100, {
    scale: 1.25,
    x: 0.12,
  });
  assert.equal(updatedKeyframed.transform.scale, 1.25);
  assert.equal(updatedKeyframed.transform.x, 0.12);
  assert.ok(updatedKeyframed.keyframes.scale!.some((k) => k.timeMs === 2100 && k.value === 1.25));
  assert.equal(updatedKeyframed.keyframes.x, undefined);
});

test('audio fade envelopes clamp overlap and mixProjectAudioBuffers applies master bus gain and mute', () => {
  const clamped = clampClipFades(3000, 3000, 2000);
  assert.equal(clamped.fadeInMs, 1000);
  assert.equal(clamped.fadeOutMs, 1000);
  assert.equal(computeFadeEnvelope(0, 2000, 1000, 1000), 0);
  assert.equal(computeFadeEnvelope(500, 2000, 1000, 1000), 0.5);
  assert.equal(computeFadeEnvelope(1000, 2000, 1000, 1000), 1);
  assert.equal(computeFadeEnvelope(1500, 2000, 1000, 1000), 0.5);
  assert.equal(computeFadeEnvelope(2000, 2000, 1000, 1000), 0);

  const sampleRate = 8000;
  const proj = createInitialProject();
  const audioClip = proj.clips.find((c) => {
    const tr = proj.tracks.find((t) => t.id === c.trackId);
    const asset = proj.mediaBin.find((m) => m.id === c.mediaId);
    return tr && tr.kind === 'audio' && asset?.hasAudio;
  });
  assert.ok(audioClip);
  proj.clips = [
    {
      ...audioClip,
      startMs: 0,
      durationMs: 1000,
      sourceInMs: 0,
      sourceOutMs: 1000,
      audio: { ...audioClip.audio, volumeDb: 0, fadeInMs: 0, fadeOutMs: 0, duckTarget: false },
    },
  ];
  proj.tracks = proj.tracks.map((t) =>
    t.id === audioClip.trackId ? { ...t, volumeDb: 0, pan: 0, muted: false, solo: false } : t
  );

  const tone = new Float32Array(sampleRate).fill(0.5);
  const decoded = new Map([
    [audioClip.mediaId, { left: tone, right: tone, sampleRate }],
  ]);

  proj.settings.masterVolumeDb = 0;
  proj.settings.masterMuted = false;
  const unity = mixProjectAudioBuffers(proj, 1000, decoded, sampleRate);
  const midIdx = Math.floor(sampleRate / 2);
  assert.ok(unity.left[midIdx] > 0.45);

  proj.settings.masterVolumeDb = -6;
  const atten = mixProjectAudioBuffers(proj, 1000, decoded, sampleRate);
  const ratio = atten.left[midIdx] / unity.left[midIdx];
  assert.ok(Math.abs(ratio - Math.pow(10, -6 / 20)) < 0.02);

  proj.settings.masterMuted = true;
  const muted = mixProjectAudioBuffers(proj, 1000, decoded, sampleRate);
  assert.equal(muted.left[midIdx], 0);
  assert.equal(muted.right[midIdx], 0);

  const sanitized = validateAndSanitizeProject({
    ...proj,
    settings: { ...proj.settings, masterVolumeDb: 18, masterMuted: true },
  });
  assert.equal(sanitized.settings.masterVolumeDb, 12);
  assert.equal(sanitized.settings.masterMuted, true);
});

test('snapKeyframeTimeMs snaps magnetically to playhead, markers, other keyframes, and clip edges', () => {
  const proj = createInitialProject();
  const baseClip = proj.clips[0];
  const otherClip = {
    ...proj.clips[1],
    id: 'clip_sync_other',
    label: 'B-Roll',
    startMs: 500,
    durationMs: 3000,
    keyframes: {
      opacity: [
        { id: 'kf_sync_1', timeMs: 1200, value: 1, easing: 'linear' as const },
      ],
    },
  };
  const clip = {
    ...baseClip,
    id: 'clip_kf_drag',
    startMs: 1000,
    durationMs: 4000,
    keyframes: {
      scale: [
        { id: 'kf_orig', timeMs: 500, value: 1, easing: 'linear' as const },
        { id: 'kf_self_other', timeMs: 2500, value: 1.4, easing: 'linear' as const },
      ],
    },
  };
  const markers = [
    { id: 'mk_1', timeMs: 2000, label: 'Beat Drop', kind: 'beat' as const, color: '#f59e0b' },
  ];

  // Snaps to cross-clip keyframe at global 1700ms (local 700ms)
  const kfSnap = snapKeyframeTimeMs({
    candidateLocalMs: 760,
    clipId: clip.id,
    clipStartMs: clip.startMs,
    clipDurationMs: clip.durationMs,
    origKfTimeMs: 500,
    clips: [clip, otherClip],
    markers,
    playheadMs: 4800,
    thresholdMs: 100,
  });
  assert.equal(kfSnap.snappedLocalMs, 700);
  assert.equal(kfSnap.snappedGlobalMs, 1700);
  assert.equal(kfSnap.target?.source, 'keyframe');

  // Snaps to marker at global 2000ms (local 1000ms)
  const markerSnap = snapKeyframeTimeMs({
    candidateLocalMs: 1050,
    clipId: clip.id,
    clipStartMs: clip.startMs,
    clipDurationMs: clip.durationMs,
    origKfTimeMs: 500,
    clips: [clip, otherClip],
    markers,
    playheadMs: 4800,
    thresholdMs: 100,
  });
  assert.equal(markerSnap.snappedLocalMs, 1000);
  assert.equal(markerSnap.target?.source, 'marker');
  assert.equal(markerSnap.target?.label, 'Beat Drop');

  // Playhead wins priority tie-break against marker at exact same time
  const tieSnap = snapKeyframeTimeMs({
    candidateLocalMs: 1020,
    clipId: clip.id,
    clipStartMs: clip.startMs,
    clipDurationMs: clip.durationMs,
    origKfTimeMs: 500,
    clips: [clip, otherClip],
    markers,
    playheadMs: 2000,
    thresholdMs: 100,
  });
  assert.equal(tieSnap.snappedGlobalMs, 2000);
  assert.equal(tieSnap.target?.source, 'playhead');

  // Snaps to clip edge at local 0ms (global 1000ms)
  const edgeSnap = snapKeyframeTimeMs({
    candidateLocalMs: 60,
    clipId: clip.id,
    clipStartMs: clip.startMs,
    clipDurationMs: clip.durationMs,
    origKfTimeMs: 500,
    clips: [clip, otherClip],
    markers,
    playheadMs: 4800,
    thresholdMs: 100,
  });
  assert.equal(edgeSnap.snappedLocalMs, 0);
  assert.equal(edgeSnap.target?.source, 'clip-edge');

  // Does not snap to itself when returning near origKfTimeMs
  const selfSkip = snapKeyframeTimeMs({
    candidateLocalMs: 520,
    clipId: clip.id,
    clipStartMs: clip.startMs,
    clipDurationMs: clip.durationMs,
    origKfTimeMs: 500,
    clips: [clip, otherClip],
    markers,
    playheadMs: 4800,
    thresholdMs: 100,
  });
  assert.equal(selfSkip.target, null);
});

test('snapClipEdgeOrMoveMs handles dual-edge move snaps, trim snaps, and track compatibility', () => {
  const proj = createInitialProject();
  const anchor = {
    ...proj.clips[0],
    id: 'clip_anchor',
    label: 'Intro',
    startMs: 4000,
    durationMs: 2000,
    keyframes: {},
  };
  const moving = {
    ...proj.clips[1],
    id: 'clip_moving',
    label: 'Main',
    startMs: 1000,
    durationMs: 1500,
    keyframes: {},
  };

  // Moving clip's END edge (2440 + 1500 = 3940) snaps to anchor's START edge (4000)
  const endEdgeSnap = snapClipEdgeOrMoveMs({
    mode: 'move',
    candidateStartMs: 2440,
    clipDurationMs: moving.durationMs,
    ignoreClipId: moving.id,
    clips: [anchor, moving],
    markers: [],
    playheadMs: 9000,
    thresholdMs: 100,
  });
  assert.equal(endEdgeSnap.snappedStartMs, 2500);
  assert.equal(endEdgeSnap.snappedEdgeMs, 4000);
  assert.equal(endEdgeSnap.guide?.source, 'clip-edge');

  // Trim-right snaps end edge to playhead at 3000ms
  const trimRightSnap = snapClipEdgeOrMoveMs({
    mode: 'trim-right',
    candidateStartMs: 1000,
    clipDurationMs: 2060,
    ignoreClipId: moving.id,
    clips: [anchor, moving],
    markers: [],
    playheadMs: 3000,
    thresholdMs: 100,
  });
  assert.equal(trimRightSnap.snappedEdgeMs, 3000);
  assert.equal(trimRightSnap.guide?.source, 'playhead');

  // Cross-track compatibility enforces matching kind and unlocked state
  const videoTrack = { ...proj.tracks.find((t) => t.kind === 'video')!, locked: false };
  const audioTrack = { ...proj.tracks.find((t) => t.kind === 'audio')!, locked: false };
  assert.equal(isTrackCompatibleForClip('video', videoTrack), true);
  assert.equal(isTrackCompatibleForClip('video', { ...videoTrack, locked: true }), false);
  assert.equal(isTrackCompatibleForClip('video', audioTrack), false);
});

test('sampleClipWaveformBars trims to source window, reverses, and applies fade envelopes', () => {
  const peaks = [0.2, 0.4, 0.6, 0.8, 1.0, 0.8, 0.6, 0.4];
  const trimmed = sampleClipWaveformBars({
    peaks,
    assetDurationMs: 8000,
    sourceInMs: 2000,
    sourceOutMs: 6000,
    clipDurationMs: 4000,
    fadeInMs: 0,
    fadeOutMs: 0,
    barCount: 4,
  });
  assert.deepEqual(trimmed, [0.6, 0.8, 1.0, 0.8]);

  const reversed = sampleClipWaveformBars({
    peaks,
    assetDurationMs: 8000,
    sourceInMs: 2000,
    sourceOutMs: 6000,
    clipDurationMs: 4000,
    fadeInMs: 0,
    fadeOutMs: 0,
    reversed: true,
    barCount: 4,
  });
  assert.deepEqual(reversed, [0.8, 1.0, 0.8, 0.6]);

  const faded = sampleClipWaveformBars({
    peaks: [1, 1, 1, 1],
    assetDurationMs: 4000,
    sourceInMs: 0,
    sourceOutMs: 4000,
    clipDurationMs: 4000,
    fadeInMs: 2000,
    fadeOutMs: 2000,
    barCount: 4,
  });
  assert.ok(faded[0] < faded[1]);
  assert.ok(faded[3] < faded[2]);
  assert.ok(Math.abs(faded[0] - 0.25) < 0.01);
  assert.ok(Math.abs(faded[3] - 0.25) < 0.01);
});

test('batch keyframe helpers clamp rigid deltas, retime/delete selected IDs, and select marquee rects', () => {
  // Clamps rigid group delta so relative spacing stays intact at both clip boundaries
  assert.equal(computeClampedBatchDeltaMs([400, 1200, 1800], -700, 3000), -400);
  assert.equal(computeClampedBatchDeltaMs([400, 1200, 1800], 1500, 3000), 1200);
  assert.equal(computeClampedBatchDeltaMs([400, 1200], 250, 3000), 250);

  const proj = createInitialProject();
  const baseClip = {
    ...proj.clips[0],
    durationMs: 4000,
    keyframes: {
      scale: [
        { id: 'kf_s1', timeMs: 500, value: 1, easing: 'linear' as const },
        { id: 'kf_s2', timeMs: 1500, value: 1.4, easing: 'easeOut' as const },
        { id: 'kf_s3', timeMs: 3200, value: 1.1, easing: 'linear' as const },
      ],
      opacity: [
        { id: 'kf_o1', timeMs: 500, value: 0, easing: 'easeIn' as const },
        { id: 'kf_o2', timeMs: 2500, value: 1, easing: 'linear' as const },
      ],
    },
  };

  // Retiming shifts selected IDs across properties rigidly while leaving unselected IDs untouched
  const retimed = retimeClipKeyframesBatch(
    baseClip,
    new Set(['kf_s1', 'kf_s2', 'kf_o1']),
    1000
  );
  assert.deepEqual(
    retimed.keyframes.scale?.map((k) => [k.id, k.timeMs]),
    [
      ['kf_s1', 1500],
      ['kf_s2', 2500],
      ['kf_s3', 3200],
    ]
  );
  assert.deepEqual(
    retimed.keyframes.opacity?.map((k) => [k.id, k.timeMs]),
    [
      ['kf_o1', 1500],
      ['kf_o2', 2500],
    ]
  );

  // Rigid clamping stops the whole batch at clip duration edge
  const clampedHigh = retimeClipKeyframesBatch(
    baseClip,
    new Set(['kf_s1', 'kf_s2']),
    5000
  );
  assert.deepEqual(
    clampedHigh.keyframes.scale?.map((k) => [k.id, k.timeMs]),
    [
      ['kf_s1', 3000],
      ['kf_s3', 3200],
      ['kf_s2', 4000],
    ]
  );

  // Batch delete removes only targeted IDs
  const deleted = deleteClipKeyframesBatch(baseClip, new Set(['kf_s2', 'kf_o1']));
  assert.deepEqual(
    deleted.keyframes.scale?.map((k) => k.id),
    ['kf_s1', 'kf_s3']
  );
  assert.deepEqual(
    deleted.keyframes.opacity?.map((k) => k.id),
    ['kf_o2']
  );

  // Marquee selection works regardless of drag direction
  const items = [
    { id: 'a', x: 10, y: 10 },
    { id: 'b', x: 50, y: 40 },
    { id: 'c', x: 90, y: 80 },
  ];
  assert.deepEqual(
    selectItemsInRect(items, { x1: 60, y1: 50, x2: 5, y2: 5 }),
    ['a', 'b']
  );
  assert.deepEqual(
    selectItemsInRect(items, { x1: 45, y1: 35, x2: 95, y2: 85 }),
    ['b', 'c']
  );
});

test('work area helpers normalize I/O points, resolve export ranges, and offset audio mixdowns', () => {
  // Null or invalid work areas return null cleanly
  assert.equal(normalizeWorkArea(null, 5000, 10000), null);
  assert.equal(normalizeWorkArea(2000, null, 10000), null);
  assert.deepEqual(normalizeWorkArea(1500, 6200, 10000), { inMs: 1500, outMs: 6200 });

  // Setting In/Out maintains at least 100ms span and defaults opposite bound
  const fromIn = setWorkAreaPoint(null, null, 'in', 2000, 10000);
  assert.deepEqual(fromIn, { inMs: 2000, outMs: 10000 });
  const withOut = setWorkAreaPoint(fromIn.inMs, fromIn.outMs, 'out', 5500, 10000);
  assert.deepEqual(withOut, { inMs: 2000, outMs: 5500 });
  const pushedOut = setWorkAreaPoint(withOut.inMs, withOut.outMs, 'in', 8000, 10000);
  assert.deepEqual(pushedOut, { inMs: 8000, outMs: 8100 });

  // Export range resolution supports full, work-area, and custom modes
  assert.deepEqual(resolveExportRangeMs(10000, 2000, 5000, 'full'), {
    startMs: 0,
    endMs: 10000,
    durationMs: 10000,
    isSubRange: false,
    label: 'Full Timeline',
  });
  assert.deepEqual(resolveExportRangeMs(10000, 2000, 5000, 'work-area'), {
    startMs: 2000,
    endMs: 5000,
    durationMs: 3000,
    isSubRange: true,
    label: 'Work Area',
  });
  assert.deepEqual(resolveExportRangeMs(10000, null, null, 'custom', 3000, 4500), {
    startMs: 3000,
    endMs: 4500,
    durationMs: 1500,
    isSubRange: true,
    label: 'Custom Range',
  });

  // Audio mixdown honors startOffsetMs cleanly
  const proj = createInitialProject();
  const audioTrack = proj.tracks.find((t) => t.kind === 'audio')!;
  const audioAsset = proj.mediaBin.find((m) => m.kind === 'audio' && m.hasAudio)!;
  const sr = 1000;
  const offsetProj = {
    ...proj,
    tracks: proj.tracks.map((t) =>
      t.id === audioTrack.id ? { ...t, muted: false, solo: true, volumeDb: 0, pan: 0 } : { ...t, solo: false }
    ),
    clips: [
      {
        ...proj.clips[0],
        id: 'offset_clip',
        trackId: audioTrack.id,
        mediaId: audioAsset.id,
        startMs: 2000,
        durationMs: 3000,
        sourceInMs: 0,
        sourceOutMs: 3000,
        reversed: false,
        speed: { ...proj.clips[0].speed, rate: 1 },
        audio: { ...proj.clips[0].audio, volumeDb: 0, fadeInMs: 0, fadeOutMs: 0, duckTarget: false },
      },
    ],
    settings: { ...proj.settings, masterVolumeDb: 0, masterMuted: false },
  };
  const decoded = new Map([
    [audioAsset.id, { left: new Float32Array(sr * 3).fill(0.5), right: new Float32Array(sr * 3).fill(0.5), sampleRate: sr }],
  ]);
  const sliced = mixProjectAudioBuffers(offsetProj, 1000, decoded, sr, 2500);
  assert.equal(sliced.left.length, sr);
  assert.ok(sliced.left[0] > 0.35);

  // Non-looping GIF skips NETSCAPE2.0 extension
  const px = new Uint8ClampedArray(4 * 4 * 4).fill(128);
  const loopGif = encodeGif89a([{ width: 4, height: 4, data: px }], 10, true);
  const onceGif = encodeGif89a([{ width: 4, height: 4, data: px }], 10, false);
  assert.equal(loopGif.length - onceGif.length, 19);
});

test('3-band track EQ response, mixdown filtering, Enhance Speech, and smart ducking', () => {
  // 1. Frequency response curve checks
  assert.equal(computeEqResponseDb(60, 0, 0, 0), 0);
  assert.equal(computeEqResponseDb(1000, 0, 0, 0), 0);
  assert.equal(computeEqResponseDb(12000, 0, 0, 0), 0);

  const lowCut = computeEqResponseDb(40, -12, 0, 0);
  assert.ok(lowCut < -9, `Expected strong low cut at 40 Hz, got ${lowCut}`);
  const midBoost = computeEqResponseDb(1000, 0, 8, 0);
  assert.ok(midBoost > 7.5 && midBoost < 8.5, `Expected ~+8 dB at 1 kHz, got ${midBoost}`);
  const highBoost = computeEqResponseDb(14000, 0, 0, 12);
  assert.ok(highBoost > 9, `Expected strong high boost at 14 kHz, got ${highBoost}`);

  // 2. Mixdown applies per-track 3-band EQ & Enhance Speech shaping
  const sr = 48000;
  const makeSine = (freqHz: number, seconds = 0.5) => {
    const len = Math.floor(sr * seconds);
    const arr = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      arr[i] = 0.4 * Math.sin((2 * Math.PI * freqHz * i) / sr);
    }
    return { left: arr, right: new Float32Array(arr), sampleRate: sr };
  };
  const rmsTail = (buf: Float32Array) => {
    const start = Math.floor(buf.length * 0.4);
    let sumSq = 0;
    for (let i = start; i < buf.length; i++) sumSq += buf[i] * buf[i];
    return Math.sqrt(sumSq / (buf.length - start));
  };

  const base = createInitialProject();
  const audioTrack = base.tracks.find((t) => t.kind === 'audio')!;
  const audioAsset = base.mediaBin.find((m) => m.kind === 'audio')!;
  const audioClip = base.clips.find((c) => c.trackId === audioTrack.id)!;

  const makeTestProj = (opts: {
    eqLowDb?: number;
    eqHighDb?: number;
    enhanceSpeech?: boolean;
  }) => ({
    ...base,
    settings: { ...base.settings, masterVolumeDb: 0, masterMuted: false, autoDucking: false },
    tracks: base.tracks.map((t) =>
      t.id === audioTrack.id
        ? {
            ...t,
            muted: false,
            solo: true,
            volumeDb: 0,
            pan: 0,
            eqLowDb: opts.eqLowDb ?? 0,
            eqMidDb: 0,
            eqHighDb: opts.eqHighDb ?? 0,
          }
        : { ...t, solo: false }
    ),
    clips: [
      {
        ...audioClip,
        startMs: 0,
        durationMs: 500,
        sourceInMs: 0,
        sourceOutMs: 500,
        reversed: false,
        speed: { ...audioClip.speed, rate: 1 },
        audio: {
          ...audioClip.audio,
          volumeDb: 0,
          fadeInMs: 0,
          fadeOutMs: 0,
          duckTarget: false,
          enhanceSpeech: Boolean(opts.enhanceSpeech),
        },
      },
    ],
  });

  const lowMap = new Map([[audioAsset.id, makeSine(55, 0.5)]]);
  const flatLow = rmsTail(mixProjectAudioBuffers(makeTestProj({}), 500, lowMap, sr).left);
  const cutLow = rmsTail(mixProjectAudioBuffers(makeTestProj({ eqLowDb: -12 }), 500, lowMap, sr).left);
  assert.ok(cutLow < flatLow * 0.45, `Expected eqLowDb -12 to cut 55 Hz (${cutLow} vs ${flatLow})`);

  const highMap = new Map([[audioAsset.id, makeSine(10000, 0.5)]]);
  const flatHigh = rmsTail(mixProjectAudioBuffers(makeTestProj({}), 500, highMap, sr).left);
  const boostHigh = rmsTail(
    mixProjectAudioBuffers(makeTestProj({ eqHighDb: 12 }), 500, highMap, sr).left
  );
  assert.ok(boostHigh > flatHigh * 2.0, `Expected eqHighDb +12 to boost 10 kHz (${boostHigh} vs ${flatHigh})`);

  const rumbleMap = new Map([[audioAsset.id, makeSine(40, 0.5)]]);
  const flatRumble = rmsTail(mixProjectAudioBuffers(makeTestProj({}), 500, rumbleMap, sr).left);
  const enhRumble = rmsTail(
    mixProjectAudioBuffers(makeTestProj({ enhanceSpeech: true }), 500, rumbleMap, sr).left
  );
  assert.ok(
    enhRumble < flatRumble * 0.35,
    `Expected Enhance Speech high-pass to cut 40 Hz rumble (${enhRumble} vs ${flatRumble})`
  );

  const presMap = new Map([[audioAsset.id, makeSine(3200, 0.5)]]);
  const flatPres = rmsTail(mixProjectAudioBuffers(makeTestProj({}), 500, presMap, sr).left);
  const enhPres = rmsTail(
    mixProjectAudioBuffers(makeTestProj({ enhanceSpeech: true }), 500, presMap, sr).left
  );
  assert.ok(
    enhPres > flatPres * 1.3,
    `Expected Enhance Speech presence to boost 3.2 kHz (${enhPres} vs ${flatPres})`
  );

  // 3. Smart auto-ducking ducks only during overlapping audible non-ducked voice/audio clips
  const duckProj = {
    ...base,
    settings: { ...base.settings, autoDucking: true },
  };
  const musicClip = duckProj.clips.find((c) => c.trackId === 'track_a1')!;
  const intervals = computeDuckIntervals(duckProj, musicClip);
  assert.equal(intervals.length, 1);
  assert.deepEqual(intervals[0], [8400, 11600]);
  assert.equal(isClipDuckedAtTime(duckProj, musicClip, 1500), false);
  assert.equal(isClipDuckedAtTime(duckProj, musicClip, 5000), false);
  assert.equal(isClipDuckedAtTime(duckProj, musicClip, 9500), true);
  assert.ok(DUCK_GAIN_SCALE < 0.5 && DUCK_GAIN_SCALE > 0.2);

  // 4. validateAndSanitizeProject clamps out-of-range EQ values
  const dirty = structuredClone(base);
  dirty.tracks[0].eqLowDb = 99;
  dirty.tracks[0].eqMidDb = -42;
  dirty.tracks[0].eqHighDb = Number.NaN;
  const sanitized = validateAndSanitizeProject(dirty);
  assert.ok(sanitized);
  assert.equal(sanitized.tracks[0].eqLowDb, 12);
  assert.equal(sanitized.tracks[0].eqMidDb, -12);
  assert.equal(sanitized.tracks[0].eqHighDb, 0);
});

test('speed ramp curve helpers, nonlinear source mapping, and audio mixdown integration', () => {
  const baseSpeed = {
    rate: 1,
    pitchCorrection: true,
    interpolation: 'blend' as const,
    curvePoints: [],
  };

  // Inserting onto constant 1x seeds endpoints [0, 1] plus interior point
  const ins1 = insertSpeedCurvePoint(baseSpeed, 0.4, 2.5);
  assert.equal(ins1.points.length, 3);
  assert.equal(ins1.activeIndex, 1);
  assert.equal(ins1.points[0].tNorm, 0);
  assert.equal(ins1.points[1].tNorm, 0.4);
  assert.equal(ins1.points[1].rate, 2.5);
  assert.equal(ins1.points[2].tNorm, 1);

  // Endpoints remain pinned and interior points cannot cross neighbors
  const movedEndpoint = moveSpeedCurvePoint(ins1.points, 0, 0.25, 3.0);
  assert.equal(movedEndpoint[0].tNorm, 0);
  assert.equal(movedEndpoint[0].rate, 3.0);

  const movedInterior = moveSpeedCurvePoint(movedEndpoint, 1, 1.0, 0.5);
  assert.ok(movedInterior[1].tNorm > 0 && movedInterior[1].tNorm < 1);
  assert.equal(movedInterior[1].rate, 0.5);

  // Deleting an interior point drops back cleanly; deleting endpoint is a no-op
  const afterEndpointDel = deleteSpeedCurvePoint(movedInterior, 0);
  assert.equal(afterEndpointDel.length, 3);
  const afterInteriorDel = deleteSpeedCurvePoint(movedInterior, 1);
  assert.equal(afterInteriorDel.length, 2);

  // Effective average speed reflects ramp values
  const avg = computeEffectiveAverageSpeed({
    ...baseSpeed,
    curvePoints: [
      { tNorm: 0, rate: 2.0 },
      { tNorm: 1, rate: 2.0 },
    ],
  });
  assert.ok(Math.abs(avg - 2.0) < 0.01);

  // Audio mixdown obeys variable speed curve (silence-then-tone vs tone-then-silence)
  const sr = 48000;
  const srcLen = sr * 2;
  const srcArr = new Float32Array(srcLen);
  // First 0.6s silent, remainder loud 440 Hz tone
  for (let i = Math.floor(sr * 0.6); i < srcLen; i++) {
    srcArr[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }
  const proj = createInitialProject();
  const audioTrack = proj.tracks.find((t) => t.kind === 'audio')!;
  const audioAsset = proj.mediaBin.find((m) => m.kind === 'audio')!;
  const audioClip = proj.clips.find((c) => c.trackId === audioTrack.id)!;

  const makeRampProj = (curveRate: number) => ({
    ...proj,
    settings: { ...proj.settings, masterVolumeDb: 0, masterMuted: false, autoDucking: false },
    tracks: proj.tracks.map((t) =>
      t.id === audioTrack.id
        ? { ...t, muted: false, solo: true, volumeDb: 0, pan: 0, eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 }
        : { ...t, solo: false }
    ),
    clips: [
      {
        ...audioClip,
        startMs: 0,
        durationMs: 500,
        sourceInMs: 0,
        sourceOutMs: 500,
        reversed: false,
        speed: {
          ...audioClip.speed,
          rate: 1,
          curvePoints: [
            { tNorm: 0, rate: curveRate },
            { tNorm: 1, rate: curveRate },
          ],
        },
        audio: {
          ...audioClip.audio,
          volumeDb: 0,
          fadeInMs: 0,
          fadeOutMs: 0,
          duckTarget: false,
          enhanceSpeech: false,
        },
      },
    ],
  });

  const decoded = new Map([[audioAsset.id, { left: srcArr, right: new Float32Array(srcArr), sampleRate: sr }]]);
  const slowMix = mixProjectAudioBuffers(makeRampProj(0.5), 500, decoded, sr);
  const fastMix = mixProjectAudioBuffers(makeRampProj(2.5), 500, decoded, sr);
  // At 0.5x over 0.5s we only reach 0.25s in source (still silent); at 2.5x we reach 1.25s (into the tone)
  const peak = (arr: Float32Array) => arr.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak(slowMix.left) < 0.01, `Expected 0.5x ramp to remain in silent intro, got ${peak(slowMix.left)}`);
  assert.ok(peak(fastMix.left) > 0.35, `Expected 2.5x ramp to advance into tone, got ${peak(fastMix.left)}`);
});

test('marker & chapter helpers: sorting, filtering, Prev/Next jump, YouTube/CSV/JSON export, and sanitization', () => {
  const sampleMarkers = [
    { id: 'm3', timeMs: 3665_200, label: 'Deep Dive, "Part 2"', kind: 'chapter' as const, color: '#10b981' },
    { id: 'm1', timeMs: 0, label: 'Intro', kind: 'chapter' as const, color: '#10b981' },
    { id: 'm2b', timeMs: 12_800, label: 'Beat Drop', kind: 'beat' as const, color: '#38bdf8' },
    { id: 'm2', timeMs: 12_100, label: 'Hook Note', kind: 'user' as const, color: '#f59e0b' },
    { id: 'm2c', timeMs: 12_900, label: 'Duplicate Second Chapter', kind: 'chapter' as const, color: '#10b981' },
  ];

  // Chronological sort
  const sorted = sortMarkers(sampleMarkers);
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['m1', 'm2', 'm2b', 'm2c', 'm3']
  );

  // Adjacent marker Prev/Next navigation + hysteresis
  assert.equal(findAdjacentMarker(sampleMarkers, 0, 'next')?.id, 'm2');
  assert.equal(findAdjacentMarker(sampleMarkers, 12_100, 'prev')?.id, 'm1');
  assert.equal(findAdjacentMarker(sampleMarkers, 12_200, 'prev')?.id, 'm1');
  assert.equal(findAdjacentMarker(sampleMarkers, 100, 'prev')?.id, 'm1');
  assert.equal(findAdjacentMarker(sampleMarkers, 0, 'prev'), null);
  assert.equal(findAdjacentMarker(sampleMarkers, 4_000_000, 'next'), null);

  // Search, kind, and color filters
  assert.equal(filterMarkers(sampleMarkers, '', 'chapter').length, 3);
  assert.equal(filterMarkers(sampleMarkers, 'beat', 'all').length, 1);
  assert.equal(filterMarkers(sampleMarkers, '1:01:05', 'all')[0]?.id, 'm3');
  assert.equal(filterMarkers(sampleMarkers, '', 'all', '#F59E0B')[0]?.id, 'm2');
  assert.equal(filterMarkers(sampleMarkers, '', 'chapter', '#10b981').length, 3);
  assert.equal(filterMarkers(sampleMarkers, '', 'user', '#10b981').length, 0);

  // YouTube timestamp formatting (<1h and >=1h)
  assert.equal(formatYouTubeTimestamp(0), '0:00');
  assert.equal(formatYouTubeTimestamp(75_400), '1:15');
  assert.equal(formatYouTubeTimestamp(3665_200), '1:01:05');

  // YouTube chapters text: chapters-only vs all, deduplicating same whole-second timestamps
  const ytChaptersOnly = buildYouTubeChaptersText(sampleMarkers, 'chapters');
  assert.equal(
    ytChaptersOnly,
    '0:00 Intro\n0:12 Duplicate Second Chapter\n1:01:05 Deep Dive, "Part 2"'
  );
  const ytAll = buildYouTubeChaptersText(sampleMarkers, 'all');
  // m2 (12.1s), m2b (12.8s), m2c (12.9s) all fall in second 12, so first chronologically (m2) wins
  assert.equal(
    ytAll,
    '0:00 Intro\n0:12 Hook Note\n1:01:05 Deep Dive, "Part 2"'
  );

  // RFC-4180 CSV escaping
  const csv = exportMarkersAsCsv(sampleMarkers, 30);
  const csvLines = csv.split('\n');
  assert.equal(csvLines[0], 'Timecode,TimeMs,Seconds,Kind,Label,Color');
  assert.ok(csvLines.some((line) => line.includes('"Deep Dive, ""Part 2"""')));

  // JSON export metadata + embedded YouTube chapters
  const parsedJson = JSON.parse(exportMarkersAsJson(sampleMarkers, 'Studio Cut'));
  assert.equal(parsedJson.projectName, 'Studio Cut');
  assert.equal(parsedJson.chapterCount, 3);
  assert.equal(parsedJson.markerCount, 5);
  assert.equal(parsedJson.youtubeChapters, ytChaptersOnly);

  // validateAndSanitizeProject normalizes malformed markers safely
  const rawProject = createInitialProject() as unknown as Record<string, unknown>;
  rawProject.markers = [
    { id: 'bad1', timeMs: -50, label: '  ', kind: 'invalid', color: 'nothex' },
    { id: 'good', timeMs: 2500.6, label: 'Act II', kind: 'chapter', color: '#10b981' },
    null,
  ];
  const sanitized = validateAndSanitizeProject(rawProject);
  assert.equal(sanitized.markers.length, 2);
  assert.equal(sanitized.markers[0].timeMs, 0);
  assert.equal(sanitized.markers[0].kind, 'user');
  assert.equal(sanitized.markers[0].color, '#f59e0b');
  assert.equal(sanitized.markers[1].id, 'good');
  assert.equal(sanitized.markers[1].timeMs, 2501);
  assert.equal(sanitized.markers[1].kind, 'chapter');
});

test('kineticText presets, word timing resolution, entrance/exit envelopes, karaoke active words, and transcript captions', () => {
  const proj = createInitialProject();
  const baseTitle = proj.clips.find((c) => c.id === 'clip_title_1')!.text!;

  // 1. Applying a preset preserves content & isCaption while updating kinetic style
  const originalCaptionText = {
    ...baseTitle,
    content: 'Golden hour cuts clean',
    isCaption: true,
  };
  const viral = applyKineticPresetToText(originalCaptionText, 'viral-karaoke');
  assert.equal(viral.content, 'Golden hour cuts clean');
  assert.equal(viral.isCaption, true);
  assert.equal(viral.karaokeMode, 'pill');
  assert.equal(viral.animationIn, 'word-pop');
  assert.equal(viral.uppercase, true);
  assert.equal(viral.presetId, 'viral-karaoke');
  assert.ok(KINETIC_TEXT_PRESETS.length >= 6);

  // 2. resolveWordTimings respects explicit wordTimings when tokens match (including uppercase)
  const explicitText = {
    ...viral,
    content: 'Fast cuts win',
    uppercase: true,
    wordTimings: [
      { text: 'Fast', startOffsetMs: 0, endOffsetMs: 400 },
      { text: 'cuts', startOffsetMs: 400, endOffsetMs: 950 },
      { text: 'win', startOffsetMs: 950, endOffsetMs: 1800 },
    ],
  };
  const explicitResolved = resolveWordTimings(explicitText, 1800);
  assert.equal(explicitResolved.length, 3);
  assert.equal(explicitResolved[0].text, 'FAST');
  assert.equal(explicitResolved[1].startOffsetMs, 400);
  assert.equal(explicitResolved[1].endOffsetMs, 950);

  // Editing text content falls back to clean proportional timing redistribution
  const editedResolved = resolveWordTimings(
    { ...explicitText, content: 'One completely new phrase here' },
    2000
  );
  assert.equal(editedResolved.length, 5);
  assert.equal(editedResolved[0].startOffsetMs, 0);
  assert.equal(editedResolved[4].endOffsetMs, 2000);

  // 3. evaluateKineticText evaluates slide-up/pop entrances, exit fade, typewriter chars, and active karaoke words
  const earlySlide = evaluateKineticText(
    { ...baseTitle, animationIn: 'slide-up', animDurationMs: 400, animationOut: 'fade' },
    0,
    2000
  );
  const settledSlide = evaluateKineticText(
    { ...baseTitle, animationIn: 'slide-up', animDurationMs: 400, animationOut: 'fade' },
    500,
    2000
  );
  const endingFade = evaluateKineticText(
    { ...baseTitle, animationIn: 'slide-up', animDurationMs: 400, animationOut: 'fade' },
    1985,
    2000
  );
  assert.ok(earlySlide.offsetY > 20);
  assert.equal(settledSlide.offsetY, 0);
  assert.equal(settledSlide.alpha, 1);
  assert.ok(endingFade.alpha < 0.2);

  // Typewriter reveals characters progressively
  const twStart = evaluateKineticText(
    { ...baseTitle, content: 'Hello Cutbench', animationIn: 'typewriter', animDurationMs: 600 },
    40,
    2000
  );
  const twEnd = evaluateKineticText(
    { ...baseTitle, content: 'Hello Cutbench', animationIn: 'typewriter', animDurationMs: 600 },
    1500,
    2000
  );
  assert.ok(twStart.words[0].visibleChars + twStart.words[1].visibleChars < 13);
  assert.equal(twEnd.words[0].visibleChars, 5);
  assert.equal(twEnd.words[1].visibleChars, 8);

  // Karaoke word tracking identifies active & already-spoken words
  const karaokeMid = evaluateKineticText(explicitText, 650, 1800);
  assert.equal(karaokeMid.activeWordIndex, 1);
  assert.equal(karaokeMid.words[0].isSpoken, true);
  assert.equal(karaokeMid.words[1].isActive, true);
  assert.equal(karaokeMid.words[2].isSpoken, false);

  // 4. generateCaptionClipsFromTranscript skips deleted transcript words and attaches wordTimings
  const editedProj = deleteTranscriptWords(proj, ['w4', 'w12']);
  const captionClips = generateCaptionClipsFromTranscript(
    editedProj,
    'track_t1',
    'media_city',
    4
  );
  assert.ok(captionClips.length >= 2);
  for (const cc of captionClips) {
    assert.equal(cc.text?.isCaption, true);
    assert.equal(cc.text?.karaokeMode, 'pill');
    assert.ok((cc.text?.wordTimings?.length ?? 0) > 0);
    assert.ok(!/\b(um|uh)\b/i.test(cc.text?.content ?? ''));
  }

  // 5. Custom active-word pill backdrop, linear gradient fills, and outline glow resolvers
  const styledCaption = {
    ...explicitText,
    karaokeMode: 'pill' as const,
    fill: '#ffffff',
    highlightColor: '#3b82f6',
    highlightTextColor: '#fafafa',
    pillBgColor: '#ec4899',
    pillBgGradientColor: '#8b5cf6',
    pillGradientEnabled: true,
    pillRadiusPx: 14,
    gradientEnabled: true,
    gradientColor: '#fde047',
    gradientAngleDeg: 0,
    glowEnabled: true,
    glowColor: '#38bdf8',
    glowBlurPx: 20,
    glowActiveOnly: true,
  };

  const pillSpec = resolvePillBackdropSpec(styledCaption, 0.5);
  assert.equal(pillSpec.primaryColor, '#ec4899');
  assert.equal(pillSpec.secondaryColor, '#8b5cf6');
  assert.equal(pillSpec.useGradient, true);
  assert.equal(pillSpec.radiusPx, 7);

  // Active pill word keeps sharp custom pillTextColor; inactive words receive gradient fill
  const activePillFill = resolveWordFillSpec(styledCaption, { isActive: true, isSpoken: false });
  assert.equal(activePillFill.isGradient, false);
  assert.equal(activePillFill.startColor, '#fafafa');

  const inactiveWordFill = resolveWordFillSpec(styledCaption, { isActive: false, isSpoken: false });
  assert.equal(inactiveWordFill.isGradient, true);
  assert.equal(inactiveWordFill.startColor, '#ffffff');
  assert.equal(inactiveWordFill.endColor, '#fde047');

  // Highlight/fill modes apply gradient from highlightColor -> gradientColor on active/spoken words
  const highlightModeCaption = { ...styledCaption, karaokeMode: 'highlight' as const };
  const activeHighlightFill = resolveWordFillSpec(highlightModeCaption, {
    isActive: true,
    isSpoken: false,
  });
  assert.equal(activeHighlightFill.isGradient, true);
  assert.equal(activeHighlightFill.startColor, '#3b82f6');
  assert.equal(activeHighlightFill.endColor, '#fde047');

  // Horizontal 0-deg gradient spans (-width/2, 0) to (+width/2, 0)
  const horizVec = computeLinearGradientVector(200, 60, 0);
  assert.ok(horizVec.x0 < 0 && horizVec.x1 > 0);
  assert.ok(Math.abs(horizVec.y0) < 1e-6 && Math.abs(horizVec.y1) < 1e-6);

  // Outline glow activates only for active word when glowActiveOnly is true
  const activeGlow = resolveWordGlowSpec(styledCaption, { isActive: true }, 1);
  const inactiveGlow = resolveWordGlowSpec(styledCaption, { isActive: false }, 1);
  assert.equal(activeGlow.enabled, true);
  assert.equal(activeGlow.color, '#38bdf8');
  assert.equal(activeGlow.blurPx, 20);
  assert.equal(inactiveGlow.enabled, false);

  // Disabling glowActiveOnly lights up all words
  const allWordsGlow = resolveWordGlowSpec(
    { ...styledCaption, glowActiveOnly: false },
    { isActive: false },
    0.5
  );
  assert.equal(allWordsGlow.enabled, true);
  assert.equal(allWordsGlow.blurPx, 10);
});

test('Multi-clip selection, selective Copy/Paste Attributes, batch move, ripple delete, duplicate, and alignment', () => {
  const proj = createInitialProject();
  const baseVideo = proj.clips.find((c) => c.id === 'clip_city_1')!;
  const baseText = proj.clips.find((c) => c.id === 'clip_title_1')!;
  assert.ok(baseVideo && baseText);

  const lockedTrack = { ...proj.tracks[0], id: 'track_locked', order: 9, locked: true };
  const extraVideoTrack = { ...proj.tracks.find((t) => t.kind === 'video')!, id: 'track_v2', order: 1 };
  const tracks = [
    ...proj.tracks.map((t, i) => ({ ...t, order: i === 0 ? 0 : i + 1 })),
    extraVideoTrack,
    lockedTrack,
  ].sort((a, b) => a.order - b.order);

  const clipA = { ...baseVideo, id: 'cA', trackId: baseVideo.trackId, startMs: 1000, durationMs: 2000 };
  const clipB = { ...baseVideo, id: 'cB', trackId: extraVideoTrack.id, startMs: 2500, durationMs: 1500 };
  const clipC = { ...baseVideo, id: 'cC', trackId: baseVideo.trackId, startMs: 5000, durationMs: 1000 };
  const clipLocked = { ...baseVideo, id: 'cLocked', trackId: lockedTrack.id, startMs: 1200, durationMs: 2000 };
  const text1 = {
    ...baseText,
    id: 't1',
    startMs: 1500,
    durationMs: 2000,
    text: {
      ...baseText.text!,
      content: 'First Caption',
      fill: '#ef4444',
      pillBgColor: '#ec4899',
      wordTimings: [
        { text: 'First', startOffsetMs: 0, endOffsetMs: 900 },
        { text: 'Caption', startOffsetMs: 900, endOffsetMs: 2000 },
      ],
    },
  };
  const text2 = {
    ...baseText,
    id: 't2',
    startMs: 4200,
    durationMs: 1800,
    text: {
      ...baseText.text!,
      content: 'Keep My Words',
      fill: '#ffffff',
      pillBgColor: '#3b82f6',
      wordTimings: [
        { text: 'Keep', startOffsetMs: 0, endOffsetMs: 500 },
        { text: 'My', startOffsetMs: 500, endOffsetMs: 1100 },
        { text: 'Words', startOffsetMs: 1100, endOffsetMs: 1800 },
      ],
    },
  };
  const clips = [clipA, clipB, clipC, clipLocked, text1, text2];

  // 1. Marquee selection intersects time & track bounds and excludes locked tracks by default
  const v0Idx = tracks.findIndex((t) => t.id === baseVideo.trackId);
  const v1Idx = tracks.findIndex((t) => t.id === extraVideoTrack.id);
  const hitIds = selectClipsInTimeTrackRect({
    clips,
    tracks,
    minTimeMs: 1800,
    maxTimeMs: 2700,
    minTrackIdx: Math.min(v0Idx, v1Idx),
    maxTrackIdx: tracks.length - 1,
  });
  assert.ok(hitIds.includes('cA'));
  assert.ok(hitIds.includes('cB'));
  assert.ok(!hitIds.includes('cC'));
  assert.ok(!hitIds.includes('cLocked'));

  // 2. Capture & selective paste attributes across multiple clips, preserving target text wording & locked tracks
  const styledSource = {
    ...text1,
    transform: { ...text1.transform, scale: 1.35, rotation: 12 },
    color: { ...text1.color, contrast: 28, saturation: 18 },
    effects: [{ id: 'fx_src', kind: 'glow' as const, label: 'Glow', enabled: true, intensity: 0.7 }],
    audio: { ...text1.audio, volume: 0.65, mute: false },
  };
  const copiedAttrs = captureClipAttributes(styledSource);
  const pastedClips = applyClipAttributesBatch(
    clips,
    ['cA', 'cLocked', 't2'],
    copiedAttrs,
    {
      transform: true,
      color: false,
      effects: true,
      keying: false,
      audio: false,
      speed: false,
      text: true,
    },
    tracks
  );

  const nextCA = pastedClips.find((c) => c.id === 'cA')!;
  const nextLocked = pastedClips.find((c) => c.id === 'cLocked')!;
  const nextT2 = pastedClips.find((c) => c.id === 't2')!;

  assert.equal(nextCA.transform.scale, 1.35);
  assert.equal(nextCA.color.contrast, clipA.color.contrast); // color unchecked
  assert.equal(nextCA.effects.length, 1);
  assert.notEqual(nextCA.effects[0].id, 'fx_src'); // fresh effect ID cloned
  assert.equal(nextLocked.transform.scale, clipLocked.transform.scale); // locked track untouched

  assert.equal(nextT2.text!.fill, '#ef4444');
  assert.equal(nextT2.text!.pillBgColor, '#ec4899');
  assert.equal(nextT2.text!.content, 'Keep My Words'); // wording preserved
  assert.equal(nextT2.text!.wordTimings?.length, 3); // word timings preserved

  // 3. Rigid batch move: clamps at 0ms, skips snapping against sibling clips in the selection, and blocks invalid track delta
  const movedClamp = moveClipsBatch({
    clips: [clipA, clipB, clipC],
    selectedIds: ['cA', 'cB'],
    primaryClipId: 'cB',
    requestedDeltaMs: -2000, // clipA starts at 1000 so minAllowedDelta = -1000
    tracks,
    snapEnabled: true,
    playheadMs: 9999,
    thresholdMs: 150,
  });
  assert.equal(movedClamp.appliedDeltaMs, -1000);
  assert.equal(movedClamp.clips.find((c) => c.id === 'cA')!.startMs, 0);
  assert.equal(movedClamp.clips.find((c) => c.id === 'cB')!.startMs, 1500);

  // Moving cA+cB with requestedDeltaMs so cB stays near cA's edge must NOT self-snap to cA,
  // while snapping to external clipC at 5000ms succeeds cleanly.
  const movedSnap = moveClipsBatch({
    clips: [clipA, clipB, clipC],
    selectedIds: ['cA', 'cB'],
    primaryClipId: 'cB',
    requestedDeltaMs: 960, // cB end moves from 4000 to 4960 -> snaps +40ms to cC start 5000
    tracks,
    snapEnabled: true,
    playheadMs: 0,
    thresholdMs: 100,
  });
  assert.equal(movedSnap.appliedDeltaMs, 1000);
  assert.equal(movedSnap.clips.find((c) => c.id === 'cA')!.startMs, 2000);
  assert.equal(movedSnap.clips.find((c) => c.id === 'cB')!.startMs, 3500);

  // 4. Multi-clip ripple delete computes cumulative preceding deleted duration per track
  const r1 = { ...clipA, id: 'r1', trackId: baseVideo.trackId, startMs: 0, durationMs: 1000 };
  const r2 = { ...clipA, id: 'r2', trackId: baseVideo.trackId, startMs: 1500, durationMs: 500 };
  const rSurvivor = { ...clipA, id: 'rSurv', trackId: baseVideo.trackId, startMs: 3000, durationMs: 1000 };
  const afterRipple = deleteClipsBatch([r1, r2, rSurvivor], ['r1', 'r2'], true, tracks);
  assert.equal(afterRipple.length, 1);
  assert.equal(afterRipple[0].startMs, 1500); // shifted left by 1000 + 500 = 1500ms

  // 5. Duplicate batch preserves relative spacing across tracks
  const dupRes = duplicateClipsBatch([clipA, clipB], ['cA', 'cB'], 6000);
  assert.equal(dupRes.clonedIds.length, 2);
  const dupA = dupRes.nextClips.find((c) => c.id === dupRes.clonedIds[0])!;
  const dupB = dupRes.nextClips.find((c) => c.id === dupRes.clonedIds[1])!;
  assert.equal(dupA.startMs, 6000);
  assert.equal(dupB.startMs, 7500); // preserved +1500ms offset

  // 6. Align batch: starts, ends, playhead, pack
  const alignedStarts = alignClipsBatch([clipA, clipB, clipC], ['cB', 'cC'], 'starts', 0, tracks);
  assert.equal(alignedStarts.find((c) => c.id === 'cC')!.startMs, 2500);

  const alignedEnds = alignClipsBatch([clipA, clipB, clipC], ['cA', 'cC'], 'ends', 0, tracks);
  assert.equal(alignedEnds.find((c) => c.id === 'cA')!.startMs, 4000); // ends at 6000

  const alignedPack = alignClipsBatch([clipA, clipC], ['cA', 'cC'], 'pack', 0, tracks);
  assert.equal(alignedPack.find((c) => c.id === 'cA')!.startMs, 1000);
  assert.equal(alignedPack.find((c) => c.id === 'cC')!.startMs, 3000);

  // 7. batchUpdateClips respects locked tracks
  const updatedBatch = batchUpdateClips(
    clips,
    ['cA', 'cLocked'],
    (c) => ({ ...c, speed: { ...c.speed, rate: 2 } }),
    tracks
  );
  assert.equal(updatedBatch.find((c) => c.id === 'cA')!.speed.rate, 2);
  assert.equal(updatedBatch.find((c) => c.id === 'cLocked')!.speed.rate, clipLocked.speed.rate);
});

test('track height zoom helpers clamp bounds, resolve presets, apply scoped updates, and sanitize imported projects', () => {
  assert.equal(clampTrackHeightPx(10), 28);
  assert.equal(clampTrackHeightPx(250), 140);
  assert.equal(clampTrackHeightPx(Number.NaN), 54);
  assert.equal(clampTrackHeightPx(82.4), 82);

  assert.equal(deriveTrackHeightMode(30), 'compact');
  assert.equal(deriveTrackHeightMode(54), 'standard');
  assert.equal(deriveTrackHeightMode(96), 'expanded');

  assert.equal(resolveTrackHeightPx({ heightMode: 'compact' }), 38);
  assert.equal(resolveTrackHeightPx({ heightMode: 'standard' }), 54);
  assert.equal(resolveTrackHeightPx({ heightMode: 'expanded' }), 76);
  assert.equal(resolveTrackHeightPx({ heightMode: 'compact', heightPx: 112 }), 112);

  const proj = createInitialProject();
  const audioTrack = proj.tracks.find((t) => t.kind === 'audio')!;
  const videoTrack = proj.tracks.find((t) => t.kind === 'video')!;
  assert.ok(audioTrack && videoTrack);

  // Scoped update for audio leaves video track unchanged
  const audioExpanded = applyTrackHeightZoom(proj.tracks, 'audio', 120);
  assert.equal(audioExpanded.find((t) => t.id === audioTrack.id)!.heightPx, 120);
  assert.equal(audioExpanded.find((t) => t.id === audioTrack.id)!.heightMode, 'expanded');
  assert.equal(audioExpanded.find((t) => t.id === videoTrack.id)!.heightPx, videoTrack.heightPx);

  // Scoped update for video leaves audio track unchanged
  const videoCollapsed = applyTrackHeightZoom(audioExpanded, 'video', 32);
  assert.equal(videoCollapsed.find((t) => t.id === videoTrack.id)!.heightPx, 32);
  assert.equal(videoCollapsed.find((t) => t.id === videoTrack.id)!.heightMode, 'compact');
  assert.equal(videoCollapsed.find((t) => t.id === audioTrack.id)!.heightPx, 120);

  // Single track ID update targets only that track
  const singleResized = applyTrackHeightZoom(videoCollapsed, videoTrack.id, 90);
  assert.equal(singleResized.find((t) => t.id === videoTrack.id)!.heightPx, 90);
  assert.equal(singleResized.find((t) => t.id === audioTrack.id)!.heightPx, 120);

  // All tracks update clamps out-of-range values
  const allClamped = applyTrackHeightZoom(singleResized, 'all', 999);
  for (const tr of allClamped) {
    assert.equal(tr.heightPx, 140);
    assert.equal(tr.heightMode, 'expanded');
  }

  // validateAndSanitizeProject clamps imported heightPx safely
  const raw = {
    ...proj,
    tracks: proj.tracks.map((t, i) =>
      i === 0 ? { ...t, heightPx: 5 } : i === 1 ? { ...t, heightPx: 400 } : { ...t, heightPx: 'bad' }
    ),
  };
  const sanitized = validateAndSanitizeProject(raw);
  assert.equal(sanitized.tracks[0].heightPx, 28);
  assert.equal(sanitized.tracks[1].heightPx, 140);
  assert.equal(sanitized.tracks[2].heightPx, undefined);
});

test('beat detection estimates BPM, builds beat grid lines, syncs beat markers, and snaps clip edges', () => {
  // 1. Synthetic 120 BPM rhythmic envelope (kick pulse every 500ms at hopMs=20 -> lag 25)
  const hopMs = 20;
  const totalBins = 400; // 8 seconds
  const env120 = new Array<number>(totalBins).fill(0.06);
  for (let t = 0; t < totalBins * hopMs; t += 500) {
    const idx = Math.round(t / hopMs);
    if (idx < totalBins) env120[idx] = 1.0;
    if (idx + 1 < totalBins) env120[idx + 1] = 0.65;
    if (idx + 2 < totalBins) env120[idx + 2] = 0.3;
  }

  const res120 = detectBeatsFromEnvelope(env120, hopMs, { sensitivity: 0.55, beatsPerBar: 4 });
  assert.ok(res120.bpm >= 117 && res120.bpm <= 123, `expected ~120 BPM, got ${res120.bpm}`);
  assert.ok(res120.confidence > 0.35, `expected strong confidence, got ${res120.confidence}`);
  assert.ok(res120.beats.length >= 12, `expected >=12 detected beats, got ${res120.beats.length}`);
  assert.ok(res120.beats.some((b) => b.isDownbeat));

  // 2. Synthetic 90 BPM rhythmic envelope (pulse every ~667ms)
  const env90 = new Array<number>(totalBins).fill(0.05);
  for (let t = 0; t < totalBins * hopMs; t += 667) {
    const idx = Math.round(t / hopMs);
    if (idx < totalBins) env90[idx] = 1.0;
    if (idx + 1 < totalBins) env90[idx + 1] = 0.55;
  }
  const res90 = detectBeatsFromEnvelope(env90, hopMs, { sensitivity: 0.55, beatsPerBar: 4 });
  assert.ok(res90.bpm >= 87 && res90.bpm <= 93, `expected ~90 BPM, got ${res90.bpm}`);

  // 3. Silent envelope returns zero beats safely without NaN
  const silent = detectBeatsFromEnvelope(new Array<number>(100).fill(0), hopMs);
  assert.equal(silent.beats.length, 0);
  assert.equal(silent.confidence, 0);

  // 4. buildBeatGridLines produces evenly spaced bars and downbeats
  const lines = buildBeatGridLines(120, 0, 4000, 4);
  assert.equal(lines[0].timeMs, 0);
  assert.equal(lines[0].isDownbeat, true);
  assert.equal(lines[1].timeMs, 500);
  assert.equal(lines[1].isDownbeat, false);
  assert.equal(lines[4].timeMs, 2000);
  assert.equal(lines[4].isDownbeat, true);
  assert.equal(lines[4].barNumber, 2);

  // 5. buildBeatMarkersFromDetection converts all or downbeats only
  const allMarkers = buildBeatMarkersFromDetection(res120.beats, 'all');
  const downMarkers = buildBeatMarkersFromDetection(res120.beats, 'downbeats');
  assert.equal(allMarkers.length, res120.beats.length);
  assert.ok(downMarkers.length > 0 && downMarkers.length < allMarkers.length);
  assert.ok(allMarkers.every((m) => m.kind === 'beat'));

  // 6. detectProjectBeats runs cleanly against Cutbench's initial project
  const proj = createInitialProject();
  const projRes = detectProjectBeats(proj, { sensitivity: 0.6 });
  assert.ok(projRes.analyzedClipCount > 0);
  assert.ok(projRes.envelope.length > 0);
  assert.ok(projRes.bpm >= 70 && projRes.bpm <= 175);

  // 7. snapTimeToBeatTimesMs & snapClipEdgeOrMoveMs magnet to beat grid times
  const beatTimes = lines.map((l) => l.timeMs);
  assert.equal(snapTimeToBeatTimesMs(1035, beatTimes, 80), 1000);
  assert.equal(snapTimeToBeatTimesMs(1250, beatTimes, 80), null);

  const snappedMove = snapClipEdgeOrMoveMs({
    mode: 'move',
    candidateStartMs: 1470,
    clipDurationMs: 1000,
    ignoreClipId: 'clip_city_1',
    clips: [],
    markers: [],
    beatTimesMs: beatTimes,
    playheadMs: 9999,
    thresholdMs: 80,
  });
  assert.equal(snappedMove.snappedStartMs, 1500);
  assert.equal(snappedMove.guide?.source, 'beat');
  assert.equal(snappedMove.guide?.label, 'Beat Grid');
});

test('computeScopesFromRgba reports accurate luma, IRE clip/crush, RGB parade peaks, and skin-tone axis alignment', () => {
  const makeSolid = (r: number, g: number, b: number, w = 8, h = 8) => {
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      buf[i * 4] = r;
      buf[i * 4 + 1] = g;
      buf[i * 4 + 2] = b;
      buf[i * 4 + 3] = 255;
    }
    return buf;
  };

  // Invalid / empty buffers return null safely
  assert.equal(computeScopesFromRgba(new Uint8ClampedArray(0), 0, 0), null);
  assert.equal(computeScopesFromRgba(new Uint8ClampedArray(4), 2, 2), null);

  // Pure white -> 100% luma, 100% highlight clip, 0% shadow crush
  const white = computeScopesFromRgba(makeSolid(255, 255, 255), 8, 8)!;
  assert.equal(white.avgLumaPct, 100);
  assert.equal(white.highlightClipPct, 100);
  assert.equal(white.shadowCrushPct, 0);
  assert.equal(white.peakRPct, 100);
  assert.equal(white.peakGPct, 100);
  assert.equal(white.peakBPct, 100);
  assert.equal(white.peakSatPct, 0);

  // Pure black -> 0% luma, 100% shadow crush, 0% highlight clip
  const black = computeScopesFromRgba(makeSolid(0, 0, 0), 8, 8)!;
  assert.equal(black.avgLumaPct, 0);
  assert.equal(black.shadowCrushPct, 100);
  assert.equal(black.highlightClipPct, 0);
  assert.equal(black.peakRPct, 0);
  assert.equal(black.peakGPct, 0);
  assert.equal(black.peakBPct, 0);

  // Pure red -> R parade energized, G/B parade empty, peakRPct=100, peakGPct=0, peakBPct=0
  const red = computeScopesFromRgba(makeSolid(255, 0, 0), 8, 8)!;
  assert.equal(red.peakRPct, 100);
  assert.equal(red.peakGPct, 0);
  assert.equal(red.peakBPct, 0);
  // paradeR top bin (row 0) should be non-zero, while paradeG/paradeB row 0 should be zero
  const paradeTopR = red.paradeR.slice(0, 48).reduce((s, v) => s + v, 0);
  const paradeTopG = red.paradeG.slice(0, 48).reduce((s, v) => s + v, 0);
  const paradeTopB = red.paradeB.slice(0, 48).reduce((s, v) => s + v, 0);
  assert.ok(paradeTopR > 0);
  assert.equal(paradeTopG, 0);
  assert.equal(paradeTopB, 0);

  // Mid-gray (128,128,128) -> ~50% luma, no clip/crush, 0% saturation, null dominant hue
  const gray = computeScopesFromRgba(makeSolid(128, 128, 128), 8, 8)!;
  assert.ok(Math.abs(gray.avgLumaPct - 50) <= 1, `expected ~50% luma, got ${gray.avgLumaPct}`);
  assert.equal(gray.shadowCrushPct, 0);
  assert.equal(gray.highlightClipPct, 0);
  assert.equal(gray.peakSatPct, 0);
  assert.equal(gray.avgSatPct, 0);
  assert.equal(gray.dominantHueDeg, null);

  // Warm skin-tone sample should align with the Rec.709 skin-tone I-line (~123° in polar, ~237° in screen atan2(y,x))
  const skin = computeScopesFromRgba(makeSolid(218, 162, 134), 8, 8)!;
  assert.ok(skin.skinToneRatioPct > 50, `expected skin tone alignment > 50%, got ${skin.skinToneRatioPct}`);
  assert.ok(skin.peakSatPct > 0);
  assert.ok(skin.avgSatPct > 0);
  assert.ok(skin.dominantHueDeg !== null && skin.dominantHueDeg >= 0 && skin.dominantHueDeg < 360);
});

test('buildFilterString and summarizeClipGradeAndEffects cleanly separate original feed from LUTs and effects', () => {
  const proj = createInitialProject();
  const baseClip = proj.clips.find((c) => c.id === 'clip_city_1')!;
  const styledClip = {
    ...baseClip,
    color: {
      ...baseClip.color,
      exposure: 25,
      contrast: 15,
      saturation: 20,
      lutId: 'teal-orange',
    },
    effects: [
      { id: 'fx_blur', kind: 'blur' as const, label: 'Blur', enabled: true, intensity: 0.6 },
      { id: 'fx_glow', kind: 'glow' as const, label: 'Glow', enabled: true, intensity: 0.8 },
      { id: 'fx_off', kind: 'grain' as const, label: 'Grain', enabled: false, intensity: 0.5 },
    ],
  };

  // Full graded + FX pass includes color adjustments and effects
  const fullFilter = buildFilterString(styledClip, false, false);
  assert.ok(fullFilter.includes('brightness('));
  assert.ok(fullFilter.includes('contrast('));
  assert.ok(fullFilter.includes('saturate('));
  assert.ok(fullFilter.includes('blur('));

  // Color-only bypass strips color grade but keeps glow/blur effects
  const colorOnlyBypass = buildFilterString(styledClip, true, false);
  assert.ok(!colorOnlyBypass.includes('contrast('));
  assert.ok(!colorOnlyBypass.includes('saturate('));
  assert.ok(colorOnlyBypass.includes('brightness('));
  assert.ok(colorOnlyBypass.includes('blur('));

  // Full original bypass strips both color grade and effects
  const fullOriginalBypass = buildFilterString(styledClip, true, true);
  assert.equal(fullOriginalBypass, 'none');

  // Summary counts LUT, color adjustment, and enabled effects accurately
  const summary = summarizeClipGradeAndEffects(styledClip);
  assert.equal(summary.hasColorAdjust, true);
  assert.equal(summary.hasLut, true);
  assert.equal(summary.activeEffectCount, 2);
});

test('RGB and Luma tone curves evaluate monotonically, grade pixels via 256-entry LUTs, and deep-clone on copy/paste', () => {
  // 1. Default curves are neutral
  const defaults = createDefaultToneCurves();
  assert.equal(isCurveNeutral(defaults.luma), true);
  assert.equal(areToneCurvesNeutral(defaults), true);

  // 2. Identity evaluation matches linear input closely
  assert.ok(Math.abs(evaluateMonotoneCurve(defaults.luma, 0.37) - 0.37) < 0.002);

  // 3. Fritsch-Carlson S-curve stays strictly monotonic with zero overshoot
  const sCurve = [
    { x: 0, y: 0 },
    { x: 0.25, y: 0.16 },
    { x: 0.75, y: 0.85 },
    { x: 1, y: 1 },
  ];
  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const val = evaluateMonotoneCurve(sCurve, i / 100);
    assert.ok(val >= 0 && val <= 1, `out of range at ${i}: ${val}`);
    assert.ok(val >= prev - 1e-6, `overshoot/non-monotonic at ${i}: ${val} < ${prev}`);
    prev = val;
  }
  assert.ok(evaluateMonotoneCurve(sCurve, 0.25) < 0.2);
  assert.ok(evaluateMonotoneCurve(sCurve, 0.75) > 0.8);

  // 4. buildCurveLut256 produces 256 mapped entries accurately
  const liftCurve = [
    { x: 0, y: 0.2 },
    { x: 1, y: 1 },
  ];
  const lut = buildCurveLut256(liftCurve);
  assert.equal(lut.length, 256);
  assert.equal(lut[0], 51);
  assert.equal(lut[255], 255);

  // 5. applyPixelColorGrade applies Luma black lift and isolated Red channel curve
  const proj = createInitialProject();
  const baseClip = proj.clips.find((c) => c.id === 'clip_city_1')!;
  const curvedColor = {
    ...baseClip.color,
    exposure: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    tint: 0,
    highlights: 0,
    shadows: 0,
    lutId: null,
    lutIntensity: 0,
    curves: {
      luma: liftCurve,
      r: [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.78 },
        { x: 1, y: 1 },
      ],
      g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      b: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
    },
  };
  assert.equal(hasPixelColorGrade(curvedColor), true);
  assert.equal(summarizeClipGradeAndEffects({ ...baseClip, color: curvedColor }).hasColorAdjust, true);

  const px = new Uint8ClampedArray([0, 0, 0, 255, 100, 100, 100, 255]);
  applyPixelColorGrade(px, curvedColor);
  // Black pixel lifted by Luma curve (51), with Red further boosted slightly
  assert.ok(px[0] >= 51);
  assert.equal(px[1], 51);
  assert.equal(px[2], 51);
  // Mid pixel red channel significantly warmer/higher than green and blue
  assert.ok(px[4] > px[5] + 20, `expected red boost > green+20, got R=${px[4]} G=${px[5]}`);
  assert.equal(px[5], px[6]);

  // 6. Copy/Paste Attributes deep-clones curves so mutating source does not mutate pasted clip
  const sourceClip = { ...baseClip, color: curvedColor };
  const copied = captureClipAttributes(sourceClip);
  sourceClip.color.curves.r[1].y = 0.2;
  const targetClip = { ...proj.clips[1], id: 'clip_target_curve', color: { ...baseClip.color, curves: createDefaultToneCurves() } };
  const updated = applyClipAttributesBatch(
    [targetClip],
    [targetClip.id],
    copied,
    { color: true }
  );
  assert.ok(Math.abs(updated[0].color.curves!.r[1].y - 0.78) < 0.001);
});

test('audio volume rubber-band automation helpers, waveform scaling, and mixdown envelope', () => {
  // 1. Round-trip dB <-> normalized Y mapping and clamping
  assert.equal(volumeDbToNormY(12), 0);
  assert.equal(volumeDbToNormY(-48), 1);
  assert.ok(Math.abs(volumeDbToNormY(0) - 0.2) < 0.001);
  for (const db of [-48, -24, -12, -3.5, 0, 3.2, 12]) {
    assert.ok(Math.abs(normYToVolumeDb(volumeDbToNormY(db)) - db) < 0.15);
  }
  assert.equal(normYToVolumeDb(-1), 12);
  assert.equal(normYToVolumeDb(2), -48);
  assert.equal(formatVolumeDb(-48), '-∞ dB');
  assert.equal(formatVolumeDb(0), '0.0 dB');
  assert.equal(formatVolumeDb(4.5), '+4.5 dB');

  // 2. Unautomated geometry spans edge-to-edge flat
  const baseProj = createInitialProject();
  const audioTrack = baseProj.tracks.find((t) => t.kind === 'audio')!;
  const audioAsset = baseProj.mediaBin.find((m) => m.kind === 'audio' && m.hasAudio)!;
  const baseClip = {
    ...baseProj.clips.find((c) => c.trackId === audioTrack.id)!,
    startMs: 0,
    durationMs: 2000,
    sourceInMs: 0,
    sourceOutMs: 2000,
    reversed: false,
    speed: { ...baseProj.clips[0].speed, rate: 1, curvePoints: [] },
    audio: { ...baseProj.clips[0].audio, volumeDb: -6, fadeInMs: 0, fadeOutMs: 0, duckTarget: false, enhanceSpeech: false },
    keyframes: {},
  };

  assert.equal(hasVolumeAutomation(baseClip), false);
  const flatGeom = buildVolumeAutomationGeometry(baseClip);
  assert.equal(flatGeom.isAutomated, false);
  assert.equal(flatGeom.nodes.length, 0);
  assert.equal(flatGeom.polyline.length, 2);
  assert.equal(flatGeom.polyline[0].xFrac, 0);
  assert.equal(flatGeom.polyline[1].xFrac, 1);
  assert.equal(flatGeom.polyline[0].db, -6);

  // 3. Shift flat volume with unity snap
  const shiftedToUnity = shiftClipVolumeFromBase(baseClip, 6.4, true);
  assert.equal(shiftedToUnity.audio.volumeDb, 0);

  // 4. Upsert, move, shift, remove, and clear automation nodes
  const ins1 = upsertVolumeKeyframe(baseClip, 400, 6, 'v1');
  const ins2 = upsertVolumeKeyframe(ins1.clip, 1600, -12, 'v2');
  assert.equal(hasVolumeAutomation(ins2.clip), true);
  const autoGeom = buildVolumeAutomationGeometry(ins2.clip);
  assert.equal(autoGeom.isAutomated, true);
  assert.equal(autoGeom.nodes.length, 2);
  // Edge-to-edge polyline adds virtual anchors at 0 and 1
  assert.equal(autoGeom.polyline[0].xFrac, 0);
  assert.equal(autoGeom.polyline[autoGeom.polyline.length - 1].xFrac, 1);

  // Linear interpolation midpoint between 400ms (+6 dB) and 1600ms (-12 dB) is -3 dB
  assert.ok(Math.abs(evaluateClipVolumeDbAtMs(ins2.clip, 1000) - -3) < 0.2);

  // Shifting automated clip moves all nodes rigidly
  const shiftedAuto = shiftClipVolumeFromBase(ins2.clip, -3, false);
  assert.equal(shiftedAuto.keyframes.volumeDb![0].value, 3);
  assert.equal(shiftedAuto.keyframes.volumeDb![1].value, -15);

  // Moving a node clamps inside clip bounds & dB range
  const movedClip = moveVolumeKeyframe(ins2.clip, 'v2', 9999, -99);
  const movedNode = movedClip.keyframes.volumeDb!.find((k) => k.id === 'v2')!;
  assert.equal(movedNode.timeMs, 2000);
  assert.equal(movedNode.value, -48);

  // Removing a node cleanly updates array; removing last keeps its level on clip.audio.volumeDb
  const oneLeft = removeVolumeKeyframe(ins2.clip, 'v1');
  assert.equal(oneLeft.keyframes.volumeDb!.length, 1);
  const noneLeft = removeVolumeKeyframe(oneLeft, 'v2');
  assert.equal(hasVolumeAutomation(noneLeft), false);
  assert.equal(noneLeft.audio.volumeDb, -12);

  const cleared = clearClipVolumeAutomation(ins2.clip, true);
  assert.equal(hasVolumeAutomation(cleared), false);
  assert.equal(cleared.audio.volumeDb, 0);

  // 5. sampleClipWaveformBars reflects automated boost vs dip visually
  const bars = sampleClipWaveformBars({
    peaks: new Array(20).fill(0.4),
    assetDurationMs: 2000,
    sourceInMs: 0,
    sourceOutMs: 2000,
    clipDurationMs: 2000,
    fadeInMs: 0,
    fadeOutMs: 0,
    barCount: 20,
    volumeDbAtLocalMs: (ms) => evaluateClipVolumeDbAtMs(ins2.clip, ms),
  });
  assert.ok(bars[2] > bars[17] * 4, `Expected boosted start bar (${bars[2]}) >> dipped end bar (${bars[17]})`);

  // 6. Offline mixProjectAudioBuffers follows rubber-band automation accurately
  const sr = 1000;
  const srcBuf = new Float32Array(sr * 2).fill(0.2);
  const decoded = new Map([[audioAsset.id, { left: srcBuf, right: new Float32Array(srcBuf), sampleRate: sr }]]);
  const mixProj = {
    ...baseProj,
    settings: { ...baseProj.settings, masterVolumeDb: 0, masterMuted: false, autoDucking: false },
    tracks: baseProj.tracks.map((t) =>
      t.id === audioTrack.id
        ? { ...t, muted: false, solo: true, volumeDb: 0, pan: 0, eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 }
        : { ...t, solo: false }
    ),
    clips: [ins2.clip],
  };
  const mixed = mixProjectAudioBuffers(mixProj, 2000, decoded, sr);
  const sampleAtBoost = Math.abs(mixed.left[200]); // 200ms -> clamped to +6 dB (~2x => 0.4)
  const sampleAtMid = Math.abs(mixed.left[1000]);  // 1000ms -> -3 dB (~0.708x => 0.141)
  const sampleAtDip = Math.abs(mixed.left[1800]);  // 1800ms -> clamped to -12 dB (~0.251x => 0.05)
  assert.ok(sampleAtBoost > 0.36 && sampleAtBoost < 0.44, `Expected ~0.40 at +6 dB, got ${sampleAtBoost}`);
  assert.ok(sampleAtMid > 0.12 && sampleAtMid < 0.17, `Expected ~0.14 at -3 dB, got ${sampleAtMid}`);
  assert.ok(sampleAtDip > 0.04 && sampleAtDip < 0.065, `Expected ~0.05 at -12 dB, got ${sampleAtDip}`);
});

test('volume rubber-band Bezier ease-in/ease-out curve editor helpers, inline handle math, and hold/bezier mixdown', () => {
  // 1. Clamping & preset lookups
  assert.deepEqual(clampVolumeBezier([-0.3, 1.4, 0.556, 0.2]), [0, 1, 0.56, 0.2]);
  assert.deepEqual(getVolumeEasingBezier('easeIn'), [0.42, 0, 1, 1]);
  assert.deepEqual(getVolumeEasingBezier('easeOut'), [0, 0, 0.58, 1]);
  assert.deepEqual(getVolumeEasingBezier('easeInOut'), [0.42, 0, 0.58, 1]);
  assert.equal(formatVolumeEasingLabel('bezier'), 'Bezier');
  assert.equal(formatVolumeEasingLabel('hold'), 'Hold');
  assert.ok(VOLUME_EASING_PRESETS.length >= 6);

  const baseProj = createInitialProject();
  const audioTrack = baseProj.tracks.find((t) => t.kind === 'audio')!;
  const audioAsset = baseProj.mediaBin.find((m) => m.kind === 'audio' && m.hasAudio)!;
  const baseClip = {
    ...baseProj.clips.find((c) => c.trackId === audioTrack.id)!,
    startMs: 0,
    durationMs: 2000,
    sourceInMs: 0,
    sourceOutMs: 2000,
    reversed: false,
    speed: { ...baseProj.clips[0].speed, rate: 1, curvePoints: [] },
    audio: { ...baseProj.clips[0].audio, volumeDb: 0, fadeInMs: 0, fadeOutMs: 0, duckTarget: false, enhanceSpeech: false },
    keyframes: {},
  };

  // Start at -12 dB (t=0), end at 0 dB (t=2000)
  const k1 = upsertVolumeKeyframe(baseClip, 0, -12, 'a1');
  const k2 = upsertVolumeKeyframe(k1.clip, 2000, 0, 'a2');

  // 2. Ease In stays quieter than Linear at midpoint; Ease Out rises faster than Linear at midpoint
  const easeInClip = setVolumeKeyframeEasing(k2.clip, 'a1', 'easeIn');
  const easeOutClip = setVolumeKeyframeEasing(k2.clip, 'a1', 'easeOut');
  const midLinear = evaluateClipVolumeDbAtMs(k2.clip, 1000);
  const midEaseIn = evaluateClipVolumeDbAtMs(easeInClip, 1000);
  const midEaseOut = evaluateClipVolumeDbAtMs(easeOutClip, 1000);
  assert.ok(midEaseIn < midLinear - 2, `Expected Ease In (${midEaseIn}) well below Linear (${midLinear})`);
  assert.ok(midEaseOut > midLinear + 2, `Expected Ease Out (${midEaseOut}) well above Linear (${midLinear})`);

  // 3. Curved polyline subdivision produces smooth multi-segment geometry
  const bezClip = setVolumeKeyframeEasing(k2.clip, 'a1', 'bezier', [0.16, 1, 0.3, 1]);
  const bezGeom = buildVolumeAutomationGeometry(bezClip);
  assert.ok(bezGeom.polyline.length >= 16, `Expected subdivided polyline, got ${bezGeom.polyline.length}`);
  assert.deepEqual(bezGeom.nodes[0].bezier, [0.16, 1, 0.3, 1]);

  // 4. Inline handle coordinate math round-trips cleanly
  const [n0, n1] = bezGeom.nodes;
  const fracs = getSegmentBezierHandleFracs(n0, n1);
  const recovered = updateSegmentBezierFromHandleFrac(
    n0,
    n1,
    fracs.bezier,
    'p1',
    fracs.p1x,
    fracs.p1y
  );
  assert.ok(Math.abs(recovered[0] - 0.16) < 0.02);
  assert.ok(Math.abs(recovered[1] - 1.0) < 0.02);

  // 5. Hold mode produces step geometry and stays pinned at start level until end
  const holdClip = setAllVolumeKeyframesEasing(k2.clip, 'hold');
  const holdGeom = buildVolumeAutomationGeometry(holdClip);
  assert.equal(holdGeom.nodes[0].easing, 'hold');
  assert.equal(holdGeom.nodes[1].easing, 'hold');
  assert.equal(evaluateClipVolumeDbAtMs(holdClip, 1900), -12);

  // 6. Offline mixdown respects Ease In vs Ease Out at 25% of the segment
  const sr = 1000;
  const srcBuf = new Float32Array(sr * 2).fill(0.5);
  const decoded = new Map([[audioAsset.id, { left: srcBuf, right: new Float32Array(srcBuf), sampleRate: sr }]]);
  const makeMixProj = (clip: typeof k2.clip) => ({
    ...baseProj,
    settings: { ...baseProj.settings, masterVolumeDb: 0, masterMuted: false, autoDucking: false },
    tracks: baseProj.tracks.map((t) =>
      t.id === audioTrack.id
        ? { ...t, muted: false, solo: true, volumeDb: 0, pan: 0, eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 }
        : { ...t, solo: false }
    ),
    clips: [clip],
  });
  const mixEaseIn = mixProjectAudioBuffers(makeMixProj(easeInClip), 2000, decoded, sr);
  const mixEaseOut = mixProjectAudioBuffers(makeMixProj(easeOutClip), 2000, decoded, sr);
  assert.ok(
    Math.abs(mixEaseOut.left[500]) > Math.abs(mixEaseIn.left[500]) * 1.8,
    `Expected Ease Out (${Math.abs(mixEaseOut.left[500])}) >> Ease In (${Math.abs(mixEaseIn.left[500])}) at 500ms`
  );
});

test('smartCut detects silences and fillers, merges overlaps, slices clips cleanly with micro-fades & keyframe shifts, and ripples downstream clips', () => {
  // 1. dB <-> linear conversions and option clamping
  assert.equal(dbToLinearAmp(-48), 0);
  assert.ok(Math.abs(dbToLinearAmp(-6) - Math.pow(10, -6 / 20)) < 0.001);
  assert.ok(Math.abs(linearAmpToDb(0.5) - -6.0206) < 0.05);
  const clampedOpts = clampSmartCutOptions({
    thresholdDb: -99,
    minSilenceMs: 20,
    paddingMs: 999,
    microFadeMs: 99,
  });
  assert.equal(clampedOpts.thresholdDb, -48);
  assert.equal(clampedOpts.minSilenceMs, 100);
  assert.equal(clampedOpts.paddingMs, 250);
  assert.equal(clampedOpts.microFadeMs, 40);

  // 2. Default demo project detects pause troughs in Bed Music and fillers in spoken video clips
  const proj = createInitialProject();
  const musicClip = proj.clips.find((c) => c.id === 'clip_music_1')!;
  const musicAsset = proj.mediaBin.find((m) => m.id === musicClip.mediaId)!;
  const silences = detectClipSilenceRegions(musicClip, musicAsset, DEFAULT_SMART_CUT_OPTIONS);
  assert.ok(silences.length >= 2, `Expected >=2 silence regions on demo music bed, got ${silences.length}`);
  assert.ok(silences.every((r) => r.kind === 'silence' && r.localEndMs > r.localStartMs));

  // Raising threshold increases or preserves detected pauses; lowering threshold (-45dB) reduces them
  const veryStrict = detectClipSilenceRegions(musicClip, musicAsset, {
    ...DEFAULT_SMART_CUT_OPTIONS,
    thresholdDb: -45,
  });
  assert.ok(veryStrict.length < silences.length);

  // 3. Filler detection on spoken video clips (clip_city_1 has "um", clip_coastal_2 has "uh")
  const cityClip = proj.clips.find((c) => c.id === 'clip_city_1')!;
  const cityFillers = detectClipFillerRegions(
    cityClip,
    proj.transcript.words,
    DEFAULT_SMART_CUT_OPTIONS
  );
  assert.equal(cityFillers.length, 1);
  assert.match(cityFillers[0].label, /um/i);

  // 4. Merging adjacent/overlapping silence & filler regions avoids double-cuts
  const merged = mergeSmartCutRegions([
    {
      id: 's1',
      clipId: 'c1',
      kind: 'silence',
      label: 'Silence',
      localStartMs: 1000,
      localEndMs: 1500,
      globalStartMs: 1000,
      globalEndMs: 1500,
      avgDb: -32,
      enabled: true,
    },
    {
      id: 'f1',
      clipId: 'c1',
      kind: 'filler',
      label: '"um"',
      localStartMs: 1480,
      localEndMs: 1850,
      globalStartMs: 1480,
      globalEndMs: 1850,
      avgDb: -18,
      wordId: 'w_um',
      enabled: true,
    },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].localStartMs, 1000);
  assert.equal(merged[0].localEndMs, 1850);
  assert.equal(merged[0].kind, 'filler');

  // 5. sliceClipExcludingRanges preserves proportional sourceIn/sourceOut, shifts keyframes, applies micro-fades, and honors rippleClose
  const kfClip = {
    ...musicClip,
    startMs: 1000,
    durationMs: 4000,
    sourceInMs: 0,
    sourceOutMs: 4000,
    audio: { ...musicClip.audio, fadeInMs: 0, fadeOutMs: 0 },
    keyframes: {
      volumeDb: [
        { id: 'kf1', timeMs: 300, value: -3, easing: 'linear' as const },
        { id: 'kf2', timeMs: 1500, value: -18, easing: 'linear' as const }, // inside cut [1000..2000]
        { id: 'kf3', timeMs: 3200, value: 0, easing: 'linear' as const },
      ],
    },
  };
  const slicedRipple = sliceClipExcludingRanges(
    kfClip,
    [{ localStartMs: 1000, localEndMs: 2000 }],
    { rippleClose: true, microFadeMs: 18 }
  );
  assert.equal(slicedRipple.removedMs, 1000);
  assert.equal(slicedRipple.segments.length, 2);
  assert.equal(slicedRipple.segments[0].startMs, 1000);
  assert.equal(slicedRipple.segments[0].durationMs, 1000);
  assert.equal(slicedRipple.segments[0].sourceInMs, 0);
  assert.equal(slicedRipple.segments[0].sourceOutMs, 1000);
  assert.equal(slicedRipple.segments[0].audio.fadeOutMs, 18);
  assert.equal(slicedRipple.segments[1].startMs, 2000); // rippled closed seamlessly!
  assert.equal(slicedRipple.segments[1].durationMs, 2000);
  assert.equal(slicedRipple.segments[1].sourceInMs, 2000);
  assert.equal(slicedRipple.segments[1].sourceOutMs, 4000);
  assert.equal(slicedRipple.segments[1].audio.fadeInMs, 18);
  assert.equal(slicedRipple.segments[1].keyframes.volumeDb?.[0].timeMs, 1200);

  const slicedGap = sliceClipExcludingRanges(
    kfClip,
    [{ localStartMs: 1000, localEndMs: 2000 }],
    { rippleClose: false, microFadeMs: 15 }
  );
  assert.equal(slicedGap.segments[1].startMs, 3000); // keeps original position when rippleClose=false

  // 6. Full sequence plan & apply across audio & spoken clips ripples downstream clips and marks filler words deleted
  const plan = buildSmartCutPlan(
    proj,
    proj.clips.map((c) => c.id),
    DEFAULT_SMART_CUT_OPTIONS
  );
  assert.ok(plan.totalSilenceCount >= 2);
  assert.ok(plan.totalFillerCount >= 2);
  assert.ok(plan.totalSavedMs > 800);

  const applied = applySmartCutPlan(proj, plan.regions, DEFAULT_SMART_CUT_OPTIONS);
  assert.ok(applied.cutCount >= 4);
  assert.ok(applied.savedMs > 800);
  const deletedFillers = applied.project.transcript.words.filter((w) => w.isFiller && w.deleted);
  assert.ok(deletedFillers.length >= 2);
  // Downstream clip_coastal_2 on track_v1 should ripple earlier after clip_city_1's filler cut
  const origCoastal = proj.clips.find((c) => c.id === 'clip_coastal_2')!;
  const nextCoastal = applied.project.clips.find((c) => c.id === 'clip_coastal_2')!;
  assert.ok(nextCoastal.startMs < origCoastal.startMs, 'Downstream V1 clip should ripple earlier after filler cuts');
});

test('AI background noise reduction and vocal isolation DSP + sanitization + mixdown integration', () => {
  const sr = 48000;
  const computeRms = (arr: Float32Array, start: number, end: number): number => {
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      sumSq += arr[i] * arr[i];
    }
    return Math.sqrt(sumSq / Math.max(1, end - start));
  };

  // 1. Adaptive Noise Reduction & Expander suppresses quiet noise while preserving loud speech
  const nLen = sr; // 1 second: first 0.5s quiet hiss, second 0.5s 1kHz speech
  const nL = new Float32Array(nLen);
  const nR = new Float32Array(nLen);
  for (let i = 0; i < nLen; i++) {
    if (i < sr / 2) {
      // Quiet low-level high-frequency hiss/noise (amp 0.015)
      const pseudo = Math.sin(i * 1.91) * 0.008 + Math.sin(i * 3.17) * 0.007;
      nL[i] = pseudo;
      nR[i] = pseudo;
    } else {
      // Clear 1kHz speech level (amp 0.45)
      const s = 0.45 * Math.sin((2 * Math.PI * 1000 * i) / sr);
      nL[i] = s;
      nR[i] = s;
    }
  }
  const origNoiseRms = computeRms(nL, 4800, sr / 2 - 2400);
  const origSpeechRms = computeRms(nL, sr / 2 + 4800, sr - 2400);
  const cleaned = processAudioIsolationBuffers(
    nL,
    nR,
    {
      ...createInitialProject().clips[0].audio,
      noiseReduction: 0.85,
      noiseProfile: 'auto',
      vocalIsolation: 0,
      vocalMode: 'isolate',
    },
    sr
  );
  const outNoiseRms = computeRms(cleaned.left, 4800, sr / 2 - 2400);
  const outSpeechRms = computeRms(cleaned.left, sr / 2 + 4800, sr - 2400);
  assert.ok(
    outNoiseRms < origNoiseRms * 0.45,
    `Expected quiet noise RMS (${outNoiseRms}) < 0.45x original (${origNoiseRms})`
  );
  assert.ok(
    outSpeechRms > origSpeechRms * 0.75,
    `Expected loud 1kHz speech RMS (${outSpeechRms}) > 0.75x original (${origSpeechRms})`
  );

  // 2. 60 Hz Hum Profile notches 60 Hz mains hum far more than 1 kHz voice
  const humLen = sr / 2;
  const h60L = new Float32Array(humLen);
  const h60R = new Float32Array(humLen);
  const h1kL = new Float32Array(humLen);
  const h1kR = new Float32Array(humLen);
  for (let i = 0; i < humLen; i++) {
    const s60 = 0.25 * Math.sin((2 * Math.PI * 60 * i) / sr);
    const s1k = 0.25 * Math.sin((2 * Math.PI * 1000 * i) / sr);
    h60L[i] = s60;
    h60R[i] = s60;
    h1kL[i] = s1k;
    h1kR[i] = s1k;
  }
  const humAudio = {
    ...createInitialProject().clips[0].audio,
    noiseReduction: 1,
    noiseProfile: 'hum' as const,
    vocalIsolation: 0,
    vocalMode: 'isolate' as const,
  };
  const humOut60 = processAudioIsolationBuffers(h60L, h60R, humAudio, sr);
  const humOut1k = processAudioIsolationBuffers(h1kL, h1kR, humAudio, sr);
  const rms60In = computeRms(h60L, 4800, humLen);
  const rms60Out = computeRms(humOut60.left, 4800, humLen);
  const rms1kIn = computeRms(h1kL, 4800, humLen);
  const rms1kOut = computeRms(humOut1k.left, 4800, humLen);
  assert.ok(rms60Out < rms60In * 0.25, `Expected 60Hz hum attenuated sharply (${rms60Out} vs ${rms60In})`);
  assert.ok(rms1kOut > rms1kIn * 0.8, `Expected 1kHz signal preserved (${rms1kOut} vs ${rms1kIn})`);
  assert.ok(computeNoiseReductionCurveDb(60, 1, 'hum', sr) < -12);

  // 3. Vocal Isolation ('isolate') rejects wide stereo Side signals while preserving center vocals
  const isoLen = sr / 2;
  const sideL = new Float32Array(isoLen);
  const sideR = new Float32Array(isoLen);
  const midL = new Float32Array(isoLen);
  const midR = new Float32Array(isoLen);
  for (let i = 0; i < isoLen; i++) {
    const sideTone = 0.4 * Math.sin((2 * Math.PI * 500 * i) / sr);
    sideL[i] = sideTone;
    sideR[i] = -sideTone;
    const midTone = 0.4 * Math.sin((2 * Math.PI * 1500 * i) / sr);
    midL[i] = midTone;
    midR[i] = midTone;
  }
  const isoAudio = {
    ...createInitialProject().clips[0].audio,
    noiseReduction: 0,
    noiseProfile: 'auto' as const,
    vocalIsolation: 0.9,
    vocalMode: 'isolate' as const,
  };
  const isoSideOut = processAudioIsolationBuffers(sideL, sideR, isoAudio, sr);
  const isoMidOut = processAudioIsolationBuffers(midL, midR, isoAudio, sr);
  const sideAttenDb = 20 * Math.log10(computeRms(isoSideOut.left, 4800, isoLen) / computeRms(sideL, 4800, isoLen));
  const midRmsRatio = computeRms(isoMidOut.left, 4800, isoLen) / computeRms(midL, 4800, isoLen);
  assert.ok(sideAttenDb < -12, `Expected >12 dB Side rejection in isolate mode, got ${sideAttenDb.toFixed(2)} dB`);
  assert.ok(midRmsRatio > 0.75, `Expected center vocal preserved in isolate mode, ratio=${midRmsRatio.toFixed(3)}`);

  // 4. Vocal Removal / Karaoke ('remove') suppresses center 1.2kHz voice while keeping stereo Side bed
  const karL = new Float32Array(isoLen);
  const karR = new Float32Array(isoLen);
  const karSideL = new Float32Array(isoLen);
  const karSideR = new Float32Array(isoLen);
  for (let i = 0; i < isoLen; i++) {
    const voc = 0.4 * Math.sin((2 * Math.PI * 1200 * i) / sr);
    karL[i] = voc;
    karR[i] = voc;
    const bed = 0.3 * Math.sin((2 * Math.PI * 300 * i) / sr);
    karSideL[i] = bed;
    karSideR[i] = -bed;
  }
  const karAudio = {
    ...createInitialProject().clips[0].audio,
    noiseReduction: 0,
    noiseProfile: 'auto' as const,
    vocalIsolation: 0.95,
    vocalMode: 'remove' as const,
  };
  const karVocOut = processAudioIsolationBuffers(karL, karR, karAudio, sr);
  const karBedOut = processAudioIsolationBuffers(karSideL, karSideR, karAudio, sr);
  const vocAttenRatio = computeRms(karVocOut.left, 4800, isoLen) / computeRms(karL, 4800, isoLen);
  const bedRatio = computeRms(karBedOut.left, 4800, isoLen) / computeRms(karSideL, 4800, isoLen);
  assert.ok(vocAttenRatio < 0.2, `Expected center 1.2kHz vocal suppressed in remove mode, ratio=${vocAttenRatio.toFixed(3)}`);
  assert.ok(bedRatio > 0.9, `Expected stereo Side bed preserved in remove mode, ratio=${bedRatio.toFixed(3)}`);
  assert.ok(computeVocalIsolationCurveDb(1200, 0.95, 'remove', sr) < -15);

  // 5. Presets, telemetry metrics, validateAndSanitizeProject clamping, and mixProjectAudioBuffers wiring
  assert.equal(AUDIO_ISOLATION_PRESETS.length, 5);
  assert.equal(clampUnit01(1.8), 1);
  assert.equal(clampUnit01(-0.2), 0);
  const podMetrics = estimateAudioIsolationMetrics({
    ...createInitialProject().clips[0].audio,
    noiseReduction: 0.75,
    noiseProfile: 'hiss',
    vocalIsolation: 0.8,
    vocalMode: 'isolate',
  });
  assert.ok(podMetrics.noiseFloorSuppressionDb < -10);
  assert.ok(podMetrics.sideAttenuationDb < -8);

  const proj = createInitialProject();
  const targetClip = proj.clips.find((c) => c.id === 'clip_music_1')!;
  targetClip.audio.noiseReduction = 2.4;
  targetClip.audio.vocalIsolation = 0.85;
  (targetClip.audio as unknown as Record<string, unknown>).noiseProfile = 'invalid_profile';
  (targetClip.audio as unknown as Record<string, unknown>).vocalMode = 'remove';
  const sanitized = validateAndSanitizeProject(proj);
  const cleanClip = sanitized.clips.find((c) => c.id === 'clip_music_1')!;
  assert.equal(cleanClip.audio.noiseReduction, 1);
  assert.equal(cleanClip.audio.vocalIsolation, 0.85);
  assert.equal(cleanClip.audio.noiseProfile, 'auto');
  assert.equal(cleanClip.audio.vocalMode, 'remove');

  // Verify mixProjectAudioBuffers runs cleanly with active isolation & alters wet output vs dry
  const dryProj = createInitialProject();
  const wetProj = createInitialProject();
  const wetMusic = wetProj.clips.find((c) => c.id === 'clip_music_1')!;
  const mixSr = 24000;
  const mixSamples = mixSr * 3;
  const testMixL = new Float32Array(mixSamples);
  const testMixR = new Float32Array(mixSamples);
  for (let i = 0; i < mixSamples; i++) {
    // Mix low rumble (80Hz) + wide stereo synth (500Hz) + speech (1.5kHz)
    const center = 0.25 * Math.sin((2 * Math.PI * 80 * i) / mixSr) + 0.25 * Math.sin((2 * Math.PI * 1500 * i) / mixSr);
    const side = 0.2 * Math.sin((2 * Math.PI * 500 * i) / mixSr);
    testMixL[i] = center + side;
    testMixR[i] = center - side;
  }
  const decodedMix = new Map([
    [wetMusic.mediaId, { left: testMixL, right: testMixR, sampleRate: mixSr }],
  ]);
  const dryMix = mixProjectAudioBuffers(dryProj, 3000, decodedMix, mixSr);
  wetMusic.audio.noiseReduction = 0.9;
  wetMusic.audio.noiseProfile = 'wind';
  wetMusic.audio.vocalIsolation = 0.85;
  wetMusic.audio.vocalMode = 'isolate';
  const wetMix = mixProjectAudioBuffers(wetProj, 3000, decodedMix, mixSr);
  assert.equal(wetMix.sampleRate, mixSr);
  let diffSum = 0;
  for (let i = 0; i < wetMix.left.length; i++) {
    diffSum += Math.abs(wetMix.left[i] - dryMix.left[i]);
  }
  assert.ok(diffSum > 1, `Expected active audio isolation in mixProjectAudioBuffers to modify mixed PCM output (diffSum=${diffSum})`);
});






