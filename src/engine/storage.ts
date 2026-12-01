import { validateAndSanitizeProject } from '../core/timeline';
import type { CutbenchProject } from '../core/types';

const DB_NAME = 'cutbench-local-db';
const DB_VERSION = 1;
const PROJECTS_STORE = 'projects';
const MEDIA_HANDLES_STORE = 'mediaHandles';
const AUTOSAVE_RECORD_ID = 'autosave-current';

interface StoredProjectRecord {
  id: string;
  updatedAt: string;
  project: CutbenchProject;
}

interface StoredHandleRecord {
  id: string;
  name: string;
  handle: FileSystemFileHandle;
  addedAt: string;
}

function openCutbenchDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MEDIA_HANDLES_STORE)) {
        db.createObjectStore(MEDIA_HANDLES_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export interface SavedProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  clipCount: number;
}

export async function saveProjectToIndexedDb(
  project: CutbenchProject,
  saveAsNamed = false
): Promise<void> {
  const db = await openCutbenchDb();
  const now = new Date().toISOString();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, 'readwrite');
    const store = tx.objectStore(PROJECTS_STORE);
    store.put({
      id: AUTOSAVE_RECORD_ID,
      updatedAt: now,
      project,
    } satisfies StoredProjectRecord);
    if (saveAsNamed) {
      store.put({
        id: project.projectId,
        updatedAt: now,
        project: { ...project, updatedAt: now },
      } satisfies StoredProjectRecord);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to persist project to IndexedDB'));
  });
  db.close();
}

export async function listProjectsFromIndexedDb(): Promise<SavedProjectSummary[]> {
  try {
    const db = await openCutbenchDb();
    const records = await new Promise<StoredProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, 'readonly');
      const req = tx.objectStore(PROJECTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredProjectRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records
      .filter((r) => r.id !== AUTOSAVE_RECORD_ID && r.project)
      .map((r) => ({
        id: r.id,
        name: r.project.name,
        updatedAt: r.updatedAt,
        clipCount: r.project.clips.length,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export async function loadProjectFromIndexedDb(projectId: string): Promise<CutbenchProject | null> {
  try {
    const db = await openCutbenchDb();
    const record = await new Promise<StoredProjectRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, 'readonly');
      const req = tx.objectStore(PROJECTS_STORE).get(projectId);
      req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record?.project) return null;
    return validateAndSanitizeProject(record.project);
  } catch {
    return null;
  }
}

export async function deleteProjectFromIndexedDb(projectId: string): Promise<void> {
  try {
    const db = await openCutbenchDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, 'readwrite');
      tx.objectStore(PROJECTS_STORE).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal
  }
}

export async function loadAutosaveFromIndexedDb(): Promise<CutbenchProject | null> {
  return loadProjectFromIndexedDb(AUTOSAVE_RECORD_ID);
}

export async function saveMediaHandleToIndexedDb(
  id: string,
  handle: FileSystemFileHandle
): Promise<void> {
  try {
    const db = await openCutbenchDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_HANDLES_STORE, 'readwrite');
      const record: StoredHandleRecord = {
        id,
        name: handle.name,
        handle,
        addedAt: new Date().toISOString(),
      };
      tx.objectStore(MEDIA_HANDLES_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal if browser denies handle structured cloning
  }
}

export function supportsFileSystemAccess(): boolean {
  return (
    typeof window !== 'undefined' &&
    'showOpenFilePicker' in window &&
    typeof (window as Window & { showOpenFilePicker?: unknown }).showOpenFilePicker === 'function'
  );
}

/**
 * Uses the File System Access API when available (and stores handles in IndexedDB)
 * so local media never leaves the user's machine. Returns null if unavailable or blocked.
 */
export async function pickLocalMediaFiles(): Promise<{
  files: File[];
  handlesStored: number;
} | null> {
  if (!supportsFileSystemAccess()) return null;

  try {
    const picker = (
      window as unknown as {
        showOpenFilePicker: (opts: unknown) => Promise<FileSystemFileHandle[]>;
      }
    ).showOpenFilePicker;

    const handles = await picker({
      multiple: true,
      types: [
        {
          description: 'Media Files (Video, Audio, Images)',
          accept: {
            'video/*': ['.mp4', '.mov', '.webm', '.mkv', '.avi'],
            'audio/*': ['.mp3', '.wav', '.aac', '.ogg', '.m4a'],
            'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
          },
        },
      ],
    });

    const files: File[] = [];
    let handlesStored = 0;
    for (const handle of handles) {
      const file = await handle.getFile();
      files.push(file);
      await saveMediaHandleToIndexedDb(`${file.name}_${file.size}`, handle);
      handlesStored++;
    }
    return { files, handlesStored };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { files: [], handlesStored: 0 };
    }
    return null;
  }
}

export async function saveProjectWithFsAccess(project: CutbenchProject): Promise<boolean> {
  const w = window as unknown as {
    showSaveFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle>;
  };
  if (typeof w.showSaveFilePicker !== 'function') return false;

  try {
    const safeName = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.cutbench.json`;
    const handle = await w.showSaveFilePicker({
      suggestedName: safeName,
      types: [
        {
          description: 'Cutbench Project JSON',
          accept: { 'application/json': ['.json'] },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(project, null, 2));
    await writable.close();
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return true;
    }
    return false;
  }
}
