// Re-export storage functions
export {
  getDB,
  getAllClips,
  getClip,
  getClipsBySystem,
  getClipsByGameId,
  saveClip,
  saveClips,
  deleteClip,
  updateClip,
  getAllPlaylists,
  getPlaylist,
  savePlaylist,
  savePlaylists,
  deletePlaylist,
  updatePlaylist,
  getAllRoms,
  getRom as getDbRom,
  saveRomMetadata,
  deleteRomMetadata,
  updateRomMetadata,
  getRomByFileName,
  getRomsBySystem,
  getAllSaveStates,
  getSaveState as getDbSaveState,
  getSaveStateByClip,
  saveSaveStateMetadata,
  deleteSaveStateMetadata,
  updateSaveStateMetadata,
  getPreferences,
  savePreferences,
  clearAllData,
  clearClipsAndPlaylists,
  getStorageStats,
  // Memory profiles
  getAllMemoryProfiles,
  getMemoryProfile,
  saveMemoryProfile,
  saveMemoryProfiles,
  deleteMemoryProfile,
  getMemoryProfilesBySystem,
  getMemoryProfileByRomHash,
  // Key bindings
  getSystemBindings,
  saveSystemBindings,
  resetSystemBindings,
} from './db';

// Re-export StoredMemoryProfile type
export type { StoredMemoryProfile } from './db';

export {
  isOPFSAvailable,
  storeRom,
  getRom,
  getRomAsUrl,
  hasRom,
  deleteRom,
  listRoms,
  exportRom,
  getRomSize,
  renameRom,
  storeSaveState,
  getSaveState,
  getSaveStateAsUrl,
  hasSaveState,
  deleteSaveState,
  listSaveStates,
  getStorageEstimate,
  requestPersistentStorage,
  checkStoragePersistence,
  clearAllOPFS,
  revokeUrl,
} from './opfs';

import { isOPFSAvailable, requestPersistentStorage, getStorageEstimate } from './opfs';
import { getDB, getStorageStats } from './db';

/**
 * Initialize storage systems
 * Call this at app startup
 */
export async function initializeStorage(): Promise<{
  success: boolean;
  opfsAvailable: boolean;
  persistent: boolean;
  error?: string;
  isSecureContext: boolean;
}> {
  const isSecureContext = typeof window !== 'undefined' && window.isSecureContext;

  try {
    // Initialize IndexedDB
    await getDB();

    // Check OPFS availability
    const opfsAvailable = isOPFSAvailable();

    // If OPFS isn't available and we're not in a secure context, provide helpful error
    if (!opfsAvailable && !isSecureContext) {
      return {
        success: false,
        opfsAvailable: false,
        persistent: false,
        isSecureContext: false,
        error: 'HTTPS_REQUIRED',
      };
    }

    // Request persistent storage
    let persistent = false;
    if (opfsAvailable) {
      persistent = await requestPersistentStorage();
    }

    return {
      success: true,
      opfsAvailable,
      persistent,
      isSecureContext,
    };
  } catch (error) {
    console.error('Failed to initialize storage:', error);
    return {
      success: false,
      opfsAvailable: false,
      persistent: false,
      isSecureContext,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Get comprehensive storage info
 */
export async function getStorageInfo(): Promise<{
  dbStats: Awaited<ReturnType<typeof getStorageStats>>;
  storageEstimate: Awaited<ReturnType<typeof getStorageEstimate>>;
  opfsAvailable: boolean;
}> {
  const [dbStats, storageEstimate] = await Promise.all([
    getStorageStats(),
    getStorageEstimate(),
  ]);

  return {
    dbStats,
    storageEstimate,
    opfsAvailable: isOPFSAvailable(),
  };
}
