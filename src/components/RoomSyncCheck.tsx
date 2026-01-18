/**
 * Room Sync Check - Pre-join validation and asset sync
 *
 * Before joining a room, checks that all required assets (save states, ROMs)
 * are available locally. Downloads missing save states and allows manual
 * ROM selection if automatic matching fails.
 */

import { createSignal, createEffect, For, Show } from 'solid-js';
import { Room, RoomPlaylist } from '../services/roomService';
import { downloadSaveState, getManifest } from '../services/apiClient';
import {
  storeSaveState,
  listSaveStates,
  getAllRoms,
  getAllClips,
  saveClip,
  saveSaveStateMetadata,
} from '../storage';
import type { Clip, StoredRom } from '../types';

interface RoomSyncCheckProps {
  room: Room;
  playlist: RoomPlaylist;
  onReady: () => void;
  onCancel: () => void;
}

interface ClipRequirement {
  clipId: string;
  clipTitle: string;
  system: string;
  romFileName: string;
  romHash?: string;
  saveStateFileName: string;
  saveStateSizeBytes: number;
  // Status
  hasClipLocally: boolean;
  hasSaveStateLocally: boolean;
  hasRomLocally: boolean;
  matchedRomFileName?: string;
  // For manual selection
  needsManualRomMatch: boolean;
}

