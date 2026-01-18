import { Component, createMemo } from 'solid-js';
import { TIMER_RING_RADIUS, TIMER_RING_CIRCUMFERENCE } from '@/utils/constants';

interface TimerProps {
  /** Time remaining in seconds */
  timeRemaining: number;
  /** Progress 0-1 */
  progress: number;
  /** Total duration in seconds */
  duration: number;
  /** Optional size class */
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Circular timer display with countdown
 */
const Timer: Component<TimerProps> = (props) => {
  const sizeClasses = {
    sm: 'w-12 h-12 text-lg',
    md: 'w-16 h-16 text-xl',
    lg: 'w-20 h-20 text-2xl',
  };

  const displayTime = createMemo(() => {
    const seconds = Math.ceil(props.timeRemaining);
    return seconds;
  });

  const strokeOffset = createMemo(() => {
    // Invert progress so circle empties as time runs out
    return TIMER_RING_CIRCUMFERENCE * props.progress;
  });

  const isLow = createMemo(() => props.timeRemaining <= 5);
  const isCritical = createMemo(() => props.timeRemaining <= 3);

  return (
    <div
      class={`timer-ring ${sizeClasses[props.size ?? 'md']} relative flex items-center justify-center`}
    >
      {/* SVG ring */}
      <svg class="absolute inset-0 w-full h-full -rotate-90">
        {/* Background circle */}
        <circle
          class="bg-circle"
          cx="50%"
          cy="50%"
          r={TIMER_RING_RADIUS}
          stroke-width="4"
          fill="none"
          stroke="rgba(255,255,255,0.2)"
        />
        {/* Progress circle */}
        <circle
          class="progress-circle"
          cx="50%"
          cy="50%"
          r={TIMER_RING_RADIUS}
          stroke-width="4"
          fill="none"
          stroke={isCritical() ? '#ef4444' : isLow() ? '#f59e0b' : '#00d9ff'}
          stroke-dasharray={String(TIMER_RING_CIRCUMFERENCE)}
          stroke-dashoffset={strokeOffset()}
          stroke-linecap="round"
        />
      </svg>

      {/* Time display */}
      <span
        class={`font-mono font-bold ${
          isCritical()
            ? 'text-red-400 animate-pulse'
            : isLow()
            ? 'text-amber-400'
            : 'text-white'
        }`}
      >
        {displayTime()}
      </span>
    </div>
  );
};

export default Timer;
