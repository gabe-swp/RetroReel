import { Component, Show, createSignal, onMount, onCleanup } from 'solid-js';
import { PlaylistPicker, Player, RomImporter, ClipEditor, RomLibrary, PlaylistCreator, ClipLibrary, SyncManager, ExtraTools, MemoryProfilesViewer } from '@/components';
import KeyBindingsEditor from '@/components/KeyBindingsEditor';
import AdminDashboard from '@/components/AdminDashboard';
import ContentLibrary from '@/components/ContentLibrary';
import AuthHeader from '@/components/AuthHeader';
import RoomBrowser from '@/components/RoomBrowser';
import RoomLobby from '@/components/RoomLobby';
import RoomScoreboard from '@/components/RoomScoreboard';
import { useClips, usePlaylists, useStorageInit } from '@/hooks';
import { syncRomsFromOPFS } from '@/core';
import { clearClipsAndPlaylists, getPreferences, savePreferences, deletePlaylist, listRoms, listSaveStates, checkStoragePersistence, getAllClips } from '@/storage';
import { isServerAvailable, authState, initializeAuth, uploadLocalPlaylists } from '@/services';
import {
  Room,
  RoomPlaylist,
  currentRoomSignal,
  currentPlaylistSignal,
  onRoomEvent,
  nextClip,
  leaveRoom,
  disconnectAndClearState,
  isHost,
  pauseGame,
  resumeGame,
  skipClip,
  getCurrentUserId,
} from '@/services/roomService';
import type { Playlist } from '@/types';

type AppView = 'home' | 'player' | 'import' | 'editor' | 'clips';

