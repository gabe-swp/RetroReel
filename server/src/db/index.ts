import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

// Types
export interface User {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  created_at: string;
  is_admin: number;
}

export interface Clip {
  id: string;
  game_id: string;
  system: string;
  title: string;
  description?: string;
  game_name: string;
  rom_file_name: string;
  rom_hash: string;
  save_state_file_name: string;
  duration_seconds: number;
  difficulty?: string;
  tags?: string;  // JSON string
  thumbnail_url?: string;
  created_at: string;
  created_by?: string;
}

export interface SaveState {
  id: string;
  file_name: string;
  clip_id?: string;
  system: string;
  size_bytes: number;
  display_name?: string;
  rom_id?: string;
  rom_file_name?: string;
  is_standalone: number;
  created_at: string;
  created_by?: string;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  clip_ids: string;  // JSON string
  mode: 'curated' | 'random';
  pool_filters?: string;  // JSON string
  cover_image_url?: string;
  created_at: string;
  created_by?: string;
}

// Database singleton
const DB_PATH = path.join(__dirname, '../../data/gametok.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

let db: Database.Database | null = null;

export function getDB(): Database.Database {
  if (!db) {
    // Ensure data directory exists
    const dataDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Always run schema - all statements use IF NOT EXISTS so it's safe
    // This ensures new tables are created when schema is updated
    console.log('Applying database schema (IF NOT EXISTS)...');
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
    db.exec(schema);
    console.log('Database schema applied.');

    // Run migrations for columns that may be missing from older databases
    runMigrations(db);
  }
  return db;
}

/**
 * Run database migrations to add columns that may be missing from older databases.
 * SQLite's CREATE TABLE IF NOT EXISTS won't add new columns to existing tables.
 */
function runMigrations(database: Database.Database): void {
  console.log('Checking database migrations...');

  // Get existing columns for game_memory_profiles table
  const columns = database.prepare("PRAGMA table_info(game_memory_profiles)").all() as Array<{ name: string }>;
  const columnNames = new Set(columns.map(c => c.name));

  // Migration: Add calibration columns to game_memory_profiles if missing
  const calibrationColumns = [
    { name: 'calibration_address', type: 'INTEGER' },
    { name: 'calibration_expected_min', type: 'INTEGER' },
    { name: 'calibration_expected_max', type: 'INTEGER' },
    { name: 'calibration_description', type: 'TEXT' },
  ];

  for (const col of calibrationColumns) {
    if (!columnNames.has(col.name)) {
      console.log(`  Adding column: game_memory_profiles.${col.name}`);
      database.exec(`ALTER TABLE game_memory_profiles ADD COLUMN ${col.name} ${col.type}`);
    }
  }

  console.log('Migrations complete.');
}

export function closeDB(): void {
  if (db) {
    db.close();
    db = null;
  }
}

// ============ User Operations ============

export function createUser(user: Omit<User, 'created_at'>): User {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO users (id, username, email, password_hash, is_admin)
    VALUES (@id, @username, @email, @password_hash, @is_admin)
  `);
  stmt.run(user);
  return getUserById(user.id)!;
}

export function getUserById(id: string): User | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
}

export function getUserByEmail(email: string): User | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email) as User | undefined;
}

export function getUserByUsername(username: string): User | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username) as User | undefined;
}

export function getAllUsers(): User[] {
  const db = getDB();
  return db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as User[];
}

export function updateUser(id: string, updates: Partial<User>): User | undefined {
  const db = getDB();
  const existing = getUserById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE users SET
      username = @username,
      email = @email,
      is_admin = @is_admin
    WHERE id = @id
  `);
  stmt.run(merged);
  return getUserById(id);
}

export function deleteUser(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return result.changes > 0;
}

export function setUserAdmin(id: string, isAdmin: boolean): User | undefined {
  const db = getDB();
  const stmt = db.prepare('UPDATE users SET is_admin = ? WHERE id = ?');
  stmt.run(isAdmin ? 1 : 0, id);
  return getUserById(id);
}

export function getStats(): {
  users: number;
  clips: number;
  saveStates: number;
  playlists: number;
  totalStorageBytes: number;
} {
  const db = getDB();
  const users = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;
  const clips = (db.prepare('SELECT COUNT(*) as count FROM clips').get() as { count: number }).count;
  const saveStates = (db.prepare('SELECT COUNT(*) as count FROM save_states').get() as { count: number }).count;
  const playlists = (db.prepare('SELECT COUNT(*) as count FROM playlists').get() as { count: number }).count;
  const totalStorageBytes = (db.prepare('SELECT COALESCE(SUM(size_bytes), 0) as total FROM save_states').get() as { total: number }).total;

  return { users, clips, saveStates, playlists, totalStorageBytes };
}

// ============ Clip Operations ============

export function createClip(clip: Omit<Clip, 'created_at'>): Clip {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO clips (
      id, game_id, system, title, description, game_name,
      rom_file_name, rom_hash, save_state_file_name, duration_seconds,
      difficulty, tags, thumbnail_url, created_by
    ) VALUES (
      @id, @game_id, @system, @title, @description, @game_name,
      @rom_file_name, @rom_hash, @save_state_file_name, @duration_seconds,
      @difficulty, @tags, @thumbnail_url, @created_by
    )
  `);
  stmt.run(clip);
  return getClipById(clip.id)!;
}

export function updateClip(id: string, updates: Partial<Clip>): Clip | undefined {
  const db = getDB();
  const existing = getClipById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE clips SET
      game_id = @game_id,
      system = @system,
      title = @title,
      description = @description,
      game_name = @game_name,
      rom_file_name = @rom_file_name,
      rom_hash = @rom_hash,
      save_state_file_name = @save_state_file_name,
      duration_seconds = @duration_seconds,
      difficulty = @difficulty,
      tags = @tags,
      thumbnail_url = @thumbnail_url
    WHERE id = @id
  `);
  stmt.run(merged);
  return getClipById(id);
}

