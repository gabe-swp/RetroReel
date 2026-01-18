import { Component, createSignal, onMount, For, Show } from 'solid-js';
import type { Clip, Playlist } from '@/types';
import { getAllPlaylists, savePlaylist, updatePlaylist } from '@/storage';

interface AddToPlaylistModalProps {
  clip: Clip;
  onClose: () => void;
  onAdded: (playlist: Playlist) => void;
  onSkipped?: () => void;
}

const AddToPlaylistModal: Component<AddToPlaylistModalProps> = (props) => {
  const [playlists, setPlaylists] = createSignal<Playlist[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [selectedPlaylistId, setSelectedPlaylistId] = createSignal<string | null>(null);
  const [showCreateNew, setShowCreateNew] = createSignal(false);
  const [newPlaylistName, setNewPlaylistName] = createSignal('');
  const [newPlaylistDescription, setNewPlaylistDescription] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  onMount(async () => {
    try {
      const allPlaylists = await getAllPlaylists();
      setPlaylists(allPlaylists);
    } catch (err) {
      console.error('Failed to load playlists:', err);
      setError('Failed to load playlists');
    } finally {
      setLoading(false);
    }
  });

  async function handleAddToExisting() {
    const playlistId = selectedPlaylistId();
    if (!playlistId) return;

    setSaving(true);
    setError(null);

    try {
      const playlist = playlists().find(p => p.id === playlistId);
      if (!playlist) {
        setError('Playlist not found');
        return;
      }

      // Check if clip is already in playlist
      if (playlist.clipIds.includes(props.clip.id)) {
        setError('Clip is already in this playlist');
        setSaving(false);
        return;
      }

      // Add clip to playlist
      const updated = await updatePlaylist(playlistId, {
        clipIds: [...playlist.clipIds, props.clip.id]
      });

      if (updated) {
        props.onAdded(updated);
      } else {
        setError('Failed to update playlist');
      }
    } catch (err) {
      console.error('Failed to add to playlist:', err);
      setError('Failed to add clip to playlist');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateAndAdd() {
    const name = newPlaylistName().trim();
    if (!name) {
      setError('Please enter a playlist name');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const newPlaylist: Playlist = {
        id: `playlist_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name,
        description: newPlaylistDescription().trim() || undefined,
        clipIds: [props.clip.id],
        mode: 'curated',
        createdAt: new Date().toISOString()
      };

      await savePlaylist(newPlaylist);
      props.onAdded(newPlaylist);
    } catch (err) {
      console.error('Failed to create playlist:', err);
      setError('Failed to create playlist');
    } finally {
      setSaving(false);
    }
  }

  function handleSkip() {
    if (props.onSkipped) {
      props.onSkipped();
    }
    props.onClose();
  }

  return (
    <div
      class="fixed inset-0 bg-black/80 flex items-center justify-center z-60 p-4"
      onClick={props.onClose}
    >
      <div
        class="bg-gt-surface rounded-2xl max-w-md w-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div class="p-4 border-b border-white/10">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-bold text-green-400">Clip Created!</h3>
            <button
              class="p-2 rounded-lg hover:bg-white/10 transition-colors"
              onClick={props.onClose}
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          </div>
          <p class="text-sm text-white/60 mt-1">
            "{props.clip.title}" was created successfully
          </p>
        </div>

        {/* Content */}
        <div class="p-4">
          <p class="text-white/80 mb-4">Add to playlist?</p>

          {/* Error message */}
          <Show when={error()}>
            <div class="mb-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 text-sm">
              {error()}
            </div>
          </Show>

          <Show when={loading()}>
            <div class="flex items-center justify-center py-8">
              <div class="spinner" />
            </div>
          </Show>

          <Show when={!loading()}>
            {/* Existing playlists */}
            <Show when={playlists().length > 0 && !showCreateNew()}>
              <div class="space-y-2 mb-4 max-h-48 overflow-auto">
                <For each={playlists()}>
                  {(playlist) => (
                    <label
                      class={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
                        selectedPlaylistId() === playlist.id
                          ? 'bg-gt-primary/20 border border-gt-primary/50'
                          : 'bg-white/5 hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      <input
                        type="radio"
                        name="playlist"
                        value={playlist.id}
                        checked={selectedPlaylistId() === playlist.id}
                        onChange={() => setSelectedPlaylistId(playlist.id)}
                        class="w-4 h-4 accent-gt-primary"
                      />
                      <div class="flex-1 min-w-0">
                        <div class="font-medium truncate">{playlist.name}</div>
                        <div class="text-xs text-white/40">
                          {playlist.clipIds.length} clip{playlist.clipIds.length !== 1 ? 's' : ''}
                        </div>
                      </div>
                    </label>
                  )}
                </For>
              </div>
            </Show>

            {/* Divider */}
            <Show when={playlists().length > 0 && !showCreateNew()}>
              <div class="flex items-center gap-4 my-4">
                <div class="flex-1 h-px bg-white/10" />
                <span class="text-xs text-white/40">or</span>
                <div class="flex-1 h-px bg-white/10" />
              </div>
            </Show>

            {/* Create new toggle/form */}
            <Show when={!showCreateNew()}>
              <button
                class="w-full p-3 bg-white/5 rounded-lg hover:bg-white/10 transition-colors text-left flex items-center gap-3"
                onClick={() => setShowCreateNew(true)}
              >
                <svg class="w-5 h-5 text-gt-primary" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                </svg>
                <span>Create New Playlist</span>
              </button>
            </Show>

            {/* Create new form */}
            <Show when={showCreateNew()}>
              <div class="space-y-3 p-4 bg-white/5 rounded-lg">
                <div>
                  <label class="block text-sm text-white/60 mb-1">Name *</label>
                  <input
                    type="text"
                    placeholder="My Playlist"
                    class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
                    value={newPlaylistName()}
                    onInput={(e) => setNewPlaylistName(e.currentTarget.value)}
                    autofocus
                  />
                </div>
                <div>
                  <label class="block text-sm text-white/60 mb-1">Description</label>
                  <input
                    type="text"
                    placeholder="Optional description..."
                    class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
                    value={newPlaylistDescription()}
                    onInput={(e) => setNewPlaylistDescription(e.currentTarget.value)}
                  />
                </div>
                <div class="flex gap-2 pt-2">
                  <button
                    class="flex-1 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                    onClick={() => setShowCreateNew(false)}
                  >
                    Cancel
                  </button>
                  <button
                    class="flex-1 px-4 py-2 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    onClick={handleCreateAndAdd}
                    disabled={saving() || !newPlaylistName().trim()}
                  >
                    {saving() ? 'Creating...' : 'Create & Add'}
                  </button>
                </div>
              </div>
            </Show>
          </Show>
        </div>

        {/* Footer */}
        <Show when={!showCreateNew()}>
          <div class="p-4 border-t border-white/10 flex gap-3">
            <button
              class="flex-1 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
              onClick={handleSkip}
            >
              Skip
            </button>
            <button
              class="flex-1 px-4 py-2 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={handleAddToExisting}
              disabled={saving() || !selectedPlaylistId()}
            >
              {saving() ? 'Adding...' : 'Add to Selected'}
            </button>
          </div>
        </Show>
      </div>
    </div>
  );
};

export default AddToPlaylistModal;
