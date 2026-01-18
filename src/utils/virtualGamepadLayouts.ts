import type { System } from '@/types';

/**
 * Virtual gamepad button configuration for EmulatorJS
 * These map to RetroArch button codes
 */
export interface VirtualButton {
  type: 'button';
  text: string;
  id: string;
  location: 'left' | 'right' | 'center';
  left?: number | string;
  right?: number | string;
  top?: number | string;
  bottom?: number | string;
  fontSize?: number;
  bold?: boolean;
  input_value: number;
}

export interface VirtualDPad {
  type: 'dpad';
  location: 'left' | 'right' | 'center';
  left?: number | string;
  right?: number | string;
  top?: number | string;
  bottom?: number | string;
  joystickInput?: boolean;
  inputValues: [number, number, number, number]; // [up, down, left, right]
}

export interface VirtualZone {
  type: 'zone';
  location: 'left' | 'right' | 'center';
  left?: number | string;
  right?: number | string;
  top?: number | string;
  bottom?: number | string;
  joystickInput: boolean;
  inputValues: [number, number, number, number]; // [right, left, down, up] for analog
}

export type VirtualGamepadElement = VirtualButton | VirtualDPad | VirtualZone;

/**
 * RetroArch button input values
 * These are the standard mappings used by EmulatorJS
 */
export const BUTTON_CODES = {
  B: 0,
  Y: 1,
  SELECT: 2,
  START: 3,
  UP: 4,
  DOWN: 5,
  LEFT: 6,
  RIGHT: 7,
  A: 8,
  X: 9,
  L: 10,
  R: 11,
  L2: 12,
  R2: 13,
  L3: 14,
  R3: 15,
  // Analog stick axes
  LEFT_STICK_RIGHT: 16,
  LEFT_STICK_LEFT: 17,
  LEFT_STICK_DOWN: 18,
  LEFT_STICK_UP: 19,
  RIGHT_STICK_RIGHT: 20,
  RIGHT_STICK_LEFT: 21,
  RIGHT_STICK_DOWN: 22,
  RIGHT_STICK_UP: 23,
} as const;

/**
 * D-Pad input values array format: [up, down, left, right]
 */
const DPAD_VALUES: [number, number, number, number] = [
  BUTTON_CODES.UP,
  BUTTON_CODES.DOWN,
  BUTTON_CODES.LEFT,
  BUTTON_CODES.RIGHT,
];

/**
 * NES Layout - D-Pad, A, B, Start, Select
 */
const NES_LANDSCAPE: VirtualGamepadElement[] = [
  // D-Pad on left side
  {
    type: 'dpad',
    location: 'left',
    left: 80,
    bottom: 60,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons on right side
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 130,
    bottom: 80,
    fontSize: 24,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 50,
    bottom: 80,
    fontSize: 24,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  // Start/Select in center
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -50,
    bottom: 20,
    fontSize: 10,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 50,
    bottom: 20,
    fontSize: 10,
    input_value: BUTTON_CODES.START,
  },
];

const NES_PORTRAIT: VirtualGamepadElement[] = [
  // D-Pad on left - positioned for bottom control area
  {
    type: 'dpad',
    location: 'left',
    left: 100,
    top: 100,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 150,
    top: 110,
    fontSize: 28,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 60,
    top: 110,
    fontSize: 28,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  // Start/Select
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -60,
    top: 200,
    fontSize: 12,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 60,
    top: 200,
    fontSize: 12,
    input_value: BUTTON_CODES.START,
  },
];

/**
 * SNES Layout - D-Pad, A/B/X/Y, L/R, Start, Select
 */
const SNES_LANDSCAPE: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 80,
    bottom: 60,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons (diamond layout)
  {
    type: 'button',
    text: 'X',
    id: 'x',
    location: 'right',
    right: 90,
    bottom: 150,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.X,
  },
  {
    type: 'button',
    text: 'Y',
    id: 'y',
    location: 'right',
    right: 150,
    bottom: 100,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.Y,
  },
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 90,
    bottom: 50,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 30,
    bottom: 100,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  // Shoulder buttons
  {
    type: 'button',
    text: 'L',
    id: 'l',
    location: 'left',
    left: 20,
    top: 20,
    fontSize: 18,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'R',
    id: 'r',
    location: 'right',
    right: 20,
    top: 20,
    fontSize: 18,
    input_value: BUTTON_CODES.R,
  },
  // Start/Select
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -50,
    bottom: 20,
    fontSize: 10,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 50,
    bottom: 20,
    fontSize: 10,
    input_value: BUTTON_CODES.START,
  },
];

