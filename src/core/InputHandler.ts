import { KEYBOARD_SHORTCUTS } from '@/utils/constants';
import type { GamepadState } from '@/types';

export interface InputEvents {
  onPause: () => void;
  onSkip: () => void;
  onReplay: () => void;
  onMute: () => void;
  onFullscreen: () => void;
}

/**
 * Handles keyboard and gamepad input for UI controls
 * Note: Game input is handled by EmulatorJS directly
 */
class InputHandler {
  private events: Partial<InputEvents> = {};
  private gamepads: Map<number, GamepadState> = new Map();
  private keyboardEnabled: boolean = true;
  private gamepadEnabled: boolean = true;
  private pollInterval: number | null = null;

  // Gamepad button mappings (standard layout)
  private readonly GAMEPAD_BUTTONS = {
    START: 9,     // Start button
    SELECT: 8,    // Select button
    SHOULDER_R: 5, // R1 - Skip
    SHOULDER_L: 4, // L1 - Replay
  };

  /**
   * Set event handlers
   */
  setEvents(events: Partial<InputEvents>): void {
    this.events = { ...this.events, ...events };
  }

  /**
   * Start listening for input
   */
  start(): void {
    this.attachKeyboardListeners();
    this.attachGamepadListeners();
    this.startGamepadPolling();
  }

  /**
   * Stop listening for input
   */
  stop(): void {
    this.detachKeyboardListeners();
    this.detachGamepadListeners();
    this.stopGamepadPolling();
  }

  /**
   * Enable/disable keyboard controls
   */
  setKeyboardEnabled(enabled: boolean): void {
    this.keyboardEnabled = enabled;
  }

  /**
   * Enable/disable gamepad controls
   */
  setGamepadEnabled(enabled: boolean): void {
    this.gamepadEnabled = enabled;
  }

  /**
   * Get connected gamepads
   */
  getConnectedGamepads(): GamepadState[] {
    return Array.from(this.gamepads.values());
  }

  // ============ Keyboard ============

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.keyboardEnabled) return;

    // Ignore if user is typing in an input
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    switch (event.code) {
      case KEYBOARD_SHORTCUTS.PAUSE:
        event.preventDefault();
        this.events.onPause?.();
        break;

      case KEYBOARD_SHORTCUTS.SKIP:
        event.preventDefault();
        this.events.onSkip?.();
        break;

      case KEYBOARD_SHORTCUTS.REPLAY:
        event.preventDefault();
        this.events.onReplay?.();
        break;

      case 'KeyM':
        if (event.key.toLowerCase() === KEYBOARD_SHORTCUTS.MUTE) {
          event.preventDefault();
          this.events.onMute?.();
        }
        break;

      case 'KeyF':
        if (event.key.toLowerCase() === KEYBOARD_SHORTCUTS.FULLSCREEN) {
          event.preventDefault();
          this.events.onFullscreen?.();
        }
        break;
    }
  };

  private attachKeyboardListeners(): void {
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private detachKeyboardListeners(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  // ============ Gamepad ============

  private handleGamepadConnected = (event: GamepadEvent): void => {
    const gamepad = event.gamepad;
    this.gamepads.set(gamepad.index, {
      connected: true,
      index: gamepad.index,
      id: gamepad.id,
      buttons: Array(gamepad.buttons.length).fill(false),
      axes: Array.from(gamepad.axes),
    });
  };

  private handleGamepadDisconnected = (event: GamepadEvent): void => {
    this.gamepads.delete(event.gamepad.index);
  };

  private attachGamepadListeners(): void {
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
  }

  private detachGamepadListeners(): void {
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
  }

  private startGamepadPolling(): void {
    if (this.pollInterval !== null) return;

    // Poll gamepads at 60fps
    this.pollInterval = window.setInterval(() => {
      this.pollGamepads();
    }, 16);
  }

  private stopGamepadPolling(): void {
    if (this.pollInterval !== null) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  private pollGamepads(): void {
    if (!this.gamepadEnabled) return;

    const gamepads = navigator.getGamepads();

    for (const gamepad of gamepads) {
      if (!gamepad) continue;

      const state = this.gamepads.get(gamepad.index);
      if (!state) continue;

      // Check for button presses (rising edge detection)
      for (let i = 0; i < gamepad.buttons.length; i++) {
        const wasPressed = state.buttons[i];
        const isPressed = gamepad.buttons[i].pressed;

        if (isPressed && !wasPressed) {
          this.handleGamepadButton(i);
        }

        state.buttons[i] = isPressed;
      }

      // Update axes
      state.axes = Array.from(gamepad.axes);
    }
  }

  private handleGamepadButton(buttonIndex: number): void {
    switch (buttonIndex) {
      // Note: START button intentionally not mapped to pause
      // as it interferes with in-game Start button functionality
      // Use Start+Back combo (in Player.tsx) to skip clips instead

      case this.GAMEPAD_BUTTONS.SHOULDER_R:
        this.events.onSkip?.();
        break;

      case this.GAMEPAD_BUTTONS.SHOULDER_L:
        this.events.onReplay?.();
        break;
    }
  }
}

// Export singleton instance
export const inputHandler = new InputHandler();

// Export class for testing
export { InputHandler };
