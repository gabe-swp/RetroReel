import { Component, createSignal, For, Show, onMount } from 'solid-js';
import {
  getImportedRoms,
  removeRom,
  updateRomDisplayName,
  updateRomSystem,
  downloadRom,
  formatFileSize,
} from '@/core';
import { getStorageEstimate } from '@/storage';
import { SYSTEM_NAMES, type System, type StoredRom } from '@/types';

interface RomLibraryProps {
  onClose?: () => void;
  onRomsChanged?: () => void;
}

type SortBy = 'name' | 'system' | 'size' | 'date';
type SortOrder = 'asc' | 'desc';

const RomLibrary: Component<RomLibraryProps> = (props) => {
  const [roms, setRoms] = createSignal<StoredRom[]>([]);
  const [filteredRoms, setFilteredRoms] = createSignal<StoredRom[]>([]);
  const [isLoading, setIsLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [systemFilter, setSystemFilter] = createSignal<System | 'all'>('all');
  const [sortBy, setSortBy] = createSignal<SortBy>('name');
  const [sortOrder, setSortOrder] = createSignal<SortOrder>('asc');

  // Edit state
  const [editingRom, setEditingRom] = createSignal<StoredRom | null>(null);
  const [editName, setEditName] = createSignal('');
  const [editSystem, setEditSystem] = createSignal<System>('nes');

  // Storage stats
  const [storageUsage, setStorageUsage] = createSignal<{ usage: number; quota: number } | null>(null);

  // Confirmation dialog
  const [deleteConfirm, setDeleteConfirm] = createSignal<StoredRom | null>(null);

  onMount(async () => {
    await loadRoms();
    await loadStorageStats();
  });

  async function loadRoms() {
    setIsLoading(true);
    try {
      const loadedRoms = await getImportedRoms();
      setRoms(loadedRoms);
      applyFiltersAndSort(loadedRoms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ROMs');
    } finally {
      setIsLoading(false);
    }
  }

  async function loadStorageStats() {
    try {
      const estimate = await getStorageEstimate();
      setStorageUsage({ usage: estimate.usage, quota: estimate.quota });
    } catch {
      // Ignore storage estimation errors
    }
  }

  function applyFiltersAndSort(romList: StoredRom[] = roms()) {
    let filtered = [...romList];

    // Get list of all .cue files in the library
    const cueFileNames = new Set(
      romList
        .filter(r => r.fileName.toLowerCase().endsWith('.cue'))
        .map(r => r.fileName.toLowerCase())
    );

    // If there are any .cue files, filter out .bin files (they're companion files)
    // Only hide .bin if there's at least one .cue file that could reference it
    if (cueFileNames.size > 0) {
      filtered = filtered.filter(r => {
        const fileName = r.fileName.toLowerCase();
        // Keep if not a .bin file
        if (!fileName.endsWith('.bin')) return true;
        // Hide .bin files when we have .cue files (they're likely companions)
        return false;
      });
    }

    // Apply search filter
    const query = searchQuery().toLowerCase();
    if (query) {
      filtered = filtered.filter(
        (r) =>
          r.fileName.toLowerCase().includes(query) ||
          (r.displayName?.toLowerCase().includes(query) ?? false)
      );
    }

    // Apply system filter
    if (systemFilter() !== 'all') {
      filtered = filtered.filter((r) => r.system === systemFilter());
    }

    // Apply sorting
    filtered.sort((a, b) => {
      let comparison = 0;
      switch (sortBy()) {
        case 'name':
          comparison = (a.displayName || a.fileName).localeCompare(b.displayName || b.fileName);
          break;
        case 'system':
          comparison = a.system.localeCompare(b.system);
          break;
        case 'size':
          comparison = a.sizeBytes - b.sizeBytes;
          break;
        case 'date':
          comparison = new Date(a.addedAt).getTime() - new Date(b.addedAt).getTime();
          break;
      }
      return sortOrder() === 'asc' ? comparison : -comparison;
    });

    setFilteredRoms(filtered);
  }

  function handleSearchChange(query: string) {
    setSearchQuery(query);
    applyFiltersAndSort();
  }

  function handleSystemFilterChange(system: System | 'all') {
    setSystemFilter(system);
    applyFiltersAndSort();
  }

  function handleSortChange(by: SortBy) {
    if (sortBy() === by) {
      setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(by);
      setSortOrder('asc');
    }
    applyFiltersAndSort();
  }

  function startEdit(rom: StoredRom) {
    setEditingRom(rom);
    setEditName(rom.displayName || rom.fileName.replace(/\.[^.]+$/, ''));
    setEditSystem(rom.system);
  }

  async function saveEdit() {
    const rom = editingRom();
    if (!rom) return;

    setIsLoading(true);
    try {
      // Update display name if changed
      const newDisplayName = editName().trim();
      if (newDisplayName && newDisplayName !== rom.displayName) {
        await updateRomDisplayName(rom.id, newDisplayName);
      }

      // Update system if changed
      if (editSystem() !== rom.system) {
        await updateRomSystem(rom.id, editSystem());
      }

      setEditingRom(null);
      await loadRoms();
      props.onRomsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes');
    } finally {
      setIsLoading(false);
    }
  }

  function cancelEdit() {
    setEditingRom(null);
  }

  async function handleDelete(rom: StoredRom) {
    setDeleteConfirm(null);
    setIsLoading(true);
    try {
      await removeRom(rom.id, rom.fileName);
      await loadRoms();
      await loadStorageStats();
      props.onRomsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete ROM');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleExport(rom: StoredRom) {
    try {
      const success = await downloadRom(rom);
      if (!success) {
        setError('Failed to export ROM');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export ROM');
    }
  }

  function formatDate(dateString: string): string {
    return new Date(dateString).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  const totalSize = () => roms().reduce((sum, r) => sum + r.sizeBytes, 0);

  return (
    <div class="fixed inset-0 bg-black/90 flex flex-col z-50">
      {/* Header */}
      <div class="bg-gt-surface border-b border-white/10 p-3 sm:p-4">
        <div class="flex items-center justify-between mb-3 sm:mb-4">
          <div>
            <h2 class="text-lg sm:text-xl font-bold">ROM Library</h2>
            <p class="text-xs sm:text-sm text-white/50">
              {roms().length} ROMs ({formatFileSize(totalSize())})
            </p>
          </div>
          <button class="control-btn w-10 h-10 sm:w-12 sm:h-12" onClick={props.onClose}>
            <svg class="w-5 h-5 sm:w-6 sm:h-6" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        {/* Search and filters */}
        <div class="space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:gap-3">
          {/* Search */}
          <div class="w-full sm:flex-1 sm:min-w-[200px]">
            <input
              type="text"
              placeholder="Search ROMs..."
              value={searchQuery()}
              onInput={(e) => handleSearchChange(e.currentTarget.value)}
              class="w-full px-3 sm:px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none text-sm sm:text-base"
            />
          </div>

          {/* System filter and sort row */}
          <div class="flex gap-2">
            <select
              value={systemFilter()}
              onChange={(e) => handleSystemFilterChange(e.currentTarget.value as System | 'all')}
              class="flex-1 sm:flex-none px-3 sm:px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none text-sm sm:text-base"
            >
              <option value="all">All Systems</option>
              <For each={Object.entries(SYSTEM_NAMES)}>
                {([key, name]) => <option value={key}>{name}</option>}
              </For>
            </select>

            {/* Sort dropdown on mobile, buttons on desktop */}
            <select
              value={sortBy()}
              onChange={(e) => handleSortChange(e.currentTarget.value as SortBy)}
              class="sm:hidden flex-1 px-3 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none text-sm"
            >
              <option value="name">Sort: Name</option>
              <option value="system">Sort: System</option>
              <option value="size">Sort: Size</option>
              <option value="date">Sort: Date</option>
            </select>
          </div>

          {/* Sort buttons - desktop only */}
          <div class="hidden sm:flex items-center gap-2">
            <span class="text-white/50 text-sm">Sort:</span>
            <For each={['name', 'system', 'size', 'date'] as SortBy[]}>
              {(by) => (
                <button
                  class={`px-3 py-1 rounded text-sm transition-colors ${
                    sortBy() === by
                      ? 'bg-gt-primary text-white'
                      : 'bg-white/5 hover:bg-white/10'
                  }`}
                  onClick={() => handleSortChange(by)}
                >
                  {by.charAt(0).toUpperCase() + by.slice(1)}
                  {sortBy() === by && (
                    <span class="ml-1">{sortOrder() === 'asc' ? '↑' : '↓'}</span>
                  )}
                </button>
              )}
            </For>
          </div>
        </div>
      </div>

      {/* Storage info bar */}
      <Show when={storageUsage()}>
        <div class="bg-white/5 px-4 py-2 text-sm text-white/60 flex items-center gap-4">
          <span>
            Storage: {formatFileSize(storageUsage()!.usage)} /{' '}
            {formatFileSize(storageUsage()!.quota)}
          </span>
          <div class="flex-1 h-2 bg-white/10 rounded-full overflow-hidden">
            <div
              class="h-full bg-gt-primary transition-all"
              style={{
                width: `${Math.min(100, (storageUsage()!.usage / storageUsage()!.quota) * 100)}%`,
              }}
            />
          </div>
          <span>{((storageUsage()!.usage / storageUsage()!.quota) * 100).toFixed(1)}%</span>
        </div>
      </Show>

      {/* Error display */}
      <Show when={error()}>
        <div class="bg-red-500/20 border-b border-red-500/30 p-3 text-center text-red-400 flex items-center justify-center gap-2">
          <span>{error()}</span>
          <button class="underline" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      </Show>

      {/* ROM list */}
      <div class="flex-1 overflow-auto p-4">
        <Show
          when={!isLoading()}
          fallback={
            <div class="flex items-center justify-center h-full">
              <div class="spinner" />
            </div>
          }
        >
          <Show
            when={filteredRoms().length > 0}
            fallback={
              <div class="text-center py-12 text-white/40">
                <Show when={roms().length === 0} fallback={<p>No ROMs match your filters</p>}>
                  <p>No ROMs imported yet</p>
                  <p class="text-sm mt-2">Import some ROMs to get started</p>
                </Show>
              </div>
            }
          >
            <div class="space-y-2">
              <For each={filteredRoms()}>
                {(rom) => (
                  <div class="bg-white/5 rounded-xl p-4 hover:bg-white/10 transition-colors">
                    <Show
                      when={editingRom()?.id !== rom.id}
                      fallback={
                        /* Edit mode */
                        <div class="space-y-3">
                          <div>
                            <label class="block text-xs text-white/50 mb-1">Display Name</label>
                            <input
                              type="text"
                              value={editName()}
                              onInput={(e) => setEditName(e.currentTarget.value)}
                              class="w-full px-3 py-2 bg-white/5 border border-white/20 rounded-lg focus:border-gt-primary focus:outline-none"
                            />
                          </div>
                          <div>
                            <label class="block text-xs text-white/50 mb-1">System</label>
                            <select
                              value={editSystem()}
                              onChange={(e) => setEditSystem(e.currentTarget.value as System)}
                              class="w-full px-3 py-2 bg-white/5 border border-white/20 rounded-lg focus:border-gt-primary focus:outline-none"
                            >
                              <For each={Object.entries(SYSTEM_NAMES)}>
                                {([key, name]) => <option value={key}>{name}</option>}
                              </For>
                            </select>
                          </div>
                          <div class="flex gap-2">
                            <button
                              class="px-4 py-2 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors"
                              onClick={saveEdit}
                            >
                              Save
                            </button>
                            <button
                              class="px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                              onClick={cancelEdit}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      }
                    >
                      {/* Display mode */}
                      <div class="flex items-center gap-4">
                        {/* System badge */}
                        <span class={`system-badge ${rom.system} shrink-0`}>
                          {SYSTEM_NAMES[rom.system]}
                        </span>

                        {/* ROM info */}
                        <div class="flex-1 min-w-0">
                          <div class="font-medium truncate">
                            {rom.displayName || rom.fileName}
                          </div>
                          <div class="text-sm text-white/50 truncate">
                            {rom.displayName && rom.fileName !== rom.displayName && (
                              <span class="mr-3">{rom.fileName}</span>
                            )}
                            <span>{formatFileSize(rom.sizeBytes)}</span>
                            <span class="mx-2">•</span>
                            <span>{formatDate(rom.addedAt)}</span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div class="flex items-center gap-2 shrink-0">
                          {/* Edit */}
                          <button
                            class="p-2 hover:bg-white/10 rounded-lg transition-colors"
                            onClick={() => startEdit(rom)}
                            title="Edit"
                          >
                            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                            </svg>
                          </button>

                          {/* Export/Download */}
                          <button
                            class="p-2 hover:bg-white/10 rounded-lg transition-colors"
                            onClick={() => handleExport(rom)}
                            title="Export/Download"
                          >
                            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                            </svg>
                          </button>

                          {/* Delete */}
                          <button
                            class="p-2 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors"
                            onClick={() => setDeleteConfirm(rom)}
                            title="Delete"
                          >
                            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </div>

      {/* Delete confirmation dialog */}
      <Show when={deleteConfirm()}>
        <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-60">
          <div class="bg-gt-surface rounded-xl p-6 max-w-md mx-4">
            <h3 class="text-lg font-bold mb-2">Delete ROM?</h3>
            <p class="text-white/60 mb-4">
              Are you sure you want to delete "{deleteConfirm()!.displayName || deleteConfirm()!.fileName}"?
              This cannot be undone.
            </p>
            <div class="flex gap-3 justify-end">
              <button
                class="px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                onClick={() => setDeleteConfirm(null)}
              >
                Cancel
              </button>
              <button
                class="px-4 py-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors"
                onClick={() => handleDelete(deleteConfirm()!)}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
};

export default RomLibrary;
