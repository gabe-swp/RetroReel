/**
 * Content Library - Browse and selectively sync clips and playlists
 *
 * Allows users to:
 * - View what's on the server vs what's local
 * - Selectively download specific clips/playlists from server
 * - Selectively upload specific clips/playlists to server
 * - See sync status for each item
 */

import { Component, createSignal, createEffect, For, Show, createMemo } from 'solid-js';
import type { Clip, Playlist } from '@/types';
import { SYSTEM_NAMES } from '@/types';
import { getAllClips, getAllPlaylists } from '@/storage';
import {
  getManifest,
  isServerAvailable,
  type SyncManifest,
} from '@/services/apiClient';
import { uploadLocalClips } from '@/services/syncService';
import { downloadSaveState } from '@/services/apiClient';
import { storeSaveState } from '@/storage/opfs';
import { saveClips, savePlaylists, saveSaveStateMetadata } from '@/storage/db';

interface ContentLibraryProps {
  onSyncComplete?: () => void;
  onClose: () => void;
}

type TabType = 'download' | 'upload';
type ContentType = 'clips' | 'playlists';

interface SyncStatus {
  localOnly: boolean;
  serverOnly: boolean;
  synced: boolean;
}

interface ClipWithStatus extends Clip {
  syncStatus: SyncStatus;
}

interface PlaylistWithStatus extends Playlist {
  syncStatus: SyncStatus;
  clipCount: number;
}