export function deleteClip(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM clips WHERE id = ?').run(id);
  return result.changes > 0;
}

export function getClipById(id: string): Clip | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM clips WHERE id = ?').get(id) as Clip | undefined;
}

export function getAllClips(): Clip[] {
  const db = getDB();
  return db.prepare('SELECT * FROM clips ORDER BY created_at DESC').all() as Clip[];
}

export function getClipsBySystem(system: string): Clip[] {
  const db = getDB();
  return db.prepare('SELECT * FROM clips WHERE system = ? ORDER BY created_at DESC').all(system) as Clip[];
}

export function getClipsByUser(userId: string): Clip[] {
  const db = getDB();
  return db.prepare('SELECT * FROM clips WHERE created_by = ? ORDER BY created_at DESC').all(userId) as Clip[];
}

// ============ Save State Operations ============

export function createSaveState(saveState: Omit<SaveState, 'created_at'>): SaveState {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO save_states (
      id, file_name, clip_id, system, size_bytes,
      display_name, rom_id, rom_file_name, is_standalone, created_by
    ) VALUES (
      @id, @file_name, @clip_id, @system, @size_bytes,
      @display_name, @rom_id, @rom_file_name, @is_standalone, @created_by
    )
  `);
  stmt.run(saveState);
  return getSaveStateById(saveState.id)!;
}

export function updateSaveState(id: string, updates: Partial<SaveState>): SaveState | undefined {
  const db = getDB();
  const existing = getSaveStateById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE save_states SET
      file_name = @file_name,
      clip_id = @clip_id,
      system = @system,
      size_bytes = @size_bytes,
      display_name = @display_name,
      rom_id = @rom_id,
      rom_file_name = @rom_file_name,
      is_standalone = @is_standalone
    WHERE id = @id
  `);
  stmt.run(merged);
  return getSaveStateById(id);
}

export function deleteSaveState(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM save_states WHERE id = ?').run(id);
  return result.changes > 0;
}

export function getSaveStateById(id: string): SaveState | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM save_states WHERE id = ?').get(id) as SaveState | undefined;
}

export function getSaveStateByFileName(fileName: string): SaveState | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM save_states WHERE file_name = ?').get(fileName) as SaveState | undefined;
}

export function getAllSaveStates(): SaveState[] {
  const db = getDB();
  return db.prepare('SELECT * FROM save_states ORDER BY created_at DESC').all() as SaveState[];
}

export function getSaveStatesByClipId(clipId: string): SaveState[] {
  const db = getDB();
  return db.prepare('SELECT * FROM save_states WHERE clip_id = ?').all(clipId) as SaveState[];
}

// ============ Playlist Operations ============

export function createPlaylist(playlist: Omit<Playlist, 'created_at'>): Playlist {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO playlists (
      id, name, description, clip_ids, mode,
      pool_filters, cover_image_url, created_by
    ) VALUES (
      @id, @name, @description, @clip_ids, @mode,
      @pool_filters, @cover_image_url, @created_by
    )
  `);
  stmt.run(playlist);
  return getPlaylistById(playlist.id)!;
}

export function updatePlaylist(id: string, updates: Partial<Playlist>): Playlist | undefined {
  const db = getDB();
  const existing = getPlaylistById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE playlists SET
      name = @name,
      description = @description,
      clip_ids = @clip_ids,
      mode = @mode,
      pool_filters = @pool_filters,
      cover_image_url = @cover_image_url
    WHERE id = @id
  `);
  stmt.run(merged);
  return getPlaylistById(id);
}

export function deletePlaylist(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM playlists WHERE id = ?').run(id);
  return result.changes > 0;
}

export function getPlaylistById(id: string): Playlist | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as Playlist | undefined;
}

export function getAllPlaylists(): Playlist[] {
  const db = getDB();
  return db.prepare('SELECT * FROM playlists ORDER BY created_at DESC').all() as Playlist[];
}

export function getPlaylistsByUser(userId: string): Playlist[] {
  const db = getDB();
  return db.prepare('SELECT * FROM playlists WHERE created_by = ? ORDER BY created_at DESC').all(userId) as Playlist[];
}

// ============ Utility Functions ============

export function generateId(prefix: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 9);
  return `${prefix}_${timestamp}_${random}`;
}

// Convert between API format (camelCase) and DB format (snake_case)
export function clipToApi(clip: Clip): Record<string, unknown> {
  let tags: unknown = undefined;
  if (clip.tags) {
    try {
      tags = JSON.parse(clip.tags);
    } catch {
      tags = [];
    }
  }
  return {
    id: clip.id,
    gameId: clip.game_id,
    system: clip.system,
    title: clip.title,
    description: clip.description,
    gameName: clip.game_name,
    romFileName: clip.rom_file_name,
    romHash: clip.rom_hash,
    saveStateFileName: clip.save_state_file_name,
    durationSeconds: clip.duration_seconds,
    difficulty: clip.difficulty,
    tags,
    thumbnailUrl: clip.thumbnail_url,
    createdAt: clip.created_at,
    createdBy: clip.created_by,
  };
}

