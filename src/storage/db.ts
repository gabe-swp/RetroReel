import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { IDB_CONFIG } from '@/utils/constants';
import type { Clip, Playlist, StoredRom, StoredSaveState, StoredSaveGame, UserPreferences, System, SystemBindings, GameMemoryProfile, MemoryAddress, GameEvent } from '@/types';

// Full memory profile with addresses and events (for local storage)
export interface StoredMemoryProfile {
  profile: GameMemoryProfile;
  addresses: MemoryAddress[];
  events: GameEvent[];
}
import { getDefaultBindings } from '@/utils/defaultKeyBindings';

// Define database schema
interface GameTokDBSchema extends DBSchema {
  clips: {
    key: string;
    value: Clip;
    indexes: {
      'by-system': string;
      'by-game': string;
    };
  };
  playlists: {
    key: string;
    value: Playlist;
  };
  roms: {
    key: string;
    value: StoredRom;
    indexes: {
      'by-system': string;
    };
  };
  saveStates: {
    key: string;
    value: StoredSaveState;
    indexes: {
      'by-clip': string;
    };
  };
  saveGames: {
    key: string;
    value: StoredSaveGame;
    indexes: {
      'by-rom': string;
    };
  };
  preferences: {
    key: string;
    value: UserPreferences;
  };
  memoryProfiles: {
    key: string;
    value: StoredMemoryProfile;
    indexes: {
      'by-system': string;
      'by-rom-hash': string;
    };
  };
}

let dbInstance: IDBPDatabase<GameTokDBSchema> | null = null;

/**
 * Initialize and get the IndexedDB database instance
 */
export async function getDB(): Promise<IDBPDatabase<GameTokDBSchema>> {
  if (dbInstance) {
    return dbInstance;
  }

  dbInstance = await openDB<GameTokDBSchema>(
    IDB_CONFIG.DB_NAME,
    IDB_CONFIG.DB_VERSION,
    {
      upgrade(db) {
        // Create clips store
        if (!db.objectStoreNames.contains('clips')) {
          const clipsStore = db.createObjectStore('clips', { keyPath: 'id' });
          clipsStore.createIndex('by-system', 'system');
          clipsStore.createIndex('by-game', 'gameId');
        }

        // Create playlists store
        if (!db.objectStoreNames.contains('playlists')) {
          db.createObjectStore('playlists', { keyPath: 'id' });
        }

        // Create ROMs metadata store
        if (!db.objectStoreNames.contains('roms')) {
          const romsStore = db.createObjectStore('roms', { keyPath: 'id' });
          romsStore.createIndex('by-system', 'system');
        }

        // Create save states metadata store
        if (!db.objectStoreNames.contains('saveStates')) {
          const statesStore = db.createObjectStore('saveStates', { keyPath: 'id' });
          statesStore.createIndex('by-clip', 'clipId');
        }

        // Create preferences store
        if (!db.objectStoreNames.contains('preferences')) {
          db.createObjectStore('preferences', { keyPath: 'id' });
        }

        // Create memory profiles store (v4+ for offline conditional clips)
        if (!db.objectStoreNames.contains('memoryProfiles')) {
          const profilesStore = db.createObjectStore('memoryProfiles', { keyPath: 'profile.id' });
          profilesStore.createIndex('by-system', 'profile.system');
          profilesStore.createIndex('by-rom-hash', 'profile.romHash');
        }

        // Create save games store (v3+ for battery/SRAM saves)
        if (!db.objectStoreNames.contains('saveGames')) {
          const saveGamesStore = db.createObjectStore('saveGames', { keyPath: 'id' });
          saveGamesStore.createIndex('by-rom', 'romId');
        }
      },
    }
  );

  return dbInstance;
}

// ============ Clips ============

export async function getAllClips(): Promise<Clip[]> {
  const db = await getDB();
  return db.getAll('clips');
}

export async function getClip(id: string): Promise<Clip | undefined> {
  const db = await getDB();
  return db.get('clips', id);
}

export async function getClipsBySystem(system: string): Promise<Clip[]> {
  const db = await getDB();
  return db.getAllFromIndex('clips', 'by-system', system);
}

export async function saveClip(clip: Clip): Promise<void> {
  const db = await getDB();
  await db.put('clips', clip);
}

