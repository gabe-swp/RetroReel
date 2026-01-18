-- GameTok SQLite Schema v1
-- Central database for clips, playlists, save states, and users

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  is_admin INTEGER DEFAULT 0
);

-- Clips table (central storage)
CREATE TABLE IF NOT EXISTS clips (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL,
  system TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  game_name TEXT NOT NULL,
  rom_file_name TEXT NOT NULL,
  rom_hash TEXT NOT NULL,
  save_state_file_name TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL,
  difficulty TEXT,
  tags TEXT,  -- JSON array stored as string
  thumbnail_url TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  created_by TEXT REFERENCES users(id)
);

-- Save states table (file metadata)
CREATE TABLE IF NOT EXISTS save_states (
  id TEXT PRIMARY KEY,
  file_name TEXT UNIQUE NOT NULL,
  clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
  system TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  display_name TEXT,
  rom_id TEXT,
  rom_file_name TEXT,
  is_standalone INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  created_by TEXT REFERENCES users(id)
);

-- Playlists table
CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  clip_ids TEXT NOT NULL,  -- JSON array stored as string
  mode TEXT NOT NULL CHECK (mode IN ('curated', 'random')),
  pool_filters TEXT,  -- JSON object stored as string
  cover_image_url TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  created_by TEXT REFERENCES users(id)
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_clips_system ON clips(system);
CREATE INDEX IF NOT EXISTS idx_clips_created_by ON clips(created_by);
CREATE INDEX IF NOT EXISTS idx_clips_rom_hash ON clips(rom_hash);
CREATE INDEX IF NOT EXISTS idx_save_states_clip_id ON save_states(clip_id);
CREATE INDEX IF NOT EXISTS idx_save_states_file_name ON save_states(file_name);
CREATE INDEX IF NOT EXISTS idx_playlists_created_by ON playlists(created_by);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

-- ============================================
-- CONDITIONAL CLIPS SYSTEM TABLES
-- ============================================

