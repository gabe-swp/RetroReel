import { Component, createSignal, For, Show } from 'solid-js';
import { importRoms, ACCEPTED_ROM_TYPES } from '@/core';
import { SYSTEM_NAMES, DISC_SYSTEMS } from '@/types';
import type { StoredRom } from '@/types';

interface RomImporterProps {
  onImportComplete?: (roms: StoredRom[]) => void;
  onClose?: () => void;
}

/**
 * ROM Import UI - Drag & drop or file picker for ROMs
 * Supports both individual ROM files and folders with multi-file games (PS1/Saturn)
 */
const RomImporter: Component<RomImporterProps> = (props) => {
  const [isDragging, setIsDragging] = createSignal(false);
  const [isImporting, setIsImporting] = createSignal(false);
  const [importedRoms, setImportedRoms] = createSignal<StoredRom[]>([]);
  const [errors, setErrors] = createSignal<Array<{ fileName: string; error: string }>>([]);
  const [companionCount, setCompanionCount] = createSignal(0);

  let fileInputRef: HTMLInputElement | undefined;
  let folderInputRef: HTMLInputElement | undefined;

  async function handleFiles(files: FileList | File[]) {
    if (!files.length) return;

    setIsImporting(true);
    setErrors([]);

    const result = await importRoms(files);

    setImportedRoms(prev => [...prev, ...result.successful]);
    setErrors(result.failed);
    setCompanionCount(prev => prev + result.companionFilesImported.length);
    setIsImporting(false);

    if (result.successful.length > 0) {
      props.onImportComplete?.(result.successful);
    }
  }

  async function handleDrop(e: DragEvent) {
    e.preventDefault();
    setIsDragging(false);

    if (!e.dataTransfer) return;

    // Check for folder drops (via DataTransferItemList)
    const items = e.dataTransfer.items;
    if (items && items.length > 0) {
      const files: File[] = [];

      // Process all items (may include folders)
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file') {
          // Try to get as FileSystemEntry for folder support
          const entry = item.webkitGetAsEntry?.();
          if (entry) {
            const entryFiles = await readEntry(entry);
            files.push(...entryFiles);
          } else {
            const file = item.getAsFile();
            if (file) files.push(file);
          }
        }
      }

      if (files.length > 0) {
        handleFiles(files);
        return;
      }
    }

    // Fallback to regular file list
    if (e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  }

  /**
   * Recursively read files from a FileSystemEntry (handles folders)
   */
  async function readEntry(entry: FileSystemEntry): Promise<File[]> {
    if (entry.isFile) {
      return new Promise((resolve) => {
        (entry as FileSystemFileEntry).file(
          (file) => resolve([file]),
          () => resolve([])
        );
      });
    } else if (entry.isDirectory) {
      const dirReader = (entry as FileSystemDirectoryEntry).createReader();
      const entries = await new Promise<FileSystemEntry[]>((resolve) => {
        dirReader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });

      const files: File[] = [];
      for (const subEntry of entries) {
        const subFiles = await readEntry(subEntry);
        files.push(...subFiles);
      }
      return files;
    }
    return [];
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: DragEvent) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleFileSelect(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files) {
      handleFiles(input.files);
    }
  }

  function openFilePicker() {
    fileInputRef?.click();
  }

  function openFolderPicker() {
    folderInputRef?.click();
  }

  function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /** Check if a ROM is a multi-file disc game */
  function isDiscGame(rom: StoredRom): boolean {
    return rom.isMultiFile === true || DISC_SYSTEMS.includes(rom.system);
  }

  return (
    <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div class="bg-gt-surface rounded-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div class="p-6 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 class="text-xl font-bold">Import ROMs</h2>
            <p class="text-sm text-white/50 mt-1">
              Drag & drop ROM files or folders (for PS1/Saturn disc games)
            </p>
          </div>
          <button
            class="control-btn"
            onClick={props.onClose}
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        {/* Drop zone */}
        <div class="p-6 flex-1 overflow-auto">
          <div
            class={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
              isDragging()
                ? 'border-gt-accent bg-gt-accent/10'
                : 'border-white/20 hover:border-white/40'
            }`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
          >
            <Show
              when={!isImporting()}
              fallback={
                <div class="flex flex-col items-center gap-3">
                  <div class="spinner" />
                  <p class="text-white/60">Importing ROMs...</p>
                </div>
              }
            >
              <svg
                class="w-16 h-16 mx-auto mb-4 text-white/30"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
              </svg>
              <p class="text-white/70 mb-3">
                Drop ROM files or folders here
              </p>
              <div class="flex gap-3 justify-center flex-wrap">
                <button
                  class="px-4 py-2 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors"
                  onClick={openFilePicker}
                >
                  Browse Files
                </button>
                <button
                  class="px-4 py-2 bg-purple-600 rounded-lg hover:bg-purple-500 transition-colors flex items-center gap-2"
                  onClick={openFolderPicker}
                  title="For PS1/Saturn games with .cue + .bin files"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
                  </svg>
                  Import Folder
                </button>
              </div>
              <div class="mt-4 space-y-1">
                <p class="text-xs text-white/40">
                  Cartridge ROMs: NES, SNES, Genesis, GBA, N64, Game Boy
                </p>
                <p class="text-xs text-purple-400/70">
                  Disc games (folder): PlayStation, Saturn, Sega CD (.cue + .bin)
                </p>
              </div>
            </Show>
          </div>

          {/* Hidden file inputs */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_ROM_TYPES}
            class="hidden"
            onChange={handleFileSelect}
          />
          <input
            ref={folderInputRef}
            type="file"
            // @ts-expect-error webkitdirectory is a non-standard attribute
            webkitdirectory=""
            multiple
            class="hidden"
            onChange={handleFileSelect}
          />

          {/* Imported ROMs list */}
          <Show when={importedRoms().length > 0}>
            <div class="mt-6">
              <h3 class="text-sm font-medium text-white/70 mb-3">
                Imported ROMs ({importedRoms().length})
                <Show when={companionCount() > 0}>
                  <span class="text-white/40 font-normal ml-2">
                    + {companionCount()} companion file{companionCount() !== 1 ? 's' : ''}
                  </span>
                </Show>
              </h3>
              <div class="space-y-2 max-h-48 overflow-auto">
                <For each={importedRoms()}>
                  {(rom) => (
                    <div class="flex items-center gap-3 p-3 bg-white/5 rounded-lg">
                      <span class={`system-badge ${rom.system}`}>
                        {SYSTEM_NAMES[rom.system]}
                      </span>
                      <div class="flex-1 min-w-0">
                        <div class="truncate text-sm">{rom.fileName}</div>
                        <Show when={isDiscGame(rom) && rom.companionFiles?.length}>
                          <div class="text-xs text-purple-400/70 mt-0.5">
                            Disc image + {rom.companionFiles!.length} file{rom.companionFiles!.length !== 1 ? 's' : ''}
                          </div>
                        </Show>
                      </div>
                      <span class="text-xs text-white/40">
                        {formatSize(rom.sizeBytes)}
                      </span>
                      <Show when={isDiscGame(rom)}>
                        <span title="Disc game">
                          <svg class="w-4 h-4 text-purple-400" viewBox="0 0 24 24" fill="currentColor">
                            <circle cx="12" cy="12" r="10" />
                            <circle cx="12" cy="12" r="3" fill="currentColor" class="text-gt-surface" />
                          </svg>
                        </span>
                      </Show>
                      <svg class="w-5 h-5 text-green-400" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                      </svg>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>

          {/* Errors */}
          <Show when={errors().length > 0}>
            <div class="mt-6">
              <h3 class="text-sm font-medium text-red-400 mb-3">
                Failed Imports ({errors().length})
              </h3>
              <div class="space-y-2 max-h-32 overflow-auto">
                <For each={errors()}>
                  {(err) => (
                    <div class="flex items-start gap-3 p-3 bg-red-500/10 rounded-lg border border-red-500/20">
                      <svg class="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
                      </svg>
                      <div class="flex-1 min-w-0">
                        <p class="text-sm truncate">{err.fileName}</p>
                        <p class="text-xs text-red-400/70">{err.error}</p>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>
        </div>

        {/* Footer */}
        <div class="p-6 border-t border-white/10 flex justify-between items-center">
          <p class="text-xs text-white/30">
            ROMs are stored locally in your browser
          </p>
          <button
            class="px-6 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
            onClick={props.onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default RomImporter;
