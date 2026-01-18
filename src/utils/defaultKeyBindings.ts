import type { System, KeyBinding, SystemBindings } from '@/types';
import { BUTTON_INDICES, GAMEPAD_BUTTON_NAMES } from '@/types';

/**
 * Button labels for display in the UI
 */
export const BUTTON_LABELS: Record<number, string> = {
  // Game controls
  [BUTTON_INDICES.B]: 'B',
  [BUTTON_INDICES.Y]: 'Y',
  [BUTTON_INDICES.SELECT]: 'Select',
  [BUTTON_INDICES.START]: 'Start',
  [BUTTON_INDICES.DPAD_UP]: 'D-Pad Up',
  [BUTTON_INDICES.DPAD_DOWN]: 'D-Pad Down',
  [BUTTON_INDICES.DPAD_LEFT]: 'D-Pad Left',
  [BUTTON_INDICES.DPAD_RIGHT]: 'D-Pad Right',
  [BUTTON_INDICES.A]: 'A',
  [BUTTON_INDICES.X]: 'X',
  [BUTTON_INDICES.L]: 'L',
  [BUTTON_INDICES.R]: 'R',
  [BUTTON_INDICES.L2]: 'L2',
  [BUTTON_INDICES.R2]: 'R2',
  [BUTTON_INDICES.L3]: 'L3',
  [BUTTON_INDICES.R3]: 'R3',
  [BUTTON_INDICES.L_STICK_RIGHT]: 'L-Stick Right',
  [BUTTON_INDICES.L_STICK_LEFT]: 'L-Stick Left',
  [BUTTON_INDICES.L_STICK_DOWN]: 'L-Stick Down',
  [BUTTON_INDICES.L_STICK_UP]: 'L-Stick Up',
  [BUTTON_INDICES.R_STICK_RIGHT]: 'R-Stick Right',
  [BUTTON_INDICES.R_STICK_LEFT]: 'R-Stick Left',
  [BUTTON_INDICES.R_STICK_DOWN]: 'R-Stick Down',
  [BUTTON_INDICES.R_STICK_UP]: 'R-Stick Up',
  // EmulatorJS internal saves (advanced)
  [BUTTON_INDICES.QUICK_SAVE]: 'EJS Save Slot',
  [BUTTON_INDICES.QUICK_LOAD]: 'EJS Load Slot',
  [BUTTON_INDICES.CHANGE_SLOT]: 'EJS Change Slot',
  // Speed controls
  [BUTTON_INDICES.FAST_FORWARD]: 'Fast Forward',
  [BUTTON_INDICES.SLOW_MOTION]: 'Slow Motion',
  [BUTTON_INDICES.REWIND]: 'Rewind',
  // GameTok workflow controls
  [BUTTON_INDICES.GT_SAVE_STATE]: 'Save State',
  [BUTTON_INDICES.GT_LOAD_LAST]: 'Load Last State',
  [BUTTON_INDICES.GT_QUICK_CLIP]: 'Quick Clip',
};

/**
 * System-specific button labels (override generic ones)
 */
export const SYSTEM_BUTTON_LABELS: Partial<Record<System, Partial<Record<number, string>>>> = {
  nes: {
    [BUTTON_INDICES.A]: 'A',
    [BUTTON_INDICES.B]: 'B',
  },
  snes: {
    [BUTTON_INDICES.A]: 'A',
    [BUTTON_INDICES.B]: 'B',
    [BUTTON_INDICES.X]: 'X',
    [BUTTON_INDICES.Y]: 'Y',
  },
  gba: {
    [BUTTON_INDICES.A]: 'A',
    [BUTTON_INDICES.B]: 'B',
  },
  genesis: {
    [BUTTON_INDICES.A]: 'A',
    [BUTTON_INDICES.B]: 'B',
    [BUTTON_INDICES.Y]: 'C',
    [BUTTON_INDICES.X]: 'X',
    [BUTTON_INDICES.L]: 'Y',
    [BUTTON_INDICES.R]: 'Z',
  },
  psx: {
    [BUTTON_INDICES.A]: 'Cross',
    [BUTTON_INDICES.B]: 'Circle',
    [BUTTON_INDICES.X]: 'Square',
    [BUTTON_INDICES.Y]: 'Triangle',
    [BUTTON_INDICES.L]: 'L1',
    [BUTTON_INDICES.R]: 'R1',
  },
  n64: {
    [BUTTON_INDICES.A]: 'A',
    [BUTTON_INDICES.B]: 'B',
    [BUTTON_INDICES.L]: 'L',
    [BUTTON_INDICES.R]: 'R',
    [BUTTON_INDICES.L2]: 'Z',
  },
};