export async function saveClips(clips: Clip[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('clips', 'readwrite');
  await Promise.all([
    ...clips.map(clip => tx.store.put(clip)),
    tx.done,
  ]);
}

export async function deleteClip(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('clips', id);
}

export async function updateClip(id: string, updates: Partial<Clip>): Promise<Clip | undefined> {
  const db = await getDB();
  const existing = await db.get('clips', id);
  if (!existing) return undefined;

  const updated = { ...existing, ...updates, id: existing.id };
  await db.put('clips', updated);
  return updated;
}

export async function getClipsByGameId(gameId: string): Promise<Clip[]> {
  const db = await getDB();
  return db.getAllFromIndex('clips', 'by-game', gameId);
}

// ============ Playlists ============

export async function getAllPlaylists(): Promise<Playlist[]> {
  const db = await getDB();
  return db.getAll('playlists');
}

export async function getPlaylist(id: string): Promise<Playlist | undefined> {
  const db = await getDB();
  return db.get('playlists', id);
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  const db = await getDB();
  await db.put('playlists', playlist);
}

export async function savePlaylists(playlists: Playlist[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('playlists', 'readwrite');
  await Promise.all([
    ...playlists.map(playlist => tx.store.put(playlist)),
    tx.done,
  ]);
}

export async function deletePlaylist(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('playlists', id);
}

export async function updatePlaylist(id: string, updates: Partial<Playlist>): Promise<Playlist | undefined> {
  const db = await getDB();
  const existing = await db.get('playlists', id);
  if (!existing) return undefined;

  const updated = { ...existing, ...updates, id: existing.id };
  await db.put('playlists', updated);
  return updated;
}

// ============ ROMs Metadata ============

export async function getAllRoms(): Promise<StoredRom[]> {
  const db = await getDB();
  return db.getAll('roms');
}

export async function getRom(id: string): Promise<StoredRom | undefined> {
  const db = await getDB();
  return db.get('roms', id);
}

export async function saveRomMetadata(rom: StoredRom): Promise<void> {
  const db = await getDB();
  await db.put('roms', rom);
}

export async function deleteRomMetadata(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('roms', id);
}

export async function updateRomMetadata(id: string, updates: Partial<StoredRom>): Promise<StoredRom | undefined> {
  const db = await getDB();
  const existing = await db.get('roms', id);
  if (!existing) return undefined;

  const updated = { ...existing, ...updates, id: existing.id }; // Ensure ID doesn't change
  await db.put('roms', updated);
  return updated;
}

export async function getRomByFileName(fileName: string): Promise<StoredRom | undefined> {
  const db = await getDB();
  const allRoms = await db.getAll('roms');
  return allRoms.find(r => r.fileName === fileName);
}

export async function getRomsBySystem(system: string): Promise<StoredRom[]> {
  const db = await getDB();
  return db.getAllFromIndex('roms', 'by-system', system);
}

/**
 * Find a ROM by its SHA-256 hash
 * Used for hash-based ROM matching in clips
 */
export async function getRomByHash(sha256Hash: string): Promise<StoredRom | undefined> {
  const db = await getDB();
  const allRoms = await db.getAll('roms');
  return allRoms.find(r => r.sha256Hash === sha256Hash);
}

/**
 * Get all ROMs that have a hash computed
 */
export async function getRomsWithHashes(): Promise<StoredRom[]> {
  const db = await getDB();
  const allRoms = await db.getAll('roms');
  return allRoms.filter(r => r.sha256Hash);
}

// ============ Save States Metadata ============

export async function getAllSaveStates(): Promise<StoredSaveState[]> {
  const db = await getDB();
  return db.getAll('saveStates');
}

export async function getSaveState(id: string): Promise<StoredSaveState | undefined> {
  const db = await getDB();
  return db.get('saveStates', id);
}

export async function getSaveStateByClip(clipId: string): Promise<StoredSaveState | undefined> {
  const db = await getDB();
  const states = await db.getAllFromIndex('saveStates', 'by-clip', clipId);
  return states[0];
}

export async function saveSaveStateMetadata(state: StoredSaveState): Promise<void> {
  const db = await getDB();
  await db.put('saveStates', state);
}

export async function deleteSaveStateMetadata(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('saveStates', id);
}

export async function updateSaveStateMetadata(id: string, updates: Partial<StoredSaveState>): Promise<StoredSaveState | undefined> {
  const db = await getDB();
  const existing = await db.get('saveStates', id);
  if (!existing) return undefined;

  const updated = { ...existing, ...updates, id: existing.id };
  await db.put('saveStates', updated);
  return updated;
}

// ============ Save Games (Battery/SRAM) Metadata ============

export async function getAllSaveGames(): Promise<StoredSaveGame[]> {
  const db = await getDB();
  return db.getAll('saveGames');
}

export async function getSaveGame(id: string): Promise<StoredSaveGame | undefined> {
  const db = await getDB();
  return db.get('saveGames', id);
}

export async function getSaveGamesByRom(romId: string): Promise<StoredSaveGame[]> {
  const db = await getDB();
  return db.getAllFromIndex('saveGames', 'by-rom', romId);
}

export async function saveSaveGameMetadata(saveGame: StoredSaveGame): Promise<void> {
  const db = await getDB();
  await db.put('saveGames', saveGame);
}

export async function deleteSaveGameMetadata(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('saveGames', id);
}

export async function updateSaveGameMetadata(id: string, updates: Partial<StoredSaveGame>): Promise<StoredSaveGame | undefined> {
  const db = await getDB();
  const existing = await db.get('saveGames', id);
  if (!existing) return undefined;

  const updated = { ...existing, ...updates, id: existing.id };
  await db.put('saveGames', updated);
  return updated;
}

// ============ Preferences ============

const PREFERENCES_KEY = 'user_preferences';

export async function getPreferences(): Promise<UserPreferences | undefined> {
  const db = await getDB();
  return db.get('preferences', PREFERENCES_KEY);
}

export async function savePreferences(preferences: UserPreferences): Promise<void> {
  const db = await getDB();
  await db.put('preferences', { ...preferences, id: PREFERENCES_KEY } as UserPreferences & { id: string });
}

// ============ Utilities ============

export async function clearAllData(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(
    ['clips', 'playlists', 'roms', 'saveStates', 'saveGames', 'preferences'],
    'readwrite'
  );
  await Promise.all([
    tx.objectStore('clips').clear(),
    tx.objectStore('playlists').clear(),
    tx.objectStore('roms').clear(),
    tx.objectStore('saveStates').clear(),
    tx.objectStore('saveGames').clear(),
    tx.objectStore('preferences').clear(),
    tx.done,
  ]);
}

export async function clearClipsAndPlaylists(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['clips', 'playlists'], 'readwrite');
  await Promise.all([
    tx.objectStore('clips').clear(),
    tx.objectStore('playlists').clear(),
    tx.done,
  ]);
}

export async function getStorageStats(): Promise<{
  clipCount: number;
  playlistCount: number;
  romCount: number;
  saveStateCount: number;
}> {
  const db = await getDB();
  return {
    clipCount: await db.count('clips'),
    playlistCount: await db.count('playlists'),
    romCount: await db.count('roms'),
    saveStateCount: await db.count('saveStates'),
  };
}

// ============ Key Bindings ============

const KEY_BINDINGS_PREFIX = 'key_bindings_';

/**
 * Get key bindings for a specific system
 * Returns default bindings if none are saved
 */
export async function getSystemBindings(system: System): Promise<SystemBindings> {
  const db = await getDB();
  const key = `${KEY_BINDINGS_PREFIX}${system}`;
  const stored = await db.get('preferences', key);

  if (stored) {
    return stored as unknown as SystemBindings;
  }

  // Return default bindings
  return getDefaultBindings(system);
}

/**
 * Save custom key bindings for a system
 */
export async function saveSystemBindings(bindings: SystemBindings): Promise<void> {
  const db = await getDB();
  const key = `${KEY_BINDINGS_PREFIX}${bindings.system}`;
  const toStore = {
    ...bindings,
    id: key,
    isCustom: true,
    lastModified: new Date().toISOString(),
  };
  await db.put('preferences', toStore as unknown as UserPreferences & { id: string });
}

/**
 * Reset key bindings to default for a system
 */
export async function resetSystemBindings(system: System): Promise<SystemBindings> {
  const db = await getDB();
  const key = `${KEY_BINDINGS_PREFIX}${system}`;
  await db.delete('preferences', key);
  return getDefaultBindings(system);
}

/**
 * Get all custom key bindings (for backup/export)
 */
export async function getAllCustomBindings(): Promise<SystemBindings[]> {
  const db = await getDB();
  const all = await db.getAll('preferences');
  return all
    .filter(item => (item as { id?: string }).id?.startsWith(KEY_BINDINGS_PREFIX))
    .map(item => item as unknown as SystemBindings);
}

// ============ Memory Profiles ============

/**
 * Get all stored memory profiles (for offline conditional clip support)
 */
export async function getAllMemoryProfiles(): Promise<StoredMemoryProfile[]> {
  const db = await getDB();
  return db.getAll('memoryProfiles');
}

/**
 * Get a memory profile by its ID
 */
export async function getMemoryProfile(id: string): Promise<StoredMemoryProfile | undefined> {
  const db = await getDB();
  return db.get('memoryProfiles', id);
}

/**
 * Save a memory profile (creates or updates)
 */
export async function saveMemoryProfile(storedProfile: StoredMemoryProfile): Promise<void> {
  const db = await getDB();
  await db.put('memoryProfiles', storedProfile);
}

/**
 * Save multiple memory profiles in a transaction
 */
export async function saveMemoryProfiles(profiles: StoredMemoryProfile[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('memoryProfiles', 'readwrite');
  await Promise.all([
    ...profiles.map(profile => tx.store.put(profile)),
    tx.done,
  ]);
}

/**
 * Delete a memory profile
 */
export async function deleteMemoryProfile(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('memoryProfiles', id);
}

/**
 * Get memory profiles by system
 */
export async function getMemoryProfilesBySystem(system: System): Promise<StoredMemoryProfile[]> {
  const db = await getDB();
  return db.getAllFromIndex('memoryProfiles', 'by-system', system);
}

/**
 * Get memory profile by ROM hash (for matching clips to profiles)
 */
export async function getMemoryProfileByRomHash(romHash: string): Promise<StoredMemoryProfile | undefined> {
  const db = await getDB();
  const profiles = await db.getAllFromIndex('memoryProfiles', 'by-rom-hash', romHash);
  return profiles[0];
}
