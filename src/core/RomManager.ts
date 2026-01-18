import { storeRom, hasRom, deleteRom, listRoms, getRomAsUrl, exportRom, renameRom as renameRomFile, getRomSize, parseCueFile, isCueFile } from '@/storage/opfs';
import { saveRomMetadata, deleteRomMetadata, getAllRoms, updateRomMetadata, getRom } from '@/storage/db';
import type { System, StoredRom } from '@/types';

/**
 * ROM file extension to system mapping
 */
const EXTENSION_TO_SYSTEM: Record<string, System> = {
  // NES
  '.nes': 'nes',
  '.nez': 'nes',
  '.unf': 'nes',
  '.unif': 'nes',
  '.fds': 'nes', // Famicom Disk System

  // SNES
  '.sfc': 'snes',
  '.smc': 'snes',
  '.fig': 'snes',
  '.swc': 'snes',
  '.bs': 'snes',  // BS-X Satellaview

  // Game Boy
  '.gb': 'gb',
  '.gbc': 'gbc',
  '.sgb': 'gb',  // Super Game Boy

  // Game Boy Advance
  '.gba': 'gba',
  '.agb': 'gba',

  // Nintendo 64
  '.n64': 'n64',
  '.z64': 'n64',
  '.v64': 'n64',

  // Nintendo DS
  '.nds': 'nds',
  '.dsi': 'nds',

  // Genesis/Mega Drive
  '.md': 'genesis',
  '.gen': 'genesis',
  '.smd': 'genesis',

  // Sega Master System
  '.sms': 'segaMS',

  // Sega Game Gear
  '.gg': 'segaGG',

  // Sega CD
  '.iso': 'segaCD',  // Note: also used by PSX, Saturn - may need content detection
  '.bin': 'genesis', // Common for Genesis

  // Sega 32X
  '.32x': 'sega32x',

  // Sega Saturn
  '.cue': 'saturn',  // Note: also used by PSX
  '.chd': 'saturn',  // Note: also used by PSX

  // PlayStation (use more specific extensions first)
  '.pbp': 'psx',
  '.ecm': 'psx',
  '.mdf': 'psx',
  '.img': 'psx',

  // TurboGrafx-16 / PC Engine
  '.pce': 'pce',
  '.sgx': 'pce',  // SuperGrafx

  // Atari 2600
  '.a26': 'atari2600',

  // Atari 7800
  '.a78': 'atari7800',

  // Atari Lynx
  '.lnx': 'lynx',
};

/**
 * Magic bytes for ROM identification (first bytes of file)
 */
const MAGIC_BYTES: Array<{ bytes: number[]; offset: number; system: System }> = [
  // NES - "NES" + 0x1A
  { bytes: [0x4E, 0x45, 0x53, 0x1A], offset: 0, system: 'nes' },

  // SNES - Check for valid header at 0x7FC0 or 0xFFC0
  // SMC header detection (512 bytes header)
  { bytes: [0x00, 0x00], offset: 0, system: 'snes' }, // Will verify with additional checks

  // GBA - ARM branch instruction at start
  { bytes: [0x2E, 0x00, 0x00, 0xEA], offset: 0, system: 'gba' },

  // Genesis - "SEGA" string at offset 0x100 or 0x110
  { bytes: [0x53, 0x45, 0x47, 0x41], offset: 0x100, system: 'genesis' },
  { bytes: [0x53, 0x45, 0x47, 0x41], offset: 0x110, system: 'genesis' },

  // N64 - Check for common N64 ROM formats
  { bytes: [0x80, 0x37, 0x12, 0x40], offset: 0, system: 'n64' }, // .z64 (big endian)
  { bytes: [0x37, 0x80, 0x40, 0x12], offset: 0, system: 'n64' }, // .v64 (byte swapped)
  { bytes: [0x40, 0x12, 0x37, 0x80], offset: 0, system: 'n64' }, // .n64 (little endian)

  // Nintendo DS - "NTR" at offset
  { bytes: [0x24, 0xFF, 0xAE, 0x51], offset: 0xC0, system: 'nds' },

  // Atari Lynx - "LYNX" header
  { bytes: [0x4C, 0x59, 0x4E, 0x58], offset: 0, system: 'lynx' },

  // Atari 7800 - "ATARI7800" at offset 1
  { bytes: [0x41, 0x54, 0x41, 0x52, 0x49, 0x37, 0x38, 0x30, 0x30], offset: 1, system: 'atari7800' },
];

