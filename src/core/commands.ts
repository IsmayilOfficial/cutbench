import {
  deleteClip,
  snapTimeMs,
  splitClipAtTime,
} from './timeline';
import type { CutbenchProject } from './types';

export interface ProjectCommand {
  readonly id: string;
  readonly label: string;
  execute(project: CutbenchProject): CutbenchProject;
  undo(project: CutbenchProject): CutbenchProject;
}

export interface CommandHistoryState {
  past: ProjectCommand[];
  present: CutbenchProject;
  future: ProjectCommand[];
}

let cmdCounter = 0;
function nextCmdId(prefix: string): string {
  cmdCounter += 1;
  return `${prefix}_${cmdCounter}`;
}

export function createCommandHistory(initial: CutbenchProject): CommandHistoryState {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function executeCommand(
  history: CommandHistoryState,
  command: ProjectCommand
): CommandHistoryState {
  const next = command.execute(history.present);
  if (Object.is(next, history.present)) return history;
  return {
    past: [...history.past, command],
    present: { ...next, updatedAt: new Date().toISOString() },
    future: [],
  };
}

export function undoCommand(history: CommandHistoryState): CommandHistoryState {
  if (history.past.length === 0) return history;
  const cmd = history.past[history.past.length - 1];
  const previous = cmd.undo(history.present);
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [cmd, ...history.future],
  };
}

export function redoCommand(history: CommandHistoryState): CommandHistoryState {
  if (history.future.length === 0) return history;
  const cmd = history.future[0];
  const next = cmd.execute(history.present);
  return {
    past: [...history.past, cmd],
    present: next,
    future: history.future.slice(1),
  };
}

/**
 * Wraps an arbitrary pure state transition into an undoable ProjectCommand.
 */
export function createPatchCommand(
  label: string,
  prevSnapshot: CutbenchProject,
  nextSnapshot: CutbenchProject
): ProjectCommand {
  return {
    id: nextCmdId('cmd_patch'),
    label,
    execute: () => nextSnapshot,
    undo: () => prevSnapshot,
  };
}

/**
 * Invertible split-clip command operating purely on the timeline model.
 */
export function createSplitClipCommand(
  clipId: string,
  splitTimeMs: number
): ProjectCommand {
  let priorClips: CutbenchProject['clips'] | null = null;
  return {
    id: nextCmdId('cmd_split'),
    label: 'Split Clip',
    execute(project) {
      priorClips = project.clips;
      const nextClips = splitClipAtTime(project.clips, clipId, splitTimeMs);
      if (nextClips === project.clips) return project;
      return { ...project, clips: nextClips };
    },
    undo(project) {
      return priorClips ? { ...project, clips: priorClips } : project;
    },
  };
}

/**
 * Invertible delete-clip command (supports ripple and non-ripple deletion).
 */
export function createDeleteClipCommand(
  clipId: string,
  ripple: boolean
): ProjectCommand {
  let priorClips: CutbenchProject['clips'] | null = null;
  return {
    id: nextCmdId('cmd_del'),
    label: ripple ? 'Ripple Delete Clip' : 'Delete Clip',
    execute(project) {
      priorClips = project.clips;
      return {
        ...project,
        clips: deleteClip(project.clips, clipId, ripple),
      };
    },
    undo(project) {
      return priorClips ? { ...project, clips: priorClips } : project;
    },
  };
}

/**
 * Invertible move-clip command with optional snapping.
 */
export function createMoveClipCommand(
  clipId: string,
  targetStartMs: number,
  targetTrackId: string
): ProjectCommand {
  let priorClips: CutbenchProject['clips'] | null = null;
  return {
    id: nextCmdId('cmd_move'),
    label: 'Move Clip',
    execute(project) {
      priorClips = project.clips;
      const finalStart = project.settings.snapEnabled
        ? snapTimeMs(targetStartMs, project.clips, project.markers, 0, clipId).snappedMs
        : Math.max(0, targetStartMs);
      return {
        ...project,
        clips: project.clips.map((c) =>
          c.id === clipId ? { ...c, startMs: finalStart, trackId: targetTrackId } : c
        ),
      };
    },
    undo(project) {
      return priorClips ? { ...project, clips: priorClips } : project;
    },
  };
}
