import * as fs from 'fs';
import * as path from 'path';

// Type definitions (matching client types)
export type System =
  | 'nes' | 'snes' | 'gb' | 'gbc' | 'gba' | 'n64' | 'nds'
  | 'genesis' | 'segaMS' | 'segaGG' | 'segaCD' | 'sega32x' | 'saturn'
  | 'psx' | 'pce' | 'atari2600' | 'atari7800' | 'lynx';

export interface StoredRom {
  id: string;
  fileName: string;
  displayName?: string;
  system: System;
  sizeBytes: number;
  addedAt: string;
  md5Hash?: string;
  lastPlayedAt?: string;
  /** Companion files for multi-file games (e.g., .bin files for .cue) */
  companionFiles?: string[];
}

export interface Clip {
  id: string;
  gameId: string;
  system: System;
  title: string;
  description?: string;
  gameName: string;
  romFileName: string;
  saveStateFileName: string;
  durationSeconds: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  tags?: string[];
  thumbnailUrl?: string;
  createdAt?: string;
}

export interface StoredSaveState {
  id: string;
  clipId?: string;
  fileName: string;
  system: System;
  sizeBytes: number;
  addedAt: string;
  displayName?: string;
  romId?: string;
  romFileName?: string;
  isStandalone?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  clipIds: string[];
  mode: 'curated' | 'random';
  poolFilters?: {
    systems?: System[];
    tags?: string[];
    difficulty?: ('easy' | 'medium' | 'hard')[];
    maxDuration?: number;
    minDuration?: number;
  };
  coverImageUrl?: string;
  createdAt?: string;
}

export interface SyncManifest {
  version: number;
  generatedAt: string;
  roms: StoredRom[];
  clips: Clip[];
  saveStates: StoredSaveState[];
  playlists: Playlist[];
  totalSize: number;
}

// Data directory path
const DATA_DIR = path.join(__dirname, '../../data');

/**
 * Parse a .cue file to extract companion file names (.bin, .iso, etc.)
 */
export function parseCueFileForCompanions(cueContent: string): string[] {
  const companions: string[] = [];
  // Match FILE "filename" TYPE or FILE filename TYPE
  const filePattern = /FILE\s+["']?([^"'\r\n]+)["']?\s+(?:BINARY|MOTOROLA|AIFF|WAVE|MP3)/gi;
  let match;

  while ((match = filePattern.exec(cueContent)) !== null) {
    // Extract just the filename without any path
    const filePath = match[1].trim();
    const fileName = path.basename(filePath);
    if (fileName && !companions.includes(fileName)) {
      companions.push(fileName);
    }
  }

  return companions;
}

/**
 * Check if a file is a .cue file
 */
export function isCueFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.cue');
}

/**
 * Read a .cue file and return its companion files
 */
export function getCompanionFilesForRom(fileName: string): string[] {
  if (!isCueFile(fileName)) {
    return [];
  }

  const filePath = path.join(DATA_DIR, 'roms', fileName);
  if (!fs.existsSync(filePath)) {
    return [];
  }

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return parseCueFileForCompanions(content);
  } catch (error) {
    console.error(`Error reading .cue file ${fileName}:`, error);
    return [];
  }
}

/**
 * Read and parse a JSON file from the data directory
 */