const ContentLibrary: Component<ContentLibraryProps> = (props) => {
  const [activeTab, setActiveTab] = createSignal<TabType>('download');
  const [contentType, setContentType] = createSignal<ContentType>('clips');
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [serverAvailable, setServerAvailable] = createSignal(false);

  // Data
  const [localClips, setLocalClips] = createSignal<Clip[]>([]);
  const [localPlaylists, setLocalPlaylists] = createSignal<Playlist[]>([]);
  const [serverManifest, setServerManifest] = createSignal<SyncManifest | null>(null);

  // Selection
  const [selectedClipIds, setSelectedClipIds] = createSignal<Set<string>>(new Set());
  const [selectedPlaylistIds, setSelectedPlaylistIds] = createSignal<Set<string>>(new Set());

  // Operations
  const [syncing, setSyncing] = createSignal(false);
  const [syncProgress, setSyncProgress] = createSignal<string | null>(null);

  // Load data on mount
  createEffect(() => {
    loadData();
  });

  async function loadData() {
    setLoading(true);
    setError(null);

    try {
      // Check server availability
      const available = await isServerAvailable();
      setServerAvailable(available);

      // Load local data
      const [clips, playlists] = await Promise.all([
        getAllClips(),
        getAllPlaylists(),
      ]);
      setLocalClips(clips);
      setLocalPlaylists(playlists);

      // Load server manifest if available
      if (available) {
        try {
          const manifest = await getManifest();
          setServerManifest(manifest);
        } catch (err) {
          console.warn('Failed to load server manifest:', err);
        }
      }
    } catch (err) {
      console.error('Failed to load data:', err);
      setError('Failed to load data');
    } finally {
      setLoading(false);
    }
  }

  // Computed: clips with sync status
  const clipsWithStatus = createMemo((): ClipWithStatus[] => {
    const local = localClips();
    const manifest = serverManifest();
    const localIds = new Set(local.map(c => c.id));
    const serverIds = new Set(manifest?.clips?.map(c => c.id) || []);

    const result: ClipWithStatus[] = [];

    // Add local clips with status
    for (const clip of local) {
      result.push({
        ...clip,
        syncStatus: {
          localOnly: !serverIds.has(clip.id),
          serverOnly: false,
          synced: serverIds.has(clip.id),
        },
      });
    }

    // Add server-only clips
    if (manifest?.clips) {
      for (const serverClip of manifest.clips) {
        if (!localIds.has(serverClip.id)) {
          result.push({
            ...serverClip as Clip,
            syncStatus: {
              localOnly: false,
              serverOnly: true,
              synced: false,
            },
          });
        }
      }
    }

    return result;
  });

  // Computed: playlists with sync status
  const playlistsWithStatus = createMemo((): PlaylistWithStatus[] => {
    const local = localPlaylists();
    const manifest = serverManifest();
    const localIds = new Set(local.map(p => p.id));
    const serverIds = new Set(manifest?.playlists?.map(p => p.id) || []);

    const result: PlaylistWithStatus[] = [];

    // Add local playlists with status
    for (const playlist of local) {
      result.push({
        ...playlist,
        clipCount: playlist.clipIds?.length || 0,
        syncStatus: {
          localOnly: !serverIds.has(playlist.id),
          serverOnly: false,
          synced: serverIds.has(playlist.id),
        },
      });
    }

    // Add server-only playlists
    if (manifest?.playlists) {
      for (const serverPlaylist of manifest.playlists) {
        if (!localIds.has(serverPlaylist.id)) {
          const clipIds = typeof serverPlaylist.clipIds === 'string'
            ? JSON.parse(serverPlaylist.clipIds)
            : serverPlaylist.clipIds || [];
          result.push({
            id: serverPlaylist.id,
            name: serverPlaylist.name,
            description: serverPlaylist.description,
            clipIds: clipIds,
            mode: serverPlaylist.mode as 'curated' | 'random',
            createdAt: serverPlaylist.createdAt,
            clipCount: clipIds.length,
            syncStatus: {
              localOnly: false,
              serverOnly: true,
              synced: false,
            },
          });
        }
      }
    }

    return result;
  });

  // Filtered lists based on active tab
  const filteredClips = createMemo(() => {
    const all = clipsWithStatus();
    if (activeTab() === 'download') {
      return all.filter(c => c.syncStatus.serverOnly);
    } else {
      return all.filter(c => c.syncStatus.localOnly);
    }
  });

  const filteredPlaylists = createMemo(() => {
    const all = playlistsWithStatus();
    if (activeTab() === 'download') {
      return all.filter(p => p.syncStatus.serverOnly);
    } else {
      return all.filter(p => p.syncStatus.localOnly);
    }
  });

  // Selection helpers
  function toggleClipSelection(clipId: string) {
    const current = new Set(selectedClipIds());
    if (current.has(clipId)) {
      current.delete(clipId);
    } else {
      current.add(clipId);
    }
    setSelectedClipIds(current);
  }

  function togglePlaylistSelection(playlistId: string) {
    const current = new Set(selectedPlaylistIds());
    if (current.has(playlistId)) {
      current.delete(playlistId);
    } else {
      current.add(playlistId);
    }
    setSelectedPlaylistIds(current);
  }

  function selectAllClips() {
    const ids = new Set(filteredClips().map(c => c.id));
    setSelectedClipIds(ids);
  }

  function selectAllPlaylists() {
    const ids = new Set(filteredPlaylists().map(p => p.id));
    setSelectedPlaylistIds(ids);
  }

  function clearSelection() {
    setSelectedClipIds(new Set<string>());
    setSelectedPlaylistIds(new Set<string>());
  }

  // Download selected items from server
  async function handleDownloadSelected() {
    if (!serverManifest()) return;

    setSyncing(true);
    setError(null);

    try {
      const manifest = serverManifest()!;
      let downloaded = 0;
      let errors = 0;

      if (contentType() === 'clips') {
        const clipIds = Array.from(selectedClipIds());

        for (let i = 0; i < clipIds.length; i++) {
          const clipId = clipIds[i];
          const serverClip = manifest.clips.find(c => c.id === clipId);

          if (!serverClip) continue;

          setSyncProgress(`Downloading clip ${i + 1}/${clipIds.length}: ${serverClip.title}`);

          try {
            // Download save state
            const saveStateFileName = serverClip.saveStateFileName;
            if (saveStateFileName) {
              const data = await downloadSaveState(saveStateFileName);
              await storeSaveState(saveStateFileName, data);

              // Save save state metadata
              const serverState = manifest.saveStates.find(s => s.fileName === saveStateFileName);
              if (serverState) {
                await saveSaveStateMetadata(serverState);
              }
            }

            // Save clip metadata
            await saveClips([serverClip as Clip]);
            downloaded++;
          } catch (err) {
            console.error(`Failed to download clip ${clipId}:`, err);
            errors++;
          }
        }
      } else {
        const playlistIds = Array.from(selectedPlaylistIds());

        for (let i = 0; i < playlistIds.length; i++) {
          const playlistId = playlistIds[i];
          const serverPlaylist = manifest.playlists.find(p => p.id === playlistId);

          if (!serverPlaylist) continue;

          setSyncProgress(`Downloading playlist ${i + 1}/${playlistIds.length}: ${serverPlaylist.name}`);

          try {
            // Parse clipIds if needed
            const clipIds = typeof serverPlaylist.clipIds === 'string'
              ? JSON.parse(serverPlaylist.clipIds)
              : serverPlaylist.clipIds || [];

            // Download all clips in the playlist
            for (const clipId of clipIds) {
              const serverClip = manifest.clips.find(c => c.id === clipId);
              if (!serverClip) continue;

              // Check if we already have this clip
              const localClip = localClips().find(c => c.id === clipId);
              if (localClip) continue;

              // Download save state
              const saveStateFileName = serverClip.saveStateFileName;
              if (saveStateFileName) {
                try {
                  const data = await downloadSaveState(saveStateFileName);
                  await storeSaveState(saveStateFileName, data);

                  const serverState = manifest.saveStates.find(s => s.fileName === saveStateFileName);
                  if (serverState) {
                    await saveSaveStateMetadata(serverState);
                  }
                } catch (err) {
                  console.warn(`Failed to download save state for clip ${clipId}:`, err);
                }
              }

              // Save clip metadata
              await saveClips([serverClip as Clip]);
            }

            // Save playlist
            const playlist: Playlist = {
              id: serverPlaylist.id,
              name: serverPlaylist.name,
              description: serverPlaylist.description,
              clipIds: clipIds,
              mode: serverPlaylist.mode as 'curated' | 'random',
              createdAt: serverPlaylist.createdAt,
            };
            await savePlaylists([playlist]);
            downloaded++;
          } catch (err) {
            console.error(`Failed to download playlist ${playlistId}:`, err);
            errors++;
          }
        }
      }

      setSyncProgress(null);
      clearSelection();
      await loadData();
      props.onSyncComplete?.();

      if (errors > 0) {
        setError(`Downloaded ${downloaded} items with ${errors} errors`);
      }
    } catch (err) {
      console.error('Download failed:', err);
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  }

  // Upload selected items to server
  async function handleUploadSelected() {
    setSyncing(true);
    setError(null);

    try {
      let uploaded = 0;
      let errors = 0;

      if (contentType() === 'clips') {
        const clipIds = Array.from(selectedClipIds());
        setSyncProgress(`Uploading ${clipIds.length} clips...`);

        const result = await uploadLocalClips(clipIds);
        uploaded = result.clipsUploaded + result.statesUploaded;
        errors = result.errors.length;

        if (result.errors.length > 0) {
          console.warn('Upload errors:', result.errors);
        }
      } else {
        const playlistIds = Array.from(selectedPlaylistIds());

        for (let i = 0; i < playlistIds.length; i++) {
          const playlistId = playlistIds[i];
          const playlist = localPlaylists().find(p => p.id === playlistId);

          if (!playlist) continue;

          setSyncProgress(`Uploading playlist ${i + 1}/${playlistIds.length}: ${playlist.name}`);

          try {
            // First upload all clips in the playlist
            await uploadLocalClips(playlist.clipIds);

            // Then upload the playlist itself
            const { createPlaylist } = await import('@/services/apiClient');
            const result = await createPlaylist(playlist);

            if (result.success) {
              uploaded++;
            } else {
              errors++;
            }
          } catch (err) {
            console.error(`Failed to upload playlist ${playlistId}:`, err);
            errors++;
          }
        }
      }

      setSyncProgress(null);
      clearSelection();
      await loadData();
      props.onSyncComplete?.();

      if (errors > 0) {
        setError(`Uploaded ${uploaded} items with ${errors} errors`);
      }
    } catch (err) {
      console.error('Upload failed:', err);
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  }

  const selectedCount = () => {
    return contentType() === 'clips'
      ? selectedClipIds().size
      : selectedPlaylistIds().size;
  };

  const totalCount = () => {
    return contentType() === 'clips'
      ? filteredClips().length
      : filteredPlaylists().length;
  };

  return (
    <div class="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
      <div class="bg-gray-900 rounded-lg w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div class="p-4 border-b border-gray-700 bg-gray-800">
          <div class="flex items-center justify-between">
            <h2 class="text-xl font-bold text-white">Content Library</h2>
            <button
              class="p-2 rounded-lg hover:bg-white/10 transition-colors"
              onClick={props.onClose}
            >
              <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          </div>

          {/* Server Status */}
          <div class="mt-2 flex items-center gap-2 text-sm">
            <span class={`w-2 h-2 rounded-full ${serverAvailable() ? 'bg-green-500' : 'bg-red-500'}`} />
            <span class="text-gray-400">
              {serverAvailable() ? 'Server connected' : 'Server offline'}
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div class="flex border-b border-gray-700">
          <button
            class={`flex-1 px-4 py-3 text-center font-medium transition-colors ${
              activeTab() === 'download'
                ? 'text-blue-400 border-b-2 border-blue-400 bg-blue-500/10'
                : 'text-gray-400 hover:text-white hover:bg-white/5'
            }`}
            onClick={() => { setActiveTab('download'); clearSelection(); }}
          >
            <div class="flex items-center justify-center gap-2">
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
              </svg>
              Download from Server
            </div>
          </button>
          <button
            class={`flex-1 px-4 py-3 text-center font-medium transition-colors ${
              activeTab() === 'upload'
                ? 'text-green-400 border-b-2 border-green-400 bg-green-500/10'
                : 'text-gray-400 hover:text-white hover:bg-white/5'
            }`}
            onClick={() => { setActiveTab('upload'); clearSelection(); }}
          >
            <div class="flex items-center justify-center gap-2">
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z" />
              </svg>
              Upload to Server
            </div>
          </button>
        </div>

        {/* Content Type Toggle */}
        <div class="p-3 border-b border-gray-700 bg-gray-800/50 flex items-center justify-between">
          <div class="flex gap-2">
            <button
              class={`px-4 py-2 rounded-lg font-medium transition-colors ${
                contentType() === 'clips'
                  ? 'bg-purple-600 text-white'
                  : 'bg-white/10 text-gray-300 hover:bg-white/20'
              }`}
              onClick={() => { setContentType('clips'); clearSelection(); }}
            >
              Clips
            </button>
            <button
              class={`px-4 py-2 rounded-lg font-medium transition-colors ${
                contentType() === 'playlists'
                  ? 'bg-purple-600 text-white'
                  : 'bg-white/10 text-gray-300 hover:bg-white/20'
              }`}
              onClick={() => { setContentType('playlists'); clearSelection(); }}
            >
              Playlists
            </button>
          </div>

          <div class="flex items-center gap-3">
            <span class="text-sm text-gray-400">
              {selectedCount()} of {totalCount()} selected
            </span>
            <button
              class="text-sm text-blue-400 hover:text-blue-300"
              onClick={() => contentType() === 'clips' ? selectAllClips() : selectAllPlaylists()}
            >
              Select All
            </button>
            <button
              class="text-sm text-gray-400 hover:text-gray-300"
              onClick={clearSelection}
            >
              Clear
            </button>
          </div>
        </div>

        {/* Content */}
        <div class="flex-1 overflow-y-auto p-4">
          {/* Loading */}
          <Show when={loading()}>
            <div class="text-center py-12">
              <div class="animate-spin w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full mx-auto mb-4" />
              <p class="text-gray-400">Loading content...</p>
            </div>
          </Show>

          {/* Error */}
          <Show when={error()}>
            <div class="p-4 bg-red-900/50 border border-red-700 rounded-lg text-red-200 mb-4">
              {error()}
            </div>
          </Show>

          {/* Sync Progress */}
          <Show when={syncProgress()}>
            <div class="p-4 bg-blue-900/50 border border-blue-700 rounded-lg text-blue-200 mb-4">
              <div class="flex items-center gap-3">
                <div class="animate-spin w-5 h-5 border-2 border-blue-400 border-t-transparent rounded-full" />
                {syncProgress()}
              </div>
            </div>
          </Show>

          {/* Server Offline Message */}
          <Show when={!loading() && !serverAvailable()}>
            <div class="text-center py-12 text-gray-400">
              <svg class="w-16 h-16 mx-auto mb-4 opacity-50" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
              </svg>
              <p class="text-lg mb-2">Server Offline</p>
              <p class="text-sm">Connect to the server to browse and sync content</p>
            </div>
          </Show>

          {/* Empty State */}
          <Show when={!loading() && serverAvailable() && totalCount() === 0}>
            <div class="text-center py-12 text-gray-400">
              <svg class="w-16 h-16 mx-auto mb-4 opacity-50" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-1 12H5c-.55 0-1-.45-1-1V9c0-.55.45-1 1-1h14c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1z" />
              </svg>
              <p class="text-lg mb-2">
                {activeTab() === 'download' ? 'Nothing to Download' : 'Nothing to Upload'}
              </p>
              <p class="text-sm">
                {activeTab() === 'download'
                  ? 'All server content is already synced locally'
                  : 'All local content is already on the server'}
              </p>
            </div>
          </Show>

          {/* Clips List */}
          <Show when={!loading() && serverAvailable() && contentType() === 'clips' && filteredClips().length > 0}>
            <div class="space-y-2">
              <For each={filteredClips()}>
                {(clip) => (
                  <div
                    class={`p-3 rounded-lg border transition-colors cursor-pointer ${
                      selectedClipIds().has(clip.id)
                        ? 'bg-purple-900/30 border-purple-500'
                        : 'bg-gray-800 border-gray-700 hover:border-gray-600'
                    }`}
                    onClick={() => toggleClipSelection(clip.id)}
                  >
                    <div class="flex items-center gap-3">
                      {/* Checkbox */}
                      <div class={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                        selectedClipIds().has(clip.id)
                          ? 'bg-purple-600 border-purple-600'
                          : 'border-gray-500'
                      }`}>
                        <Show when={selectedClipIds().has(clip.id)}>
                          <svg class="w-3 h-3 text-white" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                          </svg>
                        </Show>
                      </div>

                      {/* System Badge */}
                      <span class={`system-badge ${clip.system} shrink-0 text-xs px-2 py-1`}>
                        {SYSTEM_NAMES[clip.system] || clip.system.toUpperCase()}
                      </span>

                      {/* Content */}
                      <div class="flex-1 min-w-0">
                        <div class="font-medium text-white truncate">{clip.title}</div>
                        <div class="text-xs text-gray-400 truncate">
                          {clip.gameName} • {clip.durationSeconds}s
                        </div>
                      </div>

                      {/* Sync Status Icon */}
                      <div class={`text-xs px-2 py-1 rounded ${
                        clip.syncStatus.serverOnly
                          ? 'bg-blue-500/20 text-blue-400'
                          : 'bg-green-500/20 text-green-400'
                      }`}>
                        {clip.syncStatus.serverOnly ? 'Server' : 'Local'}
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>

          {/* Playlists List */}
          <Show when={!loading() && serverAvailable() && contentType() === 'playlists' && filteredPlaylists().length > 0}>
            <div class="space-y-2">
              <For each={filteredPlaylists()}>
                {(playlist) => (
                  <div
                    class={`p-3 rounded-lg border transition-colors cursor-pointer ${
                      selectedPlaylistIds().has(playlist.id)
                        ? 'bg-purple-900/30 border-purple-500'
                        : 'bg-gray-800 border-gray-700 hover:border-gray-600'
                    }`}
                    onClick={() => togglePlaylistSelection(playlist.id)}
                  >
                    <div class="flex items-center gap-3">
                      {/* Checkbox */}
                      <div class={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                        selectedPlaylistIds().has(playlist.id)
                          ? 'bg-purple-600 border-purple-600'
                          : 'border-gray-500'
                      }`}>
                        <Show when={selectedPlaylistIds().has(playlist.id)}>
                          <svg class="w-3 h-3 text-white" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                          </svg>
                        </Show>
                      </div>

                      {/* Playlist Icon */}
                      <div class="w-10 h-10 rounded bg-purple-600/30 flex items-center justify-center">
                        <svg class="w-5 h-5 text-purple-400" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M4 10h12v2H4zm0-4h12v2H4zm0 8h8v2H4zm10 0v6l5-3z" />
                        </svg>
                      </div>

                      {/* Content */}
                      <div class="flex-1 min-w-0">
                        <div class="font-medium text-white truncate">{playlist.name}</div>
                        <div class="text-xs text-gray-400">
                          {playlist.clipCount} clips • {playlist.mode}
                        </div>
                      </div>

                      {/* Sync Status Icon */}
                      <div class={`text-xs px-2 py-1 rounded ${
                        playlist.syncStatus.serverOnly
                          ? 'bg-blue-500/20 text-blue-400'
                          : 'bg-green-500/20 text-green-400'
                      }`}>
                        {playlist.syncStatus.serverOnly ? 'Server' : 'Local'}
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>

        {/* Action Bar */}
        <div class="p-4 border-t border-gray-700 bg-gray-800">
          <div class="flex items-center justify-between gap-4">
            <button
              class="px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
              onClick={props.onClose}
            >
              Close
            </button>

            <div class="flex items-center gap-3">
              <button
                class="px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                onClick={loadData}
                disabled={loading() || syncing()}
              >
                Refresh
              </button>

              <Show when={activeTab() === 'download'}>
                <button
                  class={`px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${
                    selectedCount() > 0 && !syncing()
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-gray-700 text-gray-400 cursor-not-allowed'
                  }`}
                  onClick={handleDownloadSelected}
                  disabled={selectedCount() === 0 || syncing()}
                >
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                  </svg>
                  Download Selected ({selectedCount()})
                </button>
              </Show>

              <Show when={activeTab() === 'upload'}>
                <button
                  class={`px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${
                    selectedCount() > 0 && !syncing()
                      ? 'bg-green-600 hover:bg-green-500 text-white'
                      : 'bg-gray-700 text-gray-400 cursor-not-allowed'
                  }`}
                  onClick={handleUploadSelected}
                  disabled={selectedCount() === 0 || syncing()}
                >
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z" />
                  </svg>
                  Upload Selected ({selectedCount()})
                </button>
              </Show>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContentLibrary;