/**
 * Detect system from file extension
 */
export function detectSystemFromExtension(fileName: string): System | null {
  const ext = fileName.toLowerCase().slice(fileName.lastIndexOf('.')).toLowerCase();
  return EXTENSION_TO_SYSTEM[ext] ?? null;
}

/**
 * Detect system from file content (magic bytes)
 */
export function detectSystemFromContent(buffer: ArrayBuffer): System | null {
  const bytes = new Uint8Array(buffer);

  for (const magic of MAGIC_BYTES) {
    if (bytes.length < magic.offset + magic.bytes.length) continue;

    let match = true;
    for (let i = 0; i < magic.bytes.length; i++) {
      if (bytes[magic.offset + i] !== magic.bytes[i]) {
        match = false;
        break;
      }
    }

    if (match) {
      return magic.system;
    }
  }

  // Additional SNES check - look for valid checksum complement
  if (bytes.length >= 0x8000) {
    // Check for LoROM or HiROM
    const loromOffset = 0x7FDC;
    const hiromOffset = 0xFFDC;

    for (const offset of [loromOffset, hiromOffset]) {
      if (bytes.length > offset + 3) {
        const checksum = (bytes[offset + 2] << 8) | bytes[offset + 3];
        const complement = (bytes[offset] << 8) | bytes[offset + 1];
        if ((checksum ^ complement) === 0xFFFF) {
          return 'snes';
        }
      }
    }
  }

  return null;
}

/**
 * Detect system from both extension and content
 */
export function detectSystem(fileName: string, buffer: ArrayBuffer): System | null {
  // Try extension first (faster)
  const fromExt = detectSystemFromExtension(fileName);
  if (fromExt) {
    return fromExt;
  }

  // Fall back to content analysis
  return detectSystemFromContent(buffer);
}

/**
 * Detect disc-based system from CUE file content
 * Looks at the BIN file content to differentiate PSX vs Saturn
 */
export function detectDiscSystemFromCue(_cueContent: string, binBuffer?: ArrayBuffer): System {
  // Default to PSX as it's more common
  let system: System = 'psx';

  // If we have the BIN content, check for system signatures
  if (binBuffer && binBuffer.byteLength > 0x20) {
    const bytes = new Uint8Array(binBuffer);

    // PlayStation has "PlayStation" string or specific license strings
    // Check first ~2KB for "PLAYSTATION" or "Sony Computer Entertainment"
    const headerStr = new TextDecoder('ascii', { fatal: false })
      .decode(bytes.subarray(0, Math.min(2048, bytes.length)));

    if (headerStr.includes('PLAYSTATION') ||
        headerStr.includes('Sony Computer Entertainment') ||
        headerStr.includes('SLUS') || headerStr.includes('SCUS') ||
        headerStr.includes('SLES') || headerStr.includes('SCES') ||
        headerStr.includes('SLPS') || headerStr.includes('SCPS')) {
      system = 'psx';
    }
    // Saturn has "SEGA SATURN" or "SEGASATURN" in the header
    else if (headerStr.includes('SEGA SATURN') ||
             headerStr.includes('SEGASATURN') ||
             headerStr.includes('SEGA ENTERPRISES')) {
      system = 'saturn';
    }
    // Sega CD has specific markers
    else if (headerStr.includes('SEGADISCSYSTEM') ||
             headerStr.includes('SEGA MEGA CD') ||
             headerStr.includes('SEGA CD')) {
      system = 'segaCD';
    }
  }

  return system;
}

/**
 * Check if a file is a disc image file type
 */
export function isDiscFile(fileName: string): boolean {
  const ext = fileName.toLowerCase().slice(fileName.lastIndexOf('.'));
  return ['.cue', '.chd', '.iso', '.pbp', '.mdf', '.img', '.ecm'].includes(ext);
}

/**
 * Check if a file is a companion file that shouldn't be imported standalone
 * (e.g., .bin files that belong to a .cue)
 */
