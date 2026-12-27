/**
 * Formal JSON Schema (Draft-07) for Cutbench `.cutbench.json` project files (v1.0.0).
 * Keep aligned with `CutbenchProject` in `src/core/types.ts`.
 */
export const CUTBENCH_PROJECT_JSON_SCHEMA = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'https://cutbench.local/schemas/project-1.0.0.json',
  title: 'CutbenchProject',
  description:
    'Non-destructive local-first video editing project file (.cutbench.json) stored in IndexedDB and filesystem.',
  type: 'object',
  required: [
    'schemaVersion',
    'projectId',
    'name',
    'updatedAt',
    'settings',
    'mediaBin',
    'tracks',
    'clips',
  ],
  properties: {
    schemaVersion: { type: 'string', const: '1.0.0' },
    projectId: { type: 'string', minLength: 1, maxLength: 64 },
    name: { type: 'string', minLength: 1, maxLength: 120 },
    updatedAt: { type: 'string', format: 'date-time' },
    settings: {
      type: 'object',
      required: ['aspectPreset', 'width', 'height', 'fps', 'sampleRate'],
      properties: {
        aspectPreset: {
          type: 'string',
          enum: ['16:9', '9:16', '1:1', '4:5', 'custom'],
        },
        width: { type: 'integer', minimum: 128, maximum: 7680 },
        height: { type: 'integer', minimum: 128, maximum: 4320 },
        fps: { type: 'integer', enum: [24, 30, 60] },
        sampleRate: { type: 'integer', enum: [44100, 48000] },
        proxyMode: { type: 'string', enum: ['off', 'auto', 'always'] },
        magneticTimeline: { type: 'boolean' },
        snapEnabled: { type: 'boolean' },
        autoDucking: { type: 'boolean' },
        masterVolumeDb: { type: 'number', minimum: -48, maximum: 12 },
        masterMuted: { type: 'boolean' },
      },
    },
    mediaBin: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'name', 'kind', 'sourceUrl', 'durationMs', 'width', 'height', 'fps'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          kind: { type: 'string', enum: ['video', 'audio', 'image', 'compound'] },
          sourceUrl: { type: 'string', description: 'Local blob: or /src/assets/ URI only' },
          thumbnailUrl: { type: 'string' },
          durationMs: { type: 'number', minimum: 0 },
          width: { type: 'integer', minimum: 0 },
          height: { type: 'integer', minimum: 0 },
          fps: { type: 'number', minimum: 1 },
          hasAudio: { type: 'boolean' },
          waveformPeaks: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 } },
          fileSizeBytes: { type: 'number', minimum: 0 },
          estimatedBitrateMbps: { type: 'number', minimum: 0 },
          proxyGenerated: { type: 'boolean' },
          proxyUrl: { type: 'string' },
          proxyWidth: { type: 'integer', minimum: 0 },
          proxyHeight: { type: 'integer', minimum: 0 },
          proxyFileSizeBytes: { type: 'number', minimum: 0 },
          proxyStatus: { type: 'string', enum: ['none', 'queued', 'generating', 'ready', 'error'] },
          proxyProgress: { type: 'number', minimum: 0, maximum: 100 },
        },
      },
    },
    tracks: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'kind', 'name', 'order', 'muted', 'solo', 'locked'],
        properties: {
          id: { type: 'string' },
          kind: { type: 'string', enum: ['video', 'audio', 'text', 'sticker', 'adjustment'] },
          name: { type: 'string' },
          order: { type: 'integer', minimum: 0 },
          muted: { type: 'boolean' },
          solo: { type: 'boolean' },
          locked: { type: 'boolean' },
          volumeDb: { type: 'number' },
          pan: { type: 'number', minimum: -1, maximum: 1 },
          heightMode: { type: 'string', enum: ['compact', 'standard', 'expanded'] },
        },
      },
    },
    clips: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'trackId', 'mediaId', 'label', 'startMs', 'durationMs', 'sourceInMs', 'sourceOutMs'],
        properties: {
          id: { type: 'string' },
          trackId: { type: 'string' },
          mediaId: { type: 'string' },
          label: { type: 'string' },
          startMs: { type: 'number', minimum: 0 },
          durationMs: { type: 'number', minimum: 100 },
          sourceInMs: { type: 'number', minimum: 0 },
          sourceOutMs: { type: 'number', minimum: 0 },
          reversed: { type: 'boolean' },
          freezeFrameMs: { type: ['number', 'null'] },
          speed: {
            type: 'object',
            properties: {
              rate: { type: 'number', minimum: 0.1, maximum: 16 },
              pitchCorrection: { type: 'boolean' },
              interpolation: { type: 'string', enum: ['nearest', 'blend', 'optical_flow'] },
            },
          },
          // TODO(Milestone 3: Keyframes & Effects): Extended keyframe curve & effect stack schemas.
          keyframes: { type: 'object' },
          effects: { type: 'array' },
        },
      },
    },
    markers: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'timeMs', 'label', 'kind', 'color'],
        properties: {
          id: { type: 'string' },
          timeMs: { type: 'number', minimum: 0 },
          label: { type: 'string' },
          kind: { type: 'string', enum: ['user', 'beat', 'chapter'] },
          color: { type: 'string' },
        },
      },
    },
    // TODO(Milestone 2: Export): Optional saved export queue preset profiles per project.
  },
} as const;
