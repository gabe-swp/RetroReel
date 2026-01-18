import { OPFS_PATHS } from '@/utils/constants';

/**
 * Origin Private File System (OPFS) helpers for binary file storage.
 * OPFS is 2-4x faster than IndexedDB for large binary files like ROMs and save states.
 *
 * NOTE: OPFS requires a "secure context" which means:
 * - HTTPS, or
 * - localhost/127.0.0.1
 *
 * Accessing over HTTP from a LAN IP (e.g., 192.168.1.100) will NOT have OPFS available.
 */

let rootHandle: FileSystemDirectoryHandle | null = null;
let opfsAvailabilityChecked = false;
let opfsIsAvailable = false;

/**
 * Check if OPFS is available in this browser/context
 * OPFS requires a secure context (HTTPS or localhost)
 */
export function isOPFSAvailable(): boolean {
  if (opfsAvailabilityChecked) {
    return opfsIsAvailable;
  }

  opfsAvailabilityChecked = true;

  // Check if we're in a secure context
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    console.warn('OPFS not available: not a secure context (requires HTTPS or localhost)');
    opfsIsAvailable = false;
    return false;
  }

  // Check if navigator.storage exists and has getDirectory
  if (typeof navigator === 'undefined' || !navigator.storage) {
    console.warn('OPFS not available: navigator.storage is undefined');
    opfsIsAvailable = false;
    return false;
  }

  if (!('getDirectory' in navigator.storage)) {
    console.warn('OPFS not available: getDirectory not supported');
    opfsIsAvailable = false;
    return false;
  }

  opfsIsAvailable = true;
  return true;
}

/**
 * Get the OPFS root directory handle
 * Throws a descriptive error if OPFS is not available
 */
async function getRoot(): Promise<FileSystemDirectoryHandle> {
  if (!isOPFSAvailable()) {
    const isSecure = typeof window !== 'undefined' && window.isSecureContext;
    if (!isSecure) {
      throw new Error(
        'OPFS requires a secure context (HTTPS or localhost). ' +
        'You are accessing this page over HTTP from a non-localhost address. ' +
        'To use GameTok from another device, either:\n' +
        '1. Access via HTTPS (deploy with Caddy/SSL), or\n' +
        '2. Access from localhost on the host machine'
      );
    }
    throw new Error('OPFS is not available in this browser');
  }

  if (rootHandle) {
    return rootHandle;
  }
  rootHandle = await navigator.storage.getDirectory();
  return rootHandle;
}

/**
 * Get or create a subdirectory in OPFS
 */
async function getDirectory(path: string): Promise<FileSystemDirectoryHandle> {
  const root = await getRoot();
  return root.getDirectoryHandle(path, { create: true });
}

// ============ ROM Storage ============

/**
 * Store a ROM file in OPFS
 */
