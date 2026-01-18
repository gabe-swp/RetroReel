/**
 * Sync Service - Sync clips, save states, and playlists with server
 *
 * NOTE: ROMs are NOT synced. Users manage ROMs locally.
 */

import type { Clip, Playlist, ConditionalClip, ManifestClip } from '@/types';
import {
  isServerAvailable,
  getManifest,
  downloadSaveState,
  uploadSaveState,
  createClip,
  createPlaylist,
  checkExisting,
  formatBytes,
  updateClipConditions,
  type SyncManifest,
} from './apiClient';
import { getSaveState } from '@/storage/opfs';
import {
  storeSaveState,
  listSaveStates,
  clearAllOPFS,
} from '@/storage/opfs';
import {
  saveClips,
  savePlaylists,
  saveSaveStateMetadata,
  clearAllData,
  getAllSaveStates,
  getAllClips,
  getAllPlaylists,
  getPreferences,
  savePreferences,
  saveMemoryProfiles,
} from '@/storage/db';
import type { StoredMemoryProfile } from '@/storage/db';

export type SyncPhase =
  | 'idle'
  | 'checking'
  | 'downloading-states'
  | 'importing-metadata'
  | 'uploading-states'
  | 'uploading-clips'
  | 'complete'
  | 'error';

export interface SyncProgress {
  phase: SyncPhase;
  currentFile?: string;
  filesCompleted: number;
  filesTotal: number;
  bytesCompleted: number;
  bytesTotal: number;
  errors: Array<{ fileName: string; error: string }>;
}

export interface SyncStatus {
  serverAvailable: boolean;
  needsSync: boolean;
  missingSaveStates: string[];
  serverClipCount: number;
  serverPlaylistCount: number;
  serverSaveStateCount: number;
  localClipCount: number;
  localSaveStateCount: number;
  // New fields for detecting server content not on local device
  newServerClips: number;       // Clips on server not in local DB
  newServerPlaylists: number;   // Playlists on server not in local DB
  missingClipIds: string[];     // IDs of clips on server not locally
  missingPlaylistIds: string[]; // IDs of playlists on server not locally
}

export interface SyncResult {
  success: boolean;
  statesDownloaded: number;
  clipsImported: number;
  playlistsImported: number;
  errors: Array<{ fileName: string; error: string }>;
  totalBytesDownloaded: number;
}

export interface UploadResult {
  success: boolean;
  clipsUploaded: number;
  statesUploaded: number;
  clipsSkipped: number;       // Already existed on server
  statesSkipped: number;      // Already existed on server
  playlistsUploaded: number;
  playlistsSkipped: number;
  errors: Array<{ clipId: string; error: string }>;
  totalBytesUploaded: number;
}

export type ProgressCallback = (progress: SyncProgress) => void;

let abortController: AbortController | null = null;

/**
 * Check the current sync status
 */
export async function checkSyncStatus(): Promise<SyncStatus> {
  const serverAvailable = await isServerAvailable();

  if (!serverAvailable) {
    return {
      serverAvailable: false,
      needsSync: false,
      missingSaveStates: [],
      serverClipCount: 0,
      serverPlaylistCount: 0,
      serverSaveStateCount: 0,
      localClipCount: 0,
      localSaveStateCount: 0,
      newServerClips: 0,
      newServerPlaylists: 0,
      missingClipIds: [],
      missingPlaylistIds: [],
    };
  }

  try {
    const manifest = await getManifest();
    const localStates = await listSaveStates();
    const localClips = await getAllClips();
    const localSaveStates = await getAllSaveStates();
    const localPlaylists = await getAllPlaylists();

    // Find missing save states (by filename)
    const missingSaveStates = manifest.saveStates
      .filter(state => !localStates.includes(state.fileName))
      .map(state => state.fileName);

    // Find clips on server that aren't in local DB (by ID)
    const localClipIds = new Set(localClips.map(c => c.id));
    const missingClipIds = manifest.clips
      .filter(clip => !localClipIds.has(clip.id))
      .map(clip => clip.id);

    // Find playlists on server that aren't in local DB (by ID)
    const localPlaylistIds = new Set(localPlaylists.map(p => p.id));
    const missingPlaylistIds = manifest.playlists
      .filter(playlist => !localPlaylistIds.has(playlist.id))
      .map(playlist => playlist.id);

    const needsSync = missingSaveStates.length > 0 ||
                      missingClipIds.length > 0 ||
                      missingPlaylistIds.length > 0;

    return {
      serverAvailable: true,
      needsSync,
      missingSaveStates,
      serverClipCount: manifest.clips.length,
      serverPlaylistCount: manifest.playlists.length,
      serverSaveStateCount: manifest.saveStates.length,
      localClipCount: localClips.length,
      localSaveStateCount: localSaveStates.length,
      newServerClips: missingClipIds.length,
      newServerPlaylists: missingPlaylistIds.length,
      missingClipIds,
      missingPlaylistIds,
    };
  } catch (error) {
    console.error('Error checking sync status:', error);
    if (error instanceof Error && error.message === 'AUTH_REQUIRED') {
      throw error;
    }
    return {
      serverAvailable: true,
      needsSync: false,
      missingSaveStates: [],
      serverClipCount: 0,
      serverPlaylistCount: 0,
      serverSaveStateCount: 0,
      localClipCount: 0,
      localSaveStateCount: 0,
      newServerClips: 0,
      newServerPlaylists: 0,
      missingClipIds: [],
      missingPlaylistIds: [],
    };
  }
}