export function isLikelyCompanionFile(fileName: string, allFiles: string[]): boolean {
  const lowerName = fileName.toLowerCase();

  // .bin files are companions if there's a matching .cue
  if (lowerName.endsWith('.bin')) {
    const baseName = fileName.slice(0, -4);
    // Check if any .cue file references this .bin (by similar name)
    const hasCue = allFiles.some(f => {
      const fl = f.toLowerCase();
      if (!fl.endsWith('.cue')) return false;
      // Check if CUE has similar base name
      const cueBase = f.slice(0, -4).toLowerCase();
      return lowerName.includes(cueBase) || cueBase.includes(baseName.toLowerCase());
    });
    return hasCue;
  }

  return false;
}

/**
 * Generate a unique ID for a ROM
 */
function generateRomId(): string {
  return `rom_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Simple MD5-like hash for file identification (not cryptographic)
 */
async function computeFileHash(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

export interface RomImportResult {
  success: boolean;
  rom?: StoredRom;
  error?: string;
  /** Files that were imported as companions (for multi-file games) */
  importedCompanions?: string[];
}

/**
 * Import a multi-file game (CUE + BIN files)
 */
export async function importMultiFileGame(
  cueFile: File,
  companionFiles: File[],
  systemOverride?: System
): Promise<RomImportResult> {
  try {
    const cueBuffer = await cueFile.arrayBuffer();
    const cueContent = new TextDecoder().decode(cueBuffer);

    // Parse CUE to find referenced files
    const referencedFiles = parseCueFile(cueContent);

    // Check if main file already exists
    if (await hasRom(cueFile.name)) {
      return {
        success: false,
        error: `ROM "${cueFile.name}" already exists.`,
      };
    }

    // Map companion files by name (case-insensitive)
    const companionMap = new Map<string, File>();
    for (const f of companionFiles) {
      companionMap.set(f.name.toLowerCase(), f);
    }

    // Store all companion files first
    const storedCompanions: string[] = [];
    let totalSize = cueBuffer.byteLength;
    let firstBinBuffer: ArrayBuffer | undefined;

    for (const refFileName of referencedFiles) {
      // Extract just filename (CUE may have paths)
      const baseName = refFileName.split(/[/\\]/).pop() || refFileName;
      const companion = companionMap.get(baseName.toLowerCase());

      if (companion) {
        const companionBuffer = await companion.arrayBuffer();
        await storeRom(companion.name, companionBuffer);
        storedCompanions.push(companion.name);
        totalSize += companionBuffer.byteLength;

        // Save first BIN for system detection
        if (!firstBinBuffer) {
          firstBinBuffer = companionBuffer;
        }
      } else {
        console.warn(`CUE references "${baseName}" but it wasn't provided`);
      }
    }

    // Detect system from content (can differentiate PSX vs Saturn)
    let detectedSystem = systemOverride;
    if (!detectedSystem) {
      detectedSystem = detectDiscSystemFromCue(cueContent, firstBinBuffer);
    }

    // Compute hash for identification (use CUE file)
    const hash = await computeFileHash(cueBuffer);

    // Store the CUE file
    await storeRom(cueFile.name, cueBuffer);

    // Create and save metadata
    const rom: StoredRom = {
      id: generateRomId(),
      fileName: cueFile.name,
      system: detectedSystem,
      sizeBytes: totalSize,
      entryFileSize: cueBuffer.byteLength,
      addedAt: new Date().toISOString(),
      md5Hash: hash,
      isMultiFile: true,
      companionFiles: storedCompanions,
    };

    await saveRomMetadata(rom);

    return {
      success: true,
      rom,
      importedCompanions: storedCompanions,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}

/**
 * Import a ROM file with auto-detection
 */