/**
 * Get label for a button, considering system-specific naming
 */
export function getButtonLabel(index: number, system?: System): string {
  if (system && SYSTEM_BUTTON_LABELS[system]?.[index]) {
    return SYSTEM_BUTTON_LABELS[system]![index]!;
  }
  return BUTTON_LABELS[index] || `Button ${index}`;
}

/**
 * Which buttons are used by each system
 */
export const SYSTEM_BUTTONS: Record<System, number[]> = {
  // NES: D-pad, A, B, Start, Select
  nes: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
  // SNES: D-pad, A, B, X, Y, L, R, Start, Select
  snes: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B, BUTTON_INDICES.X, BUTTON_INDICES.Y,
    BUTTON_INDICES.L, BUTTON_INDICES.R,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
  // Game Boy: D-pad, A, B, Start, Select
  gb: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
  // Game Boy Color: Same as GB
  gbc: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
  // GBA: D-pad, A, B, L, R, Start, Select
  gba: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.L, BUTTON_INDICES.R,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
  // N64: D-pad, A, B, L, R, Z, C-buttons (use X/Y/L2/R2), Start, Analog
  n64: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.L, BUTTON_INDICES.R, BUTTON_INDICES.L2, // Z trigger
    BUTTON_INDICES.X, BUTTON_INDICES.Y, BUTTON_INDICES.R2, BUTTON_INDICES.L3, // C-buttons
    BUTTON_INDICES.START,
    BUTTON_INDICES.L_STICK_UP, BUTTON_INDICES.L_STICK_DOWN, BUTTON_INDICES.L_STICK_LEFT, BUTTON_INDICES.L_STICK_RIGHT,
  ],
  // NDS: D-pad, A, B, X, Y, L, R, Start, Select, Touch (not configurable)
  nds: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B, BUTTON_INDICES.X, BUTTON_INDICES.Y,
    BUTTON_INDICES.L, BUTTON_INDICES.R,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
  // Genesis 6-button: D-pad, A, B, C, X, Y, Z, Start
  genesis: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B, BUTTON_INDICES.Y, // A, B, C
    BUTTON_INDICES.X, BUTTON_INDICES.L, BUTTON_INDICES.R, // X, Y, Z
    BUTTON_INDICES.START,
  ],
  // Master System: D-pad, 1, 2
  segaMS: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
  ],
  // Game Gear: D-pad, 1, 2, Start
  segaGG: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.START,
  ],
  // Sega CD: Same as Genesis
  segaCD: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B, BUTTON_INDICES.Y,
    BUTTON_INDICES.X, BUTTON_INDICES.L, BUTTON_INDICES.R,
    BUTTON_INDICES.START,
  ],
  // 32X: Same as Genesis
  sega32x: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B, BUTTON_INDICES.Y,
    BUTTON_INDICES.X, BUTTON_INDICES.L, BUTTON_INDICES.R,
    BUTTON_INDICES.START,
  ],
  // Saturn: D-pad, A, B, C, X, Y, Z, L, R, Start
  saturn: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B, BUTTON_INDICES.Y, // A, B, C
    BUTTON_INDICES.X, BUTTON_INDICES.L, BUTTON_INDICES.R, // X, Y, Z
    BUTTON_INDICES.L2, BUTTON_INDICES.R2, // L, R triggers
    BUTTON_INDICES.START,
  ],
  // PlayStation: D-pad, Cross, Circle, Square, Triangle, L1, R1, L2, R2, Start, Select, L3, R3
  psx: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B, BUTTON_INDICES.X, BUTTON_INDICES.Y, // Cross, Circle, Square, Triangle
    BUTTON_INDICES.L, BUTTON_INDICES.R, BUTTON_INDICES.L2, BUTTON_INDICES.R2,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
    BUTTON_INDICES.L3, BUTTON_INDICES.R3,
    BUTTON_INDICES.L_STICK_UP, BUTTON_INDICES.L_STICK_DOWN, BUTTON_INDICES.L_STICK_LEFT, BUTTON_INDICES.L_STICK_RIGHT,
    BUTTON_INDICES.R_STICK_UP, BUTTON_INDICES.R_STICK_DOWN, BUTTON_INDICES.R_STICK_LEFT, BUTTON_INDICES.R_STICK_RIGHT,
  ],
  // PC Engine: D-pad, I, II, Run, Select
  pce: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
  // Atari 2600: Joystick + 1 button
  atari2600: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A,
  ],
  // Atari 7800: Joystick + 2 buttons
  atari7800: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
  ],
  // Atari Lynx: D-pad, A, B, Option 1, Option 2
  lynx: [
    BUTTON_INDICES.DPAD_UP, BUTTON_INDICES.DPAD_DOWN, BUTTON_INDICES.DPAD_LEFT, BUTTON_INDICES.DPAD_RIGHT,
    BUTTON_INDICES.A, BUTTON_INDICES.B,
    BUTTON_INDICES.START, BUTTON_INDICES.SELECT,
  ],
};

