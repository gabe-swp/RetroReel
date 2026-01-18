import { Component, createSignal, createEffect, For, Show } from 'solid-js';
import { getToken, authState } from '@/services/authService';

interface AdminUser {
  id: string;
  username: string;
  email: string;
  isAdmin: boolean;
  createdAt: string;
}

interface AdminClip {
  id: string;
  title: string;
  system: string;
  gameName: string;
  ownerUsername: string;
  createdAt: string;
}

interface AdminPlaylist {
  id: string;
  name: string;
  mode: string;
  clipIds: string[];
  ownerUsername: string;
  createdAt: string;
}

interface AdminSaveState {
  id: string;
  fileName: string;
  system: string;
  sizeBytes: number;
  ownerUsername: string;
  createdAt: string;
}

interface Stats {
  users: number;
  clips: number;
  saveStates: number;
  playlists: number;
  totalStorageBytes: number;
}

interface AdminDashboardProps {
  onClose: () => void;
}

type Tab = 'stats' | 'users' | 'clips' | 'playlists' | 'save-states';

const AdminDashboard: Component<AdminDashboardProps> = (props) => {
  const [activeTab, setActiveTab] = createSignal<Tab>('stats');
  const [stats, setStats] = createSignal<Stats | null>(null);
  const [users, setUsers] = createSignal<AdminUser[]>([]);
  const [clips, setClips] = createSignal<AdminClip[]>([]);
  const [playlists, setPlaylists] = createSignal<AdminPlaylist[]>([]);
  const [saveStates, setSaveStates] = createSignal<AdminSaveState[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [confirmDelete, setConfirmDelete] = createSignal<{ type: string; id: string; name: string } | null>(null);

  const serverUrl = localStorage.getItem('gametok-server-url') || '';

  async function fetchWithAuth(endpoint: string, options: RequestInit = {}) {
    const token = getToken();
    const response = await fetch(`${serverUrl}${endpoint}`, {
      ...options,
      headers: {
        ...options.headers,
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Request failed: ${response.status}`);
    }

    return response.json();
  }

  async function loadStats() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWithAuth('/api/admin/stats');
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stats');
    }
    setLoading(false);
  }

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWithAuth('/api/admin/users');
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    }
    setLoading(false);
  }

  async function loadClips() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWithAuth('/api/admin/clips');
      setClips(data.clips);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load clips');
    }
    setLoading(false);
  }

  async function loadPlaylists() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWithAuth('/api/admin/playlists');
      setPlaylists(data.playlists);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load playlists');
    }
    setLoading(false);
  }

  async function loadSaveStates() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWithAuth('/api/admin/save-states');
      setSaveStates(data.saveStates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load save states');
    }
    setLoading(false);
  }

  createEffect(() => {
    const tab = activeTab();
    switch (tab) {
      case 'stats':
        loadStats();
        break;
      case 'users':
        loadUsers();
        break;
      case 'clips':
        loadClips();
        break;
      case 'playlists':
        loadPlaylists();
        break;
      case 'save-states':
        loadSaveStates();
        break;
    }
  });

  async function handleToggleAdmin(userId: string) {
    try {
      await fetchWithAuth(`/api/admin/users/${userId}/toggle-admin`, { method: 'POST' });
      loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    }
  }

  async function handleDelete() {
    const item = confirmDelete();
    if (!item) return;

    try {
      await fetchWithAuth(`/api/admin/${item.type}/${item.id}`, { method: 'DELETE' });
      setConfirmDelete(null);

      // Reload the appropriate list
      switch (item.type) {
        case 'users':
          loadUsers();
          loadStats();
          break;
        case 'clips':
          loadClips();
          loadStats();
          break;
        case 'playlists':
          loadPlaylists();
          loadStats();
          break;
        case 'save-states':
          loadSaveStates();
          loadStats();
          break;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    }
  }

  function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  }

  function formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleDateString();
  }

  return (
    <div class="fixed inset-0 bg-black/90 z-50 overflow-hidden flex flex-col">
      {/* Header */}
      <div class="flex items-center justify-between p-4 border-b border-white/10 bg-gt-surface">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-red-500/20 flex items-center justify-center">
            <svg class="w-5 h-5 text-red-400" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z" />
            </svg>
          </div>
          <div>
            <h1 class="text-xl font-bold">Admin Dashboard</h1>
            <p class="text-sm text-white/50">Manage users, clips, and content</p>
          </div>
        </div>
        <button
          class="control-btn w-10 h-10"
          onClick={props.onClose}
        >
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      {/* Tabs */}
      <div class="flex gap-1 p-2 bg-gt-surface border-b border-white/10 overflow-x-auto">
        <For each={['stats', 'users', 'clips', 'playlists', 'save-states'] as Tab[]}>
          {(tab) => (
            <button
              class={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                activeTab() === tab
                  ? 'bg-gt-primary text-white'
                  : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
              }`}
              onClick={() => setActiveTab(tab)}
            >
              {tab === 'stats' && 'Statistics'}
              {tab === 'users' && `Users (${users().length || '...'})`}
              {tab === 'clips' && `Clips (${clips().length || '...'})`}
              {tab === 'playlists' && `Playlists (${playlists().length || '...'})`}
              {tab === 'save-states' && `Save States (${saveStates().length || '...'})`}
            </button>
          )}
        </For>
      </div>

      {/* Content */}
      <div class="flex-1 overflow-y-auto p-4">
        {/* Error */}
        <Show when={error()}>
          <div class="mb-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400">
            {error()}
          </div>
        </Show>

        {/* Loading */}
        <Show when={loading()}>
          <div class="text-center py-8 text-white/50">Loading...</div>
        </Show>

        {/* Stats Tab */}
        <Show when={activeTab() === 'stats' && stats() && !loading()}>
          <div class="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div class="bg-white/5 rounded-xl p-4">
              <div class="text-3xl font-bold text-gt-primary">{stats()!.users}</div>
              <div class="text-sm text-white/50 mt-1">Users</div>
            </div>
            <div class="bg-white/5 rounded-xl p-4">
              <div class="text-3xl font-bold text-gt-accent">{stats()!.clips}</div>
              <div class="text-sm text-white/50 mt-1">Clips</div>
            </div>
            <div class="bg-white/5 rounded-xl p-4">
              <div class="text-3xl font-bold text-blue-400">{stats()!.saveStates}</div>
              <div class="text-sm text-white/50 mt-1">Save States</div>
            </div>
            <div class="bg-white/5 rounded-xl p-4">
              <div class="text-3xl font-bold text-purple-400">{stats()!.playlists}</div>
              <div class="text-sm text-white/50 mt-1">Playlists</div>
            </div>
            <div class="bg-white/5 rounded-xl p-4">
              <div class="text-3xl font-bold text-green-400">{formatBytes(stats()!.totalStorageBytes)}</div>
              <div class="text-sm text-white/50 mt-1">Storage</div>
            </div>
          </div>

          <div class="mt-6 p-4 bg-white/5 rounded-xl">
            <h3 class="font-medium mb-3">Quick Actions</h3>
            <div class="flex flex-wrap gap-2">
              <button
                class="px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 text-sm"
                onClick={() => setActiveTab('users')}
              >
                Manage Users
              </button>
              <button
                class="px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 text-sm"
                onClick={() => setActiveTab('clips')}
              >
                Manage Clips
              </button>
              <button
                class="px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 text-sm"
                onClick={loadStats}
              >
                Refresh Stats
              </button>
            </div>
          </div>
        </Show>

        {/* Users Tab */}
        <Show when={activeTab() === 'users' && !loading()}>
          <div class="space-y-2">
            <For each={users()}>
              {(user) => (
                <div class="flex items-center gap-4 p-3 bg-white/5 rounded-lg">
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-medium">{user.username}</span>
                      <Show when={user.isAdmin}>
                        <span class="px-1.5 py-0.5 bg-red-500/20 text-red-400 text-xs rounded">Admin</span>
                      </Show>
                    </div>
                    <div class="text-sm text-white/50 truncate">{user.email}</div>
                    <div class="text-xs text-white/30">Joined {formatDate(user.createdAt)}</div>
                  </div>
                  <div class="flex gap-2">
                    <Show when={user.id !== authState().user?.id}>
                      <button
                        class={`px-3 py-1.5 rounded text-sm ${
                          user.isAdmin
                            ? 'bg-yellow-500/20 text-yellow-400 hover:bg-yellow-500/30'
                            : 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30'
                        }`}
                        onClick={() => handleToggleAdmin(user.id)}
                      >
                        {user.isAdmin ? 'Remove Admin' : 'Make Admin'}
                      </button>
                      <button
                        class="px-3 py-1.5 bg-red-500/20 text-red-400 rounded text-sm hover:bg-red-500/30"
                        onClick={() => setConfirmDelete({ type: 'users', id: user.id, name: user.username })}
                      >
                        Delete
                      </button>
                    </Show>
                    <Show when={user.id === authState().user?.id}>
                      <span class="text-xs text-white/30 px-3 py-1.5">You</span>
                    </Show>
                  </div>
                </div>
              )}
            </For>
            <Show when={users().length === 0}>
              <div class="text-center py-8 text-white/50">No users found</div>
            </Show>
          </div>
        </Show>

        {/* Clips Tab */}
        <Show when={activeTab() === 'clips' && !loading()}>
          <div class="space-y-2">
            <For each={clips()}>
              {(clip) => (
                <div class="flex items-center gap-4 p-3 bg-white/5 rounded-lg">
                  <div class="flex-1 min-w-0">
                    <div class="font-medium truncate">{clip.title}</div>
                    <div class="text-sm text-white/50">
                      {clip.gameName} ({clip.system.toUpperCase()})
                    </div>
                    <div class="text-xs text-white/30">
                      By {clip.ownerUsername} on {formatDate(clip.createdAt)}
                    </div>
                  </div>
                  <button
                    class="px-3 py-1.5 bg-red-500/20 text-red-400 rounded text-sm hover:bg-red-500/30"
                    onClick={() => setConfirmDelete({ type: 'clips', id: clip.id, name: clip.title })}
                  >
                    Delete
                  </button>
                </div>
              )}
            </For>
            <Show when={clips().length === 0}>
              <div class="text-center py-8 text-white/50">No clips found</div>
            </Show>
          </div>
        </Show>

        {/* Playlists Tab */}
        <Show when={activeTab() === 'playlists' && !loading()}>
          <div class="space-y-2">
            <For each={playlists()}>
              {(playlist) => (
                <div class="flex items-center gap-4 p-3 bg-white/5 rounded-lg">
                  <div class="flex-1 min-w-0">
                    <div class="font-medium truncate">{playlist.name}</div>
                    <div class="text-sm text-white/50">
                      {playlist.clipIds.length} clips ({playlist.mode})
                    </div>
                    <div class="text-xs text-white/30">
                      By {playlist.ownerUsername} on {formatDate(playlist.createdAt)}
                    </div>
                  </div>
                  <button
                    class="px-3 py-1.5 bg-red-500/20 text-red-400 rounded text-sm hover:bg-red-500/30"
                    onClick={() => setConfirmDelete({ type: 'playlists', id: playlist.id, name: playlist.name })}
                  >
                    Delete
                  </button>
                </div>
              )}
            </For>
            <Show when={playlists().length === 0}>
              <div class="text-center py-8 text-white/50">No playlists found</div>
            </Show>
          </div>
        </Show>

        {/* Save States Tab */}
        <Show when={activeTab() === 'save-states' && !loading()}>
          <div class="space-y-2">
            <For each={saveStates()}>
              {(state) => (
                <div class="flex items-center gap-4 p-3 bg-white/5 rounded-lg">
                  <div class="flex-1 min-w-0">
                    <div class="font-medium truncate font-mono text-sm">{state.fileName}</div>
                    <div class="text-sm text-white/50">
                      {state.system.toUpperCase()} - {formatBytes(state.sizeBytes)}
                    </div>
                    <div class="text-xs text-white/30">
                      By {state.ownerUsername} on {formatDate(state.createdAt)}
                    </div>
                  </div>
                  <button
                    class="px-3 py-1.5 bg-red-500/20 text-red-400 rounded text-sm hover:bg-red-500/30"
                    onClick={() => setConfirmDelete({ type: 'save-states', id: state.id, name: state.fileName })}
                  >
                    Delete
                  </button>
                </div>
              )}
            </For>
            <Show when={saveStates().length === 0}>
              <div class="text-center py-8 text-white/50">No save states found</div>
            </Show>
          </div>
        </Show>
      </div>

      {/* Delete Confirmation Modal */}
      <Show when={confirmDelete()}>
        <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div class="bg-gt-surface rounded-xl max-w-md w-full p-6">
            <h3 class="text-lg font-bold text-red-400 mb-2">Confirm Delete</h3>
            <p class="text-white/70 mb-4">
              Are you sure you want to delete <strong>{confirmDelete()!.name}</strong>?
              This action cannot be undone.
            </p>
            <div class="flex gap-3">
              <button
                class="flex-1 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20"
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </button>
              <button
                class="flex-1 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600"
                onClick={handleDelete}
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

export default AdminDashboard;