export async function importRom(
  file: File,
  systemOverride?: System,
  /** Additional files for multi-file games */
  companionFiles?: File[]
): Promise<RomImportResult> {
  try {
    const buffer = await file.arrayBuffer();

    // Check for CUE file (multi-file game)
    if (isCueFile(file.name)) {
      // If companion files provided, use multi-file import
      if (companionFiles && companionFiles.length > 0) {
        return importMultiFileGame(file, companionFiles, systemOverride);
      }

      // Parse CUE to find required companion files
      const cueContent = new TextDecoder().decode(buffer);
      const referencedFiles = parseCueFile(cueContent);

      if (referencedFiles.length > 0) {
        return {
          success: false,
          error: `CUE file references ${referencedFiles.length} file(s): ${referencedFiles.join(', ')}. Please import the folder containing all files.`,
        };
      }
    }

    // Detect system
    let detectedSystem = systemOverride ?? detectSystem(file.name, buffer);

    // For ambiguous disc formats, try deeper detection
    if (!detectedSystem && isDiscFile(file.name)) {
      detectedSystem = detectDiscSystemFromCue('', buffer);
    }

    if (!detectedSystem) {
      return {
        success: false,
        error: `Could not detect system for "${file.name}". Please specify manually.`,
      };
    }

    // Check if ROM already exists
    if (await hasRom(file.name)) {
      return {
        success: false,
        error: `ROM "${file.name}" already exists.`,
      };
    }

    // Compute hash for identification
    const hash = await computeFileHash(buffer);

    // Store the ROM file in OPFS
    await storeRom(file.name, buffer);

    // Create and save metadata
    const rom: StoredRom = {
      id: generateRomId(),
      fileName: file.name,
      system: detectedSystem,
      sizeBytes: buffer.byteLength,
      addedAt: new Date().toISOString(),
      md5Hash: hash,
    };

    await saveRomMetadata(rom);

    return { success: true, rom };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}

/**
 * Import multiple ROM files (handles folder uploads with multi-file games)
 */
export async function importRoms(
  files: FileList | File[]
): Promise<{
  successful: StoredRom[];
  failed: Array<{ fileName: string; error: string }>;
  /** Companion files that were imported along with their CUE files */
  companionFilesImported: string[];
}> {
  const successful: StoredRom[] = [];
  const failed: Array<{ fileName: string; error: string }> = [];
  const companionFilesImported: string[] = [];

  const fileArray = Array.from(files);
  const allFileNames = fileArray.map(f => f.name);

  // First pass: identify CUE files and their companions
  const cueFiles: File[] = [];
  const companionFileMap = new Map<string, File[]>(); // CUE name -> companion files
  const processedFiles = new Set<string>(); // Files already handled as companions

  for (const file of fileArray) {
    if (isCueFile(file.name)) {
      cueFiles.push(file);
    }
  }

  // For each CUE file, find its companion BIN files
  for (const cueFile of cueFiles) {
    try {
      const buffer = await cueFile.arrayBuffer();
      const cueContent = new TextDecoder().decode(buffer);
      const referencedFiles = parseCueFile(cueContent);

      const companions: File[] = [];
      for (const refFileName of referencedFiles) {
        const baseName = refFileName.split(/[/\\]/).pop() || refFileName;
        // Find matching file in the provided files (case-insensitive)
        const companion = fileArray.find(
          f => f.name.toLowerCase() === baseName.toLowerCase()
        );
        if (companion) {
          companions.push(companion);
          processedFiles.add(companion.name);
        }
      }

      companionFileMap.set(cueFile.name, companions);
    } catch {
      // If we can't read CUE, it will fail during import
    }
  }

  // Import CUE files with their companions
  for (const cueFile of cueFiles) {
    const companions = companionFileMap.get(cueFile.name) || [];
    const result = await importMultiFileGame(cueFile, companions);

    if (result.success && result.rom) {
      successful.push(result.rom);
      processedFiles.add(cueFile.name);
      if (result.importedCompanions) {
        companionFilesImported.push(...result.importedCompanions);
      }
    } else {
      failed.push({ fileName: cueFile.name, error: result.error ?? 'Unknown error' });
    }
  }

  // Import remaining files (non-CUE, non-companion)
  for (const file of fileArray) {
    // Skip if already processed as CUE or companion
    if (processedFiles.has(file.name)) {
      continue;
    }

    // Skip .bin files that appear to be companions (have matching CUE)
    if (isLikelyCompanionFile(file.name, allFileNames)) {
      // Don't add to failed - it's expected to be skipped
      continue;
    }

    const result = await importRom(file);
    if (result.success && result.rom) {
      successful.push(result.rom);
    } else {
      failed.push({ fileName: file.name, error: result.error ?? 'Unknown error' });
    }
  }

  return { successful, failed, companionFilesImported };
}

/**
 * Get all imported ROMs
 */
export async function getImportedRoms(): Promise<StoredRom[]> {
  return getAllRoms();
}

/**
 * Get ROMs by system
 */
export async function getRomsBySystem(system: System): Promise<StoredRom[]> {
  const allRoms = await getAllRoms();
  return allRoms.filter(r => r.system === system);
}

/**
 * Delete a ROM and its metadata
 */
export async function removeRom(romId: string, fileName: string): Promise<void> {
  await deleteRom(fileName);
  await deleteRomMetadata(romId);
}

/**
 * Get a ROM file as a Blob URL for EmulatorJS
 */
export { getRomAsUrl };

/**
 * Check if a ROM file exists
 */
export { hasRom };

/**
 * List all ROM files in storage
 */
export { listRoms };

/**
 * Supported file extensions for file picker
 */
export const SUPPORTED_EXTENSIONS = Object.keys(EXTENSION_TO_SYSTEM).join(',');

/**
 * Get accepted MIME types for file input
 */
export const ACCEPTED_ROM_TYPES = [
  // Nintendo
  '.nes', '.sfc', '.smc', '.gb', '.gbc', '.gba',
  '.n64', '.z64', '.v64', '.nds',
  // Sega
  '.md', '.gen', '.smd', '.bin', '.sms', '.gg', '.32x',
  '.cue', '.chd', '.iso',
  // PlayStation
  '.pbp', '.ecm', '.mdf', '.img',
  // TurboGrafx / PC Engine
  '.pce', '.sgx',
  // Atari
  '.a26', '.a78', '.lnx',
].join(',');

/**
 * Update a ROM's display name
 */
export async function updateRomDisplayName(romId: string, displayName: string): Promise<StoredRom | undefined> {
  return updateRomMetadata(romId, { displayName });
}

/**
 * Update a ROM's system (if auto-detection was wrong)
 */
export async function updateRomSystem(romId: string, system: System): Promise<StoredRom | undefined> {
  return updateRomMetadata(romId, { system });
}

/**
 * Get a ROM by ID
 */
export async function getRomById(romId: string): Promise<StoredRom | undefined> {
  return getRom(romId);
}

/**
 * Export a ROM to the user's downloads
 */
export async function downloadRom(rom: StoredRom): Promise<boolean> {
  const downloadName = rom.displayName
    ? `${rom.displayName}${rom.fileName.substring(rom.fileName.lastIndexOf('.'))}`
    : rom.fileName;
  return exportRom(rom.fileName, downloadName);
}

/**
 * Rename a ROM file (both OPFS and metadata)
 */
export async function renameRom(romId: string, newFileName: string): Promise<StoredRom | undefined> {
  const rom = await getRom(romId);
  if (!rom) return undefined;

  // Check if new filename already exists
  if (await hasRom(newFileName)) {
    throw new Error(`A ROM with filename "${newFileName}" already exists`);
  }

  // Rename in OPFS
  const success = await renameRomFile(rom.fileName, newFileName);
  if (!success) {
    throw new Error('Failed to rename ROM file in storage');
  }

  // Update metadata
  return updateRomMetadata(romId, { fileName: newFileName });
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/**
 * Sync ROM metadata with OPFS files.
 * Re-creates metadata for any OPFS ROM files that don't have corresponding IndexedDB entries.
 */
export async function syncRomsFromOPFS(): Promise<number> {
  const opfsFiles = await listRoms();
  const dbRoms = await getAllRoms();
  const dbFileNames = new Set(dbRoms.map(r => r.fileName));

  let syncedCount = 0;

  for (const fileName of opfsFiles) {
    if (!dbFileNames.has(fileName)) {
      // This file exists in OPFS but has no metadata - recreate it
      try {
        // Get file size
        const sizeBytes = await getRomSize(fileName) ?? 0;

        // Detect system from extension
        const detectedSystem = detectSystemFromExtension(fileName);

        const rom: StoredRom = {
          id: `rom_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          fileName,
          system: detectedSystem || 'nes', // Default to NES if unknown
          sizeBytes,
          addedAt: new Date().toISOString(),
        };

        await saveRomMetadata(rom);
        syncedCount++;
      } catch (err) {
        console.warn(`Failed to sync ROM ${fileName}:`, err);
      }
    }
  }

  return syncedCount;
}
