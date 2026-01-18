import { Component, createSignal, Show, For } from 'solid-js';
import { clipCreator } from '@/core';

interface ClipEditorAutoSaveListProps {
  onClose?: () => void;
  onStateLoaded?: () => void;
  autoSaveCount: number;
}

/**
 * ClipEditorAutoSaveList - Shows auto-saved states from ClipCreator
 *
 * Displays the round-robin buffer of auto-save states with timestamps,
 * allowing users to load a previous state during clip editing.
 */
const ClipEditorAutoSaveList: Component<ClipEditorAutoSaveListProps> = (props) => {
  const [isLoading, setIsLoading] = createSignal<number | null>(null);
  const [loadedIndex, setLoadedIndex] = createSignal<number | null>(null);

  // Get states sorted by timestamp (newest first)
  const states = () => clipCreator.getAllAutoSaveStates();

  // Format timestamp as relative time
  function formatTime(timestamp: number): string {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}m ago`;
  }

  // Format time as HH:MM:SS
  function formatAbsoluteTime(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  // Format size in KB
  function formatSize(bytes: number): string {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  // Load a state into the emulator
  function handleLoadState(index: number) {
    setIsLoading(index);
    setLoadedIndex(null);

    const success = clipCreator.loadAutoSaveState(index);

    if (success) {
      setLoadedIndex(index);
      props.onStateLoaded?.();

      // Auto-close after successful load
      setTimeout(() => {
        props.onClose?.();
      }, 500);
    }

    setIsLoading(null);
  }

  return (
    <div
      class="fixed inset-0 bg-black/80 flex items-center justify-center z-70"
      onClick={() => props.onClose?.()}
    >
      <div
        class="bg-gt-surface rounded-2xl p-4 max-w-md w-full mx-4 max-h-[70vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-lg font-bold">Auto-Save States</h3>
            <p class="text-sm text-white/50">
              {props.autoSaveCount}/20 states buffered
            </p>
          </div>
          <button
            class="p-2 hover:bg-white/10 rounded-lg transition-colors"
            onClick={() => props.onClose?.()}
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        {/* Empty State */}
        <Show when={states().length === 0}>
          <div class="flex-1 flex flex-col items-center justify-center py-8 text-white/40">
            <svg class="w-12 h-12 mb-3 opacity-50" viewBox="0 0 24 24" fill="currentColor">
              <path d="M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z"/>
            </svg>
            <p class="text-sm">No auto-saves yet</p>
            <p class="text-xs mt-1">
              {clipCreator.isAutoSaveEnabled
                ? 'States will appear here as you play'
                : 'Enable auto-save to start capturing states'}
            </p>
          </div>
        </Show>

        {/* States List */}
        <Show when={states().length > 0}>
          <div class="flex-1 overflow-auto space-y-2">
            <For each={states()}>
              {(state, index) => (
                <button
                  class={`w-full p-3 rounded-xl text-left transition-all ${
                    loadedIndex() === index()
                      ? 'bg-green-500/30 border-2 border-green-500'
                      : isLoading() === index()
                      ? 'bg-gt-primary/30 border-2 border-gt-primary animate-pulse'
                      : 'bg-white/5 hover:bg-white/10 border-2 border-transparent'
                  }`}
                  onClick={() => handleLoadState(index())}
                  disabled={isLoading() !== null}
                >
                  <div class="flex items-start justify-between">
                    <div class="flex-1">
                      {/* Slot and timing info */}
                      <div class="flex items-center gap-2 mb-1">
                        <span class="text-xs px-2 py-0.5 rounded bg-white/10 font-mono">
                          #{index() + 1}
                        </span>
                        <Show when={index() === 0}>
                          <span class="text-xs px-2 py-0.5 rounded bg-green-500/30 text-green-400">
                            Latest
                          </span>
                        </Show>
                        <Show when={state.isManual}>
                          <span class="text-xs px-2 py-0.5 rounded bg-blue-500/30 text-blue-400">
                            Manual
                          </span>
                        </Show>
                      </div>

                      {/* Time info */}
                      <div class="flex items-center gap-3 text-sm">
                        <span class="text-white/70">{formatTime(state.timestamp)}</span>
                        <span class="text-white/40 text-xs">{formatAbsoluteTime(state.timestamp)}</span>
                      </div>

                      {/* Size */}
                      <div class="text-xs text-white/40 mt-1">
                        {formatSize(state.data.byteLength)}
                      </div>
                    </div>

                    {/* Load indicator */}
                    <div class="ml-3 flex items-center">
                      <Show when={loadedIndex() === index()}>
                        <svg class="w-5 h-5 text-green-400" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
                        </svg>
                      </Show>
                      <Show when={isLoading() === index()}>
                        <svg class="w-5 h-5 animate-spin text-gt-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                          <circle cx="12" cy="12" r="10" stroke-opacity="0.25"/>
                          <path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"/>
                        </svg>
                      </Show>
                      <Show when={loadedIndex() !== index() && isLoading() !== index()}>
                        <svg class="w-5 h-5 text-white/30" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M8 5v14l11-7z"/>
                        </svg>
                      </Show>
                    </div>
                  </div>
                </button>
              )}
            </For>
          </div>
        </Show>

        {/* Footer info */}
        <div class="mt-4 pt-3 border-t border-white/10 text-xs text-white/40">
          <div class="flex items-center justify-between">
            <span>
              Auto-save: {clipCreator.isAutoSaveEnabled ? 'On' : 'Off'}
              {clipCreator.isAutoSaveEnabled && ' (every 10s)'}
            </span>
            <span class="text-white/30">
              Click a state to load it
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ClipEditorAutoSaveList;
