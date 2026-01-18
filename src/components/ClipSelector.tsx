import { Component, createMemo, For, Show } from 'solid-js';
import type { System, Clip } from '@/types';
import { SYSTEM_NAMES } from '@/types';

interface ClipSelectorProps {
  clips: Clip[];
  selectedIds: string[];
  onAdd: (clipId: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  systemFilter: System | 'all';
  onSystemFilterChange: (system: System | 'all') => void;
}

const ClipSelector: Component<ClipSelectorProps> = (props) => {
  const filteredClips = createMemo(() => {
    let clips = props.clips;

    // Filter by search
    const query = props.searchQuery.toLowerCase();
    if (query) {
      clips = clips.filter(c =>
        c.title.toLowerCase().includes(query) ||
        c.gameName.toLowerCase().includes(query)
      );
    }

    // Filter by system
    if (props.systemFilter !== 'all') {
      clips = clips.filter(c => c.system === props.systemFilter);
    }

    // Sort by title
    return [...clips].sort((a, b) => a.title.localeCompare(b.title));
  });

  function formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }

  return (
    <div class="flex flex-col h-full">
      {/* Header */}
      <div class="p-4 border-b border-white/10">
        <h3 class="text-lg font-bold mb-3">Available Clips</h3>

        {/* Search */}
        <input
          type="text"
          placeholder="Search clips..."
          class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none mb-3"
          value={props.searchQuery}
          onInput={(e) => props.onSearchChange(e.currentTarget.value)}
        />

        {/* System Filter */}
        <select
          class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
          value={props.systemFilter}
          onChange={(e) => props.onSystemFilterChange(e.currentTarget.value as System | 'all')}
        >
          <option value="all">All Systems</option>
          <option value="nes">NES</option>
          <option value="snes">SNES</option>
          <option value="genesis">Genesis</option>
          <option value="gba">GBA</option>
          <option value="psx">PlayStation</option>
        </select>
      </div>

      {/* Clip List */}
      <div class="flex-1 overflow-auto p-4">
        <Show when={filteredClips().length === 0}>
          <div class="text-center py-8 text-white/50">
            <p>No clips found</p>
            <p class="text-sm mt-1">Try adjusting your search or filters</p>
          </div>
        </Show>

        <div class="space-y-2">
          <For each={filteredClips()}>
            {(clip) => {
              const isSelected = () => props.selectedIds.includes(clip.id);

              return (
                <div
                  class={`p-3 rounded-xl transition-colors flex items-center gap-3 ${
                    isSelected()
                      ? 'bg-gt-primary/10 border border-gt-primary/30'
                      : 'bg-white/5 hover:bg-white/10 border border-transparent'
                  }`}
                >
                  {/* System Badge */}
                  <span class={`system-badge ${clip.system} shrink-0`}>
                    {SYSTEM_NAMES[clip.system]}
                  </span>

                  {/* Content */}
                  <div class="flex-1 min-w-0">
                    <div class="font-medium truncate">{clip.title}</div>
                    <div class="text-xs text-white/40 flex items-center gap-2">
                      <span class="truncate">{clip.gameName}</span>
                      <span>•</span>
                      <span class="shrink-0">{formatDuration(clip.durationSeconds)}</span>
                    </div>
                  </div>

                  {/* Add Button */}
                  <button
                    class={`p-2 rounded-lg transition-colors shrink-0 ${
                      isSelected()
                        ? 'bg-gt-primary/30 text-gt-primary cursor-default'
                        : 'bg-gt-primary hover:bg-gt-primary/80 text-white'
                    }`}
                    onClick={() => !isSelected() && props.onAdd(clip.id)}
                    disabled={isSelected()}
                    title={isSelected() ? 'Already added' : 'Add to playlist'}
                  >
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                      {isSelected() ? (
                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
                      ) : (
                        <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                      )}
                    </svg>
                  </button>
                </div>
              );
            }}
          </For>
        </div>
      </div>

      {/* Footer */}
      <div class="p-4 border-t border-white/10 text-sm text-white/40">
        {filteredClips().length} clip{filteredClips().length !== 1 ? 's' : ''} available
      </div>
    </div>
  );
};

export default ClipSelector;