/**
 * Speed control buttons - shared across all systems
 * Hold to activate (fast-forward, slow-motion, rewind)
 */
export const SPEED_CONTROL_BUTTONS: number[] = [
  BUTTON_INDICES.FAST_FORWARD,
  BUTTON_INDICES.SLOW_MOTION,
  BUTTON_INDICES.REWIND,
];

/**
 * GameTok workflow control buttons - Clip Editor specific
 * These control the save state and clip creation workflow
 */
export const WORKFLOW_CONTROL_BUTTONS: number[] = [
  BUTTON_INDICES.GT_SAVE_STATE,
  BUTTON_INDICES.GT_LOAD_LAST,
  BUTTON_INDICES.GT_QUICK_CLIP,
];

/**
 * EmulatorJS internal save slot controls (advanced/hidden)
 * These are separate from GameTok's save state system
 */
export const EJS_SAVE_SLOT_BUTTONS: number[] = [
  BUTTON_INDICES.QUICK_SAVE,
  BUTTON_INDICES.QUICK_LOAD,
  BUTTON_INDICES.CHANGE_SLOT,
];

/**
 * All emulator control buttons (legacy - for backwards compatibility)
 * @deprecated Use SPEED_CONTROL_BUTTONS, WORKFLOW_CONTROL_BUTTONS instead
 */
export const EMULATOR_CONTROL_BUTTONS: number[] = [
  ...SPEED_CONTROL_BUTTONS,
  ...WORKFLOW_CONTROL_BUTTONS,
];

/**
 * Default keyboard bindings (shared across all systems)
 */
const DEFAULT_KEYBOARD: Record<number, string> = {
  // Game controls
  [BUTTON_INDICES.B]: 'x',
  [BUTTON_INDICES.Y]: 's',
  [BUTTON_INDICES.SELECT]: 'Shift',
  [BUTTON_INDICES.START]: 'Enter',
  [BUTTON_INDICES.DPAD_UP]: 'ArrowUp',
  [BUTTON_INDICES.DPAD_DOWN]: 'ArrowDown',
  [BUTTON_INDICES.DPAD_LEFT]: 'ArrowLeft',
  [BUTTON_INDICES.DPAD_RIGHT]: 'ArrowRight',
  [BUTTON_INDICES.A]: 'z',
  [BUTTON_INDICES.X]: 'a',
  [BUTTON_INDICES.L]: 'q',
  [BUTTON_INDICES.R]: 'e',
  [BUTTON_INDICES.L2]: '1',
  [BUTTON_INDICES.R2]: '3',
  [BUTTON_INDICES.L3]: '2',
  [BUTTON_INDICES.R3]: '4',
  [BUTTON_INDICES.L_STICK_UP]: 'i',
  [BUTTON_INDICES.L_STICK_DOWN]: 'k',
  [BUTTON_INDICES.L_STICK_LEFT]: 'j',
  [BUTTON_INDICES.L_STICK_RIGHT]: 'l',
  [BUTTON_INDICES.R_STICK_UP]: 't',
  [BUTTON_INDICES.R_STICK_DOWN]: 'g',
  [BUTTON_INDICES.R_STICK_LEFT]: 'f',
  [BUTTON_INDICES.R_STICK_RIGHT]: 'h',
  // EmulatorJS internal saves (advanced - no defaults)
  [BUTTON_INDICES.QUICK_SAVE]: '',
  [BUTTON_INDICES.QUICK_LOAD]: '',
  [BUTTON_INDICES.CHANGE_SLOT]: '',
  // Speed controls
  [BUTTON_INDICES.FAST_FORWARD]: '`',
  [BUTTON_INDICES.SLOW_MOTION]: '-',
  [BUTTON_INDICES.REWIND]: 'Tab',
  // Workflow controls (Clip Editor)
  [BUTTON_INDICES.GT_SAVE_STATE]: 'F5',
  [BUTTON_INDICES.GT_LOAD_LAST]: 'F8',
  [BUTTON_INDICES.GT_QUICK_CLIP]: 'F9',
};

