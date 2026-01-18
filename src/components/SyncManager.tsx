import { Component, createSignal, onMount, Show, createEffect } from 'solid-js';
import {
  isServerAvailable,
  checkSyncStatus,
  syncFromServer,
  resetAndSync,
  cancelSync,
  getSyncStatusMessage,
  getUploadableClips,
  uploadLocalClips,
  getUploadablePlaylists,
  uploadLocalPlaylists,
  formatBytes,
  setServerUrl,
  getConfiguredServerUrl,
  // Auth
  initializeAuth,
  logout as authLogout,
  authState,
  type SyncProgress,
  type SyncStatus,
  type SyncResult,
  type UploadResult,
} from '@/services';
import { checkStoragePersistence, listRoms, listSaveStates } from '@/storage/opfs';
import LoginDialog from './LoginDialog';
import RegisterDialog from './RegisterDialog';

interface SyncManagerProps {
  onClose?: () => void;
  onSyncComplete?: () => void;
}

type AuthView = 'login' | 'register';

/**
 * Sync Manager UI - Server sync with JWT authentication
 *
 * NOTE: ROMs are NOT synced. Users manage ROMs locally.
 */
const SyncManager: Component<SyncManagerProps> = (props) => {
  // Connection state
  const [serverAvailable, setServerAvailable] = createSignal<boolean | null>(null);
  const [showAuthDialog, setShowAuthDialog] = createSignal<AuthView | null>(null);

  // Server URL
  const [serverUrl, setServerUrlLocal] = createSignal(getConfiguredServerUrl());
  const [showUrlEditor, setShowUrlEditor] = createSignal(false);

  // Sync state
  const [syncStatus, setSyncStatus] = createSignal<SyncStatus | null>(null);
  const [isSyncing, setIsSyncing] = createSignal(false);
  const [progress, setProgress] = createSignal<SyncProgress | null>(null);
  const [lastResult, setLastResult] = createSignal<SyncResult | null>(null);
  const [showResetConfirm, setShowResetConfirm] = createSignal(false);

  // Upload state
  const [isUploading, setIsUploading] = createSignal(false);
  const [uploadProgress, setUploadProgress] = createSignal<SyncProgress | null>(null);
  const [uploadResult, setUploadResult] = createSignal<UploadResult | null>(null);
  const [uploadableCount, setUploadableCount] = createSignal(0);
  const [uploadableWithoutHash, setUploadableWithoutHash] = createSignal(0);
  const [uploadablePlaylistCount, setUploadablePlaylistCount] = createSignal(0);

  // Storage status
  const [storagePersistent, setStoragePersistent] = createSignal<boolean | null>(null);
  const [localFileCount, setLocalFileCount] = createSignal<{ roms: number; states: number }>({ roms: 0, states: 0 });

  // Reactive auth state
  const isLoggedIn = () => authState().isAuthenticated;
  const currentUser = () => authState().user;

  onMount(async () => {
    // Initialize auth from storage
    await initializeAuth();

    // Check storage persistence
    const persistInfo = await checkStoragePersistence();
    setStoragePersistent(persistInfo.persisted);

    // Count local files
    const roms = await listRoms();
    const states = await listSaveStates();
    setLocalFileCount({ roms: roms.length, states: states.length });

    await checkConnection();
  });

  // When auth state changes, refresh sync status
  createEffect(() => {
    if (authState().isAuthenticated && serverAvailable()) {
      refreshSyncStatus();
    }
  });

  async function checkConnection() {
    setServerAvailable(null);
    const available = await isServerAvailable();
    setServerAvailable(available);

    if (available && isLoggedIn()) {
      await refreshSyncStatus();
    }
  }

  async function refreshSyncStatus() {
    if (!isLoggedIn()) return;

    try {
      const status = await checkSyncStatus();
      setSyncStatus(status);

      // Get uploadable clips count
      const uploadable = await getUploadableClips();
      setUploadableCount(uploadable.count);
      setUploadableWithoutHash(uploadable.withoutHash);

      // Get uploadable playlists count
      const uploadablePlaylists = await getUploadablePlaylists();
      setUploadablePlaylistCount(uploadablePlaylists.count);
    } catch (error) {
      if (error instanceof Error && error.message === 'AUTH_REQUIRED') {
        // Token expired - logout
        authLogout();
      }
    }
  }

  function handleAuthSuccess() {
    setShowAuthDialog(null);
    refreshSyncStatus();
  }

  async function handleLogout() {
    authLogout();
    setSyncStatus(null);
  }

  function handleUpdateServerUrl() {
    const currentUrl = getConfiguredServerUrl();
    if (serverUrl() !== currentUrl) {
      setServerUrl(serverUrl());
      // This reloads the page
    }
    setShowUrlEditor(false);
  }

  async function handleSync() {
    setIsSyncing(true);
    setLastResult(null);

    const result = await syncFromServer((p) => {
      setProgress(p);
    });

    setIsSyncing(false);
    setProgress(null);
    setLastResult(result);

    if (result.success) {
      await refreshSyncStatus();
      props.onSyncComplete?.();
    }
  }

  async function handleResetAndSync() {
    setShowResetConfirm(false);
    setIsSyncing(true);
    setLastResult(null);

    const result = await resetAndSync((p) => {
      setProgress(p);
    });

    setIsSyncing(false);
    setProgress(null);
    setLastResult(result);

    if (result.success) {
      await refreshSyncStatus();
      props.onSyncComplete?.();
    }
  }

  function handleCancel() {
    cancelSync();
    setIsSyncing(false);
    setProgress(null);
  }

  async function handleUploadClips() {
    setIsUploading(true);
    setUploadResult(null);

    try {
      // Get all uploadable clips
      const uploadable = await getUploadableClips();

      if (uploadable.count === 0) {
        setUploadResult({
          success: true,
          clipsUploaded: 0,
          statesUploaded: 0,
          clipsSkipped: 0,
          statesSkipped: 0,
          playlistsUploaded: 0,
          playlistsSkipped: 0,
          errors: [],
          totalBytesUploaded: 0,
        });
        setIsUploading(false);
        return;
      }

      // Upload clips with progress (deduplication handled internally)
      const clipIds = uploadable.clips.map(c => c.id);
      const result = await uploadLocalClips(clipIds, (p) => {
        setUploadProgress(p);
      });

      setUploadResult(result);
      await refreshSyncStatus();
    } catch (error) {
      setUploadResult({
        success: false,
        clipsUploaded: 0,
        statesUploaded: 0,
        clipsSkipped: 0,
        statesSkipped: 0,
        playlistsUploaded: 0,
        playlistsSkipped: 0,
        errors: [{ clipId: 'upload', error: error instanceof Error ? error.message : 'Upload failed' }],
        totalBytesUploaded: 0,
      });
    }

    setIsUploading(false);
    setUploadProgress(null);
  }

  async function handleUploadPlaylists() {
    setIsUploading(true);
    setUploadResult(null);

    try {
      // Get all local playlists
      const uploadable = await getUploadablePlaylists();

      if (uploadable.count === 0) {
        setUploadResult({
          success: true,
          clipsUploaded: 0,
          statesUploaded: 0,
          clipsSkipped: 0,
          statesSkipped: 0,
          playlistsUploaded: 0,
          playlistsSkipped: 0,
          errors: [],
          totalBytesUploaded: 0,
        });
        setIsUploading(false);
        return;
      }

      // Upload playlists with progress (deduplication handled internally)
      const playlistIds = uploadable.playlists.map(p => p.id);
      const result = await uploadLocalPlaylists(playlistIds, (p) => {
        setUploadProgress(p);
      });

      setUploadResult(result);
      await refreshSyncStatus();
    } catch (error) {
      setUploadResult({
        success: false,
        clipsUploaded: 0,
        statesUploaded: 0,
        clipsSkipped: 0,
        statesSkipped: 0,
        playlistsUploaded: 0,
        playlistsSkipped: 0,
        errors: [{ clipId: 'upload', error: error instanceof Error ? error.message : 'Upload failed' }],
        totalBytesUploaded: 0,
      });
    }

    setIsUploading(false);
    setUploadProgress(null);
  }

  // Upload ALL local content (clips + playlists) in one operation
  async function handleUploadAll() {
    setIsUploading(true);
    setUploadResult(null);

    const combinedResult: UploadResult = {
      success: true,
      clipsUploaded: 0,
      statesUploaded: 0,
      clipsSkipped: 0,
      statesSkipped: 0,
      playlistsUploaded: 0,
      playlistsSkipped: 0,
      errors: [],
      totalBytesUploaded: 0,
    };

    try {
      // 1. Upload clips first (includes save states)
      const uploadableClips = await getUploadableClips();
      if (uploadableClips.count > 0) {
        const clipIds = uploadableClips.clips.map(c => c.id);
        const clipResult = await uploadLocalClips(clipIds, (p) => {
          setUploadProgress({ ...p, phase: 'uploading-clips' as any });
        });

        combinedResult.clipsUploaded = clipResult.clipsUploaded;
        combinedResult.statesUploaded = clipResult.statesUploaded;
        combinedResult.clipsSkipped = clipResult.clipsSkipped;
        combinedResult.statesSkipped = clipResult.statesSkipped;
        combinedResult.totalBytesUploaded += clipResult.totalBytesUploaded;
        combinedResult.errors.push(...clipResult.errors);
        if (!clipResult.success) combinedResult.success = false;
      }

      // 2. Upload playlists
      const uploadablePlaylists = await getUploadablePlaylists();
      if (uploadablePlaylists.count > 0) {
        const playlistIds = uploadablePlaylists.playlists.map(p => p.id);
        const playlistResult = await uploadLocalPlaylists(playlistIds, (p) => {
          setUploadProgress({ ...p, phase: 'uploading-clips' as any }); // Reuse phase
        });

        combinedResult.playlistsUploaded = playlistResult.playlistsUploaded;
        combinedResult.playlistsSkipped = playlistResult.playlistsSkipped;
        combinedResult.errors.push(...playlistResult.errors);
        if (!playlistResult.success) combinedResult.success = false;
      }

      setUploadResult(combinedResult);
      await refreshSyncStatus();
    } catch (error) {
      combinedResult.success = false;
      combinedResult.errors.push({ clipId: 'upload', error: error instanceof Error ? error.message : 'Upload failed' });
      setUploadResult(combinedResult);
    }

    setIsUploading(false);
    setUploadProgress(null);
  }

  function getProgressPercent(): number {
    const p = progress();
    if (!p || p.bytesTotal === 0) return 0;
    return Math.round((p.bytesCompleted / p.bytesTotal) * 100);
  }

  function getPhaseLabel(phase: string): string {
    switch (phase) {
      case 'checking': return 'Checking...';
      case 'downloading-states': return 'Downloading Save States';
      case 'importing-metadata': return 'Importing Metadata';
      case 'uploading-states': return 'Uploading Save States';
      case 'uploading-clips': return 'Uploading Clips';
      case 'complete': return 'Complete';
      case 'error': return 'Error';
      default: return 'Idle';
    }
  }

  function getUploadProgressPercent(): number {
    const p = uploadProgress();
    if (!p || p.bytesTotal === 0) return 0;
    return Math.round((p.bytesCompleted / p.bytesTotal) * 100);
  }

  // ============ Render ============

  return (
    <>
      {/* Auth Dialogs */}
      <Show when={showAuthDialog() === 'login'}>
        <LoginDialog
          onClose={() => setShowAuthDialog(null)}
          onSuccess={handleAuthSuccess}
          onSwitchToRegister={() => setShowAuthDialog('register')}
          serverAvailable={serverAvailable() ?? false}
        />
      </Show>

      <Show when={showAuthDialog() === 'register'}>
        <RegisterDialog
          onClose={() => setShowAuthDialog(null)}
          onSuccess={handleAuthSuccess}
          onSwitchToLogin={() => setShowAuthDialog('login')}
          serverAvailable={serverAvailable() ?? false}
        />
      </Show>

      {/* Main Panel */}
      <div class="fixed inset-0 bg-black/80 flex items-end sm:items-center justify-center z-50 sm:p-4">
        <div class="bg-gt-surface rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg overflow-hidden flex flex-col max-h-[85vh] sm:max-h-[90vh]">
          {/* Header */}
          <div class="p-4 sm:p-6 border-b border-white/10 flex items-center justify-between flex-shrink-0">
            <div>
              <h2 class="text-lg sm:text-xl font-bold">Server Sync</h2>
              <p class="text-xs sm:text-sm text-white/50 mt-1">
                {isLoggedIn()
                  ? `Signed in as ${currentUser()?.username}`
                  : 'Sign in to sync clips and playlists'}
              </p>
            </div>
            <button
              class="control-btn w-10 h-10 sm:w-12 sm:h-12"
              onClick={props.onClose}
              disabled={isSyncing() || isUploading()}
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          </div>

          {/* Content */}
          <div class="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6">
            {/* Server Status */}
            <div class="flex items-center gap-3">
              <div
                class={`w-3 h-3 rounded-full ${
                  serverAvailable() === null
                    ? 'bg-yellow-400 animate-pulse'
                    : serverAvailable()
                    ? 'bg-green-400'
                    : 'bg-red-400'
                }`}
              />
              <span class="text-sm">
                {serverAvailable() === null
                  ? 'Checking server...'
                  : serverAvailable()
                  ? 'Server connected'
                  : 'Server unavailable'}
              </span>
              <button
                class="ml-auto text-xs text-white/50 hover:text-white/70"
                onClick={() => setShowUrlEditor(!showUrlEditor())}
              >
                Configure
              </button>
            </div>

            {/* Server URL Editor */}
            <Show when={showUrlEditor()}>
              <div class="bg-white/5 rounded-lg p-4 space-y-3">
                <label class="block text-sm text-white/60">Server URL</label>
                <input
                  type="url"
                  placeholder="http://192.168.x.x:3001"
                  value={serverUrl()}
                  onInput={(e) => setServerUrlLocal(e.currentTarget.value)}
                  class="w-full px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none text-sm"
                />
                <p class="text-xs text-white/40">
                  Leave empty for auto-detect. Server runs on port 3001.
                </p>
                <div class="flex gap-2">
                  <button
                    class="flex-1 px-3 py-2 bg-white/10 rounded-lg hover:bg-white/20 text-sm"
                    onClick={() => setShowUrlEditor(false)}
                  >
                    Cancel
                  </button>
                  <button
                    class="flex-1 px-3 py-2 bg-gt-primary rounded-lg hover:bg-gt-primary/80 text-sm"
                    onClick={handleUpdateServerUrl}
                  >
                    Save & Reload
                  </button>
                </div>
              </div>
            </Show>

            {/* Not Logged In */}
            <Show when={!isLoggedIn()}>
              <div class="bg-white/5 rounded-lg p-6 text-center space-y-4">
                <p class="text-white/60">Sign in to sync your clips and playlists across devices</p>
                <p class="text-xs text-white/40">Note: ROMs are stored locally and not synced</p>
                <div class="flex gap-3 justify-center">
                  <button
                    class="px-6 py-2 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors"
                    onClick={() => setShowAuthDialog('login')}
                    disabled={!serverAvailable()}
                  >
                    Sign In
                  </button>
                  <button
                    class="px-6 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                    onClick={() => setShowAuthDialog('register')}
                    disabled={!serverAvailable()}
                  >
                    Create Account
                  </button>
                </div>
              </div>
            </Show>

            {/* Logged In - Sync UI */}
            <Show when={isLoggedIn()}>
              {/* User Actions */}
              <div class="flex items-center justify-between">
                <button
                  class="text-xs text-white/50 hover:text-white/70"
                  onClick={refreshSyncStatus}
                  disabled={isSyncing() || isUploading()}
                >
                  Refresh Status
                </button>
                <button
                  class="text-xs text-red-400/70 hover:text-red-400"
                  onClick={handleLogout}
                  disabled={isSyncing() || isUploading()}
                >
                  Sign Out
                </button>
              </div>

              {/* Storage Persistence Warning */}
              <Show when={storagePersistent() === false}>
                <div class="p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                  <p class="text-sm text-yellow-400 font-medium">Storage Not Persistent</p>
                  <p class="text-xs text-yellow-400/70 mt-1">
                    Browser may clear your local data. Try adding site to home screen.
                  </p>
                </div>
              </Show>

              {/* Local Files Status */}
              <div class="bg-white/5 rounded-lg p-4 space-y-2">
                <div class="flex justify-between text-sm">
                  <span class="text-white/60">Local ROMs</span>
                  <span>{localFileCount().roms} files</span>
                </div>
                <div class="flex justify-between text-sm">
                  <span class="text-white/60">Local Save States</span>
                  <span>{localFileCount().states} files</span>
                </div>
                <p class="text-xs text-white/30 pt-1">
                  ROMs are stored locally only - you manage them on each device
                </p>
              </div>

              {/* New Content Notification */}
              <Show when={syncStatus() && (syncStatus()!.newServerClips > 0 || syncStatus()!.newServerPlaylists > 0)}>
                <div class="p-4 bg-gt-primary/10 border border-gt-primary/30 rounded-lg">
                  <div class="flex items-start gap-3">
                    <svg class="w-5 h-5 text-gt-primary flex-shrink-0 mt-0.5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                    </svg>
                    <div>
                      <p class="text-sm font-medium text-gt-primary">New content available!</p>
                      <p class="text-xs text-white/70 mt-1">
                        {syncStatus()!.newServerClips > 0 && (
                          <span>{syncStatus()!.newServerClips} new clip{syncStatus()!.newServerClips > 1 ? 's' : ''}</span>
                        )}
                        {syncStatus()!.newServerClips > 0 && syncStatus()!.newServerPlaylists > 0 && ' and '}
                        {syncStatus()!.newServerPlaylists > 0 && (
                          <span>{syncStatus()!.newServerPlaylists} new playlist{syncStatus()!.newServerPlaylists > 1 ? 's' : ''}</span>
                        )}
                        {' '}from other users. Click "Download from Server" to sync.
                      </p>
                    </div>
                  </div>
                </div>
              </Show>

              {/* Sync Status */}
              <Show when={syncStatus()}>
                {(status) => (
                  <div class="bg-white/5 rounded-lg p-4 space-y-2">
                    <div class="flex justify-between text-sm">
                      <span class="text-white/60">Server</span>
                      <span>
                        {status().serverClipCount} clips, {status().serverPlaylistCount} playlists
                      </span>
                    </div>
                    <div class="flex justify-between text-sm">
                      <span class="text-white/60">Local</span>
                      <span>
                        {status().localClipCount} clips, {uploadablePlaylistCount()} playlists
                      </span>
                    </div>
                    <div class="flex justify-between text-sm">
                      <span class="text-white/60">Status</span>
                      <span class={status().needsSync ? 'text-yellow-400' : 'text-green-400'}>
                        {getSyncStatusMessage(status())}
                      </span>
                    </div>
                  </div>
                )}
              </Show>

              {/* Download Progress */}
              <Show when={isSyncing() && progress()}>
                {(p) => (
                  <div class="space-y-3">
                    <div class="flex justify-between text-sm">
                      <span>{getPhaseLabel(p().phase)}</span>
                      <span>{getProgressPercent()}%</span>
                    </div>
                    <div class="h-2 bg-white/10 rounded-full overflow-hidden">
                      <div
                        class="h-full bg-gt-accent transition-all duration-300"
                        style={{ width: `${getProgressPercent()}%` }}
                      />
                    </div>
                    <Show when={p().currentFile}>
                      <p class="text-xs text-white/50 truncate">{p().currentFile}</p>
                    </Show>
                    <p class="text-xs text-white/40">
                      {p().filesCompleted} / {p().filesTotal} files ({formatBytes(p().bytesCompleted)} / {formatBytes(p().bytesTotal)})
                    </p>
                  </div>
                )}
              </Show>

              {/* Upload Progress */}
              <Show when={isUploading() && uploadProgress()}>
                {(p) => (
                  <div class="space-y-3">
                    <div class="flex justify-between text-sm">
                      <span>{getPhaseLabel(p().phase)}</span>
                      <span>{getUploadProgressPercent()}%</span>
                    </div>
                    <div class="h-2 bg-white/10 rounded-full overflow-hidden">
                      <div
                        class="h-full bg-gt-primary transition-all duration-300"
                        style={{ width: `${getUploadProgressPercent()}%` }}
                      />
                    </div>
                    <Show when={p().currentFile}>
                      <p class="text-xs text-white/50 truncate">{p().currentFile}</p>
                    </Show>
                    <p class="text-xs text-white/40">
                      {p().filesCompleted} / {p().filesTotal} clips ({formatBytes(p().bytesCompleted)} / {formatBytes(p().bytesTotal)})
                    </p>
                  </div>
                )}
              </Show>

              {/* Download Result */}
              <Show when={lastResult()}>
                {(result) => (
                  <div
                    class={`rounded-lg p-4 ${
                      result().success ? 'bg-green-500/10 border border-green-500/20' : 'bg-red-500/10 border border-red-500/20'
                    }`}
                  >
                    <div class="flex items-start gap-3">
                      <Show
                        when={result().success}
                        fallback={
                          <svg class="w-5 h-5 text-red-400 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
                          </svg>
                        }
                      >
                        <svg class="w-5 h-5 text-green-400 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                        </svg>
                      </Show>
                      <div class="flex-1 min-w-0">
                        <p class="text-sm font-medium">
                          {result().success ? 'Sync Complete' : 'Sync Failed'}
                        </p>
                        <Show when={result().success}>
                          <p class="text-xs text-white/60 mt-1">
                            Downloaded {result().statesDownloaded} states, imported {result().clipsImported} clips
                            ({formatBytes(result().totalBytesDownloaded)})
                          </p>
                        </Show>
                        <Show when={result().errors.length > 0}>
                          <p class="text-xs text-red-400/70 mt-1">
                            {result().errors.length} error(s): {result().errors[0]?.error}
                          </p>
                        </Show>
                      </div>
                    </div>
                  </div>
                )}
              </Show>

              {/* Upload Result */}
              <Show when={uploadResult()}>
                {(result) => (
                  <div
                    class={`rounded-lg p-4 ${
                      result().success ? 'bg-green-500/10 border border-green-500/20' : 'bg-yellow-500/10 border border-yellow-500/20'
                    }`}
                  >
                    <div class="flex items-start gap-3">
                      <Show
                        when={result().success}
                        fallback={
                          <svg class="w-5 h-5 text-yellow-400 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
                          </svg>
                        }
                      >
                        <svg class="w-5 h-5 text-green-400 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                        </svg>
                      </Show>
                      <div class="flex-1 min-w-0">
                        <p class="text-sm font-medium">
                          {result().success ? 'Upload Complete' : 'Upload Had Errors'}
                        </p>
                        <div class="text-xs text-white/60 mt-1 space-y-0.5">
                          <Show when={result().clipsUploaded > 0 || result().clipsSkipped > 0}>
                            <p>
                              Clips: {result().clipsUploaded} uploaded
                              {result().clipsSkipped > 0 && `, ${result().clipsSkipped} already on server`}
                            </p>
                          </Show>
                          <Show when={result().playlistsUploaded > 0 || result().playlistsSkipped > 0}>
                            <p>
                              Playlists: {result().playlistsUploaded} uploaded
                              {result().playlistsSkipped > 0 && `, ${result().playlistsSkipped} already on server`}
                            </p>
                          </Show>
                          <Show when={result().totalBytesUploaded > 0}>
                            <p>Total: {formatBytes(result().totalBytesUploaded)}</p>
                          </Show>
                          <Show when={result().clipsUploaded === 0 && result().playlistsUploaded === 0 && result().clipsSkipped === 0 && result().playlistsSkipped === 0}>
                            <p>Nothing to upload</p>
                          </Show>
                        </div>
                        <Show when={result().errors.length > 0}>
                          <p class="text-xs text-yellow-400/70 mt-1">
                            {result().errors.length} error(s): {result().errors[0]?.error}
                          </p>
                        </Show>
                      </div>
                    </div>
                  </div>
                )}
              </Show>

              {/* Reset Confirm */}
              <Show when={showResetConfirm()}>
                <div class="bg-red-500/10 border border-red-500/20 rounded-lg p-4">
                  <p class="text-sm font-medium text-red-400 mb-2">Reset & Re-Sync?</p>
                  <p class="text-xs text-white/60 mb-4">
                    This will delete all synced save states, clips, and playlists, then download everything fresh.
                    Your local ROMs will NOT be affected.
                  </p>
                  <div class="flex gap-2">
                    <button
                      class="flex-1 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors text-sm font-medium"
                      onClick={handleResetAndSync}
                    >
                      Yes, Reset
                    </button>
                    <button
                      class="flex-1 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors text-sm"
                      onClick={() => setShowResetConfirm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </Show>

              {/* Action Buttons */}
              <Show when={!isSyncing() && !isUploading() && !showResetConfirm()}>
                <div class="space-y-3">
                  {/* Download from server */}
                  <button
                    class="w-full px-4 py-3 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium flex items-center justify-center gap-2"
                    onClick={handleSync}
                    disabled={!syncStatus()?.needsSync}
                  >
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                    </svg>
                    {syncStatus()?.needsSync ? 'Download from Server' : 'Up to Date'}
                  </button>

                  {/* Upload All to server - main action */}
                  <Show when={uploadableCount() > 0 || uploadablePlaylistCount() > 0}>
                    <button
                      class="w-full px-4 py-3 bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors font-medium flex items-center justify-center gap-2"
                      onClick={handleUploadAll}
                    >
                      <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z" />
                      </svg>
                      Upload All to Server
                    </button>
                    <div class="text-xs text-white/50 text-center -mt-1">
                      {uploadableCount()} clip{uploadableCount() !== 1 ? 's' : ''} + {uploadablePlaylistCount()} playlist{uploadablePlaylistCount() !== 1 ? 's' : ''}
                    </div>
                  </Show>

                  {/* Individual upload buttons (collapsible) */}
                  <div class="flex gap-2">
                    {/* Upload clips */}
                    <button
                      class="flex-1 px-3 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center justify-center gap-1.5"
                      onClick={handleUploadClips}
                      disabled={uploadableCount() === 0}
                    >
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z"/>
                      </svg>
                      {uploadableCount()} Clips
                    </button>

                    {/* Upload playlists */}
                    <button
                      class="flex-1 px-3 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm flex items-center justify-center gap-1.5"
                      onClick={handleUploadPlaylists}
                      disabled={uploadablePlaylistCount() === 0}
                    >
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M4 10h12v2H4zm0-4h12v2H4zm0 8h8v2H4zm10 0v6l5-3z" />
                      </svg>
                      {uploadablePlaylistCount()} Playlists
                    </button>
                  </div>

                  <Show when={uploadableWithoutHash() > 0}>
                    <p class="text-xs text-yellow-400/80 text-center">
                      {uploadableWithoutHash()} clip{uploadableWithoutHash() > 1 ? 's' : ''} without ROM hash - will use filename matching on other devices
                    </p>
                  </Show>
                  <p class="text-xs text-white/40 text-center">
                    ROMs stay on your device. Existing items on server will be skipped.
                  </p>

                  {/* Reset */}
                  <button
                    class="w-full px-4 py-2 bg-white/5 text-white/60 rounded-lg hover:bg-white/10 hover:text-white/80 transition-colors text-sm"
                    onClick={() => setShowResetConfirm(true)}
                  >
                    Reset & Re-Download
                  </button>
                </div>
              </Show>

              {/* Cancel button during operations */}
              <Show when={isSyncing()}>
                <button
                  class="w-full px-4 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors"
                  onClick={handleCancel}
                >
                  Cancel
                </button>
              </Show>
            </Show>
          </div>
        </div>
      </div>
    </>
  );
};

export default SyncManager;
