import type { System } from '@/types';

// Application constants

export const APP_NAME = 'GameTok';
export const APP_VERSION = '0.1.0';

// EmulatorJS core names mapping
export const SYSTEM_CORES: Record<System, string> = {
  nes: 'fceumm',
  snes: 'snes9x',
  gb: 'gambatte',
  gbc: 'gambatte',
  gba: 'mgba',
  n64: 'mupen64plus_next',
  nds: 'melonds',
  genesis: 'genesis_plus_gx',
  segaMS: 'genesis_plus_gx',
  segaGG: 'genesis_plus_gx',
  segaCD: 'genesis_plus_gx',
  sega32x: 'picodrive',
  saturn: 'yabause',
  psx: 'mednafen_psx_hw',  // More accurate than pcsx_rearmed, requires BIOS
  pce: 'mednafen_pce',
  atari2600: 'stella2014',
  atari7800: 'prosystem',
  lynx: 'handy',
};

// Timing constants (in milliseconds)
export const CLIP_TRANSITION_DURATION = 500;
export const PRELOAD_THRESHOLD = 5000; // Start preloading next clip 5s before end
export const TIMER_UPDATE_INTERVAL = 100;
export const DEFAULT_CLIP_DURATION = 30; // seconds

// Storage keys
export const STORAGE_KEYS = {
  PREFERENCES: 'gametok_preferences',
  LAST_SESSION: 'gametok_last_session',
  CLIPS_DB: 'gametok_clips',
  PLAYLISTS_DB: 'gametok_playlists',
} as const;

// IndexedDB configuration
export const IDB_CONFIG = {
  DB_NAME: 'GameTokDB',
  DB_VERSION: 3,  // v3: Added saveGames store for battery/SRAM saves
  STORES: {
    CLIPS: 'clips',
    PLAYLISTS: 'playlists',
    ROMS: 'roms',
    SAVE_STATES: 'saveStates',
    PREFERENCES: 'preferences',
    MEMORY_PROFILES: 'memoryProfiles',
  },
} as const;

// OPFS paths
export const OPFS_PATHS = {
  ROMS: 'roms',
  SAVE_STATES: 'save-states',
  SAVE_GAMES: 'save-games',  // Battery/SRAM saves (.sav files)
  THUMBNAILS: 'thumbnails',
} as const;

// EmulatorJS CDN URLs
// Using pinned version instead of 'stable' to avoid breaking changes
export const EMULATORJS_CDN = 'https://cdn.emulatorjs.org/4.0.12';
export const EMULATORJS_LOADER = `${EMULATORJS_CDN}/data/loader.js`;

// Core file sizes (approximate, for preload estimation)
export const CORE_SIZES: Record<string, number> = {
  nes: 500_000,       // ~500KB
  snes: 2_000_000,    // ~2MB
  gb: 800_000,        // ~800KB
  gbc: 800_000,       // ~800KB
  gba: 1_200_000,     // ~1.2MB
  n64: 5_000_000,     // ~5MB
  nds: 4_000_000,     // ~4MB
  genesis: 1_500_000, // ~1.5MB
  segaMS: 1_500_000,  // ~1.5MB (same core)
  segaGG: 1_500_000,  // ~1.5MB (same core)
  segaCD: 1_500_000,  // ~1.5MB (same core)
  sega32x: 2_000_000, // ~2MB
  saturn: 6_000_000,  // ~6MB (heavy!)
  psx: 4_000_000,     // ~4MB
  pce: 1_500_000,     // ~1.5MB
  atari2600: 500_000, // ~500KB
  atari7800: 500_000, // ~500KB
  lynx: 800_000,      // ~800KB
};

// Save state size estimates
export const STATE_SIZE_ESTIMATES: Record<string, { min: number; max: number }> = {
  nes: { min: 50_000, max: 100_000 },
  snes: { min: 200_000, max: 500_000 },
  gb: { min: 30_000, max: 80_000 },
  gbc: { min: 50_000, max: 150_000 },
  gba: { min: 300_000, max: 700_000 },
  n64: { min: 1_000_000, max: 3_000_000 },
  nds: { min: 2_000_000, max: 5_000_000 },
  genesis: { min: 200_000, max: 400_000 },
  segaMS: { min: 50_000, max: 150_000 },
  segaGG: { min: 50_000, max: 150_000 },
  segaCD: { min: 500_000, max: 1_500_000 },
  sega32x: { min: 300_000, max: 800_000 },
  saturn: { min: 2_000_000, max: 8_000_000 },
  psx: { min: 2_000_000, max: 5_000_000 },
  pce: { min: 100_000, max: 300_000 },
  atari2600: { min: 10_000, max: 50_000 },
  atari7800: { min: 30_000, max: 100_000 },
  lynx: { min: 50_000, max: 150_000 },
};

// Default user preferences
export const DEFAULT_PREFERENCES = {
  volume: 0.7,
  autoAdvance: true,
  showTimer: true,
  showClipInfo: true,
  preferredSystems: [
    'nes', 'snes', 'gb', 'gbc', 'gba', 'n64', 'nds',
    'genesis', 'segaMS', 'segaGG', 'segaCD', 'sega32x', 'saturn',
    'psx', 'pce', 'atari2600', 'atari7800', 'lynx'
  ],
  // Mobile settings
  autoSaveEnabled: false,
  autoSaveIntervalSeconds: 10,
} as const;

// UI constants
export const TIMER_RING_RADIUS = 28;
export const TIMER_RING_CIRCUMFERENCE = 2 * Math.PI * TIMER_RING_RADIUS;

// Keyboard shortcuts
export const KEYBOARD_SHORTCUTS = {
  PAUSE: 'Space',
  SKIP: 'ArrowRight',
  REPLAY: 'ArrowLeft',
  MUTE: 'm',
  FULLSCREEN: 'f',
} as const;

// Mobile/Auto-save settings
export const AUTO_SAVE_SETTINGS = {
  DEFAULT_INTERVAL_MS: 10000,    // 10 seconds
  MIN_INTERVAL_MS: 1000,         // 1 second minimum
  MAX_POOL_SIZE: 5,              // Round-robin pool size
} as const;

// Mobile breakpoints
export const MOBILE_BREAKPOINTS = {
  MAX_WIDTH: 1024,
  MAX_HEIGHT: 768,
  PORTRAIT_GAME_HEIGHT: 0.55,   // Game takes 55% in portrait mode
  LANDSCAPE_OVERLAY_OPACITY: 0.7,
} as const;