export default function RoomSyncCheck(props: RoomSyncCheckProps) {
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [requirements, setRequirements] = createSignal<ClipRequirement[]>([]);
  const [localRoms, setLocalRoms] = createSignal<StoredRom[]>([]);

  // Download progress
  const [downloading, setDownloading] = createSignal(false);
  const [downloadProgress, setDownloadProgress] = createSignal<{
    current: number;
    total: number;
    currentFile: string;
    bytesDownloaded: number;
    bytesTotal: number;
  } | null>(null);
  const [downloadErrors, setDownloadErrors] = createSignal<Array<{
    fileName: string;
    error: string;
  }>>([]);

  // Manual ROM selection
  const [selectingRomFor, setSelectingRomFor] = createSignal<string | null>(null);

  // Check if all requirements are met
  const allReady = () => {
    const reqs = requirements();
    if (reqs.length === 0) return false;
    return reqs.every(r => r.hasSaveStateLocally && r.hasRomLocally);
  };

  const missingCount = () => {
    const reqs = requirements();
    return {
      saveStates: reqs.filter(r => !r.hasSaveStateLocally).length,
      roms: reqs.filter(r => !r.hasRomLocally).length,
    };
  };

  // Load requirements on mount
  createEffect(() => {
    console.log('[RoomSyncCheck] Component mounted, checking requirements');
    checkRequirements();
  });

  async function checkRequirements() {
    console.log('[RoomSyncCheck] checkRequirements called');
    setLoading(true);
    setError(null);

    try {
      // Get playlist clip IDs
      const clipIds = props.playlist.clipIds;
      console.log('[RoomSyncCheck] Playlist clip IDs:', clipIds);
      if (!clipIds || clipIds.length === 0) {
        console.log('[RoomSyncCheck] No clips in playlist');
        setError('Playlist has no clips');
        setLoading(false);
        return;
      }

      // Fetch manifest to get clip details
      console.log('[RoomSyncCheck] Fetching manifest...');
      const manifest = await getManifest();
      console.log('[RoomSyncCheck] Manifest received, clips:', manifest.clips?.length);

      // Get local data
      const [localClips, localSaveStates, roms] = await Promise.all([
        getAllClips(),
        listSaveStates(),
        getAllRoms(),
      ]);
      setLocalRoms(roms);

      const localSaveStateSet = new Set(localSaveStates);
      const localClipMap = new Map(localClips.map(c => [c.id, c]));
      const romsByHash = new Map<string, StoredRom>();
      const romsByFileName = new Map<string, StoredRom>();

      for (const rom of roms) {
        // Use sha256Hash for matching (preferred) or md5Hash as fallback
        if (rom.sha256Hash) {
          romsByHash.set(rom.sha256Hash, rom);
        }
        if (rom.md5Hash) {
          romsByHash.set(rom.md5Hash, rom);
        }
        romsByFileName.set(rom.fileName.toLowerCase(), rom);
      }

      // Build requirements list
      const reqs: ClipRequirement[] = [];

      for (const clipId of clipIds) {
        const serverClip = manifest.clips.find(c => c.id === clipId);
        const serverState = manifest.saveStates.find(s => s.clipId === clipId);

        if (!serverClip) {
          console.warn(`Clip ${clipId} not found in server manifest`);
          continue;
        }

        const localClip = localClipMap.get(clipId);
        const hasSaveStateLocal = localSaveStateSet.has(serverClip.saveStateFileName);

        // Try to match ROM
        let matchedRom: StoredRom | undefined;
        let needsManualMatch = false;

        // First try hash match
        if (serverClip.romHash) {
          matchedRom = romsByHash.get(serverClip.romHash);
        }

        // Then try filename match
        if (!matchedRom) {
          matchedRom = romsByFileName.get(serverClip.romFileName.toLowerCase());
        }

        // Check if we have any ROM of the same system
        if (!matchedRom) {
          const systemRoms = roms.filter(r => r.system === serverClip.system);
          if (systemRoms.length > 0) {
            needsManualMatch = true;
          }
        }

        reqs.push({
          clipId: serverClip.id,
          clipTitle: serverClip.title,
          system: serverClip.system,
          romFileName: serverClip.romFileName,
          romHash: serverClip.romHash,
          saveStateFileName: serverClip.saveStateFileName,
          saveStateSizeBytes: serverState?.sizeBytes || 0,
          hasClipLocally: !!localClip,
          hasSaveStateLocally: hasSaveStateLocal,
          hasRomLocally: !!matchedRom,
          matchedRomFileName: matchedRom?.fileName,
          needsManualRomMatch: needsManualMatch,
        });
      }

      console.log('[RoomSyncCheck] Setting requirements:', reqs.length, 'clips');
      console.log('[RoomSyncCheck] All ready?', reqs.length > 0 && reqs.every(r => r.hasSaveStateLocally && r.hasRomLocally));
      setRequirements(reqs);
    } catch (err) {
      console.error('[RoomSyncCheck] checkRequirements error:', err);
      setError(err instanceof Error ? err.message : 'Failed to check requirements');
    } finally {
      setLoading(false);
      console.log('[RoomSyncCheck] checkRequirements complete, loading=false');
    }
  }

  async function downloadMissingSaveStates() {
    const missing = requirements().filter(r => !r.hasSaveStateLocally);
    if (missing.length === 0) return;

    setDownloading(true);
    setError(null);
    setDownloadErrors([]);

    try {
      const manifest = await getManifest();
      let totalBytes = 0;
      let downloadedBytes = 0;
      const errors: Array<{ fileName: string; error: string }> = [];

      // Calculate total size
      for (const req of missing) {
        totalBytes += req.saveStateSizeBytes;
      }

      for (let i = 0; i < missing.length; i++) {
        const req = missing[i];

        setDownloadProgress({
          current: i + 1,
          total: missing.length,
          currentFile: req.saveStateFileName,
          bytesDownloaded: downloadedBytes,
          bytesTotal: totalBytes,
        });

        try {
          // Download save state
          const data = await downloadSaveState(req.saveStateFileName, (loaded, _total) => {
            setDownloadProgress({
              current: i + 1,
              total: missing.length,
              currentFile: req.saveStateFileName,
              bytesDownloaded: downloadedBytes + loaded,
              bytesTotal: totalBytes,
            });
          });

          // Store in OPFS
          await storeSaveState(req.saveStateFileName, data);

          // Save metadata
          const serverState = manifest.saveStates.find(s => s.fileName === req.saveStateFileName);
          if (serverState) {
            await saveSaveStateMetadata(serverState);
          }

          // Also save clip metadata if we don't have it
          const serverClip = manifest.clips.find(c => c.id === req.clipId);
          if (serverClip) {
            const localClips = await getAllClips();
            if (!localClips.find(c => c.id === req.clipId)) {
              await saveClip(serverClip as Clip);
            }
          }

          downloadedBytes += req.saveStateSizeBytes;
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : 'Unknown error';
          console.error(`Failed to download ${req.saveStateFileName}:`, err);
          errors.push({
            fileName: req.saveStateFileName,
            error: errorMsg.includes('not found')
              ? 'File not on server - ask room host to re-sync playlist'
              : errorMsg,
          });
          // Continue with other downloads
        }
      }

      // Store any errors for display
      if (errors.length > 0) {
        setDownloadErrors(errors);
      }

      // Refresh requirements
      await checkRequirements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
      setDownloadProgress(null);
    }
  }

  function handleManualRomSelect(clipId: string, rom: StoredRom) {
    // Update the requirement with the selected ROM
    setRequirements(reqs =>
      reqs.map(r => {
        if (r.clipId === clipId) {
          return {
            ...r,
            hasRomLocally: true,
            matchedRomFileName: rom.fileName,
            needsManualRomMatch: false,
          };
        }
        return r;
      })
    );
    setSelectingRomFor(null);
  }

  function getSystemRoms(system: string): StoredRom[] {
    return localRoms().filter(r => r.system === system);
  }

  return (
    <div class="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
      <div class="bg-gray-900 rounded-lg w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div class="p-4 border-b border-gray-700 bg-gray-800">
          <h2 class="text-lg font-bold text-white">Preparing to Join Room</h2>
          <p class="text-sm text-gray-400 mt-1">
            Checking required assets for "{props.playlist.name}"
          </p>
        </div>

        {/* Content */}
        <div class="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Loading */}
          <Show when={loading()}>
            <div class="text-center py-8">
              <div class="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full mx-auto mb-4" />
              <p class="text-gray-400">Checking requirements...</p>
            </div>
          </Show>

          {/* Error */}
          <Show when={error()}>
            <div class="p-4 bg-red-900/50 border border-red-700 rounded text-red-200">
              {error()}
            </div>
          </Show>

          {/* Requirements List */}
          <Show when={!loading() && requirements().length > 0}>
            {/* Summary */}
            <div class="p-3 bg-gray-800 rounded-lg">
              <div class="flex items-center justify-between">
                <span class="text-gray-300">Clips in playlist:</span>
                <span class="text-white font-medium">{requirements().length}</span>
              </div>
              <div class="flex items-center justify-between mt-1">
                <span class="text-gray-300">Missing save states:</span>
                <span class={missingCount().saveStates > 0 ? 'text-yellow-400' : 'text-green-400'}>
                  {missingCount().saveStates}
                </span>
              </div>
              <div class="flex items-center justify-between mt-1">
                <span class="text-gray-300">Missing ROMs:</span>
                <span class={missingCount().roms > 0 ? 'text-red-400' : 'text-green-400'}>
                  {missingCount().roms}
                </span>
              </div>
            </div>

            {/* Download Progress */}
            <Show when={downloading() && downloadProgress()}>
              <div class="p-4 bg-purple-900/30 border border-purple-700 rounded-lg space-y-2">
                <div class="flex justify-between text-sm">
                  <span class="text-purple-300">Downloading save states...</span>
                  <span class="text-white">
                    {downloadProgress()!.current}/{downloadProgress()!.total}
                  </span>
                </div>
                <div class="h-2 bg-gray-700 rounded-full overflow-hidden">
                  <div
                    class="h-full bg-purple-500 transition-all duration-300"
                    style={{
                      width: `${Math.round((downloadProgress()!.bytesDownloaded / downloadProgress()!.bytesTotal) * 100)}%`,
                    }}
                  />
                </div>
                <p class="text-xs text-gray-400 truncate">
                  {downloadProgress()!.currentFile}
                </p>
              </div>
            </Show>

            {/* Download Errors */}
            <Show when={downloadErrors().length > 0}>
              <div class="p-4 bg-red-900/30 border border-red-700 rounded-lg space-y-2">
                <div class="flex items-center gap-2 text-red-300">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                  </svg>
                  <span class="font-medium">Some files failed to download</span>
                </div>
                <div class="space-y-1 text-sm">
                  <For each={downloadErrors()}>
                    {(err) => (
                      <div class="text-red-200">
                        <span class="text-red-400">{err.fileName}:</span> {err.error}
                      </div>
                    )}
                  </For>
                </div>
                <p class="text-xs text-red-200/70 mt-2">
                  The room host needs to re-save the playlist from their device to upload the missing files.
                </p>
              </div>
            </Show>

            {/* Clip Requirements */}
            <div class="space-y-2">
              <p class="text-sm text-gray-400 font-medium">Required Assets:</p>
              <For each={requirements()}>
                {(req) => (
                  <div class="p-3 bg-gray-800 rounded-lg">
                    <div class="flex items-start justify-between">
                      <div class="flex-1 min-w-0">
                        <p class="text-white font-medium truncate">{req.clipTitle}</p>
                        <p class="text-xs text-gray-400">{req.system.toUpperCase()}</p>
                      </div>
                      <div class="flex gap-2 ml-2">
                        {/* Save state status */}
                        <div
                          class={`w-6 h-6 rounded flex items-center justify-center text-xs ${
                            req.hasSaveStateLocally ? 'bg-green-600' : 'bg-yellow-600'
                          }`}
                          title={req.hasSaveStateLocally ? 'Save state ready' : 'Save state missing'}
                        >
                          S
                        </div>
                        {/* ROM status */}
                        <div
                          class={`w-6 h-6 rounded flex items-center justify-center text-xs ${
                            req.hasRomLocally ? 'bg-green-600' : req.needsManualRomMatch ? 'bg-yellow-600' : 'bg-red-600'
                          }`}
                          title={
                            req.hasRomLocally
                              ? `ROM: ${req.matchedRomFileName}`
                              : req.needsManualRomMatch
                              ? 'Manual ROM selection needed'
                              : 'ROM missing'
                          }
                        >
                          R
                        </div>
                      </div>
                    </div>

                    {/* ROM matching info */}
                    <Show when={req.hasRomLocally && req.matchedRomFileName}>
                      <p class="text-xs text-green-400 mt-2">
                        ROM: {req.matchedRomFileName}
                      </p>
                    </Show>

                    {/* Manual ROM selection */}
                    <Show when={!req.hasRomLocally && req.needsManualRomMatch}>
                      <div class="mt-2">
                        <Show when={selectingRomFor() === req.clipId}>
                          <div class="space-y-2">
                            <p class="text-xs text-yellow-400">Select matching ROM:</p>
                            <div class="max-h-32 overflow-y-auto space-y-1">
                              <For each={getSystemRoms(req.system)}>
                                {(rom) => (
                                  <button
                                    onClick={() => handleManualRomSelect(req.clipId, rom)}
                                    class="w-full text-left p-2 bg-gray-700 hover:bg-gray-600 rounded text-xs truncate"
                                  >
                                    {rom.displayName || rom.fileName}
                                  </button>
                                )}
                              </For>
                            </div>
                            <button
                              onClick={() => setSelectingRomFor(null)}
                              class="text-xs text-gray-400 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </Show>
                        <Show when={selectingRomFor() !== req.clipId}>
                          <button
                            onClick={() => setSelectingRomFor(req.clipId)}
                            class="text-xs text-yellow-400 hover:text-yellow-300"
                          >
                            Select ROM manually
                          </button>
                        </Show>
                      </div>
                    </Show>

                    {/* Missing ROM (no matching system) */}
                    <Show when={!req.hasRomLocally && !req.needsManualRomMatch}>
                      <p class="text-xs text-red-400 mt-2">
                        Missing {req.system.toUpperCase()} ROM: {req.romFileName}
                      </p>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>

        {/* Actions */}
        <div class="p-4 border-t border-gray-700 space-y-3">
          {/* Download button */}
          <Show when={!loading() && missingCount().saveStates > 0}>
            <button
              onClick={downloadMissingSaveStates}
              disabled={downloading()}
              class="w-full py-3 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 rounded text-white font-medium"
            >
              {downloading()
                ? 'Downloading...'
                : `Download ${missingCount().saveStates} Missing Save State${missingCount().saveStates > 1 ? 's' : ''}`}
            </button>
          </Show>

          {/* Join button */}
          <button
            onClick={props.onReady}
            disabled={!allReady() || downloading()}
            class="w-full py-3 bg-green-600 hover:bg-green-500 disabled:opacity-50 disabled:cursor-not-allowed rounded text-white font-medium"
          >
            {allReady() ? 'Join Room' : 'Waiting for Required Assets...'}
          </button>

          {/* Cancel button */}
          <button
            onClick={props.onCancel}
            disabled={downloading()}
            class="w-full py-2 bg-gray-700 hover:bg-gray-600 rounded text-white text-sm"
          >
            Cancel
          </button>

          {/* Help text */}
          <Show when={missingCount().roms > 0}>
            <p class="text-xs text-gray-400 text-center">
              Missing ROMs must be imported from the ROM Library on the home screen.
            </p>
          </Show>
        </div>
      </div>
    </div>
  );
}
