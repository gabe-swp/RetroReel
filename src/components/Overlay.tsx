import { Component, Show, Index, createSignal, createEffect, createMemo } from 'solid-js';
import Timer from './Timer';
import Controls from './Controls';
import ClipInfo from './ClipInfo';
import type { Clip } from '@/types';

interface OverlayProps {
  clip: Clip | null;
  nextClip?: Clip | null;
  isPlaying: boolean;
  isPaused: boolean;
  isLoading: boolean;
  timeRemaining: number;
  progress: number;
  currentIndex: number;
  totalClips: number;
  hasNext: boolean;
  hasPrevious: boolean;
  showTimer?: boolean;
  showInfo?: boolean;
  onPlayPause: () => void;
  onSkip: () => void;
  onReplay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  /** Whether the device is detected as mobile */
  isMobile?: boolean;
  /** Whether the device is in portrait orientation */
  isPortrait?: boolean;
  /** Callback to open key bindings editor */
  onOpenKeyBindings?: () => void;
  /** Whether the overlay is hidden (to access emulator settings) */
  isHidden?: boolean;
  /** Callback to toggle overlay visibility */
  onToggleHidden?: () => void;
}

/**
 * Overlay UI on top of the game canvas
 */
const Overlay: Component<OverlayProps> = (props) => {
  const [mouseIdle, setMouseIdle] = createSignal(false);
  const [showClipInfo, setShowClipInfo] = createSignal(true);
  const [lastClipId, setLastClipId] = createSignal<string | null>(null);
  let hideTimeout: number | null = null;
  let clipInfoTimeout: number | null = null;

  // Create array for progress dots
  const progressDots = createMemo(() =>
    Array.from({ length: Math.min(props.totalClips, 10) }, (_, i) => i)
  );

  // Show clip info when clip changes (first 2 seconds)
  createEffect(() => {
    const clipId = props.clip?.id ?? null;
    if (clipId && clipId !== lastClipId()) {
      setLastClipId(clipId);
      setShowClipInfo(true);

      // Hide after 2 seconds
      if (clipInfoTimeout) clearTimeout(clipInfoTimeout);
      clipInfoTimeout = window.setTimeout(() => {
        setShowClipInfo(false);
      }, 2000);
    }
  });

  // Show clip info during last 2 seconds
  const shouldShowInfo = createMemo(() => {
    if (props.isPaused || props.isLoading) return true;
    if (showClipInfo()) return true;
    // Show during last 2 seconds
    if (props.timeRemaining <= 2 && props.timeRemaining > 0) return true;
    return false;
  });

  // Auto-hide controls after inactivity
  createEffect(() => {
    if (props.isPlaying && !props.isPaused) {
      resetHideTimer();
    } else {
      setMouseIdle(false);
    }
  });

  function resetHideTimer() {
    if (hideTimeout) {
      clearTimeout(hideTimeout);
    }
    setMouseIdle(false);

    hideTimeout = window.setTimeout(() => {
      if (props.isPlaying && !props.isPaused) {
        setMouseIdle(true);
      }
    }, 3000);
  }

  function handleMouseMove() {
    resetHideTimer();
  }

  function handleClick() {
    if (mouseIdle()) {
      setMouseIdle(false);
      resetHideTimer();
    }
  }

  // In portrait mode on mobile, position overlay relative to the game area (top 55%)
  const isPortraitMobile = props.isMobile && props.isPortrait;

  // When overlay is hidden, only show a small collapsed button at the bottom to restore it
  if (props.isHidden) {
    return (
      <div class="absolute z-10 pointer-events-none inset-0">
        {/* Collapsed bar at bottom - click to show full overlay */}
        <button
          class="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-2 rounded-full bg-black/70 hover:bg-black/90 backdrop-blur-sm transition-all pointer-events-auto border border-white/20"
          onClick={(e) => {
            e.stopPropagation();
            props.onToggleHidden?.();
          }}
          title="Show controls (H)"
        >
          <svg class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z" />
          </svg>
          <span class="text-xs text-white font-medium">Show Controls</span>
        </button>

        {/* Minimal timer display when hidden - top left, unobtrusive */}
        <Show when={props.clip && props.isPlaying && !props.isLoading}>
          <div class="absolute top-4 left-14 text-white/60 font-mono text-sm drop-shadow-lg pointer-events-none">
            {Math.ceil(props.timeRemaining)}s
          </div>
        </Show>
      </div>
    );
  }

  return (
    <div
      class={`absolute z-10 flex flex-col pointer-events-none ${
        isPortraitMobile ? 'top-0 left-0 right-0 h-[55%]' : 'inset-0'
      }`}
      onMouseMove={handleMouseMove}
      onClick={handleClick}
    >
      {/* Backdrop gradient */}
      <div
        class="overlay-backdrop transition-opacity duration-300"
        classList={{ 'opacity-0': mouseIdle() && !props.isPaused }}
      />

      {/* Top bar - Timer always visible, compact on mobile portrait */}
      {/* Note: pointer-events-none here to allow exit button clicks through */}
      <div class={`relative z-10 ${
        isPortraitMobile ? 'p-2' : 'p-4'
      }`}>
        {/* Top row - timer on left, progress dots and settings on right */}
        <div class="flex items-start justify-between">
          {/* Left side - leave space for exit button, then timer */}
          <Show when={props.clip}>
            <div class="flex items-center gap-2 ml-12">
              <Timer
                timeRemaining={props.timeRemaining}
                progress={props.progress}
                duration={props.clip?.durationSeconds ?? 0}
                size={isPortraitMobile ? 'sm' : 'md'}
              />
              {/* Countdown text always visible */}
              <div class={`text-white font-mono font-bold drop-shadow-lg ${
                isPortraitMobile ? 'text-sm' : 'text-lg'
              }`}>
                {Math.ceil(props.timeRemaining)}s
              </div>
            </div>
          </Show>

          {/* Right side - Progress dots and settings button */}
          <div
            class="flex items-center gap-3 transition-opacity duration-300"
            classList={{ 'opacity-0': mouseIdle() && !props.isPaused }}
          >
            {/* Progress dots */}
            <Show when={props.totalClips > 1}>
              <div class="flex gap-1">
                <Index each={progressDots()}>
                  {(i) => (
                    <div
                      class={`w-2 h-2 rounded-full transition-colors ${
                        i() === props.currentIndex
                          ? 'bg-gt-accent'
                          : i() < props.currentIndex
                          ? 'bg-white/50'
                          : 'bg-white/20'
                      }`}
                    />
                  )}
                </Index>
                <Show when={props.totalClips > 10}>
                  <span class="text-xs text-white/50 ml-1">
                    +{props.totalClips - 10}
                  </span>
                </Show>
              </div>
            </Show>

            {/* Settings button for key bindings */}
            <Show when={props.onOpenKeyBindings}>
              <button
                class="flex items-center justify-center w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-colors pointer-events-auto"
                onClick={(e) => {
                  e.stopPropagation();
                  props.onOpenKeyBindings?.();
                }}
                title="Key Bindings"
              >
                <svg class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19.14 12.94c.04-.31.06-.63.06-.94 0-.31-.02-.63-.06-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
                </svg>
              </button>
            </Show>
          </div>
        </div>

        {/* Clip info card - below the top bar, aligned to top */}
        <div
          class={`transition-opacity duration-300 ${isPortraitMobile ? 'mt-2' : 'mt-4'}`}
          classList={{ 'opacity-0': !shouldShowInfo() }}
        >
          <ClipInfo
            clip={props.clip}
            currentIndex={props.currentIndex}
            totalClips={props.totalClips}
            showPosition={true}
          />
        </div>
      </div>

      {/* Center - Loading indicator with next clip info */}
      <div class="flex-1 flex items-center justify-center">
        <Show when={props.isLoading}>
          <div class="flex flex-col items-center gap-4 pointer-events-auto text-center px-6">
            {/* Show next clip info if available */}
            <Show when={props.nextClip} fallback={
              <>
                <div class="spinner" />
                <span class="text-sm text-white/70">Loading...</span>
              </>
            }>
              <div class="glass rounded-2xl p-6 max-w-md animate-fade-in">
                <div class="text-xs text-white/50 uppercase tracking-wider mb-2">Up Next</div>
                <h3 class="text-xl font-bold text-white mb-2">{props.nextClip!.title}</h3>
                <div class="text-white/70 mb-3">{props.nextClip!.gameName}</div>
                <div class="flex items-center justify-center gap-3">
                  <span class={`system-badge ${props.nextClip!.system}`}>
                    {props.nextClip!.system.toUpperCase()}
                  </span>
                  <span class="text-sm text-white/50">
                    {props.nextClip!.durationSeconds}s
                  </span>
                </div>
                <div class="mt-4 flex items-center justify-center gap-2">
                  <div class="spinner w-5 h-5" />
                  <span class="text-sm text-white/50">Loading...</span>
                </div>
              </div>
            </Show>
          </div>
        </Show>

        {/* Pause indicator */}
        <Show when={props.isPaused && !props.isLoading}>
          <div class="flex items-center justify-center w-20 h-20 rounded-full bg-black/50 backdrop-blur-sm pointer-events-auto">
            <svg class="w-10 h-10 text-white" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
            </svg>
          </div>
        </Show>
      </div>

      {/* Bottom bar - more compact on mobile portrait */}
      <div class={`relative z-10 pointer-events-auto ${
        isPortraitMobile ? 'p-2' : 'p-4'
      }`}>
        {/* Progress bar */}
        <div class={`progress-bar ${isPortraitMobile ? 'mb-2' : 'mb-4'}`}>
          <div
            class="progress-bar-fill"
            style={{ width: `${props.progress * 100}%` }}
          />
        </div>

        {/* Controls row - hide when mouse idle, compact on mobile */}
        <div
          class="flex items-center justify-center gap-4 transition-opacity duration-300"
          classList={{ 'opacity-0': mouseIdle() && !props.isPaused }}
        >
          {/* Main playback controls */}
          <Controls
            isPlaying={props.isPlaying && !props.isPaused}
            hasNext={props.hasNext}
            hasPrevious={props.hasPrevious}
            onPlayPause={props.onPlayPause}
            onSkip={props.onSkip}
            onReplay={props.onReplay}
            onPrevious={props.onPrevious}
            onNext={props.onNext}
          />

          {/* Hide overlay button - access emulator settings */}
          <Show when={props.onToggleHidden}>
            <button
              class="control-btn opacity-60 hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation();
                props.onToggleHidden?.();
              }}
              title="Hide controls (H) - Access emulator menu"
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 16l-6-6 1.41-1.41L12 13.17l4.59-4.58L18 10z" />
              </svg>
            </button>
          </Show>
        </div>
      </div>
    </div>
  );
};

export default Overlay;
