import { Component, createSignal, createMemo, onMount, For, Show } from 'solid-js';
import type { System, Clip, Playlist } from '@/types';
import { SYSTEM_NAMES } from '@/types';
import { getAllClips, getPlaylist, savePlaylist } from '@/storage';
import { createPlaylist as createServerPlaylist, updatePlaylist as updateServerPlaylist, isServerAvailable, checkExisting } from '@/services/apiClient';
import { uploadLocalClips } from '@/services/syncService';
import ClipSelector from './ClipSelector';

interface PlaylistCreatorProps {
  editPlaylistId?: string;
  onSave: (playlist: Playlist) => void;
  onClose: () => void;
}

const PlaylistCreator: Component<PlaylistCreatorProps> = (props) => {
  const [allClips, setAllClips] = createSignal<Clip[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [saving, setSaving] = createSignal(false);
  const [syncing, setSyncing] = createSignal(false);
  const [syncMessage, setSyncMessage] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  // Playlist form state
  const [playlistName, setPlaylistName] = createSignal('');
  const [playlistDescription, setPlaylistDescription] = createSignal('');
  const [playlistMode, setPlaylistMode] = createSignal<'curated' | 'random'>('curated');
  const [selectedClipIds, setSelectedClipIds] = createSignal<string[]>([]);

  // Filter state for clip selector
  const [searchQuery, setSearchQuery] = createSignal('');
  const [systemFilter, setSystemFilter] = createSignal<System | 'all'>('all');

  const isEditing = () => !!props.editPlaylistId;

  onMount(async () => {
    try {
      const clips = await getAllClips();
      setAllClips(clips);

      // If editing, load existing playlist
      if (props.editPlaylistId) {
        const playlist = await getPlaylist(props.editPlaylistId);
        if (playlist) {
          setPlaylistName(playlist.name);
          setPlaylistDescription(playlist.description || '');
          setPlaylistMode(playlist.mode);
          setSelectedClipIds(playlist.clipIds);
        }
      }
    } catch (err) {
      console.error('Failed to load clips:', err);
      setError('Failed to load clips');
    } finally {
      setLoading(false);
    }
  });

  // Get selected clips in order
  const selectedClips = createMemo(() => {
    const ids = selectedClipIds();
    const clipMap = new Map(allClips().map(c => [c.id, c]));
    return ids.map(id => clipMap.get(id)).filter((c): c is Clip => c !== undefined);
  });

  // Calculate total duration
  const totalDuration = createMemo(() => {
    return selectedClips().reduce((sum, clip) => sum + clip.durationSeconds, 0);
  });

  function formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins >= 60) {
      const hours = Math.floor(mins / 60);
      const remainingMins = mins % 60;
      return `${hours}h ${remainingMins}m`;
    }
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }

  function handleAddClip(clipId: string) {
    if (!selectedClipIds().includes(clipId)) {
      setSelectedClipIds([...selectedClipIds(), clipId]);
    }
  }

  function handleRemoveClip(clipId: string) {
    setSelectedClipIds(selectedClipIds().filter(id => id !== clipId));
  }

  function handleMoveUp(index: number) {
    if (index <= 0) return;
    const ids = [...selectedClipIds()];
    [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
    setSelectedClipIds(ids);
  }

  function handleMoveDown(index: number) {
    const ids = selectedClipIds();
    if (index >= ids.length - 1) return;
    const newIds = [...ids];
    [newIds[index], newIds[index + 1]] = [newIds[index + 1], newIds[index]];
    setSelectedClipIds(newIds);
  }

  async function handleSave() {
    const name = playlistName().trim();
    if (!name) {
      setError('Please enter a playlist name');
      return;
    }

    if (selectedClipIds().length === 0) {
      setError('Please add at least one clip');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const playlist: Playlist = {
        id: props.editPlaylistId || `playlist_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description: playlistDescription().trim() || undefined,
        clipIds: selectedClipIds(),
        mode: playlistMode(),
        createdAt: props.editPlaylistId ? undefined : new Date().toISOString()
      };

      // Save locally first
      await savePlaylist(playlist);

      // Sync to server if available
      try {
        const serverAvailable = await isServerAvailable();
        if (serverAvailable) {
          // Get local clips in this playlist
          const localClips = allClips().filter(c => playlist.clipIds.includes(c.id));
          const saveStateFileNames = localClips
            .map(c => c.saveStateFileName)
            .filter((f): f is string => !!f);

          // Check which clips AND save states are missing on the server
          const existingCheck = await checkExisting({
            clipIds: playlist.clipIds,
            saveStateFileNames,
          });

          // Find clips that need uploading:
          // 1. Clip metadata is missing on server, OR
          // 2. Clip's save state file is missing on server
          const existingSaveStateSet = new Set(existingCheck.existingSaveStateFileNames || []);
          const clipsNeedingUpload = localClips.filter(clip => {
            // Clip not on server at all
            if (!existingCheck.existingClipIds.includes(clip.id)) {
              return true;
            }
            // Clip exists but save state file is missing
            if (clip.saveStateFileName && !existingSaveStateSet.has(clip.saveStateFileName)) {
              console.log(`Clip ${clip.id} exists but save state ${clip.saveStateFileName} is missing on server`);
              return true;
            }
            return false;
          });

          const missingClipIds = clipsNeedingUpload.map(c => c.id);

          // Upload missing clips to server first
          if (missingClipIds.length > 0) {
            console.log(`Uploading ${missingClipIds.length} missing clips to server...`);
            const uploadResult = await uploadLocalClips(missingClipIds);
            if (uploadResult.clipsUploaded > 0) {
              console.log(`Uploaded ${uploadResult.clipsUploaded} clips to server`);
            }
            if (uploadResult.statesUploaded > 0) {
              console.log(`Uploaded ${uploadResult.statesUploaded} save states to server`);
            }
            if (uploadResult.errors.length > 0) {
              console.warn('Some clips failed to upload:', uploadResult.errors);
              // Show error to user - some clips won't be available on other devices
              const failedCount = uploadResult.errors.length;
              setError(`Warning: ${failedCount} clip(s) failed to sync to server. They may not be available on other devices.`);
            }
          }

          // Now sync the playlist
          if (isEditing()) {
            // Update existing playlist on server
            const result = await updateServerPlaylist(playlist.id, playlist);
            if (!result.success) {
              console.warn('Failed to sync playlist update to server:', result.error);
            } else {
              console.log('Playlist synced to server:', playlist.name);
            }
          } else {
            // Create new playlist on server
            const result = await createServerPlaylist(playlist);
            if (!result.success) {
              console.warn('Failed to sync new playlist to server:', result.error);
            } else {
              console.log('New playlist synced to server:', playlist.name);
            }
          }
        }
      } catch (syncErr) {
        // Don't fail the whole save if server sync fails
        console.warn('Server sync failed (will sync later):', syncErr);
      }

      props.onSave(playlist);
    } catch (err) {
      console.error('Failed to save playlist:', err);
      setError('Failed to save playlist');
    } finally {
      setSaving(false);
    }
  }

  // Force re-sync all clips to server (bypasses existence check)
  async function handleForceResync() {
    if (selectedClipIds().length === 0) {
      setError('No clips to sync');
      return;
    }

    setSyncing(true);
    setError(null);
    setSyncMessage('Checking server connection...');

    try {
      const serverAvailable = await isServerAvailable();
      if (!serverAvailable) {
        setError('Server not available');
        return;
      }

      const clipIds = selectedClipIds();
      setSyncMessage(`Uploading ${clipIds.length} clips...`);

      // Force upload all clips - uploadLocalClips will handle skipping existing ones
      // but now the server correctly checks if files exist on disk
      const uploadResult = await uploadLocalClips(clipIds);

      const messages: string[] = [];
      if (uploadResult.statesUploaded > 0) {
        messages.push(`${uploadResult.statesUploaded} save states uploaded`);
      }
      if (uploadResult.clipsUploaded > 0) {
        messages.push(`${uploadResult.clipsUploaded} clips uploaded`);
      }
      if (uploadResult.statesSkipped > 0) {
        messages.push(`${uploadResult.statesSkipped} save states already on server`);
      }
      if (uploadResult.clipsSkipped > 0) {
        messages.push(`${uploadResult.clipsSkipped} clips already on server`);
      }
      if (uploadResult.errors.length > 0) {
        messages.push(`${uploadResult.errors.length} errors`);
        console.warn('Sync errors:', uploadResult.errors);
      }

      if (uploadResult.errors.length > 0) {
        setError(`Sync completed with errors: ${uploadResult.errors.map(e => e.error).join(', ')}`);
      } else {
        setSyncMessage(`Sync complete: ${messages.join(', ')}`);
        setTimeout(() => setSyncMessage(null), 5000);
      }
    } catch (err) {
      console.error('Force resync failed:', err);
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div class="fixed inset-0 bg-gt-dark flex flex-col z-50">
      {/* Header */}
      <div class="flex items-center justify-between p-4 border-b border-white/10 bg-gt-surface">
        <div class="flex items-center gap-4">
          <button
            class="p-2 rounded-lg hover:bg-white/10 transition-colors"
            onClick={props.onClose}
          >
            <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
            </svg>
          </button>
          <h1 class="text-xl font-bold">
            {isEditing() ? 'Edit Playlist' : 'Create Playlist'}
          </h1>
        </div>
        <button
          class="p-2 rounded-lg hover:bg-white/10 transition-colors"
          onClick={props.onClose}
        >
          <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      {/* Error */}
      <Show when={error()}>
        <div class="mx-4 mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 text-sm">
          {error()}
        </div>
      </Show>

      {/* Content */}
      <Show when={loading()}>
        <div class="flex-1 flex items-center justify-center">
          <div class="spinner" />
        </div>
      </Show>

      <Show when={!loading()}>
        <div class="flex-1 flex overflow-hidden">
          {/* Left Panel - Clip Selector */}
          <div class="w-1/2 border-r border-white/10 flex flex-col bg-gt-surface/50">
            <ClipSelector
              clips={allClips()}
              selectedIds={selectedClipIds()}
              onAdd={handleAddClip}
              searchQuery={searchQuery()}
              onSearchChange={setSearchQuery}
              systemFilter={systemFilter()}
              onSystemFilterChange={setSystemFilter}
            />
          </div>

          {/* Right Panel - Playlist Details & Selected Clips */}
          <div class="w-1/2 flex flex-col overflow-hidden">
            {/* Playlist Form */}
            <div class="p-4 border-b border-white/10 space-y-4">
              <div>
                <label class="block text-sm text-white/60 mb-1">Playlist Name *</label>
                <input
                  type="text"
                  placeholder="My Awesome Playlist"
                  class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
                  value={playlistName()}
                  onInput={(e) => setPlaylistName(e.currentTarget.value)}
                />
              </div>

              <div>
                <label class="block text-sm text-white/60 mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Optional description..."
                  class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
                  value={playlistDescription()}
                  onInput={(e) => setPlaylistDescription(e.currentTarget.value)}
                />
              </div>

              <div>
                <label class="block text-sm text-white/60 mb-2">Playback Mode</label>
                <div class="flex gap-3">
                  <label
                    class={`flex-1 p-3 rounded-lg cursor-pointer transition-colors text-center ${
                      playlistMode() === 'curated'
                        ? 'bg-gt-primary/20 border border-gt-primary/50'
                        : 'bg-white/5 hover:bg-white/10 border border-transparent'
                    }`}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value="curated"
                      checked={playlistMode() === 'curated'}
                      onChange={() => setPlaylistMode('curated')}
                      class="sr-only"
                    />
                    <div class="font-medium">Curated</div>
                    <div class="text-xs text-white/40 mt-1">Play in order</div>
                  </label>
                  <label
                    class={`flex-1 p-3 rounded-lg cursor-pointer transition-colors text-center ${
                      playlistMode() === 'random'
                        ? 'bg-gt-primary/20 border border-gt-primary/50'
                        : 'bg-white/5 hover:bg-white/10 border border-transparent'
                    }`}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value="random"
                      checked={playlistMode() === 'random'}
                      onChange={() => setPlaylistMode('random')}
                      class="sr-only"
                    />
                    <div class="font-medium">Random</div>
                    <div class="text-xs text-white/40 mt-1">Shuffle clips</div>
                  </label>
                </div>
              </div>
            </div>

            {/* Selected Clips Header */}
            <div class="p-4 border-b border-white/10 flex items-center justify-between">
              <h3 class="font-bold">
                Selected Clips ({selectedClipIds().length})
              </h3>
              <div class="text-sm text-white/50">
                Total: {formatDuration(totalDuration())}
              </div>
            </div>

            {/* Selected Clips List */}
            <div class="flex-1 overflow-auto p-4">
              <Show when={selectedClips().length === 0}>
                <div class="text-center py-12 text-white/50">
                  <svg class="w-12 h-12 mx-auto mb-3 opacity-50" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z" />
                  </svg>
                  <p>No clips selected</p>
                  <p class="text-sm mt-1">Add clips from the left panel</p>
                </div>
              </Show>

              <div class="space-y-2">
                <For each={selectedClips()}>
                  {(clip, index) => (
                    <div class="p-3 bg-white/5 rounded-xl flex items-center gap-3 group">
                      {/* Order number */}
                      <span class="w-6 h-6 flex items-center justify-center text-sm text-white/40 font-medium">
                        {index() + 1}
                      </span>

                      {/* System Badge */}
                      <span class={`system-badge ${clip.system} shrink-0`}>
                        {SYSTEM_NAMES[clip.system]}
                      </span>

                      {/* Content */}
                      <div class="flex-1 min-w-0">
                        <div class="font-medium truncate">{clip.title}</div>
                        <div class="text-xs text-white/40">
                          {clip.gameName} • {formatDuration(clip.durationSeconds)}
                        </div>
                      </div>

                      {/* Reorder buttons */}
                      <div class="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          class="p-1.5 rounded hover:bg-white/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          onClick={() => handleMoveUp(index())}
                          disabled={index() === 0}
                          title="Move up"
                        >
                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" />
                          </svg>
                        </button>
                        <button
                          class="p-1.5 rounded hover:bg-white/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          onClick={() => handleMoveDown(index())}
                          disabled={index() === selectedClips().length - 1}
                          title="Move down"
                        >
                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
                          </svg>
                        </button>
                      </div>

                      {/* Remove button */}
                      <button
                        class="p-1.5 rounded hover:bg-red-500/20 text-white/50 hover:text-red-400 transition-colors"
                        onClick={() => handleRemoveClip(clip.id)}
                        title="Remove from playlist"
                      >
                        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                        </svg>
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </div>

            {/* Sync Message */}
            <Show when={syncMessage()}>
              <div class="mx-4 mb-0 p-3 bg-green-500/20 border border-green-500/30 rounded-lg text-green-400 text-sm">
                {syncMessage()}
              </div>
            </Show>

            {/* Save Button */}
            <div class="p-4 border-t border-white/10 space-y-3">
              <div class="flex gap-3">
                <button
                  class="flex-1 px-4 py-3 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                  onClick={props.onClose}
                >
                  Cancel
                </button>
                <button
                  class="flex-1 px-4 py-3 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                  onClick={handleSave}
                  disabled={saving() || syncing() || !playlistName().trim() || selectedClipIds().length === 0}
                >
                  {saving() ? 'Saving...' : isEditing() ? 'Save Changes' : 'Create Playlist'}
                </button>
              </div>
              {/* Force Re-sync Button */}
              <button
                class="w-full px-4 py-2 bg-orange-600/80 rounded-lg hover:bg-orange-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center justify-center gap-2"
                onClick={handleForceResync}
                disabled={syncing() || saving() || selectedClipIds().length === 0}
                title="Force upload all clips to server, even if they appear to exist"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/>
                </svg>
                {syncing() ? 'Syncing to Server...' : 'Force Re-sync All Clips to Server'}
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
};

export default PlaylistCreator;
