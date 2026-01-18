import { Component, Show, createSignal, createEffect, lazy, Suspense } from 'solid-js';
import { autoSaveManager } from '@/core';
import type { Clip } from '@/types';

// Lazy load the AutoSaveList modal
const AutoSaveList = lazy(() => import('./AutoSaveList'));

// Loading fallback for the modal
const LoadingModal = () => (
  <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-70">
    <div class="bg-gt-surface rounded-2xl p-6 text-center">
      <div class="animate-spin w-8 h-8 border-2 border-gt-primary border-t-transparent rounded-full mx-auto mb-3" />
      <p class="text-sm text-white/60">Loading...</p>
    </div>
  </div>
);

interface MobileControlsProps {
  clip: Clip | null;
  isPlaying: boolean;
  orientation: 'portrait' | 'landscape';
  onSaveState: () => void;
  onCreateClip: () => void;
  autoSaveEnabled: boolean;
  onToggleAutoSave: () => void;
  isLoading?: boolean;
}

/**
 * Mobile quick action buttons overlay
 * Provides easy access to Save State, Create Clip, and Auto-Save toggle
 *
 * Position varies by orientation:
 * - Landscape: Vertical stack in top-right corner (semi-transparent)
 * - Portrait: Horizontal row above the control area
 */
const MobileControls: Component<MobileControlsProps> = (props) => {
  const [isSaving, setIsSaving] = createSignal(false);
  const [showAutoSaveIndicator, setShowAutoSaveIndicator] = createSignal(false);
  const [lastSaveTime, setLastSaveTime] = createSignal<number | null>(null);
  const [showAutoSaveList, setShowAutoSaveList] = createSignal(false);
  const [poolSize, setPoolSize] = createSignal(0);

  // Track auto-save activity and pool size
  createEffect(() => {
    // Update pool size initially
    setPoolSize(autoSaveManager.getPoolSize());

    if (props.autoSaveEnabled) {
      autoSaveManager.setEvents({
        onAutoSaveCreated: () => {
          setShowAutoSaveIndicator(true);
          setLastSaveTime(Date.now());
          setPoolSize(autoSaveManager.getPoolSize());
          // Flash the indicator
          setTimeout(() => setShowAutoSaveIndicator(false), 500);
        },
        onPoolCleared: () => {
          setPoolSize(0);
        },
      });
    }
  });

  const handleSaveState = async () => {
    if (isSaving()) return;
    setIsSaving(true);
    try {
      await props.onSaveState();
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateClip = async () => {
    if (isSaving()) return;
    setIsSaving(true);
    try {
      await props.onCreateClip();
    } finally {
      setIsSaving(false);
    }
  };

  // Format time since last save for tooltip
  const getLastSaveText = () => {
    const time = lastSaveTime();
    if (!time) return '';
    const seconds = Math.floor((Date.now() - time) / 1000);
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m ago`;
  };

  return (
    <div
      class={`mobile-controls pointer-events-none ${props.orientation}`}
      classList={{
        'landscape': props.orientation === 'landscape',
        'portrait': props.orientation === 'portrait',
      }}
    >
      {/* Auto-save indicator (top-left) */}
      <Show when={props.autoSaveEnabled}>
        <div
          class="auto-save-indicator"
          classList={{ 'saving': showAutoSaveIndicator() }}
          title={`Auto-save enabled${lastSaveTime() ? ` - Last: ${getLastSaveText()}` : ''}`}
        >
          <span class="flex items-center gap-1">
            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="12" r="4" />
            </svg>
            AUTO
          </span>
        </div>
      </Show>

      {/* Quick action buttons */}
      <div
        class={`quick-actions pointer-events-auto ${
          props.orientation === 'landscape'
            ? 'fixed top-16 right-4 flex flex-col gap-2'
            : 'fixed bottom-[46%] left-0 right-0 flex justify-center gap-4 px-4'
        }`}
      >
        {/* Save State Button */}
        <button
          class={`quick-action-btn ${props.orientation}`}
          onClick={handleSaveState}
          disabled={isSaving() || props.isLoading || !props.isPlaying}
          title="Save State"
        >
          <Show
            when={!isSaving()}
            fallback={<div class="spinner-small" />}
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z" />
            </svg>
          </Show>
        </button>

        {/* Create Clip Button */}
        <button
          class={`quick-action-btn ${props.orientation}`}
          onClick={handleCreateClip}
          disabled={isSaving() || props.isLoading || !props.clip}
          title="Create Clip"
        >
          <Show
            when={!isSaving()}
            fallback={<div class="spinner-small" />}
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z" />
            </svg>
          </Show>
        </button>

        {/* Auto-Save Toggle Button */}
        <button
          class={`quick-action-btn ${props.orientation} ${props.autoSaveEnabled ? 'active' : ''}`}
          onClick={props.onToggleAutoSave}
          disabled={props.isLoading || !props.isPlaying}
          title={props.autoSaveEnabled ? 'Disable Auto-Save' : 'Enable Auto-Save'}
        >
          <svg
            class={`w-5 h-5 ${props.autoSaveEnabled ? 'text-green-400' : ''}`}
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
          </svg>
        </button>
      </div>

      {/* Pool status indicator - clickable to view/load states */}
      <Show when={props.autoSaveEnabled || poolSize() > 0}>
        <div class={`fixed pointer-events-auto ${
          props.orientation === 'landscape' ? 'bottom-4 right-4' : 'bottom-[52%] right-4'
        }`}>
          <button
            class={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all ${
              poolSize() > 0
                ? 'bg-gt-primary/80 hover:bg-gt-primary text-white'
                : 'bg-black/50 text-white/50'
            }`}
            onClick={() => setShowAutoSaveList(true)}
            disabled={poolSize() === 0}
            title={poolSize() > 0 ? 'View auto-save states' : 'No auto-saves yet'}
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 14c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z" />
            </svg>
            <span class="font-mono font-medium">
              {poolSize()}/{autoSaveManager.getMaxSlots()}
            </span>
            <Show when={poolSize() > 0}>
              <svg class="w-3 h-3 opacity-60" viewBox="0 0 24 24" fill="currentColor">
                <path d="M7 10l5 5 5-5z"/>
              </svg>
            </Show>
          </button>
        </div>
      </Show>

      {/* Auto-save states modal */}
      <Show when={showAutoSaveList()}>
        <Suspense fallback={<LoadingModal />}>
          <AutoSaveList
            onClose={() => setShowAutoSaveList(false)}
            onStateLoaded={() => {
              // Optionally do something after a state is loaded
            }}
          />
        </Suspense>
      </Show>
    </div>
  );
};

export default MobileControls;