/**
 * Default gamepad bindings
 */
const DEFAULT_GAMEPAD: Record<number, string> = {
  // Game controls
  [BUTTON_INDICES.B]: GAMEPAD_BUTTON_NAMES.BUTTON_2,
  [BUTTON_INDICES.Y]: GAMEPAD_BUTTON_NAMES.BUTTON_4,
  [BUTTON_INDICES.SELECT]: GAMEPAD_BUTTON_NAMES.SELECT,
  [BUTTON_INDICES.START]: GAMEPAD_BUTTON_NAMES.START,
  [BUTTON_INDICES.DPAD_UP]: GAMEPAD_BUTTON_NAMES.DPAD_UP,
  [BUTTON_INDICES.DPAD_DOWN]: GAMEPAD_BUTTON_NAMES.DPAD_DOWN,
  [BUTTON_INDICES.DPAD_LEFT]: GAMEPAD_BUTTON_NAMES.DPAD_LEFT,
  [BUTTON_INDICES.DPAD_RIGHT]: GAMEPAD_BUTTON_NAMES.DPAD_RIGHT,
  [BUTTON_INDICES.A]: GAMEPAD_BUTTON_NAMES.BUTTON_1,
  [BUTTON_INDICES.X]: GAMEPAD_BUTTON_NAMES.BUTTON_3,
  [BUTTON_INDICES.L]: GAMEPAD_BUTTON_NAMES.LEFT_TOP_SHOULDER,
  [BUTTON_INDICES.R]: GAMEPAD_BUTTON_NAMES.RIGHT_TOP_SHOULDER,
  [BUTTON_INDICES.L2]: GAMEPAD_BUTTON_NAMES.LEFT_BOTTOM_SHOULDER,
  [BUTTON_INDICES.R2]: GAMEPAD_BUTTON_NAMES.RIGHT_BOTTOM_SHOULDER,
  [BUTTON_INDICES.L3]: GAMEPAD_BUTTON_NAMES.L3,
  [BUTTON_INDICES.R3]: GAMEPAD_BUTTON_NAMES.R3,
  [BUTTON_INDICES.L_STICK_UP]: GAMEPAD_BUTTON_NAMES.LEFT_STICK_Y_MINUS,
  [BUTTON_INDICES.L_STICK_DOWN]: GAMEPAD_BUTTON_NAMES.LEFT_STICK_Y_PLUS,
  [BUTTON_INDICES.L_STICK_LEFT]: GAMEPAD_BUTTON_NAMES.LEFT_STICK_X_MINUS,
  [BUTTON_INDICES.L_STICK_RIGHT]: GAMEPAD_BUTTON_NAMES.LEFT_STICK_X_PLUS,
  [BUTTON_INDICES.R_STICK_UP]: GAMEPAD_BUTTON_NAMES.RIGHT_STICK_Y_MINUS,
  [BUTTON_INDICES.R_STICK_DOWN]: GAMEPAD_BUTTON_NAMES.RIGHT_STICK_Y_PLUS,
  [BUTTON_INDICES.R_STICK_LEFT]: GAMEPAD_BUTTON_NAMES.RIGHT_STICK_X_MINUS,
  [BUTTON_INDICES.R_STICK_RIGHT]: GAMEPAD_BUTTON_NAMES.RIGHT_STICK_X_PLUS,
  // EmulatorJS internal saves (advanced - no defaults)
  [BUTTON_INDICES.QUICK_SAVE]: '',
  [BUTTON_INDICES.QUICK_LOAD]: '',
  [BUTTON_INDICES.CHANGE_SLOT]: '',
  // Speed controls - RT for fast forward (hold action, acceptable overlap with R2)
  [BUTTON_INDICES.FAST_FORWARD]: GAMEPAD_BUTTON_NAMES.RIGHT_BOTTOM_SHOULDER,
  [BUTTON_INDICES.SLOW_MOTION]: '',
  [BUTTON_INDICES.REWIND]: '',
  // Workflow controls (Clip Editor) - shoulder buttons for quick access
  // LB = Save State, RB = Quick Clip, LB+RB combo = Load Last (combo handled in ClipEditor)
  [BUTTON_INDICES.GT_SAVE_STATE]: GAMEPAD_BUTTON_NAMES.LEFT_TOP_SHOULDER,  // LB
  [BUTTON_INDICES.GT_LOAD_LAST]: '',  // No direct binding - triggered by LB+RB combo
  [BUTTON_INDICES.GT_QUICK_CLIP]: GAMEPAD_BUTTON_NAMES.RIGHT_TOP_SHOULDER,  // RB
};

