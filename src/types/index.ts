// Core system types
export type System =
  | 'nes'
  | 'snes'
  | 'gb'
  | 'gbc'
  | 'gba'
  | 'n64'
  | 'nds'
  | 'genesis'
  | 'segaMS'
  | 'segaGG'
  | 'segaCD'
  | 'sega32x'
  | 'saturn'
  | 'psx'
  | 'pce'
  | 'atari2600'
  | 'atari7800'
  | 'lynx';

export const SYSTEM_NAMES: Record<System, string> = {
  nes: 'NES',
  snes: 'SNES',
  gb: 'Game Boy',
  gbc: 'Game Boy Color',
  gba: 'GBA',
  n64: 'Nintendo 64',
  nds: 'Nintendo DS',
  genesis: 'Genesis',
  segaMS: 'Master System',
  segaGG: 'Game Gear',
  segaCD: 'Sega CD',
  sega32x: 'Sega 32X',
  saturn: 'Saturn',
  psx: 'PlayStation',
  pce: 'TurboGrafx-16',
  atari2600: 'Atari 2600',
  atari7800: 'Atari 7800',
  lynx: 'Atari Lynx',
};

// Clip definition
export interface Clip {
  id: string;
  gameId: string;
  system: System;
  title: string;
  description?: string;
  gameName: string;
  romFileName: string;       // Display hint (original filename)
  romHash?: string;          // SHA-256 hash for matching local ROMs (optional for legacy clips)
  saveStateFileName: string; // Filename in OPFS/storage
  durationSeconds: number;   // 10-60 typically
  difficulty?: 'easy' | 'medium' | 'hard';
  tags?: string[];
  thumbnailUrl?: string;
  createdAt?: string;
  createdBy?: string;        // User ID (from server)
}

// Playlist definition
export interface Playlist {
  id: string;
  name: string;
  description?: string;
  clipIds: string[];
  mode: 'curated' | 'random';
  poolFilters?: PlaylistPoolFilters;
  coverImageUrl?: string;
  createdAt?: string;
}

export interface PlaylistPoolFilters {
  systems?: System[];
  tags?: string[];
  difficulty?: ('easy' | 'medium' | 'hard')[];
  maxDuration?: number;
  minDuration?: number;
}

// Game session state
export interface GameSession {
  playlistId: string;
  currentClipIndex: number;
  clipQueue: string[];      // Ordered clip IDs for this session
  startedAt: number;        // Timestamp
  totalPlayTime: number;    // Milliseconds
  clipsPlayed: number;
  isPaused: boolean;
}

// Player state
export type PlayerState =
  | 'idle'           // No game loaded
  | 'loading'        // Loading ROM/state
  | 'playing'        // Actively playing
  | 'paused'         // User paused
  | 'transitioning'  // Between clips
  | 'error';         // Error occurred

export interface PlayerStatus {
  state: PlayerState;
  currentClip: Clip | null;
  nextClip: Clip | null;
  timeRemaining: number;    // Seconds
  progress: number;         // 0-1
  errorMessage?: string;
}

// Emulator configuration
export interface EmulatorConfig {
  system: System;
  romUrl: string;           // Blob URL or data URL
  saveStateUrl?: string;    // Blob URL or data URL
  gameId?: string;          // Unique ID for settings isolation
  enableThreads?: boolean;
  volume?: number;          // 0-1
}

// Storage metadata
export interface StoredRom {
  id: string;
  fileName: string;         // Entry file (e.g., .cue) or single ROM file - used as OPFS key
  displayName?: string;     // User-editable display name
  system: System;
  sizeBytes: number;        // Total size (including companion files for multi-file games)
  addedAt: string;
  sha256Hash?: string;      // SHA-256 hash for clip matching
  md5Hash?: string;         // Legacy MD5 hash
  lastPlayedAt?: string;
  /** Companion files for multi-file games (e.g., .bin files for .cue) */
  companionFiles?: string[];
  /** True if this is a multi-file game (e.g., CUE/BIN, multi-disc) */
  isMultiFile?: boolean;
  /** Size of just the entry file (for multi-file games, sizeBytes includes all files) */
  entryFileSize?: number;
}

/**
 * Systems that support disc-based multi-file games
 */
export const DISC_SYSTEMS: System[] = ['psx', 'saturn', 'segaCD'];

/**
 * File extensions that indicate disc-based games
 */
export const DISC_EXTENSIONS = ['.cue', '.chd', '.iso', '.bin', '.img', '.mdf', '.pbp', '.ecm'] as const;