/**
 * Convert clip to API format WITH conditional settings included
 * Used for sync manifest to ensure conditions are synced with clips
 */
export function clipToApiWithConditions(clip: Clip): Record<string, unknown> {
  const baseClip = clipToApi(clip);

  // Get conditional settings for this clip
  const conditionalSettings = getClipConditionalSettingsByClipId(clip.id);
  const exitConditions = getClipExitConditionsByClipId(clip.id);

  if (conditionalSettings || exitConditions.length > 0) {
    return {
      ...baseClip,
      conditionalSettings: conditionalSettings ? clipConditionalSettingsToApi(conditionalSettings) : undefined,
      exitConditions: exitConditions.map(clipExitConditionToApi),
    };
  }

  return baseClip;
}

export function clipFromApi(data: Record<string, unknown>): Omit<Clip, 'created_at'> {
  // Handle tags - ensure it's valid JSON or undefined
  let tagsJson: string | undefined = undefined;
  if (data.tags) {
    try {
      tagsJson = Array.isArray(data.tags) ? JSON.stringify(data.tags) : undefined;
    } catch {
      tagsJson = undefined;
    }
  }

  return {
    id: data.id as string,
    game_id: (data.gameId as string) || '',
    system: (data.system as string) || '',
    title: (data.title as string) || '',
    description: data.description as string | undefined,
    game_name: (data.gameName as string) || '',
    rom_file_name: (data.romFileName as string) || '',
    rom_hash: (data.romHash as string) || '',
    save_state_file_name: (data.saveStateFileName as string) || '',
    duration_seconds: (data.durationSeconds as number) || 30,
    difficulty: data.difficulty as string | undefined,
    tags: tagsJson,
    thumbnail_url: data.thumbnailUrl as string | undefined,
    created_by: data.createdBy as string | undefined,
  };
}

export function saveStateToApi(state: SaveState): Record<string, unknown> {
  return {
    id: state.id,
    fileName: state.file_name,
    clipId: state.clip_id,
    system: state.system,
    sizeBytes: state.size_bytes,
    displayName: state.display_name,
    romId: state.rom_id,
    romFileName: state.rom_file_name,
    isStandalone: state.is_standalone === 1,
    createdAt: state.created_at,
    createdBy: state.created_by,
  };
}

export function saveStateFromApi(data: Record<string, unknown>): Omit<SaveState, 'created_at'> {
  return {
    id: data.id as string,
    file_name: data.fileName as string,
    clip_id: data.clipId as string | undefined,
    system: data.system as string,
    size_bytes: data.sizeBytes as number,
    display_name: data.displayName as string | undefined,
    rom_id: data.romId as string | undefined,
    rom_file_name: data.romFileName as string | undefined,
    is_standalone: data.isStandalone ? 1 : 0,
    created_by: data.createdBy as string | undefined,
  };
}

export function playlistToApi(playlist: Playlist): Record<string, unknown> {
  let clipIds: unknown = [];
  let poolFilters: unknown = undefined;

  // Safely parse clip_ids
  if (playlist.clip_ids) {
    try {
      clipIds = JSON.parse(playlist.clip_ids);
    } catch {
      clipIds = [];
    }
  }

  // Safely parse pool_filters
  if (playlist.pool_filters) {
    try {
      poolFilters = JSON.parse(playlist.pool_filters);
    } catch {
      poolFilters = undefined;
    }
  }

  return {
    id: playlist.id,
    name: playlist.name,
    description: playlist.description,
    clipIds,
    mode: playlist.mode,
    poolFilters,
    coverImageUrl: playlist.cover_image_url,
    createdAt: playlist.created_at,
    createdBy: playlist.created_by,
  };
}

export function playlistFromApi(data: Record<string, unknown>): Omit<Playlist, 'created_at'> {
  // Ensure clipIds is an array, default to empty array if not provided
  const clipIds = Array.isArray(data.clipIds) ? data.clipIds : [];

  return {
    id: data.id as string,
    name: data.name as string,
    description: data.description as string | undefined,
    clip_ids: JSON.stringify(clipIds),
    mode: (data.mode as 'curated' | 'random') || 'curated',
    pool_filters: data.poolFilters ? JSON.stringify(data.poolFilters) : undefined,
    cover_image_url: data.coverImageUrl as string | undefined,
    created_by: data.createdBy as string | undefined,
  };
}

// ============================================
// CONDITIONAL CLIPS SYSTEM OPERATIONS
// ============================================

// DB Types for conditional clips
export interface GameMemoryProfile {
  id: string;
  rom_hash: string;
  rom_file_name?: string;
  game_name: string;
  system: string;
  region?: string;
  base_offset: number;
  verified: number;
  source?: string;
  calibration_address?: number;
  calibration_expected_min?: number;
  calibration_expected_max?: number;
  calibration_description?: string;
  created_at: string;
  updated_at: string;
}

export interface MemoryAddress {
  id: string;
  profile_id: string;
  address: number;
  name: string;
  label: string;
  description?: string;
  size: string;
  format: string;
  min_value?: number;
  max_value?: number;
  value_labels?: string;  // JSON
}

export interface GameEvent {
  id: string;
  profile_id: string;
  name: string;
  description?: string;
  icon?: string;
  category: string;
  condition: string;  // JSON
  tags?: string;      // JSON
  sort_order: number;
}

export interface ClipConditionalSettings {
  id: string;
  clip_id: string;
  profile_id?: string;  // Which memory profile to use
  exit_logic: string;
  condition_timeout?: number;
  min_play_time: number;
  on_timeout: string;
  debounce_ms: number;
  show_condition_hint: number;
}