/**
 * Sync from server - downloads missing save states and imports metadata
 */
export async function syncFromServer(
  onProgress?: ProgressCallback
): Promise<SyncResult> {
  abortController = new AbortController();
  const { signal } = abortController;

  const result: SyncResult = {
    success: false,
    statesDownloaded: 0,
    clipsImported: 0,
    playlistsImported: 0,
    errors: [],
    totalBytesDownloaded: 0,
  };

  const progress: SyncProgress = {
    phase: 'checking',
    filesCompleted: 0,
    filesTotal: 0,
    bytesCompleted: 0,
    bytesTotal: 0,
    errors: [],
  };

  try {
    onProgress?.(progress);

    // Fetch manifest
    const manifest = await getManifest();

    // Check what's missing locally
    const localStates = await listSaveStates();

    const missingSaveStates = manifest.saveStates.filter(
      state => !localStates.includes(state.fileName)
    );

    // Calculate totals
    const totalStateBytes = missingSaveStates.reduce((sum, s) => sum + s.sizeBytes, 0);
    progress.bytesTotal = totalStateBytes;
    progress.filesTotal = missingSaveStates.length;

    // Download missing save states
    if (missingSaveStates.length > 0) {
      progress.phase = 'downloading-states';
      onProgress?.(progress);

      for (const state of missingSaveStates) {
        if (signal.aborted) throw new Error('Sync cancelled');

        progress.currentFile = state.fileName;
        onProgress?.(progress);

        try {
          const data = await downloadSaveState(
            state.fileName,
            (loaded, total) => {
              onProgress?.({
                ...progress,
                currentFile: `${state.fileName} (${formatBytes(loaded)}/${formatBytes(total)})`,
              });
            },
            signal
          );

          await storeSaveState(state.fileName, data);
          result.statesDownloaded++;
          result.totalBytesDownloaded += data.byteLength;
          progress.bytesCompleted += data.byteLength;
          progress.filesCompleted++;
          onProgress?.(progress);
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : 'Unknown error';
          progress.errors.push({ fileName: state.fileName, error: errorMsg });
          result.errors.push({ fileName: state.fileName, error: errorMsg });
        }
      }
    }

    // Import metadata
    progress.phase = 'importing-metadata';
    progress.currentFile = undefined;
    onProgress?.(progress);

    await importMetadata(manifest);
    result.clipsImported = manifest.clips.length;
    result.playlistsImported = manifest.playlists.length;

    // Complete
    progress.phase = 'complete';
    onProgress?.(progress);
    result.success = true;
  } catch (error) {
    if (error instanceof Error && error.message === 'Sync cancelled') {
      progress.phase = 'idle';
    } else {
      progress.phase = 'error';
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      progress.errors.push({ fileName: 'sync', error: errorMsg });
      result.errors.push({ fileName: 'sync', error: errorMsg });
    }
    onProgress?.(progress);
  } finally {
    abortController = null;
  }

  return result;
}

/**
 * Reset local synced data and sync everything fresh from server
 * NOTE: This does NOT clear locally imported ROMs
 */
export async function resetAndSync(
  onProgress?: ProgressCallback
): Promise<SyncResult> {
  const progress: SyncProgress = {
    phase: 'checking',
    filesCompleted: 0,
    filesTotal: 0,
    bytesCompleted: 0,
    bytesTotal: 0,
    errors: [],
  };

  try {
    onProgress?.(progress);

    // Clear synced data (save states, clips, playlists)
    // NOTE: We keep ROMs since they're user-managed
    console.log('Clearing save states from OPFS...');
    await clearAllOPFS();

    console.log('Clearing metadata from IndexedDB...');
    await clearAllData();

    // Now sync everything
    return await syncFromServer(onProgress);
  } catch (error) {
    progress.phase = 'error';
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    progress.errors.push({ fileName: 'reset', error: errorMsg });
    onProgress?.(progress);

    return {
      success: false,
      statesDownloaded: 0,
      clipsImported: 0,
      playlistsImported: 0,
      errors: [{ fileName: 'reset', error: errorMsg }],
      totalBytesDownloaded: 0,
    };
  }
}

