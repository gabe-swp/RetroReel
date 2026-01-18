/**
 * ConditionBadge - Displays a selected condition as a badge/chip
 *
 * Used in clip creator to show selected exit conditions.
 */

import { Show } from 'solid-js';
import type { GameEvent } from '@/types';

export interface ConditionBadgeProps {
  event: GameEvent;
  onRemove?: () => void;
  compact?: boolean;
}

export function ConditionBadge(props: ConditionBadgeProps) {
  return (
    <div
      class={`inline-flex items-center gap-2 bg-slate-800 border border-slate-600 rounded-lg ${
        props.compact ? 'px-2 py-1 text-sm' : 'px-3 py-2'
      }`}
    >
      <span class={props.compact ? 'text-base' : 'text-lg'}>{props.event.icon}</span>
      <span class="text-white font-medium">{props.event.name}</span>
      <Show when={props.onRemove}>
        <button
          onClick={props.onRemove}
          class="ml-1 text-slate-400 hover:text-red-400 transition-colors"
          aria-label="Remove condition"
        >
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </Show>
    </div>
  );
}

export default ConditionBadge;