export interface ClipExitCondition {
  id: string;
  clip_id: string;
  event_id?: string;
  condition_type?: string;  // 'win' or 'lose'
  custom_condition?: string;  // JSON
  sort_order: number;
}

// ============ Game Memory Profile Operations ============

export function createGameMemoryProfile(profile: Omit<GameMemoryProfile, 'created_at' | 'updated_at'>): GameMemoryProfile {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO game_memory_profiles (
      id, rom_hash, rom_file_name, game_name, system, region,
      base_offset, verified, source,
      calibration_address, calibration_expected_min, calibration_expected_max, calibration_description
    ) VALUES (
      @id, @rom_hash, @rom_file_name, @game_name, @system, @region,
      @base_offset, @verified, @source,
      @calibration_address, @calibration_expected_min, @calibration_expected_max, @calibration_description
    )
  `);
  const profileWithDefaults = {
    ...profile,
    calibration_address: profile.calibration_address ?? null,
    calibration_expected_min: profile.calibration_expected_min ?? null,
    calibration_expected_max: profile.calibration_expected_max ?? null,
    calibration_description: profile.calibration_description ?? null,
  };
  stmt.run(profileWithDefaults);
  return getGameMemoryProfileById(profile.id)!;
}

export function getGameMemoryProfileById(id: string): GameMemoryProfile | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM game_memory_profiles WHERE id = ?').get(id) as GameMemoryProfile | undefined;
}

export function getGameMemoryProfileByRomHash(romHash: string): GameMemoryProfile | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM game_memory_profiles WHERE rom_hash = ?').get(romHash) as GameMemoryProfile | undefined;
}

export function getAllGameMemoryProfiles(): GameMemoryProfile[] {
  const db = getDB();
  return db.prepare('SELECT * FROM game_memory_profiles ORDER BY game_name').all() as GameMemoryProfile[];
}

export function getGameMemoryProfilesBySystem(system: string): GameMemoryProfile[] {
  const db = getDB();
  return db.prepare('SELECT * FROM game_memory_profiles WHERE system = ? ORDER BY game_name').all(system) as GameMemoryProfile[];
}

export function updateGameMemoryProfile(id: string, updates: Partial<GameMemoryProfile>): GameMemoryProfile | undefined {
  const db = getDB();
  const existing = getGameMemoryProfileById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates, updated_at: new Date().toISOString() };
  const stmt = db.prepare(`
    UPDATE game_memory_profiles SET
      rom_hash = @rom_hash,
      rom_file_name = @rom_file_name,
      game_name = @game_name,
      system = @system,
      region = @region,
      base_offset = @base_offset,
      verified = @verified,
      source = @source,
      calibration_address = @calibration_address,
      calibration_expected_min = @calibration_expected_min,
      calibration_expected_max = @calibration_expected_max,
      calibration_description = @calibration_description,
      updated_at = @updated_at
    WHERE id = @id
  `);
  stmt.run(merged);
  return getGameMemoryProfileById(id);
}

export function deleteGameMemoryProfile(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM game_memory_profiles WHERE id = ?').run(id);
  return result.changes > 0;
}

// ============ Memory Address Operations ============

export function createMemoryAddress(address: MemoryAddress): MemoryAddress {
  const db = getDB();
  // Ensure all optional fields have explicit null values for better-sqlite3
  const addressWithDefaults = {
    id: address.id,
    profile_id: address.profile_id,
    address: address.address,
    name: address.name,
    label: address.label,
    description: address.description ?? null,
    size: address.size ?? 'byte',
    format: address.format ?? 'unsigned',
    min_value: address.min_value ?? null,
    max_value: address.max_value ?? null,
    value_labels: address.value_labels ?? null,
  };
  const stmt = db.prepare(`
    INSERT INTO memory_addresses (
      id, profile_id, address, name, label, description,
      size, format, min_value, max_value, value_labels
    ) VALUES (
      @id, @profile_id, @address, @name, @label, @description,
      @size, @format, @min_value, @max_value, @value_labels
    )
  `);
  stmt.run(addressWithDefaults);
  return getMemoryAddressById(address.id)!;
}

export function getMemoryAddressById(id: string): MemoryAddress | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM memory_addresses WHERE id = ?').get(id) as MemoryAddress | undefined;
}

export function getMemoryAddressesByProfileId(profileId: string): MemoryAddress[] {
  const db = getDB();
  return db.prepare('SELECT * FROM memory_addresses WHERE profile_id = ? ORDER BY name').all(profileId) as MemoryAddress[];
}

export function getMemoryAddressByName(profileId: string, name: string): MemoryAddress | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM memory_addresses WHERE profile_id = ? AND name = ?').get(profileId, name) as MemoryAddress | undefined;
}

export function updateMemoryAddress(id: string, updates: Partial<MemoryAddress>): MemoryAddress | undefined {
  const db = getDB();
  const existing = getMemoryAddressById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE memory_addresses SET
      address = @address,
      name = @name,
      label = @label,
      description = @description,
      size = @size,
      format = @format,
      min_value = @min_value,
      max_value = @max_value,
      value_labels = @value_labels
    WHERE id = @id
  `);
  stmt.run(merged);
  return getMemoryAddressById(id);
}

export function deleteMemoryAddress(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM memory_addresses WHERE id = ?').run(id);
  return result.changes > 0;
}

// ============ Game Event Operations ============