export interface StoredSaveState {
  id: string;
  clipId?: string;            // Optional - only set if this is a clip's save state
  fileName: string;
  system: System;
  sizeBytes: number;
  addedAt: string;
  displayName?: string;       // User-friendly name for standalone save states
  romId?: string;             // ID of the ROM this save state belongs to
  romFileName?: string;       // Filename of the ROM (for display)
  isStandalone?: boolean;     // True if this is a standalone save state (not a clip)
}

/**
 * Save Game - Battery/SRAM save data (.sav files)
 * These are the actual in-game saves, not emulator snapshots
 */
export interface StoredSaveGame {
  id: string;
  fileName: string;           // Filename in OPFS (e.g., "game_1234.sav")
  romId: string;              // ID of the ROM this save belongs to
  romFileName: string;        // Original ROM filename (for display)
  system: System;
  sizeBytes: number;
  displayName: string;        // User-friendly name (e.g., "Slot 1", "Main Save")
  addedAt: string;
  updatedAt: string;
  slotNumber?: number;        // Optional slot number (1, 2, 3, etc.)
}

// User preferences
export interface UserPreferences {
  volume: number;
  autoAdvance: boolean;
  showTimer: boolean;
  showClipInfo: boolean;
  preferredSystems: System[];
  sampleDataCleared?: boolean;
  // Mobile-specific preferences
  autoSaveEnabled?: boolean;
  autoSaveIntervalSeconds?: number;
}

// Events
export interface ClipEvent {
  type: 'start' | 'end' | 'skip' | 'replay' | 'pause' | 'resume';
  clipId: string;
  timestamp: number;
  playTime?: number;
}

// Input types
export interface GamepadState {
  connected: boolean;
  index: number;
  id: string;
  buttons: boolean[];
  axes: number[];
}

// Key binding types
export interface KeyBinding {
  index: number;           // 0-29 button index (EmulatorJS standard)
  label: string;           // Human-readable name ("A Button", "D-Pad Up")
  keyboard: string;        // Keyboard key (event.key value)
  gamepad: string;         // Gamepad button name (BUTTON_1, DPAD_UP, etc.)
}

export interface SystemBindings {
  system: System;
  bindings: KeyBinding[];
  isCustom: boolean;       // true if user modified from default
  lastModified?: string;
}

// Button index constants for EmulatorJS (RetroArch mapping)
// 0-23: Game controls
// 24-26: EmulatorJS save slot controls (internal, rarely used)
// 27-29: Speed controls
// 30-32: GameTok workflow controls (Clip Editor specific)
export const BUTTON_INDICES = {
  // Game controls (0-23)
  B: 0,
  Y: 1,
  SELECT: 2,
  START: 3,
  DPAD_UP: 4,
  DPAD_DOWN: 5,
  DPAD_LEFT: 6,
  DPAD_RIGHT: 7,
  A: 8,
  X: 9,
  L: 10,
  R: 11,
  L2: 12,
  R2: 13,
  L3: 14,
  R3: 15,
  L_STICK_RIGHT: 16,
  L_STICK_LEFT: 17,
  L_STICK_DOWN: 18,
  L_STICK_UP: 19,
  R_STICK_RIGHT: 20,
  R_STICK_LEFT: 21,
  R_STICK_DOWN: 22,
  R_STICK_UP: 23,
  // EmulatorJS internal save slots (24-26) - advanced, rarely needed
  QUICK_SAVE: 24,
  QUICK_LOAD: 25,
  CHANGE_SLOT: 26,
  // Speed controls (27-29)
  FAST_FORWARD: 27,
  SLOW_MOTION: 28,
  REWIND: 29,
  // GameTok Workflow controls (30-32) - Clip Editor specific
  GT_SAVE_STATE: 30,    // Create save state (for clips)
  GT_LOAD_LAST: 31,     // Load most recent save state
  GT_QUICK_CLIP: 32,    // Create 15s clip from last state
} as const;