const SNES_PORTRAIT: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 100,
    top: 100,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons (diamond layout - larger for portrait)
  {
    type: 'button',
    text: 'X',
    id: 'x',
    location: 'right',
    right: 100,
    top: 50,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.X,
  },
  {
    type: 'button',
    text: 'Y',
    id: 'y',
    location: 'right',
    right: 170,
    top: 110,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.Y,
  },
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 100,
    top: 170,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 30,
    top: 110,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  // Shoulder buttons
  {
    type: 'button',
    text: 'L',
    id: 'l',
    location: 'left',
    left: 30,
    top: 10,
    fontSize: 20,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'R',
    id: 'r',
    location: 'right',
    right: 30,
    top: 10,
    fontSize: 20,
    input_value: BUTTON_CODES.R,
  },
  // Start/Select
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -60,
    top: 230,
    fontSize: 12,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 60,
    top: 230,
    fontSize: 12,
    input_value: BUTTON_CODES.START,
  },
];

/**
 * GBA Layout - D-Pad, A, B, L, R, Start, Select
 */
const GBA_LANDSCAPE: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 80,
    bottom: 60,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 120,
    bottom: 70,
    fontSize: 24,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 50,
    bottom: 100,
    fontSize: 24,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  // Shoulder buttons
  {
    type: 'button',
    text: 'L',
    id: 'l',
    location: 'left',
    left: 20,
    top: 20,
    fontSize: 18,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'R',
    id: 'r',
    location: 'right',
    right: 20,
    top: 20,
    fontSize: 18,
    input_value: BUTTON_CODES.R,
  },
  // Start/Select
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -50,
    bottom: 20,
    fontSize: 10,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 50,
    bottom: 20,
    fontSize: 10,
    input_value: BUTTON_CODES.START,
  },
];

const GBA_PORTRAIT: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 100,
    top: 100,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 140,
    top: 100,
    fontSize: 28,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 50,
    top: 130,
    fontSize: 28,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  // Shoulder buttons
  {
    type: 'button',
    text: 'L',
    id: 'l',
    location: 'left',
    left: 30,
    top: 10,
    fontSize: 20,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'R',
    id: 'r',
    location: 'right',
    right: 30,
    top: 10,
    fontSize: 20,
    input_value: BUTTON_CODES.R,
  },
  // Start/Select
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -60,
    top: 220,
    fontSize: 12,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 60,
    top: 220,
    fontSize: 12,
    input_value: BUTTON_CODES.START,
  },
];

/**
 * Genesis/Mega Drive Layout - D-Pad, A, B, C, Start
 * (X, Y, Z buttons on 6-button controllers, but we'll focus on 3-button for simplicity)
 */
const GENESIS_LANDSCAPE: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 80,
    bottom: 60,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons (A, B, C in a row)
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 160,
    bottom: 80,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.Y, // Genesis A = RetroArch Y
  },
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 100,
    bottom: 80,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'C',
    id: 'c',
    location: 'right',
    right: 40,
    bottom: 80,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.A, // Genesis C = RetroArch A
  },
  // Start
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 0,
    bottom: 20,
    fontSize: 10,
    input_value: BUTTON_CODES.START,
  },
];

const GENESIS_PORTRAIT: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 100,
    top: 100,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 180,
    top: 110,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.Y,
  },
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 110,
    top: 110,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: 'C',
    id: 'c',
    location: 'right',
    right: 40,
    top: 110,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  // Start
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 0,
    top: 220,
    fontSize: 14,
    input_value: BUTTON_CODES.START,
  },
];

/**
 * PlayStation Layout - D-Pad, Triangle/Circle/X/Square, L1/L2/R1/R2, Start, Select
 */