/**
 * Cancel an ongoing sync operation
 */
export function cancelSync(): void {
  if (abortController) {
    abortController.abort();
    abortController = null;
  }
}

/**
 * Convert ManifestClip (server format) to ConditionalClip (client format)
 * Server sends exitConditions at top level; client stores them inside conditionalSettings
 */
function manifestClipToConditionalClip(manifestClip: ManifestClip): ConditionalClip {
  const { conditionalSettings, exitConditions, ...baseClip } = manifestClip;

  // If no conditions, return base clip
  if (!conditionalSettings && (!exitConditions || exitConditions.length === 0)) {
    return baseClip as ConditionalClip;
  }

  // Merge exitConditions into conditionalSettings
  return {
    ...baseClip,
    conditionalSettings: {
      ...conditionalSettings,
      exitConditions: exitConditions || [],
    },
  };
}

/**
 * Import metadata from manifest into IndexedDB
 */
async function importMetadata(manifest: SyncManifest): Promise<void> {
  // Import save states metadata
  for (const state of manifest.saveStates) {
    await saveSaveStateMetadata(state);
  }

  // Import clips (convert ManifestClip to ConditionalClip format)
  if (manifest.clips.length > 0) {
    const clipsWithConditions = manifest.clips.map(manifestClipToConditionalClip);
    await saveClips(clipsWithConditions as Clip[]);
    console.log(`Imported ${manifest.clips.length} clips (${manifest.clips.filter(c => c.conditionalSettings || c.exitConditions?.length).length} with conditions)`);
  }

  // Import playlists
  if (manifest.playlists.length > 0) {
    await savePlaylists(manifest.playlists);
  }

  // Import memory profiles (v4+ manifest)
  // These are needed for offline conditional clip support
  if (manifest.memoryProfiles && manifest.memoryProfiles.length > 0) {
    const storedProfiles: StoredMemoryProfile[] = manifest.memoryProfiles.map(fullProfile => ({
      profile: fullProfile.profile,
      addresses: fullProfile.addresses,
      events: fullProfile.events,
    }));
    await saveMemoryProfiles(storedProfiles);
    console.log(`Imported ${manifest.memoryProfiles.length} memory profiles for offline conditional clips`);
  }

  // Mark that we have synced real data to prevent first-run cleanup
  const existingPrefs = await getPreferences();
  await savePreferences({
    volume: 1,
    autoAdvance: true,
    showTimer: true,
    showClipInfo: true,
    preferredSystems: [],
    ...existingPrefs,
    sampleDataCleared: true,
  });
  console.log('Sync complete - sampleDataCleared flag set');
}

/**
 * Get a human-readable sync status message
 */
export function getSyncStatusMessage(status: SyncStatus): string {
  if (!status.serverAvailable) {
    return 'Server unavailable';
  }

  if (!status.needsSync) {
    return 'Up to date';
  }

  const parts: string[] = [];

  // Prioritize showing new content from other users
  if (status.newServerClips > 0) {
    parts.push(`${status.newServerClips} new clip${status.newServerClips > 1 ? 's' : ''}`);
  }

  if (status.newServerPlaylists > 0) {
    parts.push(`${status.newServerPlaylists} new playlist${status.newServerPlaylists > 1 ? 's' : ''}`);
  }

  if (status.missingSaveStates.length > 0 && parts.length === 0) {
    parts.push(`${status.missingSaveStates.length} save state${status.missingSaveStates.length > 1 ? 's' : ''}`);
  }

  if (parts.length > 0) {
    return `${parts.join(', ')} to download`;
  }

  return 'Up to date';
}

/**
 * Get local clips that can be uploaded to the server
 * All clips can be uploaded; those without romHash will use filename fallback for matching
 */
export async function getUploadableClips(): Promise<{
  clips: Clip[];
  count: number;
  withHash: number;
  withoutHash: number;
}> {
  const localClips = await getAllClips();

  // All clips can be uploaded
  const withHash = localClips.filter(clip => clip.romHash).length;
  const withoutHash = localClips.filter(clip => !clip.romHash).length;

  return {
    clips: localClips,
    count: localClips.length,
    withHash,
    withoutHash,
  };
}

