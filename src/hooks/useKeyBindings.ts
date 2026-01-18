import { createSignal, createEffect, onCleanup } from 'solid-js';
import type { System, SystemBindings } from '@/types';
import { getSystemBindings, saveSystemBindings, resetSystemBindings } from '@/storage/db';
import { getDefaultBindings } from '@/utils/defaultKeyBindings';

export interface UseKeyBindingsReturn {
  bindings: () => SystemBindings | null;
  isLoading: () => boolean;
  isDirty: () => boolean;
  error: () => string | null;
  updateBinding: (index: number, key: string, type: 'keyboard' | 'gamepad') => void;
  resetToDefault: () => Promise<void>;
  save: () => Promise<void>;
  revert: () => void;
}

/**
 * Hook for managing key bindings for a specific system
 */
export function useKeyBindings(system: () => System): UseKeyBindingsReturn {
  const [bindings, setBindings] = createSignal<SystemBindings | null>(null);
  const [originalBindings, setOriginalBindings] = createSignal<SystemBindings | null>(null);
  const [isLoading, setIsLoading] = createSignal(true);
  const [isDirty, setIsDirty] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // Load bindings when system changes
  createEffect(() => {
    const currentSystem = system();
    loadBindings(currentSystem);
  });

  async function loadBindings(sys: System) {
    setIsLoading(true);
    setError(null);
    try {
      const loaded = await getSystemBindings(sys);
      setBindings(loaded);
      setOriginalBindings(JSON.parse(JSON.stringify(loaded))); // Deep copy
      setIsDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load bindings');
      // Fallback to defaults
      const defaults = getDefaultBindings(sys);
      setBindings(defaults);
      setOriginalBindings(JSON.parse(JSON.stringify(defaults)));
    } finally {
      setIsLoading(false);
    }
  }

  function updateBinding(index: number, key: string, type: 'keyboard' | 'gamepad') {
    const current = bindings();
    if (!current) return;

    const newBindings = {
      ...current,
      bindings: current.bindings.map(b => {
        if (b.index === index) {
          return {
            ...b,
            [type]: key,
          };
        }
        return b;
      }),
      isCustom: true,
    };

    setBindings(newBindings);
    setIsDirty(true);
  }

  async function resetToDefault() {
    const currentSystem = system();
    setIsLoading(true);
    try {
      const defaults = await resetSystemBindings(currentSystem);
      setBindings(defaults);
      setOriginalBindings(JSON.parse(JSON.stringify(defaults)));
      setIsDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reset bindings');
    } finally {
      setIsLoading(false);
    }
  }

  async function save() {
    const current = bindings();
    if (!current) return;

    setIsLoading(true);
    try {
      await saveSystemBindings(current);
      setOriginalBindings(JSON.parse(JSON.stringify(current)));
      setIsDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save bindings');
    } finally {
      setIsLoading(false);
    }
  }

  function revert() {
    const original = originalBindings();
    if (original) {
      setBindings(JSON.parse(JSON.stringify(original)));
      setIsDirty(false);
    }
  }

  return {
    bindings,
    isLoading,
    isDirty,
    error,
    updateBinding,
    resetToDefault,
    save,
    revert,
  };
}

/**
 * Hook for capturing keyboard input
 * Returns a signal that becomes true when listening, and calls onCapture when a key is pressed
 */
export function useKeyCapture(onCapture: (key: string) => void) {
  const [isListening, setIsListening] = createSignal(false);

  function startListening() {
    setIsListening(true);
  }

  function stopListening() {
    setIsListening(false);
  }

  createEffect(() => {
    if (!isListening()) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      // Ignore modifier-only keys
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        return;
      }

      onCapture(e.key);
      setIsListening(false);
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsListening(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keydown', handleEscape);

    onCleanup(() => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keydown', handleEscape);
    });
  });

  return {
    isListening,
    startListening,
    stopListening,
  };
}

/**
 * Hook for capturing gamepad input
 */
export function useGamepadCapture(onCapture: (button: string) => void) {
  const [isListening, setIsListening] = createSignal(false);
  let animationFrameId: number | null = null;
  let lastButtonStates: boolean[] = [];

  function startListening() {
    setIsListening(true);
    lastButtonStates = [];
    pollGamepad();
  }

  function stopListening() {
    setIsListening(false);
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
  }

  function pollGamepad() {
    if (!isListening()) return;

    const gamepads = navigator.getGamepads();
    for (const gamepad of gamepads) {
      if (!gamepad) continue;

      // Initialize last states if needed
      if (lastButtonStates.length === 0) {
        lastButtonStates = gamepad.buttons.map(b => b.pressed);
        break;
      }

      // Check for newly pressed buttons
      for (let i = 0; i < gamepad.buttons.length; i++) {
        const isPressed = gamepad.buttons[i].pressed;
        const wasPressed = lastButtonStates[i] ?? false;

        if (isPressed && !wasPressed) {
          // Button just pressed - map to EmulatorJS button name
          const buttonName = mapGamepadButtonToName(i);
          if (buttonName) {
            onCapture(buttonName);
            stopListening();
            return;
          }
        }
      }

      // Check axes for significant movement
      for (let i = 0; i < gamepad.axes.length; i++) {
        const value = gamepad.axes[i];
        if (Math.abs(value) > 0.7) {
          const axisName = mapAxisToName(i, value);
          if (axisName) {
            onCapture(axisName);
            stopListening();
            return;
          }
        }
      }

      // Update last states
      lastButtonStates = gamepad.buttons.map(b => b.pressed);
      break; // Only check first connected gamepad
    }

    animationFrameId = requestAnimationFrame(pollGamepad);
  }

  // Cleanup on unmount
  createEffect(() => {
    onCleanup(() => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }
    });
  });

  return {
    isListening,
    startListening,
    stopListening,
  };
}

/**
 * Map standard gamepad button index to EmulatorJS button name
 */
function mapGamepadButtonToName(index: number): string | null {
  const buttonMap: Record<number, string> = {
    0: 'BUTTON_1',  // A
    1: 'BUTTON_2',  // B
    2: 'BUTTON_3',  // X
    3: 'BUTTON_4',  // Y
    4: 'LEFT_TOP_SHOULDER',
    5: 'RIGHT_TOP_SHOULDER',
    6: 'LEFT_BOTTOM_SHOULDER',
    7: 'RIGHT_BOTTOM_SHOULDER',
    8: 'SELECT',
    9: 'START',
    10: 'LEFT_STICK',
    11: 'RIGHT_STICK',
    12: 'DPAD_UP',
    13: 'DPAD_DOWN',
    14: 'DPAD_LEFT',
    15: 'DPAD_RIGHT',
  };
  return buttonMap[index] ?? null;
}

/**
 * Map gamepad axis to EmulatorJS axis name
 */
function mapAxisToName(axisIndex: number, value: number): string | null {
  const direction = value > 0 ? '+1' : '-1';

  if (axisIndex === 0) {
    return `LEFT_STICK_X:${direction}`;
  } else if (axisIndex === 1) {
    return `LEFT_STICK_Y:${direction}`;
  } else if (axisIndex === 2) {
    return `RIGHT_STICK_X:${direction}`;
  } else if (axisIndex === 3) {
    return `RIGHT_STICK_Y:${direction}`;
  }

  return null;
}