// Gamepad button names for EmulatorJS
export const GAMEPAD_BUTTON_NAMES = {
  BUTTON_1: 'BUTTON_1',       // A/Cross
  BUTTON_2: 'BUTTON_2',       // B/Circle
  BUTTON_3: 'BUTTON_3',       // X/Square
  BUTTON_4: 'BUTTON_4',       // Y/Triangle
  DPAD_UP: 'DPAD_UP',
  DPAD_DOWN: 'DPAD_DOWN',
  DPAD_LEFT: 'DPAD_LEFT',
  DPAD_RIGHT: 'DPAD_RIGHT',
  LEFT_TOP_SHOULDER: 'LEFT_TOP_SHOULDER',       // L/L1
  RIGHT_TOP_SHOULDER: 'RIGHT_TOP_SHOULDER',     // R/R1
  LEFT_BOTTOM_SHOULDER: 'LEFT_BOTTOM_SHOULDER', // L2
  RIGHT_BOTTOM_SHOULDER: 'RIGHT_BOTTOM_SHOULDER', // R2
  SELECT: 'SELECT',
  START: 'START',
  LEFT_STICK_X_PLUS: 'LEFT_STICK_X:+1',
  LEFT_STICK_X_MINUS: 'LEFT_STICK_X:-1',
  LEFT_STICK_Y_PLUS: 'LEFT_STICK_Y:+1',
  LEFT_STICK_Y_MINUS: 'LEFT_STICK_Y:-1',
  RIGHT_STICK_X_PLUS: 'RIGHT_STICK_X:+1',
  RIGHT_STICK_X_MINUS: 'RIGHT_STICK_X:-1',
  RIGHT_STICK_Y_PLUS: 'RIGHT_STICK_Y:+1',
  RIGHT_STICK_Y_MINUS: 'RIGHT_STICK_Y:-1',
  L3: 'LEFT_STICK',
  R3: 'RIGHT_STICK',
} as const;

// ============================================
// CONDITIONAL CLIPS SYSTEM TYPES
// ============================================

/**
 * Game Memory Profile - identifies a specific game and its memory layout
 * One profile per unique ROM (identified by hash)
 */
export interface GameMemoryProfile {
  id: string;
  romHash: string;              // SHA-256 hash for exact ROM matching
  romFileName?: string;         // Original filename (fallback display)
  gameName: string;             // "Super Mario Bros. 3"
  system: System;
  region?: string;              // "USA", "EUR", "JPN"
  baseOffset: number;           // RAM base offset in WASM heap
  verified: boolean;            // Has the offset been tested and confirmed?
  source?: string;              // "manual", "retroachievements", "datacrystal"
  // Calibration fields for auto-discovering base offset
  calibrationAddress?: number;      // Known address for auto-calibration
  calibrationExpectedMin?: number;  // Minimum expected value
  calibrationExpectedMax?: number;  // Maximum expected value
  calibrationDescription?: string;  // Human-readable description
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Memory Address - a specific location in game RAM
 * Used to define where game state values are stored
 */
export interface MemoryAddress {
  id: string;
  profileId: string;            // Links to GameMemoryProfile
  address: number;              // NES/SNES/etc address (e.g., 0x0736)
  name: string;                 // Internal key: "lives", "powerUp"
  label: string;                // Display name: "Lives", "Power-Up"
  description?: string;         // "Player's remaining lives (0-99)"
  size: MemorySize;
  format: MemoryFormat;
  minValue?: number;            // For validation/display
  maxValue?: number;
  valueLabels?: Record<number, string>;  // {0: "Small", 1: "Big", 2: "Fire"}
}

export type MemorySize = 'byte' | 'word' | 'dword';
export type MemoryFormat = 'unsigned' | 'signed' | 'bcd' | 'bitfield';

/**
 * Event Category - groups events for UI organization
 */
export type EventCategory =
  | 'death'       // 💀 Player death, game over
  | 'progress'    // 🏁 Level complete, checkpoint, world advance
  | 'powerup'     // 🍄 Gained power-up
  | 'damage'      // 💔 Lost power-up, took damage
  | 'collection'  // 🪙 Coins, items, 1-ups
  | 'action'      // 🎮 Jump, attack, special move
  | 'enemy'       // 👾 Enemy killed, boss defeated
  | 'timer'       // ⏱️ Time-based events
  | 'position'    // 📍 Reached location
  | 'custom';     // ⚙️ User-defined

export const EVENT_CATEGORY_INFO: Record<EventCategory, { icon: string; label: string }> = {
  death: { icon: '💀', label: 'Death' },
  progress: { icon: '🏁', label: 'Progress' },
  powerup: { icon: '🍄', label: 'Power-Up' },
  damage: { icon: '💔', label: 'Damage' },
  collection: { icon: '🪙', label: 'Collection' },
  action: { icon: '🎮', label: 'Action' },
  enemy: { icon: '👾', label: 'Enemy' },
  timer: { icon: '⏱️', label: 'Timer' },
  position: { icon: '📍', label: 'Position' },
  custom: { icon: '⚙️', label: 'Custom' },
};

/**
 * Condition Type - the kind of comparison to make
 */
export type ConditionType =
  | 'value_decreased'    // Value went down (lives--)
  | 'value_increased'    // Value went up (coins++)
  | 'value_changed'      // Any change
  | 'value_equals'       // Exact match
  | 'value_not_equals'   // Not equal
  | 'value_greater'      // Greater than
  | 'value_less'         // Less than
  | 'value_in_range'     // Between min and max
  | 'bit_set'            // Specific bit is 1
  | 'bit_clear';         // Specific bit is 0

/**
 * Event Condition - the logic that determines when an event fires
 */
export interface EventCondition {
  type: ConditionType;
  addressName: string;          // References MemoryAddress.name