function readJsonFile<T>(fileName: string, defaultValue: T): T {
  const filePath = path.join(DATA_DIR, fileName);
  try {
    if (!fs.existsSync(filePath)) {
      return defaultValue;
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(content) as T;
  } catch (error) {
    console.error(`Error reading ${fileName}:`, error);
    return defaultValue;
  }
}

/**
 * List files in a directory with their sizes
 */
function listFilesWithSize(subDir: string): Array<{ fileName: string; sizeBytes: number }> {
  const dirPath = path.join(DATA_DIR, subDir);
  try {
    if (!fs.existsSync(dirPath)) {
      return [];
    }
    const files = fs.readdirSync(dirPath);
    return files
      .filter(name => {
        const filePath = path.join(dirPath, name);
        return fs.statSync(filePath).isFile();
      })
      .map(name => {
        const filePath = path.join(dirPath, name);
        const stats = fs.statSync(filePath);
        return { fileName: name, sizeBytes: stats.size };
      });
  } catch (error) {
    console.error(`Error listing files in ${subDir}:`, error);
    return [];
  }
}

/**
 * Get all ROMs metadata
 */
export function getRoms(): StoredRom[] {
  return readJsonFile<StoredRom[]>('roms.json', []);
}

/**
 * Get all clips
 */
export function getClips(): Clip[] {
  return readJsonFile<Clip[]>('clips.json', []);
}

/**
 * Get all save states metadata
 */
export function getSaveStates(): StoredSaveState[] {
  return readJsonFile<StoredSaveState[]>('save-states.json', []);
}

/**
 * Get all playlists
 */
export function getPlaylists(): Playlist[] {
  return readJsonFile<Playlist[]>('playlists.json', []);
}

/**
 * Get file listing for ROMs directory
 */
export function listRomFiles(): Array<{ fileName: string; sizeBytes: number }> {
  return listFilesWithSize('roms');
}

/**
 * Get file listing for save states directory
 */
export function listSaveStateFiles(): Array<{ fileName: string; sizeBytes: number }> {
  return listFilesWithSize('save-states');
}

/**
 * Generate a sync manifest with all metadata and file info
 * Only includes ROMs and save states that actually exist on disk
 */
export function generateSyncManifest(): SyncManifest {
  const roms = getRoms();
  const clips = getClips();
  const saveStates = getSaveStates();
  const playlists = getPlaylists();

  const romFiles = listRomFiles();
  const saveStateFiles = listSaveStateFiles();
  const romFileNames = new Set(romFiles.map(f => f.fileName));
  const stateFileNames = new Set(saveStateFiles.map(f => f.fileName));

  // Filter ROMs to only those that exist on disk
  // Also populate companion files for .cue files
  const validRoms = roms
    .filter(rom => {
      if (!romFileNames.has(rom.fileName)) {
        console.warn(`ROM metadata exists but file missing: ${rom.fileName}`);
        return false;
      }
      return true;
    })
    .map(rom => {
      // Detect companion files for .cue files
      if (isCueFile(rom.fileName)) {
        const companions = getCompanionFilesForRom(rom.fileName);
        // Verify all companion files exist
        const missingCompanions = companions.filter(c => !romFileNames.has(c));
        if (missingCompanions.length > 0) {
          console.warn(`ROM ${rom.fileName} missing companion files: ${missingCompanions.join(', ')}`);
        }
        const validCompanions = companions.filter(c => romFileNames.has(c));
        return {
          ...rom,
          companionFiles: validCompanions.length > 0 ? validCompanions : undefined,
        };
      }
      return rom;
    });

  // Filter save states to only those that exist on disk
  const validSaveStates = saveStates.filter(state => {
    if (!stateFileNames.has(state.fileName)) {
      console.warn(`Save state metadata exists but file missing: ${state.fileName}`);
      return false;
    }
    return true;
  });

  // Calculate total size from actual files on disk
  const totalRomSize = romFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
  const totalStateSize = saveStateFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
  const totalSize = totalRomSize + totalStateSize;

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    roms: validRoms,
    clips,
    saveStates: validSaveStates,
    playlists,
    totalSize,
  };
}

/**
 * Check if a ROM file exists
 */
export function romFileExists(fileName: string): boolean {
  const filePath = path.join(DATA_DIR, 'roms', fileName);
  return fs.existsSync(filePath);
}

/**
 * Check if a save state file exists
 */
export function saveStateFileExists(fileName: string): boolean {
  const filePath = path.join(DATA_DIR, 'save-states', fileName);
  return fs.existsSync(filePath);
}

/**
 * Get the data directory path (for static file serving)
 */
export function getDataDir(): string {
  return DATA_DIR;
}

/**
 * Ensure data directories exist
 */
export function ensureDataDirs(): void {
  const dirs = [
    DATA_DIR,
    path.join(DATA_DIR, 'roms'),
    path.join(DATA_DIR, 'save-states'),
  ];

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      console.log(`Created directory: ${dir}`);
    }
  }

  // Create empty JSON files if they don't exist
  const jsonFiles = ['roms.json', 'clips.json', 'save-states.json', 'playlists.json'];
  for (const file of jsonFiles) {
    const filePath = path.join(DATA_DIR, file);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, '[]', 'utf-8');
      console.log(`Created empty file: ${filePath}`);
    }
  }
}

// ============ Write Operations ============

/**
 * Write JSON data to a file in the data directory
 */