/**
 * Get default bindings for a specific system
 * Includes both game controls and emulator controls (speed, save states)
 */
export function getDefaultBindings(system: System): SystemBindings {
  const gameButtons = SYSTEM_BUTTONS[system];
  // Combine game-specific buttons with universal emulator controls
  const allButtons = [...gameButtons, ...EMULATOR_CONTROL_BUTTONS];

  const bindings: KeyBinding[] = allButtons.map(index => ({
    index,
    label: getButtonLabel(index, system),
    keyboard: DEFAULT_KEYBOARD[index] || '',
    gamepad: DEFAULT_GAMEPAD[index] || '',
  }));

  return {
    system,
    bindings,
    isCustom: false,
  };
}

/**
 * Map our button indices to EmulatorJS button names
 */
const BUTTON_INDEX_TO_EJS_NAME: Record<number, string> = {
  [BUTTON_INDICES.B]: 'b',
  [BUTTON_INDICES.Y]: 'y',
  [BUTTON_INDICES.SELECT]: 'select',
  [BUTTON_INDICES.START]: 'start',
  [BUTTON_INDICES.DPAD_UP]: 'up',
  [BUTTON_INDICES.DPAD_DOWN]: 'down',
  [BUTTON_INDICES.DPAD_LEFT]: 'left',
  [BUTTON_INDICES.DPAD_RIGHT]: 'right',
  [BUTTON_INDICES.A]: 'a',
  [BUTTON_INDICES.X]: 'x',
  [BUTTON_INDICES.L]: 'l',
  [BUTTON_INDICES.R]: 'r',
  [BUTTON_INDICES.L2]: 'l2',
  [BUTTON_INDICES.R2]: 'r2',
  [BUTTON_INDICES.L3]: 'l3',
  [BUTTON_INDICES.R3]: 'r3',
  [BUTTON_INDICES.L_STICK_UP]: 'l-stick-up',
  [BUTTON_INDICES.L_STICK_DOWN]: 'l-stick-down',
  [BUTTON_INDICES.L_STICK_LEFT]: 'l-stick-left',
  [BUTTON_INDICES.L_STICK_RIGHT]: 'l-stick-right',
  [BUTTON_INDICES.R_STICK_UP]: 'r-stick-up',
  [BUTTON_INDICES.R_STICK_DOWN]: 'r-stick-down',
  [BUTTON_INDICES.R_STICK_LEFT]: 'r-stick-left',
  [BUTTON_INDICES.R_STICK_RIGHT]: 'r-stick-right',
  [BUTTON_INDICES.QUICK_SAVE]: 'quick-save',
  [BUTTON_INDICES.QUICK_LOAD]: 'quick-load',
  [BUTTON_INDICES.CHANGE_SLOT]: 'change-slot',
  [BUTTON_INDICES.FAST_FORWARD]: 'fast-forward',
  [BUTTON_INDICES.SLOW_MOTION]: 'slow-motion',
  [BUTTON_INDICES.REWIND]: 'rewind',
};

/**
 * Convert our bindings format to EmulatorJS EJS_defaultControls format
 * EmulatorJS expects: { 0: { 'a': ['keyboard', 'gamepad'], 'b': [...], ... } }
 */
export function convertToEJSFormat(bindings: SystemBindings): Record<number, Record<string, string[]>> {
  const player0: Record<string, string[]> = {};

  for (const binding of bindings.bindings) {
    const ejsName = BUTTON_INDEX_TO_EJS_NAME[binding.index];
    if (ejsName) {
      // EmulatorJS expects [keyboard, gamepad] array format
      player0[ejsName] = [binding.keyboard || '', binding.gamepad || ''];
    }
  }

  return { 0: player0 };
}

/**
 * Get a human-readable key name for display
 */
export function formatKeyName(key: string): string {
  const keyMap: Record<string, string> = {
    ' ': 'Space',
    'ArrowUp': '↑',
    'ArrowDown': '↓',
    'ArrowLeft': '←',
    'ArrowRight': '→',
    'Enter': 'Enter',
    'Shift': 'Shift',
    'Control': 'Ctrl',
    'Alt': 'Alt',
    'Tab': 'Tab',
    'Escape': 'Esc',
    'Backspace': 'Backspace',
  };

  if (keyMap[key]) {
    return keyMap[key];
  }

  // Single character keys - uppercase for display
  if (key.length === 1) {
    return key.toUpperCase();
  }

  return key;
}

