import { Component, Show } from 'solid-js';

interface ControlsProps {
  isPlaying: boolean;
  hasNext: boolean;
  hasPrevious: boolean;
  onPlayPause: () => void;
  onSkip: () => void;
  onReplay: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
}

/**
 * Playback control buttons
 */
const Controls: Component<ControlsProps> = (props) => {
  return (
    <div class="flex items-center justify-center gap-4">
      {/* Previous */}
      <Show when={props.hasPrevious}>
        <button
          class="control-btn opacity-60 hover:opacity-100"
          onClick={props.onPrevious}
          title="Previous clip"
        >
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
          </svg>
        </button>
      </Show>

      {/* Replay */}
      <button
        class="control-btn"
        onClick={props.onReplay}
        title="Replay clip (←)"
      >
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
        </svg>
      </button>

      {/* Play/Pause */}
      <button
        class="control-btn control-btn-lg bg-gt-primary/80 hover:bg-gt-primary border-gt-primary/50"
        onClick={props.onPlayPause}
        title={props.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
      >
        <Show
          when={props.isPlaying}
          fallback={
            <svg class="w-7 h-7 ml-1" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          }
        >
          <svg class="w-7 h-7" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
          </svg>
        </Show>
      </button>

      {/* Skip */}
      <button
        class="control-btn"
        onClick={props.onSkip}
        title="Skip clip (→)"
        disabled={!props.hasNext}
        classList={{ 'opacity-50 cursor-not-allowed': !props.hasNext }}
      >
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
        </svg>
      </button>

      {/* Next */}
      <Show when={props.hasNext}>
        <button
          class="control-btn opacity-60 hover:opacity-100"
          onClick={props.onNext}
          title="Next clip"
        >
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
          </svg>
        </button>
      </Show>
    </div>
  );
};

export default Controls;