const PSX_LANDSCAPE: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 80,
    bottom: 50,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons (PlayStation style with symbols)
  {
    type: 'button',
    text: '\u25B3', // Triangle
    id: 'triangle',
    location: 'right',
    right: 90,
    bottom: 150,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.X,
  },
  {
    type: 'button',
    text: '\u25CB', // Circle
    id: 'circle',
    location: 'right',
    right: 30,
    bottom: 100,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  {
    type: 'button',
    text: '\u00D7', // Cross (X)
    id: 'cross',
    location: 'right',
    right: 90,
    bottom: 50,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: '\u25A1', // Square
    id: 'square',
    location: 'right',
    right: 150,
    bottom: 100,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.Y,
  },
  // Shoulder buttons (L1/R1)
  {
    type: 'button',
    text: 'L1',
    id: 'l1',
    location: 'left',
    left: 20,
    top: 20,
    fontSize: 14,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'R1',
    id: 'r1',
    location: 'right',
    right: 20,
    top: 20,
    fontSize: 14,
    input_value: BUTTON_CODES.R,
  },
  // Trigger buttons (L2/R2)
  {
    type: 'button',
    text: 'L2',
    id: 'l2',
    location: 'left',
    left: 70,
    top: 20,
    fontSize: 14,
    input_value: BUTTON_CODES.L2,
  },
  {
    type: 'button',
    text: 'R2',
    id: 'r2',
    location: 'right',
    right: 70,
    top: 20,
    fontSize: 14,
    input_value: BUTTON_CODES.R2,
  },
  // Start/Select
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -50,
    bottom: 15,
    fontSize: 9,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 50,
    bottom: 15,
    fontSize: 9,
    input_value: BUTTON_CODES.START,
  },
];

const PSX_PORTRAIT: VirtualGamepadElement[] = [
  // D-Pad
  {
    type: 'dpad',
    location: 'left',
    left: 90,
    top: 110,
    joystickInput: false,
    inputValues: DPAD_VALUES,
  },
  // Face buttons
  {
    type: 'button',
    text: '\u25B3',
    id: 'triangle',
    location: 'right',
    right: 100,
    top: 50,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.X,
  },
  {
    type: 'button',
    text: '\u25CB',
    id: 'circle',
    location: 'right',
    right: 30,
    top: 110,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  {
    type: 'button',
    text: '\u00D7',
    id: 'cross',
    location: 'right',
    right: 100,
    top: 170,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  {
    type: 'button',
    text: '\u25A1',
    id: 'square',
    location: 'right',
    right: 170,
    top: 110,
    fontSize: 26,
    bold: true,
    input_value: BUTTON_CODES.Y,
  },
  // Shoulder buttons
  {
    type: 'button',
    text: 'L1',
    id: 'l1',
    location: 'left',
    left: 20,
    top: 10,
    fontSize: 16,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'L2',
    id: 'l2',
    location: 'left',
    left: 80,
    top: 10,
    fontSize: 16,
    input_value: BUTTON_CODES.L2,
  },
  {
    type: 'button',
    text: 'R1',
    id: 'r1',
    location: 'right',
    right: 20,
    top: 10,
    fontSize: 16,
    input_value: BUTTON_CODES.R,
  },
  {
    type: 'button',
    text: 'R2',
    id: 'r2',
    location: 'right',
    right: 80,
    top: 10,
    fontSize: 16,
    input_value: BUTTON_CODES.R2,
  },
  // Start/Select
  {
    type: 'button',
    text: 'SELECT',
    id: 'select',
    location: 'center',
    left: -60,
    top: 250,
    fontSize: 11,
    input_value: BUTTON_CODES.SELECT,
  },
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 60,
    top: 250,
    fontSize: 11,
    input_value: BUTTON_CODES.START,
  },
];

/**
 * N64 Layout - Complex controller with D-Pad, A/B, C-buttons, L/R/Z, Start
 */
const N64_LANDSCAPE: VirtualGamepadElement[] = [
  // Analog stick (zone) on left - N64 games primarily use analog
  {
    type: 'zone',
    location: 'left',
    left: 80,
    bottom: 80,
    joystickInput: true,
    inputValues: [
      BUTTON_CODES.LEFT_STICK_RIGHT,
      BUTTON_CODES.LEFT_STICK_LEFT,
      BUTTON_CODES.LEFT_STICK_DOWN,
      BUTTON_CODES.LEFT_STICK_UP,
    ],
  },
  // A and B buttons
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 60,
    bottom: 60,
    fontSize: 24,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 120,
    bottom: 40,
    fontSize: 20,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  // C-buttons (using X, Y for C-left/C-right, and additional codes for C-up/C-down)
  {
    type: 'button',
    text: 'C\u2191',
    id: 'cup',
    location: 'right',
    right: 60,
    bottom: 170,
    fontSize: 14,
    input_value: BUTTON_CODES.RIGHT_STICK_UP,
  },
  {
    type: 'button',
    text: 'C\u2193',
    id: 'cdown',
    location: 'right',
    right: 60,
    bottom: 110,
    fontSize: 14,
    input_value: BUTTON_CODES.RIGHT_STICK_DOWN,
  },
  {
    type: 'button',
    text: 'C\u2190',
    id: 'cleft',
    location: 'right',
    right: 110,
    bottom: 140,
    fontSize: 14,
    input_value: BUTTON_CODES.RIGHT_STICK_LEFT,
  },
  {
    type: 'button',
    text: 'C\u2192',
    id: 'cright',
    location: 'right',
    right: 10,
    bottom: 140,
    fontSize: 14,
    input_value: BUTTON_CODES.RIGHT_STICK_RIGHT,
  },
  // L, R, and Z buttons
  {
    type: 'button',
    text: 'L',
    id: 'l',
    location: 'left',
    left: 20,
    top: 20,
    fontSize: 18,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'R',
    id: 'r',
    location: 'right',
    right: 20,
    top: 20,
    fontSize: 18,
    input_value: BUTTON_CODES.R,
  },
  {
    type: 'button',
    text: 'Z',
    id: 'z',
    location: 'left',
    left: 70,
    top: 20,
    fontSize: 18,
    input_value: BUTTON_CODES.L2, // Z maps to L2 in RetroArch
  },
  // Start
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 0,
    bottom: 15,
    fontSize: 10,
    input_value: BUTTON_CODES.START,
  },
];