/**
 * Get a human-readable gamepad button name for display
 */
export function formatGamepadName(name: string): string {
  const nameMap: Record<string, string> = {
    'BUTTON_1': 'A',
    'BUTTON_2': 'B',
    'BUTTON_3': 'X',
    'BUTTON_4': 'Y',
    'DPAD_UP': 'D-Up',
    'DPAD_DOWN': 'D-Down',
    'DPAD_LEFT': 'D-Left',
    'DPAD_RIGHT': 'D-Right',
    'LEFT_TOP_SHOULDER': 'LB',
    'RIGHT_TOP_SHOULDER': 'RB',
    'LEFT_BOTTOM_SHOULDER': 'LT',
    'RIGHT_BOTTOM_SHOULDER': 'RT',
    'SELECT': 'Select',
    'START': 'Start',
    'LEFT_STICK': 'L3',
    'RIGHT_STICK': 'R3',
    'LEFT_STICK_X:+1': 'LS Right',
    'LEFT_STICK_X:-1': 'LS Left',
    'LEFT_STICK_Y:+1': 'LS Down',
    'LEFT_STICK_Y:-1': 'LS Up',
    'RIGHT_STICK_X:+1': 'RS Right',
    'RIGHT_STICK_X:-1': 'RS Left',
    'RIGHT_STICK_Y:+1': 'RS Down',
    'RIGHT_STICK_Y:-1': 'RS Up',
  };

  return nameMap[name] || name || '—';
}

/**
 * All systems that support custom bindings
 */
export const BINDABLE_SYSTEMS: System[] = [
  'nes', 'snes', 'gb', 'gbc', 'gba', 'n64', 'nds',
  'genesis', 'segaMS', 'segaGG', 'segaCD', 'sega32x', 'saturn',
  'psx', 'pce', 'atari2600', 'atari7800', 'lynx',
];

/**
 * Speed control keys interface
 */
export interface SpeedControlKeys {
  fastForward: { keyboard: string; gamepad: string };
  slowMotion: { keyboard: string; gamepad: string };
  rewind: { keyboard: string; gamepad: string };
}

/**
 * Extract speed control keys from system bindings
 * Used by ClipEditor to know which keys to listen for
 */
export function getSpeedControlKeys(bindings: SystemBindings): SpeedControlKeys {
  const findBinding = (index: number) => {
    const binding = bindings.bindings.find(b => b.index === index);
    return {
      keyboard: binding?.keyboard || '',
      gamepad: binding?.gamepad || '',
    };
  };

  return {
    fastForward: findBinding(BUTTON_INDICES.FAST_FORWARD),
    slowMotion: findBinding(BUTTON_INDICES.SLOW_MOTION),
    rewind: findBinding(BUTTON_INDICES.REWIND),
  };
}

/**
 * Get all speed control keyboard keys as an array
 * Used by the emulator iframe to know which keys to forward
 */
export function getSpeedControlKeyboardKeys(bindings: SystemBindings): string[] {
  const speedKeys = getSpeedControlKeys(bindings);
  return [
    speedKeys.fastForward.keyboard,
    speedKeys.slowMotion.keyboard,
    speedKeys.rewind.keyboard,
  ].filter(key => key !== '');
}

/**
 * Workflow control keys interface
 * These are GameTok Clip Editor specific controls
 */
export interface WorkflowControlKeys {
  saveState: { keyboard: string; gamepad: string };
  loadLast: { keyboard: string; gamepad: string };
  quickClip: { keyboard: string; gamepad: string };
}

/**
 * Extract workflow control keys from system bindings
 * Used by ClipEditor for save state and clip creation shortcuts
 */
export function getWorkflowControlKeys(bindings: SystemBindings): WorkflowControlKeys {
  const findBinding = (index: number) => {
    const binding = bindings.bindings.find(b => b.index === index);
    return {
      keyboard: binding?.keyboard || '',
      gamepad: binding?.gamepad || '',
    };
  };

  return {
    saveState: findBinding(BUTTON_INDICES.GT_SAVE_STATE),
    loadLast: findBinding(BUTTON_INDICES.GT_LOAD_LAST),
    quickClip: findBinding(BUTTON_INDICES.GT_QUICK_CLIP),
  };
}