export async function storeRom(fileName: string, data: ArrayBuffer): Promise<void> {
  const dir = await getDirectory(OPFS_PATHS.ROMS);
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

/**
 * Get a ROM file from OPFS
 */
export async function getRom(fileName: string): Promise<ArrayBuffer | null> {
  try {
    const dir = await getDirectory(OPFS_PATHS.ROMS);
    const fileHandle = await dir.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return file.arrayBuffer();
  } catch {
    return null;
  }
}

/**
 * Get a ROM as a Blob URL (for EmulatorJS)
 */
export async function getRomAsUrl(fileName: string): Promise<string | null> {
  const data = await getRom(fileName);
  if (!data) return null;
  const blob = new Blob([data]);
  return URL.createObjectURL(blob);
}

/**
 * Check if a ROM exists in OPFS
 */
export async function hasRom(fileName: string): Promise<boolean> {
  try {
    const dir = await getDirectory(OPFS_PATHS.ROMS);
    await dir.getFileHandle(fileName);
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete a ROM from OPFS
 */
export async function deleteRom(fileName: string): Promise<void> {
  try {
    const dir = await getDirectory(OPFS_PATHS.ROMS);
    await dir.removeEntry(fileName);
  } catch {
    // Ignore if file doesn't exist
  }
}

/**
 * List all ROMs in OPFS
 */
export async function listRoms(): Promise<string[]> {
  const dir = await getDirectory(OPFS_PATHS.ROMS);
  const files: string[] = [];
  // Type assertion for async iterator (supported in modern browsers)
  const entries = (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries();
  for await (const [name, handle] of entries) {
    if (handle.kind === 'file') {
      files.push(name);
    }
  }
  return files;
}

// ============ Save State Storage ============

/**
 * Store a save state file in OPFS
 */
export async function storeSaveState(fileName: string, data: ArrayBuffer): Promise<void> {
  const dir = await getDirectory(OPFS_PATHS.SAVE_STATES);
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

/**
 * Get a save state file from OPFS
 */
export async function getSaveState(fileName: string): Promise<ArrayBuffer | null> {
  try {
    const dir = await getDirectory(OPFS_PATHS.SAVE_STATES);
    const fileHandle = await dir.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return file.arrayBuffer();
  } catch {
    return null;
  }
}

/**
 * Get a save state as a Blob URL (for EmulatorJS)
 */
export async function getSaveStateAsUrl(fileName: string): Promise<string | null> {
  const data = await getSaveState(fileName);
  if (!data) return null;
  const blob = new Blob([data]);
  return URL.createObjectURL(blob);
}

/**
 * Check if a save state exists in OPFS
 */
export async function hasSaveState(fileName: string): Promise<boolean> {
  try {
    const dir = await getDirectory(OPFS_PATHS.SAVE_STATES);
    await dir.getFileHandle(fileName);
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete a save state from OPFS
 */
export async function deleteSaveState(fileName: string): Promise<void> {
  try {
    const dir = await getDirectory(OPFS_PATHS.SAVE_STATES);
    await dir.removeEntry(fileName);
  } catch {
    // Ignore if file doesn't exist
  }
}

/**
 * List all save states in OPFS
 */
export async function listSaveStates(): Promise<string[]> {
  const dir = await getDirectory(OPFS_PATHS.SAVE_STATES);
  const files: string[] = [];
  // Type assertion for async iterator (supported in modern browsers)
  const entries = (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries();
  for await (const [name, handle] of entries) {
    if (handle.kind === 'file') {
      files.push(name);
    }
  }
  return files;
}

// ============ Save Game Storage (SRAM/.sav files) ============

/**
 * Store a save game file (.sav) in OPFS
 */
export async function storeSaveGame(fileName: string, data: ArrayBuffer): Promise<void> {
  const dir = await getDirectory(OPFS_PATHS.SAVE_GAMES);
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

/**
 * Get a save game file from OPFS
 */
export async function getSaveGame(fileName: string): Promise<ArrayBuffer | null> {
  try {
    const dir = await getDirectory(OPFS_PATHS.SAVE_GAMES);
    const fileHandle = await dir.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return file.arrayBuffer();
  } catch {
    return null;
  }
}

/**
 * Check if a save game exists in OPFS
 */
export async function hasSaveGame(fileName: string): Promise<boolean> {
  try {
    const dir = await getDirectory(OPFS_PATHS.SAVE_GAMES);
    await dir.getFileHandle(fileName);
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete a save game from OPFS
 */
export async function deleteSaveGame(fileName: string): Promise<void> {
  try {
    const dir = await getDirectory(OPFS_PATHS.SAVE_GAMES);
    await dir.removeEntry(fileName);
  } catch {
    // Ignore if file doesn't exist
  }
}

/**
 * List all save games in OPFS
 */
export async function listSaveGames(): Promise<string[]> {
  try {
    const dir = await getDirectory(OPFS_PATHS.SAVE_GAMES);
    const files: string[] = [];
    const entries = (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries();
    for await (const [name, handle] of entries) {
      if (handle.kind === 'file') {
        files.push(name);
      }
    }
    return files;
  } catch {
    return [];
  }
}

/**
 * Export a save game file - triggers browser download
 */
export async function exportSaveGame(fileName: string, downloadName?: string): Promise<boolean> {
  const data = await getSaveGame(fileName);
  if (!data) return false;

  const blob = new Blob([data]);
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = downloadName || fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  URL.revokeObjectURL(url);
  return true;
}

// ============ Utilities ============

/**
 * Get storage usage estimate
 */
export async function getStorageEstimate(): Promise<{
  usage: number;
  quota: number;
  percentUsed: number;
}> {
  const estimate = await navigator.storage.estimate();
  const usage = estimate.usage || 0;
  const quota = estimate.quota || 0;
  return {
    usage,
    quota,
    percentUsed: quota > 0 ? (usage / quota) * 100 : 0,
  };
}

/**
 * Request persistent storage (won't be cleared by browser)
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (navigator.storage && navigator.storage.persist) {
    const granted = await navigator.storage.persist();
    if (granted) {
      console.log('✓ Persistent storage granted - data will not be evicted');
    } else {
      console.warn('⚠ Persistent storage NOT granted - browser may clear data under storage pressure');
    }
    return granted;
  }
  console.warn('⚠ Storage persistence API not available');
  return false;
}

/**
 * Check current storage persistence status
 */
export async function checkStoragePersistence(): Promise<{
  persisted: boolean;
  quota: number;
  usage: number;
  percentUsed: number;
}> {
  let persisted = false;
  let quota = 0;
  let usage = 0;

  if (navigator.storage) {
    if (navigator.storage.persisted) {
      persisted = await navigator.storage.persisted();
    }
    if (navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate();
      quota = estimate.quota || 0;
      usage = estimate.usage || 0;
    }
  }

  const percentUsed = quota > 0 ? Math.round((usage / quota) * 100) : 0;

  console.log(`Storage status: ${persisted ? 'PERSISTENT' : 'NOT PERSISTENT'}, ${percentUsed}% used (${formatStorageSize(usage)} / ${formatStorageSize(quota)})`);

  return { persisted, quota, usage, percentUsed };
}

function formatStorageSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Clear all OPFS data
 */
export async function clearAllOPFS(): Promise<void> {
  const root = await getRoot();

  // Delete ROMs directory
  try {
    await root.removeEntry(OPFS_PATHS.ROMS, { recursive: true });
  } catch {
    // Directory may not exist
  }

  // Delete save states directory
  try {
    await root.removeEntry(OPFS_PATHS.SAVE_STATES, { recursive: true });
  } catch {
    // Directory may not exist
  }

  // Delete save games directory
  try {
    await root.removeEntry(OPFS_PATHS.SAVE_GAMES, { recursive: true });
  } catch {
    // Directory may not exist
  }

  // Delete thumbnails directory
  try {
    await root.removeEntry(OPFS_PATHS.THUMBNAILS, { recursive: true });
  } catch {
    // Directory may not exist
  }
}

/**
 * Revoke a Blob URL to free memory
 */
export function revokeUrl(url: string): void {
  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

/**
 * Export a ROM file - triggers browser download
 */
export async function exportRom(fileName: string, downloadName?: string): Promise<boolean> {
  const data = await getRom(fileName);
  if (!data) return false;

  const blob = new Blob([data]);
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = downloadName || fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  URL.revokeObjectURL(url);
  return true;
}

/**
 * Get ROM file size in bytes
 */
export async function getRomSize(fileName: string): Promise<number | null> {
  try {
    const dir = await getDirectory(OPFS_PATHS.ROMS);
    const fileHandle = await dir.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return file.size;
  } catch {
    return null;
  }
}

/**
 * Rename a ROM file in OPFS (copy + delete)
 */
export async function renameRom(oldFileName: string, newFileName: string): Promise<boolean> {
  const data = await getRom(oldFileName);
  if (!data) return false;

  await storeRom(newFileName, data);
  await deleteRom(oldFileName);
  return true;
}

// ============ CUE/BIN Handling ============

/**
 * Parse a .cue file and extract referenced FILE names
 */
export function parseCueFile(cueContent: string): string[] {
  const files: string[] = [];
  // Match FILE "filename" or FILE filename patterns
  const fileRegex = /FILE\s+["']?([^"'\r\n]+)["']?\s+/gi;
  let match;
  while ((match = fileRegex.exec(cueContent)) !== null) {
    files.push(match[1].trim());
  }
  return files;
}

/**
 * Check if a ROM file is a .cue file
 */
export function isCueFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.cue');
}

/**
 * Get a .cue file as a Blob URL with rewritten FILE references
 * This allows .cue/.bin pairs to work in browser emulation
 */
export async function getCueAsUrlWithBinaries(cueFileName: string): Promise<{
  cueUrl: string;
  binUrls: string[];
} | null> {
  // Get the .cue file content
  const cueData = await getRom(cueFileName);
  if (!cueData) return null;

  const cueContent = new TextDecoder().decode(cueData);
  const referencedFiles = parseCueFile(cueContent);

  if (referencedFiles.length === 0) {
    // No FILE references found, just return the cue as-is
    const blob = new Blob([cueData]);
    return { cueUrl: URL.createObjectURL(blob), binUrls: [] };
  }

  // Get blob URLs for all referenced files
  const binUrls: string[] = [];
  let modifiedCue = cueContent;

  for (const refFile of referencedFiles) {
    // Try to find the referenced file in OPFS
    // It might be just the filename, or might include path
    const baseName = refFile.split(/[/\\]/).pop() || refFile;

    const binData = await getRom(baseName);
    if (binData) {
      const binBlob = new Blob([binData]);
      const binUrl = URL.createObjectURL(binBlob);
      binUrls.push(binUrl);

      // Replace the filename in the .cue with the blob URL
      // Handle both quoted and unquoted filenames
      modifiedCue = modifiedCue.replace(
        new RegExp(`FILE\\s+["']?${escapeRegExp(refFile)}["']?`, 'gi'),
        `FILE "${binUrl}"`
      );
    } else {
      console.warn(`CUE references file "${refFile}" but it wasn't found in storage`);
    }
  }

  // Create blob URL for the modified .cue
  const modifiedCueBlob = new Blob([modifiedCue], { type: 'text/plain' });
  const cueUrl = URL.createObjectURL(modifiedCueBlob);

  return { cueUrl, binUrls };
}

/**
 * Escape special regex characters in a string
 */
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Get a ROM as URL, with special handling for .cue files
 * Returns the URL and any additional URLs that need to be revoked later
 */
export async function getRomAsUrlSmart(fileName: string): Promise<{
  url: string;
  additionalUrls: string[];
} | null> {
  if (isCueFile(fileName)) {
    const result = await getCueAsUrlWithBinaries(fileName);
    if (!result) return null;
    return {
      url: result.cueUrl,
      additionalUrls: result.binUrls,
    };
  }

  // Regular ROM file
  const url = await getRomAsUrl(fileName);
  if (!url) return null;
  return { url, additionalUrls: [] };
}

/**
 * Represents a multi-file game (like .cue/.bin pairs)
 */
export interface MultiFileGame {
  mainFile: {
    name: string;
    data: ArrayBuffer;
  };
  companionFiles: Array<{
    name: string;
    data: ArrayBuffer;
  }>;
}

/**
 * Get all files needed for a .cue game (the .cue and all .bin files)
 * This is used to pre-load files into the emulator's virtual filesystem
 */
export async function getCueGameFiles(cueFileName: string): Promise<MultiFileGame | null> {
  // Get the .cue file
  const cueData = await getRom(cueFileName);
  if (!cueData) return null;

  const cueContent = new TextDecoder().decode(cueData);
  const referencedFiles = parseCueFile(cueContent);

  const companionFiles: Array<{ name: string; data: ArrayBuffer }> = [];

  for (const refFile of referencedFiles) {
    // Extract just the filename (remove any path)
    const baseName = refFile.split(/[/\\]/).pop() || refFile;

    const binData = await getRom(baseName);
    if (binData) {
      companionFiles.push({
        name: baseName,
        data: binData,
      });
    } else {
      console.warn(`CUE references file "${refFile}" (looking for "${baseName}") but it wasn't found in storage`);
    }
  }

  return {
    mainFile: {
      name: cueFileName,
      data: cueData,
    },
    companionFiles,
  };
}

/**
 * Check if a filename is a companion file (like .bin for .cue)
 * These shouldn't be imported as standalone ROMs
 */
export function isCompanionFile(fileName: string): boolean {
  const lowerName = fileName.toLowerCase();
  // .bin files are typically companion files for .cue
  // But they can also be standalone Genesis ROMs
  // We'll be conservative and only mark as companion if there's a matching .cue
  return lowerName.endsWith('.bin');
}
