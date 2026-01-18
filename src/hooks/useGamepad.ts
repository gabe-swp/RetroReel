import { createSignal, createEffect, onCleanup } from 'solid-js';
import type { GamepadState } from '@/types';

/**
 * Hook for tracking connected gamepads
 */
export function useGamepad() {
  const [gamepads, setGamepads] = createSignal<GamepadState[]>([]);
  const [hasGamepad, setHasGamepad] = createSignal(false);

  createEffect(() => {
    const handleConnect = (event: GamepadEvent) => {
      const gp = event.gamepad;
      setGamepads(prev => [
        ...prev,
        {
          connected: true,
          index: gp.index,
          id: gp.id,
          buttons: Array(gp.buttons.length).fill(false),
          axes: Array.from(gp.axes),
        },
      ]);
      setHasGamepad(true);
    };

    const handleDisconnect = (event: GamepadEvent) => {
      setGamepads(prev => prev.filter(g => g.index !== event.gamepad.index));
      setHasGamepad(gamepads().length > 0);
    };

    window.addEventListener('gamepadconnected', handleConnect);
    window.addEventListener('gamepaddisconnected', handleDisconnect);

    // Check for already connected gamepads
    const existingGamepads = navigator.getGamepads();
    const initialGamepads: GamepadState[] = [];
    for (const gp of existingGamepads) {
      if (gp) {
        initialGamepads.push({
          connected: true,
          index: gp.index,
          id: gp.id,
          buttons: Array(gp.buttons.length).fill(false),
          axes: Array.from(gp.axes),
        });
      }
    }
    if (initialGamepads.length > 0) {
      setGamepads(initialGamepads);
      setHasGamepad(true);
    }

    onCleanup(() => {
      window.removeEventListener('gamepadconnected', handleConnect);
      window.removeEventListener('gamepaddisconnected', handleDisconnect);
    });
  });

  return {
    gamepads,
    hasGamepad,
  };
}
