/**
 * Room Browser - Browse, create, and join multiplayer rooms
 */

import { createSignal, createEffect, onCleanup, onMount, For, Show } from 'solid-js';
import {
  listPublicRooms,
  createRoom,
  joinRoom,
  getRoomByCode,
  connectSocket,
  onRoomEvent,
  isConnectedSignal,
  isConnectingSignal,
  publicRoomsSignal,
  currentRoomSignal,
  Room,
  RoomPlaylist,
} from '../services/roomService';
import { isAuthenticated, getCurrentUser, authState, getToken } from '../services/authService';
import { getServerUrl } from '../services/serverConfig';
import RoomSyncCheck from './RoomSyncCheck';

interface RoomBrowserProps {
  playlists: Array<{ id: string; name: string; clipIds: string[] }>;
  onJoinRoom: (room: Room, playlist: RoomPlaylist) => void;
  onClose: () => void;
}

export default function RoomBrowser(props: RoomBrowserProps) {
  const [view, setView] = createSignal<'browse' | 'create' | 'join'>('browse');
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // Create room form
  const [roomName, setRoomName] = createSignal('');
  const [selectedPlaylist, setSelectedPlaylist] = createSignal('');
  const [isPublic, setIsPublic] = createSignal(true);
  const [maxPlayers, setMaxPlayers] = createSignal(8);

  // Join room form
  const [joinCode, setJoinCode] = createSignal('');

  // Sync check state - show sync dialog before joining
  const [pendingRoom, setPendingRoom] = createSignal<Room | null>(null);
  const [pendingPlaylist, setPendingPlaylist] = createSignal<RoomPlaylist | null>(null);
  const [showSyncCheck, setShowSyncCheck] = createSignal(false);

  const isConnected = isConnectedSignal;
  const isConnecting = isConnectingSignal;
  const publicRooms = publicRoomsSignal;
  const currentRoom = currentRoomSignal;

  let eventUnsubscribe: (() => void) | null = null;

  // Connect to socket on mount
  onMount(() => {
    if (!isAuthenticated()) {
      setError('Please log in to access multiplayer');
      return;
    }

    // Listen for room events
    eventUnsubscribe = onRoomEvent((event, data) => {
      if (event === 'error') {
        setError((data as { error: string }).error);
      }
    });

    // Connect to socket if not already connected
    if (!isConnected()) {
      connectSocket().catch(err => {
        setError(err.message);
      });
    }
  });

  // Cleanup event listener on unmount
  // NOTE: We do NOT disconnect the socket here - it stays connected for room operations
  onCleanup(() => {
    if (eventUnsubscribe) {
      eventUnsubscribe();
      eventUnsubscribe = null;
    }
  });

  // Load rooms when connected
  createEffect(() => {
    if (isConnected()) {
      refreshRooms();
    }
  });

  async function refreshRooms() {
    console.log('[RoomBrowser] refreshRooms called');
    try {
      setLoading(true);
      setError(null);
      const rooms = await listPublicRooms();
      console.log('[RoomBrowser] Got rooms:', rooms.length);
    } catch (err) {
      console.error('[RoomBrowser] refreshRooms error:', err);
      setError(err instanceof Error ? err.message : 'Failed to load rooms');
    } finally {
      setLoading(false);
    }
  }

  // Create room and initiate sync check
  async function handleCreateRoom() {
    console.log('[RoomBrowser] handleCreateRoom called');

    if (!selectedPlaylist()) {
      setError('Please select a playlist');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const user = getCurrentUser();
      const playlist = props.playlists.find(p => p.id === selectedPlaylist());

      if (!playlist) {
        setError('Playlist not found');
        setLoading(false);
        return;
      }

      console.log('[RoomBrowser] Creating room with playlist:', playlist.id);

      // Create room
      const room = await createRoom({
        name: roomName() || `${user?.username || 'Player'}'s Room`,
        playlistId: selectedPlaylist(),
        isPublic: isPublic(),
        maxPlayers: maxPlayers(),
      });

      console.log('[RoomBrowser] Room created:', room.code);

      // Show sync check for host as well
      console.log('[RoomBrowser] Setting pending room and playlist, showing sync check');
      setPendingRoom(room);
      setPendingPlaylist({
        id: playlist.id,
        name: playlist.name,
        clipIds: playlist.clipIds,
        mode: 'curated',
      });
      setShowSyncCheck(true);
      console.log('[RoomBrowser] showSyncCheck set to true, pendingRoom:', room.code, 'pendingPlaylist:', playlist.name);
    } catch (err) {
      console.error('[RoomBrowser] handleCreateRoom error:', err);
      setError(err instanceof Error ? err.message : 'Failed to create room');
    } finally {
      setLoading(false);
    }
  }

  // Join room by code and initiate sync check
  async function handleJoinByCode() {
    const code = joinCode().toUpperCase().trim();
    console.log('[RoomBrowser] handleJoinByCode called with code:', code);

    if (!code || code.length !== 6) {
      setError('Please enter a valid 6-character room code');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const { room, playlist } = await getRoomByCode(code);
      console.log('[RoomBrowser] Got room by code:', room.code, 'playlist:', playlist?.name);

      if (!playlist) {
        setError('Room playlist not found');
        setLoading(false);
        return;
      }

      // Show sync check before actually joining
      setPendingRoom(room);
      setPendingPlaylist(playlist);
      setShowSyncCheck(true);
    } catch (err) {
      console.error('[RoomBrowser] handleJoinByCode error:', err);
      setError(err instanceof Error ? err.message : 'Failed to get room info');
    } finally {
      setLoading(false);
    }
  }

  // Join room from browse list
  async function handleJoinRoom(room: Room) {
    console.log('[RoomBrowser] handleJoinRoom called for room:', room.code);

    try {
      setLoading(true);
      setError(null);

      const { playlist } = await getRoomByCode(room.code);
      console.log('[RoomBrowser] Got playlist for room:', playlist?.name);

      if (!playlist) {
        setError('Room playlist not found');
        setLoading(false);
        return;
      }

      // Show sync check before actually joining
      setPendingRoom(room);
      setPendingPlaylist(playlist);
      setShowSyncCheck(true);
    } catch (err) {
      console.error('[RoomBrowser] handleJoinRoom error:', err);
      setError(err instanceof Error ? err.message : 'Failed to get room info');
    } finally {
      setLoading(false);
    }
  }

  // Called when sync check is complete and user is ready to join
  async function handleSyncComplete() {
    const room = pendingRoom();
    const playlist = pendingPlaylist();

    console.log('[RoomBrowser] handleSyncComplete called, room:', room?.code, 'playlist:', playlist?.name);

    if (!room || !playlist) {
      console.warn('[RoomBrowser] handleSyncComplete: No pending room/playlist');
      setShowSyncCheck(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Check if we're already in this room (host case after creating)
      const current = currentRoom();
      const isAlreadyInRoom = current?.id === room.id;

      console.log('[RoomBrowser] Already in room:', isAlreadyInRoom, 'current:', current?.code);

      if (!isAlreadyInRoom) {
        // Join the room
        console.log('[RoomBrowser] Joining room:', room.code);
        await joinRoom(room.code);
        console.log('[RoomBrowser] Successfully joined room');
      }

      // Success - close browser and notify parent
      setShowSyncCheck(false);
      setPendingRoom(null);
      setPendingPlaylist(null);
      console.log('[RoomBrowser] Calling onJoinRoom callback');
      props.onJoinRoom(room, playlist);
    } catch (err) {
      console.error('[RoomBrowser] handleSyncComplete error:', err);
      setError(err instanceof Error ? err.message : 'Failed to join room');
      setShowSyncCheck(false);
    } finally {
      setLoading(false);
    }
  }

  // Cancel sync check
  function handleSyncCancel() {
    setPendingRoom(null);
    setPendingPlaylist(null);
    setShowSyncCheck(false);
  }

  // Admin: Clear all rooms
  const isAdmin = () => authState().user?.isAdmin ?? false;

  async function handleClearAllRooms() {
    if (!confirm('Are you sure you want to delete ALL rooms? This cannot be undone.')) {
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const token = getToken();
      if (!token) {
        setError('Not authenticated');
        setLoading(false);
        return;
      }

      const response = await fetch(`${getServerUrl()}/api/admin/rooms`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      const result = await response.json();

      if (response.ok) {
        console.log('[RoomBrowser] Cleared rooms:', result);
        // Refresh the room list
        await refreshRooms();
      } else {
        setError(result.error || 'Failed to clear rooms');
      }
    } catch (err) {
      console.error('[RoomBrowser] Clear rooms error:', err);
      setError(err instanceof Error ? err.message : 'Failed to clear rooms');
    } finally {
      setLoading(false);
    }
  }

  // Use Show for conditional rendering (SolidJS doesn't re-run component body on signal changes)
  return (
    <Show
      when={showSyncCheck() && pendingRoom() && pendingPlaylist()}
      fallback={
    <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div class="bg-gray-900 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div class="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 class="text-xl font-bold text-white">Multiplayer Rooms</h2>
          <button
            onClick={props.onClose}
            class="text-gray-400 hover:text-white text-2xl"
          >
            &times;
          </button>
        </div>

        {/* Tab Navigation */}
        <div class="flex border-b border-gray-700">
          <button
            onClick={() => { setView('browse'); setError(null); }}
            class={`flex-1 py-3 text-center transition-colors ${
              view() === 'browse'
                ? 'text-purple-400 border-b-2 border-purple-400'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Browse Rooms
          </button>
          <button
            onClick={() => { setView('create'); setError(null); }}
            class={`flex-1 py-3 text-center transition-colors ${
              view() === 'create'
                ? 'text-purple-400 border-b-2 border-purple-400'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Create Room
          </button>
          <button
            onClick={() => { setView('join'); setError(null); }}
            class={`flex-1 py-3 text-center transition-colors ${
              view() === 'join'
                ? 'text-purple-400 border-b-2 border-purple-400'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Join by Code
          </button>
        </div>

        {/* Connection Status */}
        <div class="px-4 pt-3">
          <div class="flex items-center gap-2 text-sm">
            <div class={`w-2 h-2 rounded-full ${
              isConnected() ? 'bg-green-400' : isConnecting() ? 'bg-yellow-400 animate-pulse' : 'bg-red-400'
            }`} />
            <span class="text-gray-400">
              {isConnected() ? 'Connected' : isConnecting() ? 'Connecting...' : 'Disconnected'}
            </span>
          </div>
        </div>

        {/* Error Display */}
        <Show when={error()}>
          <div class="mx-4 mt-3 p-3 bg-red-900/50 border border-red-700 rounded text-red-200 text-sm">
            {error()}
            <button
              onClick={() => setError(null)}
              class="float-right text-red-400 hover:text-red-300"
            >
              &times;
            </button>
          </div>
        </Show>

        {/* Content */}
        <div class="flex-1 overflow-y-auto p-4">
          {/* Browse Rooms */}
          <Show when={view() === 'browse'}>
            <div class="space-y-4">
              <div class="flex items-center justify-between">
                <p class="text-gray-400 text-sm">
                  {publicRooms().length} room{publicRooms().length !== 1 ? 's' : ''} available
                </p>
                <div class="flex gap-2">
                  <Show when={isAdmin()}>
                    <button
                      onClick={handleClearAllRooms}
                      disabled={loading()}
                      class="px-3 py-1 bg-red-700 hover:bg-red-600 rounded text-sm text-white disabled:opacity-50"
                      title="Admin: Delete all rooms"
                    >
                      Clear All
                    </button>
                  </Show>
                  <button
                    onClick={refreshRooms}
                    disabled={loading() || !isConnected()}
                    class="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm text-white disabled:opacity-50"
                  >
                    {loading() ? 'Loading...' : 'Refresh'}
                  </button>
                </div>
              </div>

              <Show when={loading() && publicRooms().length === 0}>
                <div class="text-center py-8 text-gray-400">Loading rooms...</div>
              </Show>

              <Show when={!loading() && publicRooms().length === 0}>
                <div class="text-center py-8 text-gray-400">
                  No public rooms available. Create one!
                </div>
              </Show>

              <div class="space-y-2">
                <For each={publicRooms()}>
                  {(room) => (
                    <div class="p-4 bg-gray-800 rounded-lg flex items-center justify-between hover:bg-gray-750 transition-colors">
                      <div class="flex-1 min-w-0">
                        <div class="font-medium text-white truncate">{room.name}</div>
                        <div class="text-sm text-gray-400 flex items-center gap-2 flex-wrap">
                          <span>{room.members.length}/{room.maxPlayers} players</span>
                          <span class="text-gray-600">|</span>
                          <span class="font-mono text-purple-400">{room.code}</span>
                          <span class="text-gray-600">|</span>
                          <span class={
                            room.status === 'lobby' ? 'text-green-400' :
                            room.status === 'playing' ? 'text-yellow-400' :
                            'text-gray-400'
                          }>
                            {room.status === 'lobby' ? 'In Lobby' :
                             room.status === 'playing' ? 'Playing' :
                             room.status === 'waiting' ? 'Between Clips' :
                             room.status}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => handleJoinRoom(room)}
                        disabled={loading() || room.members.length >= room.maxPlayers || room.status === 'playing'}
                        class="ml-4 px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded text-white disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {room.status === 'playing' ? 'In Game' :
                         room.members.length >= room.maxPlayers ? 'Full' : 'Join'}
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>

          {/* Create Room */}
          <Show when={view() === 'create'}>
            <div class="space-y-4">
              <div>
                <label class="block text-sm text-gray-300 mb-1">Room Name</label>
                <input
                  type="text"
                  value={roomName()}
                  onInput={(e) => setRoomName(e.currentTarget.value)}
                  placeholder="My Awesome Room"
                  class="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label class="block text-sm text-gray-300 mb-1">Playlist *</label>
                <select
                  value={selectedPlaylist()}
                  onChange={(e) => setSelectedPlaylist(e.currentTarget.value)}
                  class="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white focus:outline-none focus:border-purple-500"
                >
                  <option value="">Select a playlist...</option>
                  <For each={props.playlists}>
                    {(playlist) => (
                      <option value={playlist.id}>
                        {playlist.name} ({playlist.clipIds.length} clips)
                      </option>
                    )}
                  </For>
                </select>
                <Show when={props.playlists.length === 0}>
                  <p class="mt-1 text-sm text-yellow-400">
                    No playlists available. Create a playlist first.
                  </p>
                </Show>
              </div>

              <div>
                <label class="block text-sm text-gray-300 mb-1">Max Players</label>
                <select
                  value={maxPlayers()}
                  onChange={(e) => setMaxPlayers(parseInt(e.currentTarget.value))}
                  class="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white focus:outline-none focus:border-purple-500"
                >
                  <option value="2">2 Players</option>
                  <option value="4">4 Players</option>
                  <option value="6">6 Players</option>
                  <option value="8">8 Players</option>
                  <option value="12">12 Players</option>
                  <option value="16">16 Players</option>
                </select>
              </div>

              <div class="flex items-center">
                <input
                  type="checkbox"
                  id="isPublic"
                  checked={isPublic()}
                  onChange={(e) => setIsPublic(e.currentTarget.checked)}
                  class="mr-2 w-4 h-4"
                />
                <label for="isPublic" class="text-gray-300">
                  Public Room (visible in browser)
                </label>
              </div>

              <button
                onClick={handleCreateRoom}
                disabled={loading() || !selectedPlaylist() || !isConnected()}
                class="w-full py-3 bg-purple-600 hover:bg-purple-500 rounded text-white font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading() ? 'Creating...' : 'Create Room'}
              </button>
            </div>
          </Show>

          {/* Join by Code */}
          <Show when={view() === 'join'}>
            <div class="space-y-4">
              <div>
                <label class="block text-sm text-gray-300 mb-1">Room Code</label>
                <input
                  type="text"
                  value={joinCode()}
                  onInput={(e) => setJoinCode(e.currentTarget.value.toUpperCase())}
                  placeholder="ABC123"
                  maxLength={6}
                  class="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white text-center text-2xl font-mono tracking-widest placeholder-gray-500 focus:outline-none focus:border-purple-500 uppercase"
                />
              </div>

              <button
                onClick={handleJoinByCode}
                disabled={loading() || joinCode().length !== 6 || !isConnected()}
                class="w-full py-3 bg-purple-600 hover:bg-purple-500 rounded text-white font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading() ? 'Looking up...' : 'Join Room'}
              </button>

              <p class="text-center text-gray-400 text-sm">
                Ask the room host for the 6-character code
              </p>
            </div>
          </Show>
        </div>
      </div>
    </div>
      }
    >
      <RoomSyncCheck
        room={pendingRoom()!}
        playlist={pendingPlaylist()!}
        onReady={handleSyncComplete}
        onCancel={handleSyncCancel}
      />
    </Show>
  );
}