export function createGameEvent(event: GameEvent): GameEvent {
  const db = getDB();
  // Ensure all optional fields have explicit null values for better-sqlite3
  const eventWithDefaults = {
    id: event.id,
    profile_id: event.profile_id,
    name: event.name,
    description: event.description ?? null,
    icon: event.icon ?? null,
    category: event.category,
    condition: event.condition,
    tags: event.tags ?? null,
    sort_order: event.sort_order ?? 0,
  };
  const stmt = db.prepare(`
    INSERT INTO game_events (
      id, profile_id, name, description, icon, category,
      condition, tags, sort_order
    ) VALUES (
      @id, @profile_id, @name, @description, @icon, @category,
      @condition, @tags, @sort_order
    )
  `);
  stmt.run(eventWithDefaults);
  return getGameEventById(event.id)!;
}

export function getGameEventById(id: string): GameEvent | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM game_events WHERE id = ?').get(id) as GameEvent | undefined;
}

export function getGameEventsByProfileId(profileId: string): GameEvent[] {
  const db = getDB();
  return db.prepare('SELECT * FROM game_events WHERE profile_id = ? ORDER BY category, sort_order, name').all(profileId) as GameEvent[];
}

export function getGameEventsByCategory(profileId: string, category: string): GameEvent[] {
  const db = getDB();
  return db.prepare('SELECT * FROM game_events WHERE profile_id = ? AND category = ? ORDER BY sort_order, name').all(profileId, category) as GameEvent[];
}

export function updateGameEvent(id: string, updates: Partial<GameEvent>): GameEvent | undefined {
  const db = getDB();
  const existing = getGameEventById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE game_events SET
      name = @name,
      description = @description,
      icon = @icon,
      category = @category,
      condition = @condition,
      tags = @tags,
      sort_order = @sort_order
    WHERE id = @id
  `);
  stmt.run(merged);
  return getGameEventById(id);
}

export function deleteGameEvent(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM game_events WHERE id = ?').run(id);
  return result.changes > 0;
}

// ============ Clip Conditional Settings Operations ============

export function createClipConditionalSettings(settings: ClipConditionalSettings): ClipConditionalSettings {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO clip_conditional_settings (
      id, clip_id, profile_id, exit_logic, condition_timeout, min_play_time,
      on_timeout, debounce_ms, show_condition_hint
    ) VALUES (
      @id, @clip_id, @profile_id, @exit_logic, @condition_timeout, @min_play_time,
      @on_timeout, @debounce_ms, @show_condition_hint
    )
  `);
  stmt.run(settings);
  return getClipConditionalSettingsByClipId(settings.clip_id)!;
}

export function getClipConditionalSettingsByClipId(clipId: string): ClipConditionalSettings | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM clip_conditional_settings WHERE clip_id = ?').get(clipId) as ClipConditionalSettings | undefined;
}

export function updateClipConditionalSettings(clipId: string, updates: Partial<ClipConditionalSettings>): ClipConditionalSettings | undefined {
  const db = getDB();
  const existing = getClipConditionalSettingsByClipId(clipId);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE clip_conditional_settings SET
      profile_id = @profile_id,
      exit_logic = @exit_logic,
      condition_timeout = @condition_timeout,
      min_play_time = @min_play_time,
      on_timeout = @on_timeout,
      debounce_ms = @debounce_ms,
      show_condition_hint = @show_condition_hint
    WHERE clip_id = @clip_id
  `);
  stmt.run(merged);
  return getClipConditionalSettingsByClipId(clipId);
}

export function deleteClipConditionalSettings(clipId: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM clip_conditional_settings WHERE clip_id = ?').run(clipId);
  return result.changes > 0;
}

// ============ Clip Exit Condition Operations ============

export function createClipExitCondition(condition: ClipExitCondition): ClipExitCondition {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO clip_exit_conditions (
      id, clip_id, event_id, condition_type, custom_condition, sort_order
    ) VALUES (
      @id, @clip_id, @event_id, @condition_type, @custom_condition, @sort_order
    )
  `);
  // Default to 'win' if not specified
  const conditionWithType = { ...condition, condition_type: condition.condition_type || 'win' };
  stmt.run(conditionWithType);
  return getClipExitConditionById(condition.id)!;
}

export function getClipExitConditionById(id: string): ClipExitCondition | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM clip_exit_conditions WHERE id = ?').get(id) as ClipExitCondition | undefined;
}

export function getClipExitConditionsByClipId(clipId: string): ClipExitCondition[] {
  const db = getDB();
  return db.prepare('SELECT * FROM clip_exit_conditions WHERE clip_id = ? ORDER BY sort_order').all(clipId) as ClipExitCondition[];
}

