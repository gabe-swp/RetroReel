import { createSignal, createEffect, onCleanup } from 'solid-js';
import { clipManager, playlistEngine, inputHandler } from '@/core';
import type { PlayerState, Clip, GameSession, GameEvent, ConditionEvalResult } from '@/types';

// Missing ROM info for display in dialogs
export interface MissingRomInfo {
  clip: Clip;
  romHash?: string;
  romFileName: string;
}

/**
 * Main hook for player state and controls
 */
export function usePlayer() {
  // Player state signals
  const [state, setState] = createSignal<PlayerState>('idle');
  const [currentClip, setCurrentClip] = createSignal<Clip | null>(null);
  const [timeRemaining, setTimeRemaining] = createSignal(0);
  const [progress, setProgress] = createSignal(0);
  const [volume, setVolume] = createSignal(0.7);
  const [isMuted, setIsMuted] = createSignal(false);

  // Session state
  const [session, setSession] = createSignal<GameSession | null>(null);
  const [currentIndex, setCurrentIndex] = createSignal(0);
  const [totalClips, setTotalClips] = createSignal(0);

  // Error state
  const [error, setError] = createSignal<string | null>(null);

  // Missing ROM state
  const [missingRom, setMissingRom] = createSignal<MissingRomInfo | null>(null);

  // Condition state for conditional clips
  const [conditionState, setConditionState] = createSignal<'hidden' | 'waiting' | 'triggered' | 'timeout'>('hidden');
  const [waitingEvent, setWaitingEvent] = createSignal<GameEvent | null>(null);
  const [triggeredEvent, setTriggeredEvent] = createSignal<GameEvent | null>(null);
  const [conditionTimeRemaining, setConditionTimeRemaining] = createSignal<number | null>(null);

  // Set up event handlers
  createEffect(() => {
    // Clear previous handlers first to prevent accumulation
    clipManager.clearEvents();

    clipManager.setEvents({
      onStateChange: (newState) => {
        setState(newState);
        if (newState !== 'error') {
          setError(null);
        }
        // Reset condition state on new clip load
        if (newState === 'loading') {
          setConditionState('hidden');
          setWaitingEvent(null);
          setTriggeredEvent(null);
        }
      },
      onClipStart: (clip) => {
        setCurrentClip(clip);
        setMissingRom(null); // Clear any previous missing ROM state
      },
      onTimeUpdate: (remaining, prog) => {
        setTimeRemaining(remaining);
        setProgress(prog);
      },
      onError: (err) => {
        setError(err.message);
      },
      onMissingRom: (clip, romHash, romFileName) => {
        setMissingRom({ clip, romHash, romFileName });
      },
      // Conditional clip events
      onConditionTriggered: (_result: ConditionEvalResult, event: GameEvent | null) => {
        setConditionState('triggered');
        setTriggeredEvent(event);
        // Auto-reset after 3 seconds (victory display time)
        setTimeout(() => {
          setConditionState('hidden');
          setTriggeredEvent(null);
        }, 3000);
      },
      onConditionWaiting: (event: GameEvent | null, timeRemaining: number | null) => {
        setConditionState('waiting');
        setWaitingEvent(event);
        setConditionTimeRemaining(timeRemaining);
      },
      onConditionTimeout: () => {
        setConditionState('timeout');
        // Auto-reset after 2 seconds
        setTimeout(() => {
          setConditionState('hidden');
        }, 2000);
      },
    });

    playlistEngine.setEvents({
      onSessionStart: (sess) => {
        setSession(sess);
        setTotalClips(sess.clipQueue.length);
        setCurrentIndex(0);
      },
      onClipChange: (index, clip) => {
        setCurrentIndex(index);
        setCurrentClip(clip);
      },
      onSessionEnd: () => {
        setSession(null);
        setCurrentClip(null);
        setState('idle');
      },
    });

    // Set up input handler
    inputHandler.setEvents({
      onPause: togglePause,
      onSkip: skip,
      onReplay: replay,
      onMute: toggleMute,
      onFullscreen: () => {
        // Handled by emulator
      },
    });

    inputHandler.start();

    onCleanup(() => {
      inputHandler.stop();
    });
  });

  // Actions
  async function startPlaylist(playlistId: string): Promise<void> {
    try {
      setError(null);
      await playlistEngine.startPlaylist(playlistId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start playlist');
    }
  }

  async function startRandom(filters?: Parameters<typeof playlistEngine.startRandomSession>[0]): Promise<void> {
    try {
      setError(null);
      await playlistEngine.startRandomSession(filters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start random session');
    }
  }

  async function stop(): Promise<void> {
    await playlistEngine.endSession();
  }

  function togglePause(): void {
    playlistEngine.togglePause();
  }

  function pause(): void {
    playlistEngine.pause();
  }

  function resume(): void {
    playlistEngine.resume();
  }

  async function skip(): Promise<void> {
    await playlistEngine.skip();
  }

  function replay(): void {
    playlistEngine.replay();
  }

  async function next(): Promise<void> {
    await playlistEngine.next();
  }

  async function previous(): Promise<void> {
    await playlistEngine.previous();
  }

  function changeVolume(newVolume: number): void {
    const clamped = Math.max(0, Math.min(1, newVolume));
    setVolume(clamped);
    clipManager.setVolume(clamped);
    if (clamped > 0 && isMuted()) {
      setIsMuted(false);
    }
  }

  function toggleMute(): void {
    setIsMuted(!isMuted());
    clipManager.setVolume(isMuted() ? 0 : volume());
  }

  // Clear missing ROM state
  function clearMissingRom(): void {
    setMissingRom(null);
  }

  // Retry playing the clip with a specific ROM (for manual override)
  async function retryWithRom(romId: string): Promise<void> {
    const missing = missingRom();
    if (!missing) return;

    setMissingRom(null);
    await clipManager.playClip(missing.clip.id, romId);
  }

  return {
    // State
    state,
    currentClip,
    timeRemaining,
    progress,
    volume,
    isMuted,
    session,
    currentIndex,
    totalClips,
    error,
    missingRom,

    // Condition state
    conditionState,
    waitingEvent,
    triggeredEvent,
    conditionTimeRemaining,

    // Computed
    isPlaying: () => state() === 'playing',
    isPaused: () => state() === 'paused',
    isLoading: () => state() === 'loading' || state() === 'transitioning',
    hasNext: () => playlistEngine.hasNext,
    hasPrevious: () => playlistEngine.hasPrevious,
    nextClip: () => playlistEngine.getClipAt(currentIndex() + 1) ?? null,

    // Actions
    startPlaylist,
    startRandom,
    stop,
    togglePause,
    pause,
    resume,
    skip,
    replay,
    next,
    previous,
    changeVolume,
    toggleMute,
    clearMissingRom,
    retryWithRom,
  };
}