const N64_PORTRAIT: VirtualGamepadElement[] = [
  // Analog stick
  {
    type: 'zone',
    location: 'left',
    left: 90,
    top: 100,
    joystickInput: true,
    inputValues: [
      BUTTON_CODES.LEFT_STICK_RIGHT,
      BUTTON_CODES.LEFT_STICK_LEFT,
      BUTTON_CODES.LEFT_STICK_DOWN,
      BUTTON_CODES.LEFT_STICK_UP,
    ],
  },
  // A and B buttons
  {
    type: 'button',
    text: 'A',
    id: 'a',
    location: 'right',
    right: 60,
    top: 180,
    fontSize: 28,
    bold: true,
    input_value: BUTTON_CODES.A,
  },
  {
    type: 'button',
    text: 'B',
    id: 'b',
    location: 'right',
    right: 130,
    top: 200,
    fontSize: 22,
    bold: true,
    input_value: BUTTON_CODES.B,
  },
  // C-buttons
  {
    type: 'button',
    text: 'C\u2191',
    id: 'cup',
    location: 'right',
    right: 70,
    top: 50,
    fontSize: 16,
    input_value: BUTTON_CODES.RIGHT_STICK_UP,
  },
  {
    type: 'button',
    text: 'C\u2193',
    id: 'cdown',
    location: 'right',
    right: 70,
    top: 120,
    fontSize: 16,
    input_value: BUTTON_CODES.RIGHT_STICK_DOWN,
  },
  {
    type: 'button',
    text: 'C\u2190',
    id: 'cleft',
    location: 'right',
    right: 130,
    top: 85,
    fontSize: 16,
    input_value: BUTTON_CODES.RIGHT_STICK_LEFT,
  },
  {
    type: 'button',
    text: 'C\u2192',
    id: 'cright',
    location: 'right',
    right: 10,
    top: 85,
    fontSize: 16,
    input_value: BUTTON_CODES.RIGHT_STICK_RIGHT,
  },
  // L, R, Z
  {
    type: 'button',
    text: 'L',
    id: 'l',
    location: 'left',
    left: 20,
    top: 10,
    fontSize: 20,
    input_value: BUTTON_CODES.L,
  },
  {
    type: 'button',
    text: 'Z',
    id: 'z',
    location: 'left',
    left: 80,
    top: 10,
    fontSize: 20,
    input_value: BUTTON_CODES.L2,
  },
  {
    type: 'button',
    text: 'R',
    id: 'r',
    location: 'right',
    right: 20,
    top: 10,
    fontSize: 20,
    input_value: BUTTON_CODES.R,
  },
  // Start
  {
    type: 'button',
    text: 'START',
    id: 'start',
    location: 'center',
    left: 0,
    top: 260,
    fontSize: 12,
    input_value: BUTTON_CODES.START,
  },
];

