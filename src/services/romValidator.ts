/**
 * ROM Validator Service
 *
 * Handles hash-based ROM matching for clips.
 * Clips store SHA-256 hash of the ROM they were created with.
 * On playback, we find a matching local ROM by hash.
 */

import type { Clip, StoredRom, System } from '@/types';
import { getAllRoms, getRomByHash, updateRomMetadata } from '@/storage/db';
import { getRom as getRomFile } from '@/storage/opfs';

// ============ Types ============

export interface MissingRom {
  hash: string;
  fileName: string;
  gameName: string;
  system: System;
  clipIds: string[];
}

export interface RomValidationResult {
  valid: boolean;
  missingRoms: MissingRom[];
  matchedRoms: Map<string, StoredRom>;
}

export interface RomMatch {
  clip: Clip;
  rom: StoredRom | null;
  hasOverride: boolean;
}

// ============ Hash Computation ============

/**
 * Compute SHA-256 hash of a ROM file
 */
export async function computeRomHash(data: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Compute and store hash for a ROM if not already computed
 */
export async function ensureRomHash(rom: StoredRom): Promise<string | null> {
  // Return existing hash if available
  if (rom.sha256Hash) {
    return rom.sha256Hash;
  }

  // Load ROM data and compute hash
  try {
    const data = await getRomFile(rom.fileName);
    if (!data) {
      console.warn(`ROM file not found in OPFS: ${rom.fileName}`);
      return null;
    }

    const hash = await computeRomHash(data);

    // Store the hash
    await updateRomMetadata(rom.id, { sha256Hash: hash });

    return hash;
  } catch (error) {
    console.error(`Failed to compute hash for ROM: ${rom.fileName}`, error);
    return null;
  }
}

/**
 * Compute hashes for all ROMs that don't have one yet
 * Returns number of ROMs hashed
 */
export async function computeAllRomHashes(
  onProgress?: (current: number, total: number, romName: string) => void
): Promise<number> {
  const allRoms = await getAllRoms();
  const romsWithoutHash = allRoms.filter(r => !r.sha256Hash);

  let computed = 0;
  for (let i = 0; i < romsWithoutHash.length; i++) {
    const rom = romsWithoutHash[i];
    onProgress?.(i + 1, romsWithoutHash.length, rom.fileName);

    const hash = await ensureRomHash(rom);
    if (hash) computed++;
  }

  return computed;
}

// ============ ROM Matching ============

/**
 * Find a local ROM that matches the given hash
 */
export async function findRomByHash(hash: string): Promise<StoredRom | null> {
  const rom = await getRomByHash(hash);
  return rom || null;
}

/**
 * Get ROM for a clip by hash, with optional fallback to filename
 */
export async function getRomForClip(clip: Clip): Promise<StoredRom | null> {
  // First try hash-based lookup
  if (clip.romHash) {
    const rom = await findRomByHash(clip.romHash);
    if (rom) return rom;
  }

  // Fallback: try filename match (for legacy clips or different filename)
  const allRoms = await getAllRoms();
  const byFilename = allRoms.find(r => r.fileName === clip.romFileName);
  if (byFilename) return byFilename;

  return null;
}

// ============ Validation ============

/**
 * Validate that we have matching ROMs for a set of clips
 */
export async function validateClips(clips: Clip[]): Promise<RomValidationResult> {
  const matchedRoms = new Map<string, StoredRom>();
  const missingByHash = new Map<string, MissingRom>();

  for (const clip of clips) {
    const rom = await getRomForClip(clip);

    if (rom) {
      matchedRoms.set(clip.id, rom);
    } else {
      // Track missing ROM
      const hash = clip.romHash || 'unknown';
      const existing = missingByHash.get(hash);

      if (existing) {
        existing.clipIds.push(clip.id);
      } else {
        missingByHash.set(hash, {
          hash,
          fileName: clip.romFileName,
          gameName: clip.gameName,
          system: clip.system,
          clipIds: [clip.id],
        });
      }
    }
  }

  return {
    valid: missingByHash.size === 0,
    missingRoms: Array.from(missingByHash.values()),
    matchedRoms,
  };
}

/**
 * Validate ROMs for a playlist
 */
export async function validatePlaylist(
  playlistClips: Clip[]
): Promise<RomValidationResult> {
  return validateClips(playlistClips);
}

/**
 * Get all clips that require a specific ROM hash
 */
export async function getClipsRequiringHash(
  clips: Clip[],
  hash: string
): Promise<Clip[]> {
  return clips.filter(c => c.romHash === hash);
}

// ============ ROM Override Storage ============

// ROM overrides are stored in localStorage for simplicity
const OVERRIDE_KEY = 'gametok-rom-overrides';

interface RomOverride {
  clipId: string;
  originalHash: string;
  overrideRomId: string;
  createdAt: string;
}

function loadOverrides(): Map<string, RomOverride> {
  try {
    const json = localStorage.getItem(OVERRIDE_KEY);
    if (!json) return new Map();
    const arr = JSON.parse(json) as RomOverride[];
    return new Map(arr.map(o => [o.clipId, o]));
  } catch {
    return new Map();
  }
}

function saveOverrides(overrides: Map<string, RomOverride>): void {
  const arr = Array.from(overrides.values());
  localStorage.setItem(OVERRIDE_KEY, JSON.stringify(arr));
}

/**
 * Set a manual ROM override for a clip
 * Used when the original ROM hash doesn't match any local ROM
 */
export function setRomOverride(clipId: string, originalHash: string, romId: string): void {
  const overrides = loadOverrides();
  overrides.set(clipId, {
    clipId,
    originalHash,
    overrideRomId: romId,
    createdAt: new Date().toISOString(),
  });
  saveOverrides(overrides);
}

/**
 * Get the ROM override for a clip, if any
 */
export function getRomOverride(clipId: string): RomOverride | null {
  const overrides = loadOverrides();
  return overrides.get(clipId) || null;
}

/**
 * Clear the ROM override for a clip
 */
export function clearRomOverride(clipId: string): void {
  const overrides = loadOverrides();
  overrides.delete(clipId);
  saveOverrides(overrides);
}

/**
 * Get all ROM overrides
 */
export function getAllRomOverrides(): RomOverride[] {
  const overrides = loadOverrides();
  return Array.from(overrides.values());
}
