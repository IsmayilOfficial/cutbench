import React from 'react';
import { FilePlus2, FolderOpen, Save, Trash2, Upload, X } from 'lucide-react';
import type { SavedProjectSummary } from '../engine/storage';

interface ProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProjectId: string;
  savedProjects: SavedProjectSummary[];
  onNewProject: () => void;
  onSaveToIndexedDb: () => void;
  onExportJson: () => void;
  onLoadFromIndexedDb: (projectId: string) => void;
  onDeleteFromIndexedDb: (projectId: string) => void;
  onLoadJsonFile: (file: File) => void;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  isOpen,
  onClose,
  currentProjectId,
  savedProjects,
  onNewProject,
  onSaveToIndexedDb,
  onExportJson,
  onLoadFromIndexedDb,
  onDeleteFromIndexedDb,
  onLoadJsonFile,
}) => {
  const fileRef = React.useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div>
            <h2 id="project-modal-title" className="font-display text-sm font-bold">
              Local Projects (IndexedDB)
            </h2>
            <p className="text-[11px] text-zinc-500">
              Saved locally in browser IndexedDB · Autosaves every 30 s
            </p>
          </div>
          <button
            type="button"
            aria-label="Close projects dialog"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                onNewProject();
                onClose();
              }}
              className="py-2 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 font-medium flex items-center justify-center gap-1.5"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-amber-500" />
              <span>New Blank</span>
            </button>
            <button
              type="button"
              onClick={onSaveToIndexedDb}
              className="py-2 px-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save to IDB</span>
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="py-2 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 hover:border-amber-500 font-medium flex items-center justify-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-zinc-700 dark:text-zinc-300">
                Saved in IndexedDB ({savedProjects.length})
              </h3>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.cutbench.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onLoadJsonFile(f);
                    onClose();
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="text-[11px] text-amber-500 hover:underline flex items-center gap-1"
              >
                <Upload className="w-3 h-3" />
                <span>Import .cutbench.json</span>
              </button>
            </div>

            {savedProjects.length === 0 ? (
              <p className="p-4 text-center rounded border border-dashed border-zinc-300 dark:border-zinc-800 text-zinc-500">
                No named projects saved to IndexedDB yet. Click &ldquo;Save to IDB&rdquo; above to store the current sequence.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-md">
                {savedProjects.map((p) => (
                  <div
                    key={p.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-2 bg-zinc-50/50 dark:bg-zinc-950/60"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {p.name}{' '}
                        {p.id === currentProjectId && (
                          <span className="text-[10px] text-amber-500 font-semibold">(Open)</span>
                        )}
                      </p>
                      <p className="text-[10px] text-zinc-500 font-mono-tabular">
                        {p.clipCount} clips · {new Date(p.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadFromIndexedDb(p.id);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-medium text-[11px]"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete saved project ${p.name}`}
                        onClick={() => onDeleteFromIndexedDb(p.id)}
                        className="p-1.5 rounded text-zinc-400 hover:text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