/**
 * Game Boy / Game Boy Color Layout - D-Pad, A, B, Start, Select
 */
const GB_LANDSCAPE = NES_LANDSCAPE; // Same as NES
const GB_PORTRAIT = NES_PORTRAIT;

/**
 * Layout mapping for all supported systems
 */
interface SystemLayouts {
  landscape: VirtualGamepadElement[];
  portrait: VirtualGamepadElement[];
}

const SYSTEM_LAYOUTS: Record<System, SystemLayouts> = {
  nes: { landscape: NES_LANDSCAPE, portrait: NES_PORTRAIT },
  snes: { landscape: SNES_LANDSCAPE, portrait: SNES_PORTRAIT },
  gb: { landscape: GB_LANDSCAPE, portrait: GB_PORTRAIT },
  gbc: { landscape: GB_LANDSCAPE, portrait: GB_PORTRAIT },
  gba: { landscape: GBA_LANDSCAPE, portrait: GBA_PORTRAIT },
  genesis: { landscape: GENESIS_LANDSCAPE, portrait: GENESIS_PORTRAIT },
  segaMS: { landscape: GENESIS_LANDSCAPE, portrait: GENESIS_PORTRAIT },
  segaGG: { landscape: GENESIS_LANDSCAPE, portrait: GENESIS_PORTRAIT },
  segaCD: { landscape: GENESIS_LANDSCAPE, portrait: GENESIS_PORTRAIT },
  sega32x: { landscape: GENESIS_LANDSCAPE, portrait: GENESIS_PORTRAIT },
  psx: { landscape: PSX_LANDSCAPE, portrait: PSX_PORTRAIT },
  saturn: { landscape: PSX_LANDSCAPE, portrait: PSX_PORTRAIT }, // Similar to PSX
  n64: { landscape: N64_LANDSCAPE, portrait: N64_PORTRAIT },
  nds: { landscape: SNES_LANDSCAPE, portrait: SNES_PORTRAIT }, // DS uses similar layout
  pce: { landscape: NES_LANDSCAPE, portrait: NES_PORTRAIT }, // TurboGrafx similar to NES
  atari2600: { landscape: NES_LANDSCAPE, portrait: NES_PORTRAIT },
  atari7800: { landscape: NES_LANDSCAPE, portrait: NES_PORTRAIT },
  lynx: { landscape: GBA_LANDSCAPE, portrait: GBA_PORTRAIT },
};

/**
 * Get virtual gamepad layout for a specific system and orientation
 */
export function getVirtualGamepadLayout(
  system: System,
  orientation: 'landscape' | 'portrait' = 'landscape'
): VirtualGamepadElement[] {
  const layouts = SYSTEM_LAYOUTS[system];
  if (!layouts) {
    console.warn(`No virtual gamepad layout found for system: ${system}, using NES layout`);
    return orientation === 'portrait' ? NES_PORTRAIT : NES_LANDSCAPE;
  }
  return layouts[orientation];
}

/**
 * Check if a system requires analog stick controls
 */
export function systemRequiresAnalog(system: System): boolean {
  return system === 'n64' || system === 'psx';
}

/**
 * Get the number of buttons for a system (for UI hints)
 */
export function getSystemButtonCount(system: System): number {
  const counts: Record<System, number> = {
    nes: 6,
    snes: 10,
    gb: 6,
    gbc: 6,
    gba: 8,
    genesis: 5,
    segaMS: 5,
    segaGG: 5,
    segaCD: 5,
    sega32x: 5,
    psx: 12,
    saturn: 12,
    n64: 14,
    nds: 10,
    pce: 6,
    atari2600: 6,
    atari7800: 6,
    lynx: 8,
  };
  return counts[system] ?? 6;
}
