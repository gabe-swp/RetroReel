import { Component, createSignal, createMemo, onMount, For, Show } from 'solid-js';
import type { System, StoredSaveState, StoredRom } from '@/types';
import { SYSTEM_NAMES } from '@/types';
import { getAllSaveStates, getAllRoms } from '@/storage';

interface EnrichedSaveState extends StoredSaveState {
  romDisplayName?: string;
}

interface SaveStatePickerProps {
  onSelect: (saveState: StoredSaveState) => void;
  onClose: () => void;
  preFilterRomId?: string;
}

type SortBy = 'date' | 'name' | 'system' | 'size';

const SaveStatePicker: Component<SaveStatePickerProps> = (props) => {
  const [saveStates, setSaveStates] = createSignal<EnrichedSaveState[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [systemFilter, setSystemFilter] = createSignal<System | 'all'>('all');
  const [sortBy, setSortBy] = createSignal<SortBy>('date');

  onMount(async () => {
    try {
      const [states, roms] = await Promise.all([
        getAllSaveStates(),
        getAllRoms()
      ]);

      // Create ROM lookup map
      const romMap = new Map<string, StoredRom>(roms.map(r => [r.id, r]));

      // Enrich save states with ROM display names and filter to standalone ones
      const enriched: EnrichedSaveState[] = states
        .filter(s => s.isStandalone)
        .map(state => {
          const rom = state.romId ? romMap.get(state.romId) : undefined;
          return {
            ...state,
            romDisplayName: rom?.displayName || rom?.fileName || state.romFileName || 'Unknown ROM'
          };
        });

      setSaveStates(enriched);
    } catch (error) {
      console.error('Failed to load save states:', error);
    } finally {
      setLoading(false);
    }
  });

  const filteredStates = createMemo(() => {
    let states = saveStates();

    // Pre-filter by ROM if specified
    if (props.preFilterRomId) {
      const preFiltered = states.filter(s => s.romId === props.preFilterRomId);
      const others = states.filter(s => s.romId !== props.preFilterRomId);
      states = [...preFiltered, ...others];
    }

    // Filter by search
    const query = searchQuery().toLowerCase();
    if (query) {
      states = states.filter(s =>
        (s.displayName?.toLowerCase().includes(query)) ||
        (s.romDisplayName?.toLowerCase().includes(query)) ||
        (s.romFileName?.toLowerCase().includes(query))
      );
    }

    // Filter by system
    if (systemFilter() !== 'all') {
      states = states.filter(s => s.system === systemFilter());
    }

    // Sort
    const sort = sortBy();
    states = [...states].sort((a, b) => {
      switch (sort) {
        case 'date':
          return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
        case 'name':
          return (a.displayName || '').localeCompare(b.displayName || '');
        case 'system':
          return a.system.localeCompare(b.system);
        case 'size':
          return b.sizeBytes - a.sizeBytes;
        default:
          return 0;
      }
    });

    return states;
  });

  function formatDateTime(isoString: string): string {
    const date = new Date(isoString);
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <div
      class="fixed inset-0 bg-black/80 flex items-center justify-center z-60 p-4"
      onClick={props.onClose}
    >
      <div
        class="bg-gt-surface rounded-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div class="flex items-center justify-between p-4 border-b border-white/10">
          <h3 class="text-lg font-bold">Select Save State</h3>
          <button
            class="p-2 rounded-lg hover:bg-white/10 transition-colors"
            onClick={props.onClose}
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        {/* Filters */}
        <div class="p-4 border-b border-white/10 flex flex-wrap gap-3">
          {/* Search */}
          <div class="flex-1 min-w-[200px]">
            <input
              type="text"
              placeholder="Search save states..."
              class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
              value={searchQuery()}
              onInput={(e) => setSearchQuery(e.currentTarget.value)}
            />
          </div>

          {/* System Filter */}
          <select
            class="px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
            value={systemFilter()}
            onChange={(e) => setSystemFilter(e.currentTarget.value as System | 'all')}
          >
            <option value="all">All Systems</option>
            <option value="nes">NES</option>
            <option value="snes">SNES</option>
            <option value="genesis">Genesis</option>
            <option value="gba">GBA</option>
            <option value="psx">PlayStation</option>
          </select>

          {/* Sort */}
          <select
            class="px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
            value={sortBy()}
            onChange={(e) => setSortBy(e.currentTarget.value as SortBy)}
          >
            <option value="date">Newest First</option>
            <option value="name">Name (A-Z)</option>
            <option value="system">By System</option>
            <option value="size">By Size</option>
          </select>
        </div>

        {/* Content */}
        <div class="flex-1 overflow-auto p-4">
          <Show when={loading()}>
            <div class="flex items-center justify-center py-12">
              <div class="spinner" />
            </div>
          </Show>

          <Show when={!loading() && filteredStates().length === 0}>
            <div class="text-center py-12 text-white/50">
              <p class="text-lg mb-2">No save states found</p>
              <p class="text-sm">Create save states in the Clip Editor first</p>
            </div>
          </Show>

          <Show when={!loading() && filteredStates().length > 0}>
            <div class="space-y-2">
              <For each={filteredStates()}>
                {(state) => (
                  <button
                    class="w-full p-4 bg-white/5 rounded-xl hover:bg-white/10 transition-colors text-left group"
                    onClick={() => props.onSelect(state)}
                  >
                    <div class="flex items-start gap-3">
                      {/* System Badge */}
                      <span class={`system-badge ${state.system} shrink-0`}>
                        {SYSTEM_NAMES[state.system]}
                      </span>

                      {/* Content */}
                      <div class="flex-1 min-w-0">
                        <div class="font-medium text-white group-hover:text-gt-accent transition-colors">
                          {state.romDisplayName}
                        </div>
                        <div class="text-sm text-white/70 mt-0.5">
                          {state.displayName || 'Unnamed Save'}
                        </div>
                        <div class="text-xs text-white/40 mt-1 flex items-center gap-2 flex-wrap">
                          <span>{formatDateTime(state.addedAt)}</span>
                          <span>•</span>
                          <span>{formatFileSize(state.sizeBytes)}</span>
                        </div>
                      </div>

                      {/* Arrow indicator */}
                      <svg
                        class="w-5 h-5 text-white/30 group-hover:text-gt-accent transition-colors shrink-0"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z" />
                      </svg>
                    </div>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>

        {/* Footer */}
        <div class="p-4 border-t border-white/10 text-center text-sm text-white/40">
          {filteredStates().length} save state{filteredStates().length !== 1 ? 's' : ''} available
        </div>
      </div>
    </div>
  );
};

export default SaveStatePicker;
