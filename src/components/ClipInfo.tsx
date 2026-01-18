import { Component, Show, For } from 'solid-js';
import { SYSTEM_NAMES } from '@/types';
import type { Clip } from '@/types';

interface ClipInfoProps {
  clip: Clip | null;
  currentIndex: number;
  totalClips: number;
  showPosition?: boolean;
}

/**
 * Displays information about the current clip
 */
const ClipInfo: Component<ClipInfoProps> = (props) => {
  return (
    <Show when={props.clip}>
      {(clip) => (
        <div class="clip-info-card animate-slide-up">
          {/* System badge */}
          <div class="flex items-center gap-2 mb-2">
            <span class={`system-badge ${clip().system}`}>
              {SYSTEM_NAMES[clip().system]}
            </span>
            <Show when={clip().difficulty}>
              <span
                class={`system-badge ${
                  clip().difficulty === 'easy'
                    ? 'bg-green-500/20 text-green-400'
                    : clip().difficulty === 'medium'
                    ? 'bg-yellow-500/20 text-yellow-400'
                    : 'bg-red-500/20 text-red-400'
                }`}
              >
                {clip().difficulty}
              </span>
            </Show>
          </div>

          {/* Game name */}
          <h2 class="text-lg font-semibold text-white mb-1">
            {clip().gameName}
          </h2>

          {/* Clip title */}
          <p class="text-sm text-white/70 mb-2">{clip().title}</p>

          {/* Description */}
          <Show when={clip().description}>
            <p class="text-xs text-white/50">{clip().description}</p>
          </Show>

          {/* Position indicator */}
          <Show when={props.showPosition && props.totalClips > 0}>
            <div class="mt-3 flex items-center gap-2 text-xs text-white/40">
              <span>
                {props.currentIndex + 1} / {props.totalClips}
              </span>
              <div class="flex-1 progress-bar">
                <div
                  class="progress-bar-fill"
                  style={{
                    width: `${((props.currentIndex + 1) / props.totalClips) * 100}%`,
                  }}
                />
              </div>
            </div>
          </Show>

          {/* Tags */}
          <Show when={clip().tags && clip().tags!.length > 0}>
            <div class="mt-2 flex flex-wrap gap-1">
              <For each={clip().tags!}>{(tag) => (
                <span class="px-2 py-0.5 bg-white/10 rounded text-xs text-white/50">
                  #{tag}
                </span>
              )}</For>
            </div>
          </Show>
        </div>
      )}
    </Show>
  );
};

export default ClipInfo;