const App: Component = () => {
  const [view, setView] = createSignal<AppView>('home');
  const [selectedPlaylist, setSelectedPlaylist] = createSignal<string | null>(null);
  const [randomMode, setRandomMode] = createSignal(false);
  const [showImporter, setShowImporter] = createSignal(false);
  const [showLibrary, setShowLibrary] = createSignal(false);
  const [showPlaylistCreator, setShowPlaylistCreator] = createSignal(false);
  const [editingPlaylistId, setEditingPlaylistId] = createSignal<string | null>(null);
  const [showClipLibrary, setShowClipLibrary] = createSignal(false);
  const [showSyncManager, setShowSyncManager] = createSignal(false);
  const [showContentLibrary, setShowContentLibrary] = createSignal(false);
  const [showExtraTools, setShowExtraTools] = createSignal(false);
  const [showKeyBindings, setShowKeyBindings] = createSignal(false);
  const [showAdminDashboard, setShowAdminDashboard] = createSignal(false);
  const [showMemoryProfiles, setShowMemoryProfiles] = createSignal(false);
  const [serverConnected, setServerConnected] = createSignal<boolean | null>(null);

  // Room state
  const [showRoomBrowser, setShowRoomBrowser] = createSignal(false);
  const [showRoomLobby, setShowRoomLobby] = createSignal(false);
  const [showRoomScoreboard, setShowRoomScoreboard] = createSignal(false);
  const [roomMode, setRoomMode] = createSignal(false);
  const [roomWaiting, setRoomWaiting] = createSignal(false);
  const [roomPaused, setRoomPaused] = createSignal(false);
  const [roomClipIndex, setRoomClipIndex] = createSignal(0);
  const currentRoom = currentRoomSignal;
  const currentPlaylist = currentPlaylistSignal;

  // Check if current user is admin
  const isAdmin = () => authState().user?.isAdmin ?? false;

  const storage = useStorageInit();
  const { clips, refetch: refetchClips } = useClips();
  const { playlists, refetch: refetchPlaylists } = usePlaylists();

  // Initialize storage on mount and sync ROMs
  onMount(async () => {
    console.log('GameTok initializing...');
    console.log(`Origin: ${window.location.origin}`);
    console.log(`Secure context: ${window.isSecureContext}`);

    // Initialize auth from stored token
    await initializeAuth();

    // Listen for custom events from AuthHeader dropdown
    const handleOpenAdmin = () => setShowAdminDashboard(true);
    const handleOpenSync = () => setShowSyncManager(true);
    window.addEventListener('open-admin-dashboard', handleOpenAdmin);
    window.addEventListener('open-sync-manager', handleOpenSync);

    // Listen for room events
    const unsubscribeRoom = onRoomEvent((event, data) => {
      console.log('Room event:', event, data);

      if (event === 'all-finished' && roomMode()) {
        // All players finished clip - auto-advance if host
        if (isHost()) {
          console.log('[App] All finished, auto-advancing to next clip');
          // Small delay to ensure all clients have received the event
          setTimeout(async () => {
            try {
              await nextClip();
            } catch (err) {
              console.error('[App] Failed to auto-advance:', err);
              // Fall back to showing waiting UI
              setRoomWaiting(true);
            }
          }, 500);
        } else {
          // Non-host shows waiting UI briefly
          setRoomWaiting(true);
        }
      } else if (event === 'clip-started' && roomMode()) {
        // Next clip starting
        const eventData = data as { clipIndex?: number };
        if (typeof eventData.clipIndex === 'number') {
          setRoomClipIndex(eventData.clipIndex);
        }
        setRoomWaiting(false);
      } else if (event === 'game-finished') {
        // Game complete - show scoreboard
        setRoomMode(false);
        setRoomWaiting(false);
        setView('home');
        setShowRoomScoreboard(true);
      } else if (event === 'room-closed') {
        // Room was closed
        setShowRoomLobby(false);
        setShowRoomScoreboard(false);
        setRoomMode(false);
        setRoomWaiting(false);
        setRoomPaused(false);
        setView('home');
        showToast('Room was closed');
      } else if (event === 'paused') {
        // Game was paused by host
        setRoomPaused(true);
        const eventData = data as { pausedBy?: string };
        if (eventData.pausedBy) {
          showToast(`Game paused by ${eventData.pausedBy}`);
        }
      } else if (event === 'resumed') {
        // Game was resumed by host
        setRoomPaused(false);
        const eventData = data as { resumedBy?: string };
        if (eventData.resumedBy) {
          showToast(`Game resumed by ${eventData.resumedBy}`);
        }
      }
    });

    onCleanup(() => {
      window.removeEventListener('open-admin-dashboard', handleOpenAdmin);
      window.removeEventListener('open-sync-manager', handleOpenSync);
      unsubscribeRoom();
      // Fully disconnect and clear state on app unmount
      disconnectAndClearState();
    });

    const initResult = await storage.init();
    console.log('Storage init:', initResult ? 'success' : 'failed');

    // Check storage persistence and show diagnostics
    const persistenceInfo = await checkStoragePersistence();
    console.log(`Storage persistence: ${persistenceInfo.persisted ? 'PERSISTENT' : 'NOT PERSISTENT'}`);
    if (!persistenceInfo.persisted) {
      console.warn('Browser may clear data under storage pressure. Consider adding to home screen.');
    }

    // List existing local files
    const localRoms = await listRoms();
    const localStates = await listSaveStates();
    console.log(`Local OPFS files: ${localRoms.length} ROMs, ${localStates.length} save states`);

    if (localRoms.length === 0 && persistenceInfo.usage > 0) {
      console.warn('Storage shows usage but no ROMs found - possible origin mismatch or data cleared');
    }

    // Check if server is available
    const serverAvailable = await isServerAvailable();
    setServerConnected(serverAvailable);
    console.log(`Server: ${serverAvailable ? 'connected' : 'not available'}`);

    // Sync any orphaned ROM files (OPFS files without IndexedDB metadata)
    await syncRomsFromOPFS();

    // One-time cleanup of sample data (check preference flag)
    const prefs = await getPreferences();
    console.log(`Preferences loaded: sampleDataCleared=${prefs?.sampleDataCleared ?? 'undefined'}`);

    if (!prefs?.sampleDataCleared) {
      const existingClips = await getAllClips();

      // Only clear if there's no real data (fresh install scenario)
      if (localRoms.length === 0 && existingClips.length === 0) {
        console.log('Fresh install detected - clearing any sample data');
        await clearClipsAndPlaylists();
      } else {
        console.log('Existing data found - skipping sample data cleanup');
        console.log(`   ROMs: ${localRoms.length}, Clips: ${existingClips.length}`);
      }

      // Always set the flag to prevent this check on future loads
      const defaultPrefs = {
        volume: 1,
        autoAdvance: true,
        showTimer: true,
        showClipInfo: true,
        preferredSystems: [],
        ...prefs,
        sampleDataCleared: true,
      };
      await savePreferences(defaultPrefs);
      refetchClips();
      refetchPlaylists();
    }

    console.log('GameTok ready');
  });

  function handleSyncComplete() {
    refetchClips();
    refetchPlaylists();
    // Re-check server status
    isServerAvailable().then(setServerConnected);
  }

  function handlePlaylistSelect(playlistId: string) {
    setSelectedPlaylist(playlistId);
    setRandomMode(false);
    setView('player');
  }

  function handleRandomPlay() {
    setSelectedPlaylist(null);
    setRandomMode(true);
    setView('player');
  }

  async function handleExit() {
    // If in room mode, leave the room
    if (roomMode()) {
      try {
        await leaveRoom();
      } catch (err) {
        console.error('Error leaving room:', err);
      }
      setRoomMode(false);
      setRoomWaiting(false);
      setRoomPaused(false);
      setRoomClipIndex(0);
    }

    setView('home');
    setSelectedPlaylist(null);
    setRandomMode(false);
    refetchClips();
    refetchPlaylists();
  }

  function handleImportComplete() {
    refetchClips();
  }

  function handleClipCreated() {
    refetchClips();
    refetchPlaylists();
  }

  function handleOpenPlaylistCreator(playlistId?: string) {
    setEditingPlaylistId(playlistId || null);
    setShowPlaylistCreator(true);
  }

  function handlePlaylistSaved(_playlist: Playlist) {
    setShowPlaylistCreator(false);
    setEditingPlaylistId(null);
    refetchPlaylists();
  }

  function handleClosePlaylistCreator() {
    setShowPlaylistCreator(false);
    setEditingPlaylistId(null);
  }

  async function handleDeletePlaylist(playlistId: string) {
    try {
      await deletePlaylist(playlistId);
      refetchPlaylists();
    } catch (err) {
      console.error('Failed to delete playlist:', err);
    }
  }

  // Toast state for upload feedback
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  function showToast(message: string) {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  }

  // Room handlers
  function handleJoinRoom(_room: Room, _playlist: RoomPlaylist) {
    setShowRoomBrowser(false);
    setShowRoomLobby(true);
  }

  function handleRoomGameStart(clipIndex: number) {
    setShowRoomLobby(false);
    setRoomMode(true);
    setRoomWaiting(false);
    setRoomClipIndex(clipIndex);
    // Don't set selectedPlaylist - Player will use currentPlaylistSignal
    setView('player');
  }

  function handleLeaveRoom() {
    setShowRoomLobby(false);
    setShowRoomScoreboard(false);
    setRoomMode(false);
    setRoomWaiting(false);
    setRoomPaused(false);
    setRoomClipIndex(0);
    setView('home');
  }

  function handleLeaveScoreboard() {
    setShowRoomScoreboard(false);
    setView('home');
  }

  // Handle room next clip (host only)
  async function handleRoomNextClip() {
    if (!roomMode() || !isHost()) return;

    try {
      await nextClip();
      setRoomWaiting(false);
    } catch (err) {
      console.error('Failed to advance clip:', err);
    }
  }

  // Handle room pause (host only)
  async function handleRoomPause() {
    if (!roomMode() || !isHost()) return;

    try {
      await pauseGame();
    } catch (err) {
      console.error('Failed to pause game:', err);
    }
  }

  // Handle room resume (host only)
  async function handleRoomResume() {
    if (!roomMode() || !isHost()) return;

    try {
      await resumeGame();
    } catch (err) {
      console.error('Failed to resume game:', err);
    }
  }

  // Handle room skip (host only)
  async function handleRoomSkip() {
    if (!roomMode() || !isHost()) return;

    try {
      await skipClip();
      setRoomWaiting(false);
      setRoomPaused(false);
    } catch (err) {
      console.error('Failed to skip clip:', err);
    }
  }

  async function handleUploadPlaylist(playlistId: string) {
    // Check if server is available
    const available = await isServerAvailable();
    if (!available) {
      showToast('Server not available');
      return;
    }

    // Check if user is logged in
    if (!authState().user) {
      showToast('Please log in to upload');
      return;
    }

    try {
      showToast('Uploading playlist...');
      const result = await uploadLocalPlaylists([playlistId]);

      if (result.success) {
        if (result.playlistsUploaded > 0) {
          showToast('Playlist uploaded successfully!');
        } else if (result.playlistsSkipped > 0) {
          showToast('Playlist already exists on server');
        }
      } else {
        const errorMsg = result.errors[0]?.error || 'Upload failed';
        showToast(`Error: ${errorMsg}`);
      }
    } catch (err) {
      console.error('Failed to upload playlist:', err);
      showToast('Failed to upload playlist');
    }
  }

  return (
    <div class="min-h-screen bg-gt-dark text-white">
      {/* Loading state */}
      <Show when={!storage.initialized()}>
        <div class="fixed inset-0 flex items-center justify-center bg-gt-dark">
          <div class="text-center">
            <div class="spinner mx-auto mb-4" />
            <p class="text-white/60">Initializing GameTok...</p>
          </div>
        </div>
      </Show>

      {/* Storage error */}
      <Show when={storage.error()}>
        <div class="fixed inset-0 flex items-center justify-center bg-gt-dark p-4">
          <div class="max-w-md text-center">
            <Show
              when={storage.error() === 'HTTPS_REQUIRED'}
              fallback={
                <>
                  <div class="text-6xl mb-4">Warning</div>
                  <h1 class="text-xl font-bold mb-2">Storage Error</h1>
                  <p class="text-white/60 mb-4">{storage.error()}</p>
                  <p class="text-sm text-white/40">
                    GameTok requires IndexedDB and OPFS support. Please try a different browser.
                  </p>
                </>
              }
            >
              <div class="text-6xl mb-4">Lock</div>
              <h1 class="text-xl font-bold mb-2">HTTPS Required</h1>
              <p class="text-white/60 mb-4">
                GameTok requires a secure connection (HTTPS) to store ROMs and save states.
              </p>
              <div class="text-left bg-white/5 rounded-lg p-4 mb-4">
                <p class="text-sm text-white/80 mb-2">To fix this, either:</p>
                <ol class="text-sm text-white/60 list-decimal list-inside space-y-2">
                  <li>Access via <strong>localhost</strong> on the host machine</li>
                  <li>Deploy with HTTPS (using Caddy, as in DEPLOY.md)</li>
                  <li>Use a browser that doesn't require secure context for OPFS (rare)</li>
                </ol>
              </div>
              <p class="text-xs text-white/40">
                Current URL: {window.location.href}
              </p>
            </Show>
          </div>
        </div>
      </Show>

      {/* Main content */}
      <Show when={storage.initialized() && !storage.error()}>
        {/* Home / Playlist Picker */}
        <Show when={view() === 'home'}>
          {/* Auth Header - Login status and user menu */}
          <AuthHeader
            serverConnected={serverConnected()}
            onAuthChange={handleSyncComplete}
          />

          <div class="relative">
            <PlaylistPicker
              playlists={playlists() ?? []}
              clips={clips() ?? []}
              onSelect={handlePlaylistSelect}
              onRandomPlay={handleRandomPlay}
              onEdit={handleOpenPlaylistCreator}
              onDelete={handleDeletePlaylist}
              onUpload={handleUploadPlaylist}
            />

            {/* Management buttons - Mobile-friendly grid layout */}
            <div class="fixed bottom-16 left-0 right-0 px-4 sm:bottom-20 sm:left-1/2 sm:-translate-x-1/2 sm:px-0 sm:max-w-4xl">
              <div class="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-3">
                {/* Row 1: Main actions */}
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                  onClick={() => setShowImporter(true)}
                  title="Import ROMs"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
                  </svg>
                  <span class="hidden sm:inline">Import ROMs</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Import</span>
                </button>
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                  onClick={() => setShowLibrary(true)}
                  title="ROM Library"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z" />
                  </svg>
                  <span class="hidden sm:inline">ROM Library</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">ROMs</span>
                </button>
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                  onClick={() => setView('editor')}
                  title="Create Clip"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
                  </svg>
                  <span class="hidden sm:inline">Create Clip</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Clip</span>
                </button>
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                  onClick={() => setShowClipLibrary(true)}
                  title="Clip Library"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z" />
                  </svg>
                  <span class="hidden sm:inline">Clip Library</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Clips</span>
                </button>

                {/* Row 2: Secondary actions */}
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-gt-primary/80 rounded-lg hover:bg-gt-primary transition-colors"
                  onClick={() => handleOpenPlaylistCreator()}
                  title="Create Playlist"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z" />
                  </svg>
                  <span class="hidden sm:inline">Create Playlist</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Playlist</span>
                </button>
                <Show when={authState().isAuthenticated && serverConnected()}>
                  <button
                    class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-indigo-600/80 rounded-lg hover:bg-indigo-600 transition-colors"
                    onClick={() => setShowRoomBrowser(true)}
                    title="Multiplayer Rooms"
                  >
                    <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
                    </svg>
                    <span class="hidden sm:inline">Multiplayer</span>
                    <span class="text-[10px] sm:hidden mt-1 block truncate">Rooms</span>
                  </button>
                </Show>
                <button
                  class={`mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 rounded-lg transition-colors ${
                    serverConnected()
                      ? 'bg-green-600/80 hover:bg-green-600'
                      : 'bg-white/10 hover:bg-white/20'
                  }`}
                  onClick={() => setShowSyncManager(true)}
                  title="Server Sync"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z" />
                  </svg>
                  <span class="hidden sm:inline">Server Sync</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Sync</span>
                  <Show when={serverConnected() !== null}>
                    <span
                      class={`hidden sm:inline-block w-2 h-2 rounded-full ${
                        serverConnected() ? 'bg-green-400' : 'bg-red-400'
                      }`}
                    />
                  </Show>
                </button>
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-blue-600/80 rounded-lg hover:bg-blue-600 transition-colors"
                  onClick={() => setShowContentLibrary(true)}
                  title="Content Library - Browse and selectively sync content"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z" />
                  </svg>
                  <span class="hidden sm:inline">Content Library</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Library</span>
                </button>
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-gt-secondary/80 rounded-lg hover:bg-gt-secondary transition-colors"
                  onClick={() => setShowExtraTools(true)}
                  title="Extra Tools"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z" />
                  </svg>
                  <span class="hidden sm:inline">Extra Tools</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Tools</span>
                </button>
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                  onClick={() => setShowKeyBindings(true)}
                  title="Key Bindings"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z" />
                  </svg>
                  <span class="hidden sm:inline">Key Bindings</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Keys</span>
                </button>
                <button
                  class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-purple-600/80 rounded-lg hover:bg-purple-600 transition-colors"
                  onClick={() => setShowMemoryProfiles(true)}
                  title="Memory Profiles"
                >
                  <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M15 9H9v6h6V9zm-2 4h-2v-2h2v2zm8-2V9h-2V7c0-1.1-.9-2-2-2h-2V3h-2v2h-2V3H9v2H7c-1.1 0-2 .9-2 2v2H3v2h2v2H3v2h2v2c0 1.1.9 2 2 2h2v2h2v-2h2v2h2v-2h2c1.1 0 2-.9 2-2v-2h2v-2h-2v-2h2zm-4 6H7V7h10v10z" />
                  </svg>
                  <span class="hidden sm:inline">Memory Profiles</span>
                  <span class="text-[10px] sm:hidden mt-1 block truncate">Memory</span>
                </button>

                {/* Admin Dashboard - only visible for admins */}
                <Show when={isAdmin()}>
                  <button
                    class="mobile-action-btn sm:flex sm:items-center sm:gap-2 sm:px-4 sm:py-2 bg-red-600/80 rounded-lg hover:bg-red-600 transition-colors"
                    onClick={() => setShowAdminDashboard(true)}
                    title="Admin Dashboard"
                  >
                    <svg class="w-6 h-6 mx-auto sm:w-5 sm:h-5 sm:mx-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z" />
                    </svg>
                    <span class="hidden sm:inline">Admin</span>
                    <span class="text-[10px] sm:hidden mt-1 block truncate">Admin</span>
                  </button>
                </Show>
              </div>
            </div>
          </div>
        </Show>

        {/* Player */}
        <Show when={view() === 'player'}>
          <Player
            playlistId={roomMode() ? undefined : selectedPlaylist() ?? undefined}
            randomMode={randomMode()}
            roomMode={roomMode()}
            roomClipIndex={roomClipIndex()}
            onExit={handleExit}
          />
        </Show>

        {/* Clip Editor */}
        <Show when={view() === 'editor'}>
          <ClipEditor
            onClipCreated={handleClipCreated}
            onClose={handleExit}
          />
        </Show>
      </Show>

      {/* ROM Importer Modal */}
      <Show when={showImporter()}>
        <RomImporter
          onImportComplete={handleImportComplete}
          onClose={() => setShowImporter(false)}
        />
      </Show>

      {/* ROM Library Modal */}
      <Show when={showLibrary()}>
        <RomLibrary
          onRomsChanged={handleImportComplete}
          onClose={() => setShowLibrary(false)}
        />
      </Show>

      {/* Playlist Creator Modal */}
      <Show when={showPlaylistCreator()}>
        <PlaylistCreator
          editPlaylistId={editingPlaylistId() ?? undefined}
          onSave={handlePlaylistSaved}
          onClose={handleClosePlaylistCreator}
        />
      </Show>

      {/* Clip Library Modal */}
      <Show when={showClipLibrary()}>
        <ClipLibrary
          onClipsChanged={() => {
            refetchClips();
            refetchPlaylists();
          }}
          onClose={() => setShowClipLibrary(false)}
        />
      </Show>

      {/* Sync Manager Modal */}
      <Show when={showSyncManager()}>
        <SyncManager
          onSyncComplete={handleSyncComplete}
          onClose={() => setShowSyncManager(false)}
        />
      </Show>

      {/* Content Library Modal */}
      <Show when={showContentLibrary()}>
        <ContentLibrary
          onSyncComplete={handleSyncComplete}
          onClose={() => setShowContentLibrary(false)}
        />
      </Show>

      {/* Extra Tools Modal */}
      <Show when={showExtraTools()}>
        <ExtraTools
          onImportComplete={() => {
            refetchClips();
            refetchPlaylists();
          }}
          onClose={() => setShowExtraTools(false)}
        />
      </Show>

      {/* Key Bindings Editor Modal */}
      <KeyBindingsEditor
        isOpen={showKeyBindings()}
        onClose={() => setShowKeyBindings(false)}
      />

      {/* Admin Dashboard Modal */}
      <Show when={showAdminDashboard()}>
        <AdminDashboard onClose={() => setShowAdminDashboard(false)} />
      </Show>

      {/* Memory Profiles Viewer Modal */}
      <Show when={showMemoryProfiles()}>
        <MemoryProfilesViewer onClose={() => setShowMemoryProfiles(false)} />
      </Show>

      {/* Room Browser Modal */}
      <Show when={showRoomBrowser()}>
        <RoomBrowser
          playlists={(playlists() ?? []).map(p => ({
            id: p.id,
            name: p.name,
            clipIds: p.clipIds,
          }))}
          onJoinRoom={handleJoinRoom}
          onClose={() => setShowRoomBrowser(false)}
        />
      </Show>

      {/* Room Lobby Modal */}
      <Show when={showRoomLobby()}>
        <RoomLobby
          onGameStart={handleRoomGameStart}
          onLeave={handleLeaveRoom}
        />
      </Show>

      {/* Room Scoreboard Modal */}
      <Show when={showRoomScoreboard()}>
        <RoomScoreboard
          onLeave={handleLeaveScoreboard}
        />
      </Show>

      {/* Room Waiting/Paused Overlay (shows during gameplay when waiting for others or paused) */}
      <Show when={roomMode() && (roomWaiting() || roomPaused())}>
        <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div class="bg-gray-900 rounded-lg p-6 max-w-md w-full mx-4">
            {/* Header */}
            <div class="text-center mb-4">
              <div class="text-2xl font-bold mb-2">
                {roomPaused() ? 'Game Paused' : 'Waiting for Players'}
              </div>
              <Show when={currentRoom()}>
                <div class="text-sm text-gray-400">
                  Clip {roomClipIndex() + 1} of {currentPlaylist()?.clipIds.length || 0}
                </div>
              </Show>
            </div>

            {/* Progress Bar */}
            <Show when={currentRoom() && !roomPaused()}>
              <div class="mb-4">
                <div class="flex items-center justify-between text-xs text-gray-400 mb-1">
                  <span>Progress</span>
                  <span>
                    {currentRoom()?.members.filter(m => m.clipStatus === 'completed' || m.clipStatus === 'failed').length} / {currentRoom()?.members.length} finished
                  </span>
                </div>
                <div class="h-2 bg-gray-700 rounded-full overflow-hidden">
                  <div
                    class="h-full bg-purple-500 transition-all duration-300"
                    style={{
                      width: `${((currentRoom()?.members.filter(m => m.clipStatus === 'completed' || m.clipStatus === 'failed').length || 0) / (currentRoom()?.members.length || 1)) * 100}%`
                    }}
                  />
                </div>
              </div>
            </Show>

            {/* Member List */}
            <Show when={currentRoom()}>
              <div class="bg-gray-800 rounded-lg overflow-hidden mb-4 max-h-64 overflow-y-auto">
                <div class="p-2 bg-gray-700/50 text-xs text-gray-400 font-medium border-b border-gray-700">
                  Room Members
                </div>
                {(() => {
                  const room = currentRoom();
                  if (!room) return null;
                  const userId = getCurrentUserId();
                  // Sort by score descending, then by status
                  const sortedMembers = [...room.members].sort((a, b) => {
                    if (b.score !== a.score) return b.score - a.score;
                    const statusOrder: Record<string, number> = { completed: 0, failed: 1, playing: 2, waiting: 3, disconnected: 4 };
                    return (statusOrder[a.clipStatus] || 5) - (statusOrder[b.clipStatus] || 5);
                  });
                  return sortedMembers.map((member, index) => (
                    <div class={`px-3 py-2 flex items-center gap-2 border-b border-gray-800 last:border-b-0 ${
                      member.userId === userId ? 'bg-purple-900/20' : ''
                    }`}>
                      {/* Rank */}
                      <div class="w-5 text-center text-xs font-mono text-gray-500">
                        #{index + 1}
                      </div>

                      {/* Status Indicator */}
                      <div class={`w-2 h-2 rounded-full ${
                        member.clipStatus === 'completed' ? 'bg-green-500' :
                        member.clipStatus === 'failed' ? 'bg-red-500' :
                        member.clipStatus === 'playing' ? 'bg-blue-500 animate-pulse' :
                        member.clipStatus === 'waiting' ? 'bg-yellow-500' :
                        'bg-gray-500'
                      }`} />

                      {/* Name */}
                      <div class="flex-1 min-w-0">
                        <div class="text-sm text-white truncate flex items-center gap-1">
                          {member.username}
                          {member.userId === userId && (
                            <span class="text-[10px] text-purple-400">(you)</span>
                          )}
                          {member.userId === room.hostUserId && (
                            <span class="text-[10px] text-yellow-400">HOST</span>
                          )}
                        </div>
                      </div>

                      {/* Status Text */}
                      <div class={`text-xs ${
                        member.clipStatus === 'completed' ? 'text-green-400' :
                        member.clipStatus === 'failed' ? 'text-red-400' :
                        member.clipStatus === 'playing' ? 'text-blue-400' :
                        member.clipStatus === 'disconnected' ? 'text-gray-500' :
                        'text-yellow-400'
                      }`}>
                        {member.clipStatus === 'completed' ? 'Done' :
                         member.clipStatus === 'failed' ? 'Failed' :
                         member.clipStatus === 'playing' ? 'Playing' :
                         member.clipStatus === 'disconnected' ? 'DC' :
                         'Waiting'}
                      </div>

                      {/* Score */}
                      <div class="text-sm font-mono text-green-400 w-12 text-right">
                        {member.score}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </Show>

            {/* Host Controls */}
            <Show when={isHost()}>
              <div class="space-y-2">
                <Show when={roomPaused()}>
                  <button
                    onClick={handleRoomResume}
                    class="w-full px-4 py-3 bg-green-600 hover:bg-green-500 rounded-lg text-white font-medium flex items-center justify-center gap-2"
                  >
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5v14l11-7z"/>
                    </svg>
                    Resume Game
                  </button>
                </Show>
                <Show when={!roomPaused()}>
                  <button
                    onClick={handleRoomNextClip}
                    class="w-full px-4 py-3 bg-purple-600 hover:bg-purple-500 rounded-lg text-white font-medium"
                  >
                    Continue to Next Clip
                  </button>
                </Show>
                <div class="flex gap-2">
                  <Show when={!roomPaused()}>
                    <button
                      onClick={handleRoomPause}
                      class="flex-1 px-4 py-2 bg-yellow-600 hover:bg-yellow-500 rounded-lg text-white text-sm flex items-center justify-center gap-2"
                    >
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
                      </svg>
                      Pause
                    </button>
                  </Show>
                  <button
                    onClick={handleRoomSkip}
                    class="flex-1 px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg text-white text-sm flex items-center justify-center gap-2"
                  >
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/>
                    </svg>
                    Skip Clip
                  </button>
                </div>
              </div>
            </Show>

            {/* Non-host message */}
            <Show when={!isHost() && !roomPaused()}>
              <div class="text-center text-gray-400 text-sm">
                Waiting for host to continue...
              </div>
            </Show>
            <Show when={!isHost() && roomPaused()}>
              <div class="text-center text-yellow-400 text-sm">
                Host has paused the game
              </div>
            </Show>
          </div>
        </div>
      </Show>

      {/* Storage info badge */}
      <Show when={storage.initialized() && view() === 'home'}>
        <div class="fixed bottom-4 right-4 text-xs text-white/30 bg-black/50 px-2 py-1 rounded">
          OPFS: {storage.opfsAvailable() ? 'Y' : 'N'} |
          Persistent: {storage.persistent() ? 'Y' : 'N'} |
          Server: {serverConnected() === null ? '?' : serverConnected() ? 'Y' : 'N'} |
          {clips()?.length ?? 0} clips
        </div>
      </Show>

      {/* Toast notification */}
      <Show when={toastMessage()}>
        <div class="fixed bottom-20 left-1/2 -translate-x-1/2 bg-gt-surface px-4 py-2 rounded-lg shadow-lg text-sm z-50 animate-fade-in">
          {toastMessage()}
        </div>
      </Show>
    </div>
  );
};

export default App;
