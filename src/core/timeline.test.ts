import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCompoundClip,
  createFreezeFrame,
  deleteClip,
  deleteGapsOnTrack,
  deleteTranscriptWords,
  formatTimecode,
  generateSrtFromProject,
  generateVttFromProject,
  isSafeMediaUrl,
  parseCubeLut,
  parseSrtToTextClips,
  slideClip,
  slipClip,
  snapTimeMs,
  splitClipAtTime,
  toggleReverseClip,
  trimClipEdge,
  unnestCompoundClip,
  validateAndSanitizeProject,
} from './timeline';
import {
  createInitialProject,
} from './defaults';
import {
  evaluateKeyframes,
  mapTimelineToSourceMs,
  solveCubicBezier,
} from './keyframes';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history';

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