/**
 * Upload local clips to the server (with deduplication)
 */
export async function uploadLocalClips(
  clipIds: string[],
  onProgress?: ProgressCallback
): Promise<UploadResult> {
  abortController = new AbortController();
  const { signal } = abortController;

  const result: UploadResult = {
    success: false,
    clipsUploaded: 0,
    statesUploaded: 0,
    clipsSkipped: 0,
    statesSkipped: 0,
    playlistsUploaded: 0,
    playlistsSkipped: 0,
    errors: [],
    totalBytesUploaded: 0,
  };

  const progress: SyncProgress = {
    phase: 'checking',
    filesCompleted: 0,
    filesTotal: clipIds.length,
    bytesCompleted: 0,
    bytesTotal: 0,
    errors: [],
  };

  try {
    onProgress?.(progress);

    const localClips = await getAllClips();
    const localStates = await getAllSaveStates();
    const clipsToUpload = localClips.filter(c => clipIds.includes(c.id));

    if (clipsToUpload.length === 0) {
      progress.phase = 'complete';
      result.success = true;
      onProgress?.(progress);
      return result;
    }

    // Check which clips and save states already exist on server
    const saveStateFileNames = clipsToUpload
      .map(c => c.saveStateFileName)
      .filter(Boolean);

    const existingCheck = await checkExisting({
      clipIds: clipsToUpload.map(c => c.id),
      saveStateFileNames,
    });

    const existingClipIds = new Set(existingCheck.existingClipIds);
    const existingSaveStateFileNames = new Set(existingCheck.existingSaveStateFileNames);

    // Filter to only clips that need uploading
    const clipsNeedingUpload = clipsToUpload.filter(c => !existingClipIds.has(c.id));
    result.clipsSkipped = clipsToUpload.length - clipsNeedingUpload.length;

    if (clipsNeedingUpload.length === 0) {
      progress.phase = 'complete';
      result.success = true;
      console.log(`All ${result.clipsSkipped} clips already exist on server, nothing to upload`);
      onProgress?.(progress);
      return result;
    }

    progress.filesTotal = clipsNeedingUpload.length;

    // Upload save states first (skip existing)
    progress.phase = 'uploading-states';
    onProgress?.(progress);

    for (const clip of clipsNeedingUpload) {
      if (signal.aborted) throw new Error('Upload cancelled');

      // Find save state for this clip
      const stateFile = clip.saveStateFileName;
      const stateMeta = localStates.find(s => s.fileName === stateFile);

      if (!stateMeta) {
        result.errors.push({ clipId: clip.id, error: `Save state not found: ${stateFile}` });
        continue;
      }

      // Skip if save state already exists on server
      if (existingSaveStateFileNames.has(stateFile)) {
        result.statesSkipped++;
        console.log(`Skipping save state ${stateFile} - already on server`);
        continue;
      }

      progress.currentFile = stateFile;
      onProgress?.(progress);

      try {
        // Get save state data from OPFS
        const stateData = await getSaveState(stateFile);
        if (!stateData) {
          result.errors.push({ clipId: clip.id, error: `Could not read save state: ${stateFile}` });
          continue;
        }

        // Upload save state
        const uploadResult = await uploadSaveState(
          stateData,
          stateMeta,
          (loaded, total) => {
            onProgress?.({
              ...progress,
              currentFile: `${stateFile} (${formatBytes(loaded)}/${formatBytes(total)})`,
            });
          }
        );

        if (!uploadResult.success) {
          result.errors.push({ clipId: clip.id, error: uploadResult.error || 'Upload failed' });
          continue;
        }

        result.statesUploaded++;
        result.totalBytesUploaded += stateData.byteLength;
        progress.bytesCompleted += stateData.byteLength;
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        result.errors.push({ clipId: clip.id, error: `State upload failed: ${errorMsg}` });
      }
    }

    // Upload clips (only those that don't already exist)
    progress.phase = 'uploading-clips';
    onProgress?.(progress);

    for (const clip of clipsNeedingUpload) {
      if (signal.aborted) throw new Error('Upload cancelled');

      // Skip clips that had state upload errors
      const hasError = result.errors.some(e => e.clipId === clip.id);
      if (hasError) continue;

      progress.currentFile = clip.title;
      onProgress?.(progress);

      try {
        const createResult = await createClip(clip);

        if (!createResult.success) {
          result.errors.push({ clipId: clip.id, error: createResult.error || 'Create failed' });
          continue;
        }

        // Upload conditional settings if present
        const conditionalClip = clip as ConditionalClip;
        if (conditionalClip.conditionalSettings && conditionalClip.conditionalSettings.exitConditions?.length) {
          const { exitConditions, ...settings } = conditionalClip.conditionalSettings;
          const conditionsResult = await updateClipConditions(
            clip.id,
            settings,
            exitConditions.map(ec => ({
              eventId: ec.eventId,
              conditionType: ec.conditionType,
              customCondition: ec.customCondition as object | undefined,
            }))
          );

          if (!conditionsResult.success) {
            console.warn(`Clip created but conditions failed: ${conditionsResult.error}`);
            // Don't fail the whole upload, clip was still created
          } else {
            console.log(`Uploaded conditional settings for clip: ${clip.title}`);
          }
        }

        result.clipsUploaded++;
        progress.filesCompleted++;
        onProgress?.(progress);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        result.errors.push({ clipId: clip.id, error: `Clip creation failed: ${errorMsg}` });
      }
    }

    progress.phase = 'complete';
    result.success = result.errors.length === 0;
    onProgress?.(progress);
  } catch (error) {
    if (error instanceof Error && error.message === 'Upload cancelled') {
      progress.phase = 'idle';
    } else {
      progress.phase = 'error';
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      progress.errors.push({ fileName: 'upload', error: errorMsg });
    }
    onProgress?.(progress);
  } finally {
    abortController = null;
  }

  return result;
}