function writeJsonFile<T>(fileName: string, data: T): void {
  const filePath = path.join(DATA_DIR, fileName);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * Save a ROM file to disk
 */
export function saveRomFile(fileName: string, data: Buffer): void {
  const filePath = path.join(DATA_DIR, 'roms', fileName);
  fs.writeFileSync(filePath, data);
}

/**
 * Save a save state file to disk
 */
export function saveSaveStateFile(fileName: string, data: Buffer): void {
  const filePath = path.join(DATA_DIR, 'save-states', fileName);
  fs.writeFileSync(filePath, data);
}

/**
 * Add or update a ROM in metadata
 */
export function upsertRom(rom: StoredRom): StoredRom[] {
  const roms = getRoms();
  const existingIndex = roms.findIndex(r => r.id === rom.id || r.fileName === rom.fileName);

  if (existingIndex >= 0) {
    roms[existingIndex] = { ...roms[existingIndex], ...rom };
  } else {
    roms.push(rom);
  }

  writeJsonFile('roms.json', roms);
  return roms;
}

/**
 * Delete a ROM (metadata and file)
 */
export function deleteRom(id: string): boolean {
  const roms = getRoms();
  const rom = roms.find(r => r.id === id);

  if (!rom) return false;

  // Delete file
  const filePath = path.join(DATA_DIR, 'roms', rom.fileName);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  // Update metadata
  const updatedRoms = roms.filter(r => r.id !== id);
  writeJsonFile('roms.json', updatedRoms);

  return true;
}

/**
 * Add or update a save state in metadata
 */
export function upsertSaveState(saveState: StoredSaveState): StoredSaveState[] {
  const saveStates = getSaveStates();
  const existingIndex = saveStates.findIndex(s => s.id === saveState.id || s.fileName === saveState.fileName);

  if (existingIndex >= 0) {
    saveStates[existingIndex] = { ...saveStates[existingIndex], ...saveState };
  } else {
    saveStates.push(saveState);
  }

  writeJsonFile('save-states.json', saveStates);
  return saveStates;
}

/**
 * Delete a save state (metadata and file)
 */
export function deleteSaveState(id: string): boolean {
  const saveStates = getSaveStates();
  const saveState = saveStates.find(s => s.id === id);

  if (!saveState) return false;

  // Delete file
  const filePath = path.join(DATA_DIR, 'save-states', saveState.fileName);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  // Update metadata
  const updatedStates = saveStates.filter(s => s.id !== id);
  writeJsonFile('save-states.json', updatedStates);

  return true;
}

/**
 * Add or update a clip
 */
export function upsertClip(clip: Clip): Clip[] {
  const clips = getClips();
  const existingIndex = clips.findIndex(c => c.id === clip.id);

  if (existingIndex >= 0) {
    clips[existingIndex] = { ...clips[existingIndex], ...clip };
  } else {
    clips.push(clip);
  }

  writeJsonFile('clips.json', clips);
  return clips;
}

/**
 * Delete a clip
 */
export function deleteClip(id: string): boolean {
  const clips = getClips();
  const clip = clips.find(c => c.id === id);

  if (!clip) return false;

  // Also delete associated save state if it exists
  const saveStates = getSaveStates();
  const associatedState = saveStates.find(s => s.clipId === id);
  if (associatedState) {
    deleteSaveState(associatedState.id);
  }

  const updatedClips = clips.filter(c => c.id !== id);
  writeJsonFile('clips.json', updatedClips);

  return true;
}

/**
 * Add or update a playlist
 */
export function upsertPlaylist(playlist: Playlist): Playlist[] {
  const playlists = getPlaylists();
  const existingIndex = playlists.findIndex(p => p.id === playlist.id);

  if (existingIndex >= 0) {
    playlists[existingIndex] = { ...playlists[existingIndex], ...playlist };
  } else {
    playlists.push(playlist);
  }

  writeJsonFile('playlists.json', playlists);
  return playlists;
}

/**
 * Delete a playlist
 */
export function deletePlaylist(id: string): boolean {
  const playlists = getPlaylists();
  const exists = playlists.some(p => p.id === id);

  if (!exists) return false;

  const updatedPlaylists = playlists.filter(p => p.id !== id);
  writeJsonFile('playlists.json', updatedPlaylists);

  return true;
}

/**
 * Bulk save all clips (for full sync)
 */
export function saveAllClips(clips: Clip[]): void {
  writeJsonFile('clips.json', clips);
}

/**
 * Bulk save all playlists (for full sync)
 */
export function saveAllPlaylists(playlists: Playlist[]): void {
  writeJsonFile('playlists.json', playlists);
}
