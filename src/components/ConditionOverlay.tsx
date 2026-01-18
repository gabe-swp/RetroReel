/**
 * ConditionOverlay - Displays condition status during gameplay
 *
 * Shows:
 * - "Waiting for: [condition]" during play
 * - "FAILED" flash when condition triggers (death, etc.)
 * - "SUCCESS" flash when positive condition triggers (level complete, etc.)
 * - Timeout countdown when applicable
 */

import { createSignal, Show, createEffect, onCleanup } from 'solid-js';
import type { GameEvent, EventCategory } from '@/types';

export interface ConditionOverlayProps {
  // Condition being waited for
  waitingForEvent?: GameEvent;
  // Current state
  state: 'waiting' | 'triggered' | 'timeout' | 'hidden';
  // For triggered state
  triggeredEvent?: GameEvent;
  // Timeout info
  timeoutSeconds?: number;
  timeRemaining?: number;
  // Callbacks
  onAnimationComplete?: () => void;
}

// Map categories to display type (failure vs success)
const FAILURE_CATEGORIES: EventCategory[] = ['death', 'damage'];
const SUCCESS_CATEGORIES: EventCategory[] = ['progress', 'powerup', 'collection'];

export function ConditionOverlay(props: ConditionOverlayProps) {
  const [showFlash, setShowFlash] = createSignal(false);
  const [flashType, setFlashType] = createSignal<'failure' | 'success' | 'neutral'>('neutral');

  // Handle triggered state animation
  createEffect(() => {
    if (props.state === 'triggered' && props.triggeredEvent) {
      const category = props.triggeredEvent.category;
      if (FAILURE_CATEGORIES.includes(category)) {
        setFlashType('failure');
      } else if (SUCCESS_CATEGORIES.includes(category)) {
        setFlashType('success');
      } else {
        setFlashType('neutral');
      }
      setShowFlash(true);

      // Flash for 3 seconds (matches victory display time)
      const timer = setTimeout(() => {
        setShowFlash(false);
        props.onAnimationComplete?.();
      }, 3000);

      onCleanup(() => clearTimeout(timer));
    }
  });

  // Format remaining time
  const formatTime = (seconds: number) => {
    return `${Math.ceil(seconds)}s`;
  };

  return (
    <>
      {/* Waiting indicator (bottom right) */}
      <Show when={props.state === 'waiting' && props.waitingForEvent}>
        <div class="absolute bottom-4 right-4 bg-black/70 backdrop-blur-sm rounded-lg px-3 py-2 flex items-center gap-2 text-white text-sm">
          <span class="text-lg">{props.waitingForEvent?.icon}</span>
          <div>
            <div class="text-slate-300 text-xs">Waiting for:</div>
            <div class="font-medium">{props.waitingForEvent?.name}</div>
          </div>
          <Show when={props.timeoutSeconds && props.timeRemaining !== undefined}>
            <div class="ml-2 text-slate-400">
              {formatTime(props.timeRemaining!)}
            </div>
          </Show>
        </div>
      </Show>

      {/* Timeout warning (when low time remaining) */}
      <Show when={props.state === 'waiting' && props.timeRemaining !== undefined && props.timeRemaining < 10}>
        <div class="absolute top-4 right-4 bg-yellow-600/90 backdrop-blur-sm rounded-lg px-3 py-2 text-white text-sm font-medium animate-pulse">
          Timeout in {formatTime(props.timeRemaining!)}
        </div>
      </Show>

      {/* Triggered flash overlay */}
      <Show when={showFlash()}>
        <div
          class={`absolute inset-0 flex items-center justify-center z-50 transition-opacity duration-500 ${
            showFlash() ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {/* Background overlay */}
          <div
            class={`absolute inset-0 ${
              flashType() === 'failure'
                ? 'bg-red-900/80'
                : flashType() === 'success'
                ? 'bg-green-900/80'
                : 'bg-slate-900/80'
            }`}
          />

          {/* Content */}
          <div class="relative flex flex-col items-center gap-4 text-white animate-bounce-in">
            <div class="text-6xl">{props.triggeredEvent?.icon}</div>
            <div
              class={`text-4xl font-bold tracking-wider ${
                flashType() === 'failure'
                  ? 'text-red-400'
                  : flashType() === 'success'
                  ? 'text-green-400'
                  : 'text-white'
              }`}
            >
              {flashType() === 'failure'
                ? 'FAILED'
                : flashType() === 'success'
                ? 'SUCCESS'
                : 'TRIGGERED'}
            </div>
            <div class="text-xl text-slate-300">{props.triggeredEvent?.name}</div>
          </div>
        </div>
      </Show>

      {/* Timeout flash overlay */}
      <Show when={props.state === 'timeout'}>
        <div class="absolute inset-0 flex items-center justify-center z-50 bg-yellow-900/80">
          <div class="flex flex-col items-center gap-4 text-white">
            <div class="text-6xl">⏱️</div>
            <div class="text-4xl font-bold tracking-wider text-yellow-400">TIMEOUT</div>
            <div class="text-xl text-slate-300">Moving to next clip...</div>
          </div>
        </div>
      </Show>

      {/* CSS for animations */}
      <style>{`
        @keyframes bounce-in {
          0% {
            transform: scale(0.5);
            opacity: 0;
          }
          50% {
            transform: scale(1.1);
          }
          100% {
            transform: scale(1);
            opacity: 1;
          }
        }
        .animate-bounce-in {
          animation: bounce-in 0.3s ease-out forwards;
        }
      `}</style>
    </>
  );
}

export default ConditionOverlay;