-- Game Memory Profiles - identifies games and their memory layout
-- One profile per unique ROM (identified by SHA-256 hash)
CREATE TABLE IF NOT EXISTS game_memory_profiles (
  id TEXT PRIMARY KEY,
  rom_hash TEXT UNIQUE NOT NULL,
  rom_file_name TEXT,
  game_name TEXT NOT NULL,
  system TEXT NOT NULL,
  region TEXT,
  base_offset INTEGER NOT NULL,
  verified INTEGER DEFAULT 0,
  source TEXT,
  calibration_address INTEGER,        -- Known address for auto-calibration
  calibration_expected_min INTEGER,   -- Minimum expected value at calibration address
  calibration_expected_max INTEGER,   -- Maximum expected value at calibration address
  calibration_description TEXT,       -- Description of what calibration address represents
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_profiles_rom_hash ON game_memory_profiles(rom_hash);
CREATE INDEX IF NOT EXISTS idx_profiles_system ON game_memory_profiles(system);
CREATE INDEX IF NOT EXISTS idx_profiles_game_name ON game_memory_profiles(game_name);

-- Memory Addresses - specific locations in game RAM
-- Each address belongs to a game profile and stores one piece of game state
CREATE TABLE IF NOT EXISTS memory_addresses (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES game_memory_profiles(id) ON DELETE CASCADE,
  address INTEGER NOT NULL,
  name TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT,
  size TEXT DEFAULT 'byte' CHECK (size IN ('byte', 'word', 'dword')),
  format TEXT DEFAULT 'unsigned' CHECK (format IN ('unsigned', 'signed', 'bcd', 'bitfield')),
  min_value INTEGER,
  max_value INTEGER,
  value_labels TEXT,  -- JSON object: {"0": "Small", "1": "Big", "2": "Fire"}
  UNIQUE(profile_id, name)
);

CREATE INDEX IF NOT EXISTS idx_addresses_profile ON memory_addresses(profile_id);

-- Game Events - human-readable triggers with icons and descriptions
-- Pre-defined events that users can select when creating conditional clips
CREATE TABLE IF NOT EXISTS game_events (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES game_memory_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  category TEXT NOT NULL CHECK (category IN ('death', 'progress', 'powerup', 'damage', 'collection', 'action', 'enemy', 'timer', 'position', 'custom')),
  condition TEXT NOT NULL,  -- JSON EventCondition object
  tags TEXT,                -- JSON array: ["death", "fail", "common"]
  sort_order INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_events_profile ON game_events(profile_id);
CREATE INDEX IF NOT EXISTS idx_events_category ON game_events(category);

-- Clip Conditional Settings - stores condition settings for clips
-- Extends clips table with conditional playback options
CREATE TABLE IF NOT EXISTS clip_conditional_settings (
  id TEXT PRIMARY KEY,
  clip_id TEXT UNIQUE NOT NULL REFERENCES clips(id) ON DELETE CASCADE,
  profile_id TEXT REFERENCES game_memory_profiles(id) ON DELETE SET NULL,  -- Which memory profile to use
  exit_logic TEXT DEFAULT 'OR' CHECK (exit_logic IN ('AND', 'OR')),
  condition_timeout INTEGER,       -- Max seconds to wait (NULL = no limit)
  min_play_time INTEGER DEFAULT 1, -- Min seconds before condition can fire
  on_timeout TEXT DEFAULT 'next' CHECK (on_timeout IN ('next', 'repeat', 'end')),
  debounce_ms INTEGER DEFAULT 2000,
  show_condition_hint INTEGER DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_conditional_settings_clip ON clip_conditional_settings(clip_id);
CREATE INDEX IF NOT EXISTS idx_conditional_settings_profile ON clip_conditional_settings(profile_id);

-- Clip Exit Conditions - links clips to events
-- A clip can have multiple exit conditions (evaluated with AND/OR logic)
CREATE TABLE IF NOT EXISTS clip_exit_conditions (
  id TEXT PRIMARY KEY,
  clip_id TEXT NOT NULL REFERENCES clips(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES game_events(id) ON DELETE SET NULL,
  condition_type TEXT DEFAULT 'win' CHECK (condition_type IN ('win', 'lose')),  -- Win or lose condition
  custom_condition TEXT,  -- JSON EventCondition if not using predefined event
  sort_order INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_exit_conditions_clip ON clip_exit_conditions(clip_id);
CREATE INDEX IF NOT EXISTS idx_exit_conditions_event ON clip_exit_conditions(event_id);
CREATE INDEX IF NOT EXISTS idx_exit_conditions_type ON clip_exit_conditions(condition_type);

-- ============================================
-- MULTIPLAYER ROOMS SYSTEM
-- ============================================

-- Rooms - multiplayer game sessions
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,        -- 6-char join code for easy sharing
  name TEXT NOT NULL,
  host_user_id TEXT NOT NULL REFERENCES users(id),
  playlist_id TEXT NOT NULL REFERENCES playlists(id),
  current_clip_index INTEGER DEFAULT 0,
  status TEXT DEFAULT 'lobby' CHECK (status IN ('lobby', 'playing', 'waiting', 'finished')),
  is_public INTEGER DEFAULT 1,      -- Whether room shows in public browser
  max_players INTEGER DEFAULT 8,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(code);
CREATE INDEX IF NOT EXISTS idx_rooms_host ON rooms(host_user_id);
CREATE INDEX IF NOT EXISTS idx_rooms_status ON rooms(status);
CREATE INDEX IF NOT EXISTS idx_rooms_public ON rooms(is_public);

-- Room Members - players in each room
CREATE TABLE IF NOT EXISTS room_members (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  is_ready INTEGER DEFAULT 0,
  clip_status TEXT DEFAULT 'waiting' CHECK (clip_status IN ('waiting', 'playing', 'completed', 'failed', 'disconnected')),
  score INTEGER DEFAULT 0,
  joined_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_room_members_room ON room_members(room_id);
CREATE INDEX IF NOT EXISTS idx_room_members_user ON room_members(user_id);