export function updateClipExitCondition(id: string, updates: Partial<ClipExitCondition>): ClipExitCondition | undefined {
  const db = getDB();
  const existing = getClipExitConditionById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE clip_exit_conditions SET
      event_id = @event_id,
      condition_type = @condition_type,
      custom_condition = @custom_condition,
      sort_order = @sort_order
    WHERE id = @id
  `);
  stmt.run(merged);
  return getClipExitConditionById(id);
}

export function deleteClipExitCondition(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM clip_exit_conditions WHERE id = ?').run(id);
  return result.changes > 0;
}

export function deleteClipExitConditionsByClipId(clipId: string): number {
  const db = getDB();
  const result = db.prepare('DELETE FROM clip_exit_conditions WHERE clip_id = ?').run(clipId);
  return result.changes;
}

// ============ Conditional Clips API Converters ============

export function gameMemoryProfileToApi(profile: GameMemoryProfile): Record<string, unknown> {
  return {
    id: profile.id,
    romHash: profile.rom_hash,
    romFileName: profile.rom_file_name,
    gameName: profile.game_name,
    system: profile.system,
    region: profile.region,
    baseOffset: profile.base_offset,
    verified: profile.verified === 1,
    source: profile.source,
    calibrationAddress: profile.calibration_address,
    calibrationExpectedMin: profile.calibration_expected_min,
    calibrationExpectedMax: profile.calibration_expected_max,
    calibrationDescription: profile.calibration_description,
    createdAt: profile.created_at,
    updatedAt: profile.updated_at,
  };
}

export function memoryAddressToApi(address: MemoryAddress): Record<string, unknown> {
  let valueLabels: Record<string, string> | undefined;
  if (address.value_labels) {
    try {
      valueLabels = JSON.parse(address.value_labels);
    } catch {
      valueLabels = undefined;
    }
  }
  return {
    id: address.id,
    profileId: address.profile_id,
    address: address.address,
    name: address.name,
    label: address.label,
    description: address.description,
    size: address.size,
    format: address.format,
    minValue: address.min_value,
    maxValue: address.max_value,
    valueLabels,
  };
}

export function gameEventToApi(event: GameEvent): Record<string, unknown> {
  let condition: unknown;
  let tags: string[] | undefined;

  try {
    condition = JSON.parse(event.condition);
  } catch {
    condition = {};
  }

  if (event.tags) {
    try {
      tags = JSON.parse(event.tags);
    } catch {
      tags = undefined;
    }
  }

  return {
    id: event.id,
    profileId: event.profile_id,
    name: event.name,
    description: event.description,
    icon: event.icon,
    category: event.category,
    condition,
    tags,
    sortOrder: event.sort_order,
  };
}

export function clipConditionalSettingsToApi(settings: ClipConditionalSettings): Record<string, unknown> {
  return {
    profileId: settings.profile_id,
    exitLogic: settings.exit_logic,
    conditionTimeout: settings.condition_timeout,
    minPlayTime: settings.min_play_time,
    onTimeout: settings.on_timeout,
    debounceMs: settings.debounce_ms,
    showConditionHint: settings.show_condition_hint === 1,
  };
}

export function clipExitConditionToApi(condition: ClipExitCondition): Record<string, unknown> {
  let customCondition: unknown;
  if (condition.custom_condition) {
    try {
      customCondition = JSON.parse(condition.custom_condition);
    } catch {
      customCondition = undefined;
    }
  }
  return {
    id: condition.id,
    clipId: condition.clip_id,
    eventId: condition.event_id,
    conditionType: condition.condition_type || 'win',
    customCondition,
    sortOrder: condition.sort_order,
  };
}

// ============ Full Profile with Events and Addresses ============

export interface FullGameMemoryProfile {
  profile: GameMemoryProfile;
  addresses: MemoryAddress[];
  events: GameEvent[];
}

export function getFullGameMemoryProfile(profileId: string): FullGameMemoryProfile | undefined {
  const profile = getGameMemoryProfileById(profileId);
  if (!profile) return undefined;

  const addresses = getMemoryAddressesByProfileId(profileId);
  const events = getGameEventsByProfileId(profileId);

  return { profile, addresses, events };
}

export function getFullGameMemoryProfileByRomHash(romHash: string): FullGameMemoryProfile | undefined {
  const profile = getGameMemoryProfileByRomHash(romHash);
  if (!profile) return undefined;

  return getFullGameMemoryProfile(profile.id);
}

// ============================================
// MULTIPLAYER ROOMS SYSTEM
// ============================================

// Types
export type RoomStatus = 'lobby' | 'playing' | 'paused' | 'waiting' | 'finished';
export type ClipMemberStatus = 'waiting' | 'playing' | 'completed' | 'failed' | 'disconnected';

export interface Room {
  id: string;
  code: string;
  name: string;
  host_user_id: string;
  playlist_id: string;
  current_clip_index: number;
  status: RoomStatus;
  is_public: number;
  max_players: number;
  created_at: string;
}

export interface RoomMember {
  room_id: string;
  user_id: string;
  is_ready: number;
  clip_status: ClipMemberStatus;
  score: number;
  joined_at: string;
}

export interface RoomWithMembers extends Room {
  members: RoomMemberWithUser[];
}

export interface RoomMemberWithUser extends RoomMember {
  username: string;
}

// ============ Room Operations ============

/**
 * Generate a unique 6-character room code
 */
export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excluding confusing chars like 0/O, 1/I/L
  let code: string;
  const db = getDB();

  // Keep generating until we find a unique one
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (db.prepare('SELECT 1 FROM rooms WHERE code = ?').get(code));

  return code;
}

export function createRoom(room: Omit<Room, 'created_at' | 'code'>): Room {
  const db = getDB();
  const code = generateRoomCode();
  const stmt = db.prepare(`
    INSERT INTO rooms (
      id, code, name, host_user_id, playlist_id,
      current_clip_index, status, is_public, max_players
    ) VALUES (
      @id, @code, @name, @host_user_id, @playlist_id,
      @current_clip_index, @status, @is_public, @max_players
    )
  `);
  stmt.run({ ...room, code });
  return getRoomById(room.id)!;
}

export function getRoomById(id: string): Room | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as Room | undefined;
}

export function getRoomByCode(code: string): Room | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM rooms WHERE code = ?').get(code.toUpperCase()) as Room | undefined;
}

export function getPublicRooms(): Room[] {
  const db = getDB();
  return db.prepare(`
    SELECT * FROM rooms
    WHERE is_public = 1 AND status IN ('lobby', 'playing', 'waiting')
    ORDER BY created_at DESC
  `).all() as Room[];
}

export function getRoomsByHost(hostUserId: string): Room[] {
  const db = getDB();
  return db.prepare('SELECT * FROM rooms WHERE host_user_id = ? ORDER BY created_at DESC').all(hostUserId) as Room[];
}

export function updateRoom(id: string, updates: Partial<Room>): Room | undefined {
  const db = getDB();
  const existing = getRoomById(id);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE rooms SET
      name = @name,
      host_user_id = @host_user_id,
      current_clip_index = @current_clip_index,
      status = @status,
      is_public = @is_public,
      max_players = @max_players
    WHERE id = @id
  `);
  stmt.run(merged);
  return getRoomById(id);
}