  // For value_equals, value_not_equals, value_greater, value_less
  compareValue?: number;

  // For value_in_range
  minValue?: number;
  maxValue?: number;

  // For bit_set, bit_clear
  bitIndex?: number;

  // For compound conditions (future)
  // and?: EventCondition[];
  // or?: EventCondition[];
}

/**
 * Game Event - a human-readable trigger with icon and description
 * Pre-defined events that users can select when creating conditional clips
 */
export interface GameEvent {
  id: string;
  profileId: string;            // Links to GameMemoryProfile
  name: string;                 // "Mario Dies"
  description: string;          // "Triggered when Mario loses a life"
  icon: string;                 // "💀" emoji or icon identifier
  category: EventCategory;
  condition: EventCondition;
  tags?: string[];              // ["death", "fail", "common"]
  sortOrder?: number;           // For UI ordering within category
}

/**
 * Clip Exit Condition - links a clip to an event or custom condition
 */
export interface ClipExitCondition {
  id: string;
  clipId: string;
  eventId?: string;             // Use predefined GameEvent
  conditionType?: 'win' | 'lose';  // Whether this is a win or lose condition
  customCondition?: EventCondition;  // Or define custom condition
  sortOrder?: number;
}

/**
 * Extended Clip with conditional exit support
 */
export interface ConditionalClipSettings {
  // Memory profile to use for condition evaluation
  profileId?: string | null;

  // Exit conditions - what triggers moving to next clip
  exitConditions?: ClipExitCondition[];
  exitLogic?: 'AND' | 'OR';           // How to combine conditions (default: OR)

  // Timing
  conditionTimeout?: number;           // Max seconds to wait (null = no limit)
  minPlayTime?: number;                // Min seconds before condition can trigger
  onTimeout?: 'next' | 'repeat' | 'end'; // What to do on timeout

  // Debounce
  debounceMs?: number;                 // Debounce after condition hit (default: 2000)

  // Visual feedback
  showConditionHint?: boolean;         // Show "Waiting for: Mario Dies"
}

// Extend the Clip interface (using intersection type)
export type ConditionalClip = Clip & {
  conditionalSettings?: ConditionalClipSettings;
};

/**
 * Clip as received from server manifest - has exitConditions at top level
 * This is the format returned by the server's clipToApiWithConditions
 */
export interface ManifestClip extends Clip {
  conditionalSettings?: Omit<ConditionalClipSettings, 'exitConditions'>;
  exitConditions?: ClipExitCondition[];
}

/**
 * Condition Evaluation Result - returned by the evaluator
 */
export interface ConditionEvalResult {
  triggered: boolean;
  eventId?: string;
  eventName?: string;
  conditionType?: ConditionType;
  addressName?: string;
  oldValue?: number;
  newValue?: number;
  timestamp: number;
}

/**
 * Memory Watch State - tracks watched addresses and their values
 */
export interface MemoryWatchState {
  address: number;
  absoluteAddress: number;      // baseOffset + address
  name: string;
  size: MemorySize;
  currentValue: number;
  previousValue?: number;
  lastChangeTime?: number;
}

/**
 * Condition Evaluator State
 */
export interface ConditionEvaluatorState {
  profileId: string;
  isActive: boolean;
  watches: Map<string, MemoryWatchState>;
  lastEvalTime: number;
  debounceUntil?: number;       // Timestamp when debounce ends
  triggeredAt?: number;         // When condition was triggered
}

// Default timing constants
export const CONDITION_DEFAULTS = {
  DEBOUNCE_MS: 2000,            // 2 second debounce after trigger
  VICTORY_DISPLAY_MS: 3000,     // 3 second victory/failure screen
  FALLBACK_TIMEOUT_S: 10,       // 10 second default if no profile
  POLLING_INTERVAL_MS: 100,     // 10Hz polling (100ms)
  MIN_PLAY_TIME_S: 1,           // Min 1 second before condition can fire
} as const;
