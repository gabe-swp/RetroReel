import { Component, For, Show, createMemo, createSignal } from 'solid-js';
import type { Playlist, Clip } from '@/types';
import { SYSTEM_NAMES } from '@/types';

interface PlaylistPickerProps {
  playlists: Playlist[];
  clips: Clip[];
  onSelect: (playlistId: string) => void;
  onRandomPlay: () => void;
  onEdit?: (playlistId: string) => void;
  onDelete?: (playlistId: string) => void;
  onUpload?: (playlistId: string) => void;
}

/**
 * Home screen playlist selection
 */
const PlaylistPicker: Component<PlaylistPickerProps> = (props) => {
  const [confirmingDelete, setConfirmingDelete] = createSignal<string | null>(null);
  const clipCount = createMemo(() => props.clips.length);

  const playlistStats = createMemo(() => {
    return props.playlists.map(playlist => {
      const playlistClips = playlist.clipIds
        .map(id => props.clips.find(c => c.id === id))
        .filter((c): c is Clip => c !== undefined);

      const systems = [...new Set(playlistClips.map(c => c.system))];
      const totalDuration = playlistClips.reduce((sum, c) => sum + c.durationSeconds, 0);

      return {
        ...playlist,
        clipCount: playlistClips.length,
        systems,
        totalDuration,
      };
    });
  });

  function formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }

  function handleDeleteClick(e: Event, playlistId: string) {
    e.stopPropagation();
    setConfirmingDelete(playlistId);
  }

  function handleConfirmDelete() {
    const id = confirmingDelete();
    if (id && props.onDelete) {
      props.onDelete(id);
    }
    setConfirmingDelete(null);
  }

  function handleEditClick(e: Event, playlistId: string) {
    e.stopPropagation();
    props.onEdit?.(playlistId);
  }

  function handleUploadClick(e: Event, playlistId: string) {
    e.stopPropagation();
    props.onUpload?.(playlistId);
  }

  return (
    <div class="min-h-screen bg-gt-dark p-4 sm:p-6 pb-40 sm:pb-48">
      {/* Header */}
      <header class="text-center mb-6 sm:mb-8">
        <h1 class="text-3xl sm:text-4xl font-bold text-gradient mb-1 sm:mb-2">GameTok</h1>
        <p class="text-sm sm:text-base text-white/60">Discover games through bite-sized gameplay</p>
      </header>

      {/* Quick start */}
      <div class="max-w-md mx-auto mb-8">
        <button
          class="w-full py-4 px-6 bg-gradient-to-r from-gt-primary to-gt-secondary rounded-xl font-semibold text-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-3"
          onClick={props.onRandomPlay}
        >
          <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" />
          </svg>
          Random Play
          <Show when={clipCount() > 0}>
            <span class="text-sm opacity-70">({clipCount()} clips)</span>
          </Show>
        </button>
      </div>

      {/* Playlists */}
      <div class="max-w-2xl mx-auto">
        <h2 class="text-xl font-semibold mb-4 text-white/80">Playlists</h2>

        <Show
          when={playlistStats().length > 0}
          fallback={
            <div class="text-center py-12 text-white/40">
              <p class="mb-2">No playlists yet</p>
              <p class="text-sm">Add clips and create playlists to get started</p>
            </div>
          }
        >
          <div class="grid gap-4">
            <For each={playlistStats()}>
              {(playlist) => (
                <div class="glass rounded-xl p-4 text-left hover:bg-white/10 transition-colors group relative">
                  {/* Main content row */}
                  <div class="flex items-start gap-3">
                    {/* Play button */}
                    <button
                      class="shrink-0 w-12 h-12 rounded-xl bg-gt-primary/20 hover:bg-gt-primary/40 flex items-center justify-center transition-colors"
                      onClick={() => props.onSelect(playlist.id)}
                      title="Play playlist"
                    >
                      <svg class="w-6 h-6 text-gt-primary" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z"/>
                      </svg>
                    </button>

                    {/* Info - clickable to play */}
                    <button
                      class="flex-1 text-left min-w-0"
                      onClick={() => props.onSelect(playlist.id)}
                    >
                      <h3 class="font-semibold text-lg group-hover:text-gt-accent transition-colors truncate">
                        {playlist.name}
                      </h3>
                      <Show when={playlist.description}>
                        <p class="text-sm text-white/50 mt-0.5 line-clamp-1">{playlist.description}</p>
                      </Show>
                      <div class="flex items-center gap-3 mt-1 text-xs text-white/40">
                        <span>{playlist.clipCount} clips</span>
                        <span class="text-white/20">•</span>
                        <span>{formatDuration(playlist.totalDuration)}</span>
                      </div>
                    </button>

                    {/* Action buttons - always visible */}
                    <div class="shrink-0 flex items-center gap-1">
                      <Show when={props.onUpload}>
                        <button
                          class="p-2 rounded-lg bg-white/5 hover:bg-blue-500/20 transition-colors text-white/50 hover:text-blue-400"
                          onClick={(e) => handleUploadClick(e, playlist.id)}
                          title="Upload to server"
                        >
                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z"/>
                          </svg>
                        </button>
                      </Show>
                      <Show when={props.onEdit}>
                        <button
                          class="p-2 rounded-lg bg-white/5 hover:bg-white/20 transition-colors text-white/50 hover:text-white"
                          onClick={(e) => handleEditClick(e, playlist.id)}
                          title="Edit playlist"
                        >
                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                          </svg>
                        </button>
                      </Show>
                      <Show when={props.onDelete}>
                        <button
                          class="p-2 rounded-lg bg-white/5 hover:bg-red-500/20 transition-colors text-white/50 hover:text-red-400"
                          onClick={(e) => handleDeleteClick(e, playlist.id)}
                          title="Delete playlist"
                        >
                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                          </svg>
                        </button>
                      </Show>
                    </div>
                  </div>

                  {/* Systems and mode indicator row */}
                  <div class="flex items-center gap-2 mt-3 ml-15 pl-0.5">
                    <For each={playlist.systems.slice(0, 4)}>
                      {(system) => (
                        <span class={`system-badge ${system} text-[10px] px-1.5 py-0.5`}>
                          {SYSTEM_NAMES[system]}
                        </span>
                      )}
                    </For>
                    <Show when={playlist.systems.length > 4}>
                      <span class="text-xs text-white/30">+{playlist.systems.length - 4}</span>
                    </Show>
                    <span class="text-white/10">|</span>
                    <span class="flex items-center gap-1 text-xs text-white/30">
                      <Show
                        when={playlist.mode === 'random'}
                        fallback={
                          <>
                            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z" />
                            </svg>
                            Curated
                          </>
                        }
                      >
                        <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" />
                        </svg>
                        Shuffle
                      </Show>
                    </span>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>

      {/* Footer hint - hidden on mobile where touch controls are used */}
      <footer class="hidden sm:block text-center mt-12 text-white/30 text-sm">
        <p>Press Space to pause • ← Replay • → Skip</p>
      </footer>

      {/* Delete Confirmation Modal */}
      <Show when={confirmingDelete()}>
        <div
          class="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
          onClick={() => setConfirmingDelete(null)}
        >
          <div
            class="bg-gt-surface rounded-2xl max-w-sm w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 class="text-lg font-bold mb-2">Delete Playlist?</h3>
            <p class="text-white/60 mb-6">
              Are you sure you want to delete this playlist? This action cannot be undone.
            </p>
            <div class="flex gap-3">
              <button
                class="flex-1 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                onClick={() => setConfirmingDelete(null)}
              >
                Cancel
              </button>
              <button
                class="flex-1 px-4 py-2 bg-red-500 rounded-lg hover:bg-red-600 transition-colors"
                onClick={handleConfirmDelete}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
};

export default PlaylistPicker;