export function deleteRoom(id: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
  return result.changes > 0;
}

// ============ Room Member Operations ============

export function addRoomMember(member: Omit<RoomMember, 'joined_at'>): RoomMember {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO room_members (
      room_id, user_id, is_ready, clip_status, score
    ) VALUES (
      @room_id, @user_id, @is_ready, @clip_status, @score
    )
  `);
  stmt.run(member);
  return getRoomMember(member.room_id, member.user_id)!;
}

export function getRoomMember(roomId: string, userId: string): RoomMember | undefined {
  const db = getDB();
  return db.prepare('SELECT * FROM room_members WHERE room_id = ? AND user_id = ?').get(roomId, userId) as RoomMember | undefined;
}

export function getRoomMembers(roomId: string): RoomMember[] {
  const db = getDB();
  return db.prepare('SELECT * FROM room_members WHERE room_id = ? ORDER BY joined_at').all(roomId) as RoomMember[];
}

export function getRoomMembersWithUsers(roomId: string): RoomMemberWithUser[] {
  const db = getDB();
  return db.prepare(`
    SELECT rm.*, u.username
    FROM room_members rm
    JOIN users u ON rm.user_id = u.id
    WHERE rm.room_id = ?
    ORDER BY rm.joined_at
  `).all(roomId) as RoomMemberWithUser[];
}

export function getRoomMemberCount(roomId: string): number {
  const db = getDB();
  const result = db.prepare('SELECT COUNT(*) as count FROM room_members WHERE room_id = ?').get(roomId) as { count: number };
  return result.count;
}

export function updateRoomMember(roomId: string, userId: string, updates: Partial<RoomMember>): RoomMember | undefined {
  const db = getDB();
  const existing = getRoomMember(roomId, userId);
  if (!existing) return undefined;

  const merged = { ...existing, ...updates };
  const stmt = db.prepare(`
    UPDATE room_members SET
      is_ready = @is_ready,
      clip_status = @clip_status,
      score = @score
    WHERE room_id = @room_id AND user_id = @user_id
  `);
  stmt.run(merged);
  return getRoomMember(roomId, userId);
}

export function removeRoomMember(roomId: string, userId: string): boolean {
  const db = getDB();
  const result = db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(roomId, userId);
  return result.changes > 0;
}

export function removeAllRoomMembers(roomId: string): number {
  const db = getDB();
  const result = db.prepare('DELETE FROM room_members WHERE room_id = ?').run(roomId);
  return result.changes;
}

export function setAllMembersClipStatus(roomId: string, status: ClipMemberStatus): void {
  const db = getDB();
  db.prepare('UPDATE room_members SET clip_status = ? WHERE room_id = ?').run(status, roomId);
}

export function setAllMembersReady(roomId: string, isReady: boolean): void {
  const db = getDB();
  db.prepare('UPDATE room_members SET is_ready = ? WHERE room_id = ?').run(isReady ? 1 : 0, roomId);
}

// ============ Room with Members Helpers ============

export function getRoomWithMembers(roomId: string): RoomWithMembers | undefined {
  const room = getRoomById(roomId);
  if (!room) return undefined;

  const members = getRoomMembersWithUsers(roomId);
  return { ...room, members };
}

export function getRoomWithMembersByCode(code: string): RoomWithMembers | undefined {
  const room = getRoomByCode(code);
  if (!room) return undefined;

  const members = getRoomMembersWithUsers(room.id);
  return { ...room, members };
}

export function getPublicRoomsWithMembers(): RoomWithMembers[] {
  const rooms = getPublicRooms();
  return rooms.map(room => ({
    ...room,
    members: getRoomMembersWithUsers(room.id),
  }));
}

// Check if all members have completed/failed their clip
export function areAllMembersFinishedClip(roomId: string): boolean {
  const db = getDB();
  const unfinished = db.prepare(`
    SELECT COUNT(*) as count FROM room_members
    WHERE room_id = ? AND clip_status NOT IN ('completed', 'failed', 'disconnected')
  `).get(roomId) as { count: number };
  return unfinished.count === 0;
}

// Check if all members are ready
export function areAllMembersReady(roomId: string): boolean {
  const db = getDB();
  const notReady = db.prepare(`
    SELECT COUNT(*) as count FROM room_members
    WHERE room_id = ? AND is_ready = 0
  `).get(roomId) as { count: number };
  return notReady.count === 0;
}

// ============ Room API Converters ============

export function roomToApi(room: Room): Record<string, unknown> {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    hostUserId: room.host_user_id,
    playlistId: room.playlist_id,
    currentClipIndex: room.current_clip_index,
    status: room.status,
    isPublic: room.is_public === 1,
    maxPlayers: room.max_players,
    createdAt: room.created_at,
  };
}

export function roomMemberToApi(member: RoomMember | RoomMemberWithUser): Record<string, unknown> {
  const base: Record<string, unknown> = {
    roomId: member.room_id,
    userId: member.user_id,
    isReady: member.is_ready === 1,
    clipStatus: member.clip_status,
    score: member.score,
    joinedAt: member.joined_at,
  };

  if ('username' in member) {
    base.username = member.username;
  }

  return base;
}

export function roomWithMembersToApi(room: RoomWithMembers): Record<string, unknown> {
  return {
    ...roomToApi(room),
    members: room.members.map(roomMemberToApi),
  };
}

// ============ Room Cleanup Operations ============

/**
 * Get stale rooms (rooms that haven't been active for a while)
 * - Lobby rooms older than 1 hour with no members
 * - Playing/waiting rooms older than 4 hours
 * - Finished rooms older than 30 minutes
 */
export function getStaleRooms(): Room[] {
  const db = getDB();
  const now = new Date();

  // Different thresholds based on status
  const lobbyThreshold = new Date(now.getTime() - 60 * 60 * 1000); // 1 hour
  const playingThreshold = new Date(now.getTime() - 4 * 60 * 60 * 1000); // 4 hours
  const finishedThreshold = new Date(now.getTime() - 30 * 60 * 1000); // 30 minutes

  const staleRooms: Room[] = [];

  // Empty lobby rooms older than 1 hour
  const emptyLobbies = db.prepare(`
    SELECT r.* FROM rooms r
    LEFT JOIN room_members rm ON r.id = rm.room_id
    WHERE r.status = 'lobby'
    AND r.created_at < ?
    GROUP BY r.id
    HAVING COUNT(rm.user_id) = 0
  `).all(lobbyThreshold.toISOString()) as Room[];
  staleRooms.push(...emptyLobbies);

  // Playing/waiting rooms older than 4 hours
  const staleActive = db.prepare(`
    SELECT * FROM rooms
    WHERE status IN ('playing', 'waiting')
    AND created_at < ?
  `).all(playingThreshold.toISOString()) as Room[];
  staleRooms.push(...staleActive);

  // Finished rooms older than 30 minutes
  const staleFinished = db.prepare(`
    SELECT * FROM rooms
    WHERE status = 'finished'
    AND created_at < ?
  `).all(finishedThreshold.toISOString()) as Room[];
  staleRooms.push(...staleFinished);

  return staleRooms;
}

/**
 * Clean up stale rooms and their members
 */
export function cleanupStaleRooms(): { deletedRooms: number; deletedMembers: number } {
  const staleRooms = getStaleRooms();

  if (staleRooms.length === 0) {
    return { deletedRooms: 0, deletedMembers: 0 };
  }

  const db = getDB();
  let deletedMembers = 0;

  for (const room of staleRooms) {
    // Remove members first (CASCADE should handle this, but be explicit)
    const memberResult = db.prepare('DELETE FROM room_members WHERE room_id = ?').run(room.id);
    deletedMembers += memberResult.changes;

    // Remove room
    db.prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
  }

  return { deletedRooms: staleRooms.length, deletedMembers };
}

/**
 * Delete ALL rooms and members (for admin cleanup)
 */
export function deleteAllRooms(): { deletedRooms: number; deletedMembers: number } {
  const db = getDB();

  const memberResult = db.prepare('DELETE FROM room_members').run();
  const roomResult = db.prepare('DELETE FROM rooms').run();

  return { deletedRooms: roomResult.changes, deletedMembers: memberResult.changes };
}

/**
 * Get rooms where all members are disconnected (zombie rooms)
 */
export function getZombieRooms(): Room[] {
  const db = getDB();
  return db.prepare(`
    SELECT r.* FROM rooms r
    WHERE r.status IN ('lobby', 'playing', 'waiting')
    AND NOT EXISTS (
      SELECT 1 FROM room_members rm
      WHERE rm.room_id = r.id
      AND rm.clip_status != 'disconnected'
    )
  `).all() as Room[];
}

/**
 * Clean up zombie rooms (all members disconnected)
 */
export function cleanupZombieRooms(): { deletedRooms: number; deletedMembers: number } {
  const zombieRooms = getZombieRooms();

  if (zombieRooms.length === 0) {
    return { deletedRooms: 0, deletedMembers: 0 };
  }

  const db = getDB();
  let deletedMembers = 0;

  for (const room of zombieRooms) {
    const memberResult = db.prepare('DELETE FROM room_members WHERE room_id = ?').run(room.id);
    deletedMembers += memberResult.changes;
    db.prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
  }

  return { deletedRooms: zombieRooms.length, deletedMembers };
}

/**
 * Get all active rooms (for shutdown notification)
 */
export function getActiveRooms(): Room[] {
  const db = getDB();
  return db.prepare(`
    SELECT * FROM rooms
    WHERE status IN ('lobby', 'playing', 'waiting')
  `).all() as Room[];
}

/**
 * Mark all members as disconnected (for server shutdown)
 */
export function markAllMembersDisconnected(): number {
  const db = getDB();
  const result = db.prepare(`
    UPDATE room_members
    SET clip_status = 'disconnected'
    WHERE clip_status NOT IN ('disconnected', 'completed', 'failed')
  `).run();
  return result.changes;
}