/**
 * Get local playlists that can be uploaded to the server
 */
export async function getUploadablePlaylists(): Promise<{
  playlists: Playlist[];
  count: number;
}> {
  const localPlaylists = await getAllPlaylists();
  return {
    playlists: localPlaylists,
    count: localPlaylists.length,
  };
}

/**
 * Upload local playlists to the server (with deduplication)
 */
export async function uploadLocalPlaylists(
  playlistIds: string[],
  onProgress?: ProgressCallback
): Promise<UploadResult> {
  const result: UploadResult = {
    success: false,
    clipsUploaded: 0,
    statesUploaded: 0,
    clipsSkipped: 0,
    statesSkipped: 0,
    playlistsUploaded: 0,
    playlistsSkipped: 0,
    errors: [],
    totalBytesUploaded: 0,
  };

  const progress: SyncProgress = {
    phase: 'checking',
    filesCompleted: 0,
    filesTotal: playlistIds.length,
    bytesCompleted: 0,
    bytesTotal: 0,
    errors: [],
  };

  try {
    onProgress?.(progress);

    const localPlaylists = await getAllPlaylists();
    const playlistsToUpload = localPlaylists.filter(p => playlistIds.includes(p.id));

    if (playlistsToUpload.length === 0) {
      progress.phase = 'complete';
      result.success = true;
      onProgress?.(progress);
      return result;
    }

    // Check which playlists already exist on server
    const existingCheck = await checkExisting({
      playlistIds: playlistsToUpload.map(p => p.id),
    });

    const existingPlaylistIds = new Set(existingCheck.existingPlaylistIds);

    // Filter to only playlists that need uploading
    const playlistsNeedingUpload = playlistsToUpload.filter(p => !existingPlaylistIds.has(p.id));
    result.playlistsSkipped = playlistsToUpload.length - playlistsNeedingUpload.length;

    if (playlistsNeedingUpload.length === 0) {
      progress.phase = 'complete';
      result.success = true;
      console.log(`All ${result.playlistsSkipped} playlists already exist on server, nothing to upload`);
      onProgress?.(progress);
      return result;
    }

    progress.filesTotal = playlistsNeedingUpload.length;
    progress.phase = 'uploading-clips'; // Reusing phase name for playlists

    for (const playlist of playlistsNeedingUpload) {
      progress.currentFile = playlist.name;
      onProgress?.(progress);

      try {
        const createResult = await createPlaylist(playlist);

        if (!createResult.success) {
          result.errors.push({ clipId: playlist.id, error: createResult.error || 'Create failed' });
          continue;
        }

        result.playlistsUploaded++;
        progress.filesCompleted++;
        onProgress?.(progress);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        result.errors.push({ clipId: playlist.id, error: `Playlist creation failed: ${errorMsg}` });
      }
    }

    progress.phase = 'complete';
    result.success = result.errors.length === 0;
    onProgress?.(progress);
  } catch (error) {
    progress.phase = 'error';
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    progress.errors.push({ fileName: 'upload', error: errorMsg });
    onProgress?.(progress);
  }

  return result;
}
