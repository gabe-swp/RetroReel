/**
 * ConditionPicker - Modal component for selecting exit conditions
 *
 * Displays available game events grouped by category.
 * Users can select one or more events as clip exit conditions.
 */

import { createSignal, For, Show, createMemo } from 'solid-js';
import type { GameEvent, EventCategory } from '@/types';
import { EVENT_CATEGORY_INFO } from '@/types';

export interface ConditionPickerProps {
  events: GameEvent[];
  selectedEventIds: string[];
  onSelect: (eventIds: string[]) => void;
  onClose: () => void;
  gameName?: string;
  multiSelect?: boolean;
  title?: string;
}

export function ConditionPicker(props: ConditionPickerProps) {
  const [searchQuery, setSearchQuery] = createSignal('');
  const [localSelected, setLocalSelected] = createSignal<Set<string>>(
    new Set(props.selectedEventIds)
  );

  // Group events by category
  const groupedEvents = createMemo(() => {
    const groups: Record<string, GameEvent[]> = {};
    const query = searchQuery().toLowerCase();

    for (const event of props.events) {
      // Filter by search query
      if (query) {
        const matchesName = event.name.toLowerCase().includes(query);
        const matchesDesc = event.description?.toLowerCase().includes(query);
        const matchesTags = event.tags?.some((t) => t.toLowerCase().includes(query));
        if (!matchesName && !matchesDesc && !matchesTags) continue;
      }

      const category = event.category;
      if (!groups[category]) {
        groups[category] = [];
      }
      groups[category].push(event);
    }

    return groups;
  });

  // Get category order for display
  const categoryOrder: EventCategory[] = [
    'death',
    'damage',
    'powerup',
    'collection',
    'progress',
    'action',
    'enemy',
    'timer',
    'position',
    'custom',
  ];

  const handleToggle = (eventId: string) => {
    const newSelected = new Set(localSelected());
    if (props.multiSelect) {
      if (newSelected.has(eventId)) {
        newSelected.delete(eventId);
      } else {
        newSelected.add(eventId);
      }
    } else {
      // Single select mode - replace selection
      newSelected.clear();
      newSelected.add(eventId);
    }
    setLocalSelected(newSelected);
  };

  const handleConfirm = () => {
    props.onSelect(Array.from(localSelected()));
    props.onClose();
  };

  const handleClearAll = () => {
    setLocalSelected(new Set<string>());
  };

  return (
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div class="bg-slate-900 rounded-lg shadow-xl max-w-lg w-full max-h-[80vh] flex flex-col">
        {/* Header */}
        <div class="flex items-center justify-between p-4 border-b border-slate-700">
          <div>
            <h2 class="text-lg font-semibold text-white">{props.title || 'Select Exit Condition'}</h2>
            <Show when={props.gameName}>
              <p class="text-sm text-slate-400">{props.gameName}</p>
            </Show>
          </div>
          <button
            onClick={props.onClose}
            class="text-slate-400 hover:text-white p-1"
            aria-label="Close"
          >
            <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Search */}
        <div class="p-4 border-b border-slate-700">
          <input
            type="text"
            placeholder="Search events..."
            value={searchQuery()}
            onInput={(e) => setSearchQuery(e.currentTarget.value)}
            class="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Event List */}
        <div class="flex-1 overflow-y-auto p-4 space-y-4">
          <For each={categoryOrder}>
            {(category) => {
              const events = () => groupedEvents()[category];
              const categoryInfo = EVENT_CATEGORY_INFO[category];

              return (
                <Show when={events()?.length}>
                  <div>
                    <h3 class="text-sm font-medium text-slate-400 mb-2 flex items-center gap-2">
                      <span class="text-lg">{categoryInfo.icon}</span>
                      {categoryInfo.label.toUpperCase()}
                    </h3>
                    <div class="space-y-1">
                      <For each={events()}>
                        {(event) => {
                          const isSelected = () => localSelected().has(event.id);
                          return (
                            <button
                              onClick={() => handleToggle(event.id)}
                              class={`w-full flex items-start gap-3 p-3 rounded-lg text-left transition-colors ${
                                isSelected()
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                              }`}
                            >
                              <span class="text-xl flex-shrink-0">{event.icon}</span>
                              <div class="flex-1 min-w-0">
                                <div class="font-medium">{event.name}</div>
                                <div
                                  class={`text-sm ${
                                    isSelected() ? 'text-indigo-200' : 'text-slate-400'
                                  }`}
                                >
                                  {event.description}
                                </div>
                              </div>
                              <Show when={isSelected()}>
                                <svg
                                  class="w-5 h-5 flex-shrink-0 text-white"
                                  fill="currentColor"
                                  viewBox="0 0 20 20"
                                >
                                  <path
                                    fill-rule="evenodd"
                                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                    clip-rule="evenodd"
                                  />
                                </svg>
                              </Show>
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                </Show>
              );
            }}
          </For>

          {/* Empty state */}
          <Show when={Object.keys(groupedEvents()).length === 0}>
            <div class="text-center py-8 text-slate-400">
              <p>No events found</p>
              <Show when={searchQuery()}>
                <p class="text-sm mt-1">Try a different search term</p>
              </Show>
            </div>
          </Show>
        </div>

        {/* Footer */}
        <div class="flex items-center justify-between p-4 border-t border-slate-700">
          <div class="text-sm text-slate-400">
            {localSelected().size} selected
            <Show when={localSelected().size > 0}>
              <button onClick={handleClearAll} class="ml-2 text-indigo-400 hover:text-indigo-300">
                Clear all
              </button>
            </Show>
          </div>
          <div class="flex gap-2">
            <button
              onClick={props.onClose}
              class="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              class="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors"
            >
              Add Selected
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ConditionPicker;
