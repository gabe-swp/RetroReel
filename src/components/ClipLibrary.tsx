import { Component, createSignal, createMemo, onMount, For, Show, onCleanup } from 'solid-js';
import type { System, Clip, Playlist, GameEvent } from '@/types';
import { SYSTEM_NAMES } from '@/types';
import { getAllClips, deleteClip, updateClip, getAllPlaylists, updatePlaylist, getDbRom } from '@/storage';
import { deleteSaveState } from '@/storage/opfs';
import { clipManager } from '@/core';
import {
  getClipConditions,
  updateClipConditions,
  getMemoryProfileByRomHash,
  getMemoryProfiles,
  getMemoryProfileById,
  type FullMemoryProfile,
} from '@/services';
import type { GameMemoryProfile } from '@/types';
import ConditionPicker from './ConditionPicker';
import ConditionBadge from './ConditionBadge';

interface ClipLibraryProps {
  onClipsChanged?: () => void;
  onClose: () => void;
  onPlayClip?: (clipId: string) => void;
}

type SortBy = 'date' | 'name' | 'game' | 'duration' | 'system';

const ClipLibrary: Component<ClipLibraryProps> = (props) => {
  const [clips, setClips] = createSignal<Clip[]>([]);
  const [playlists, setPlaylists] = createSignal<Playlist[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [systemFilter, setSystemFilter] = createSignal<System | 'all'>('all');
  const [sortBy, setSortBy] = createSignal<SortBy>('date');
  const [error, setError] = createSignal<string | null>(null);
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  // Editing state
  const [editingClipId, setEditingClipId] = createSignal<string | null>(null);
  const [editingTitle, setEditingTitle] = createSignal('');
  const [editingDescription, setEditingDescription] = createSignal('');
  const [editingDuration, setEditingDuration] = createSignal(30);

  // Add to playlist state
  const [showAddToPlaylist, setShowAddToPlaylist] = createSignal(false);
  const [selectedClipForPlaylist, setSelectedClipForPlaylist] = createSignal<Clip | null>(null);

  // Solo play state
  const [playingClip, setPlayingClip] = createSignal<Clip | null>(null);
  const [isPlayingLoading, setIsPlayingLoading] = createSignal(false);

  // Condition editing state
  const [editingConditionsClipId, setEditingConditionsClipId] = createSignal<string | null>(null);
  const [showConditionPicker, setShowConditionPicker] = createSignal(false);
  const [pickingConditionType, setPickingConditionType] = createSignal<'win' | 'lose'>('win');
  const [memoryProfile, setMemoryProfile] = createSignal<FullMemoryProfile | null>(null);
  const [availableProfiles, setAvailableProfiles] = createSignal<GameMemoryProfile[]>([]);
  const [winConditions, setWinConditions] = createSignal<string[]>([]);
  const [loseConditions, setLoseConditions] = createSignal<string[]>([]);
  const [conditionTimeout, setConditionTimeout] = createSignal<number | undefined>(undefined);
  const [loadingConditions, setLoadingConditions] = createSignal(false);
  const [useDeathAsLose, setUseDeathAsLose] = createSignal(false);

  // Store condition summary for each clip (for display in clip cards)
  interface ClipConditionSummary {
    hasConditions: boolean;
    winCount: number;
    loseCount: number;
    profileName?: string;
  }
  const [clipConditions, setClipConditions] = createSignal<Map<string, ClipConditionSummary>>(new Map());

  onMount(async () => {
    await loadData();
  });

  async function loadData() {
    try {
      const [allClips, allPlaylists] = await Promise.all([
        getAllClips(),
        getAllPlaylists()
      ]);
      setClips(allClips);
      setPlaylists(allPlaylists);

      // Load condition summaries for all clips (in background)
      loadClipConditionSummaries(allClips);
    } catch (err) {
      console.error('Failed to load clips:', err);
      setError('Failed to load clips');
    } finally {
      setLoading(false);
    }
  }

  // Load condition summaries for all clips (non-blocking)
  async function loadClipConditionSummaries(allClips: Clip[]) {
    const summaries = new Map<string, ClipConditionSummary>();

    // Fetch conditions for each clip in parallel (with limit)
    const promises = allClips.map(async (clip) => {
      try {
        const conditions = await getClipConditions(clip.id);
        if (conditions?.settings && conditions.exitConditions.length > 0) {
          const winCount = conditions.exitConditions.filter(c => c.conditionType === 'win').length;
          const loseCount = conditions.exitConditions.filter(c => c.conditionType === 'lose').length;

          // Get profile name if we have a profileId
          let profileName: string | undefined;
          if (conditions.settings.profileId) {
            try {
              const profile = await getMemoryProfileById(conditions.settings.profileId);
              profileName = profile?.profile.gameName;
            } catch {
              // Ignore profile lookup errors
            }
          }

          summaries.set(clip.id, {
            hasConditions: true,
            winCount,
            loseCount,
            profileName,
          });
        } else {
          summaries.set(clip.id, {
            hasConditions: false,
            winCount: 0,
            loseCount: 0,
          });
        }
      } catch {
        // Ignore errors for individual clips
        summaries.set(clip.id, {
          hasConditions: false,
          winCount: 0,
          loseCount: 0,
        });
      }
    });

    await Promise.all(promises);
    setClipConditions(summaries);
  }

  // Refresh condition summary for a single clip after saving
  function refreshClipConditionSummary(clipId: string, profileName?: string) {
    const winCount = winConditions().length;
    const loseCount = loseConditions().length;
    const hasConditions = winCount > 0 || loseCount > 0;

    setClipConditions((prev) => {
      const updated = new Map(prev);
      updated.set(clipId, {
        hasConditions,
        winCount,
        loseCount,
        profileName,
      });
      return updated;
    });
  }

  function showToast(message: string) {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  }

  const filteredClips = createMemo(() => {
    let result = clips();

    // Filter by search
    const query = searchQuery().toLowerCase();
    if (query) {
      result = result.filter(c =>
        c.title.toLowerCase().includes(query) ||
        c.gameName.toLowerCase().includes(query) ||
        (c.description?.toLowerCase().includes(query))
      );
    }

    // Filter by system
    if (systemFilter() !== 'all') {
      result = result.filter(c => c.system === systemFilter());
    }

    // Sort
    const sort = sortBy();
    result = [...result].sort((a, b) => {
      switch (sort) {
        case 'date':
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        case 'name':
          return a.title.localeCompare(b.title);
        case 'game':
          return a.gameName.localeCompare(b.gameName);
        case 'duration':
          return b.durationSeconds - a.durationSeconds;
        case 'system':
          return a.system.localeCompare(b.system);
        default:
          return 0;
      }
    });

    return result;
  });

  // Stats
  const stats = createMemo(() => {
    const all = clips();
    const systems = new Set(all.map(c => c.system));
    const totalDuration = all.reduce((sum, c) => sum + c.durationSeconds, 0);
    return {
      total: all.length,
      systems: systems.size,
      totalDuration
    };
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

  function formatDateTime(isoString?: string): string {
    if (!isoString) return 'Unknown';
    const date = new Date(isoString);
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  // Start editing a clip
  function startEditing(clip: Clip) {
    setEditingClipId(clip.id);
    setEditingTitle(clip.title);
    setEditingDescription(clip.description || '');
    setEditingDuration(clip.durationSeconds);
  }

  async function saveEdit() {
    const clipId = editingClipId();
    if (!clipId) return;

    const duration = editingDuration();
    if (duration < 5 || duration > 300) {
      setError('Duration must be between 5 and 300 seconds');
      return;
    }

    try {
      await updateClip(clipId, {
        title: editingTitle(),
        description: editingDescription() || undefined,
        durationSeconds: duration
      });
      await loadData();
      cancelEdit();
      showToast('Clip updated');
      props.onClipsChanged?.();
    } catch (err) {
      setError('Failed to update clip');
    }
  }

  function cancelEdit() {
    setEditingClipId(null);
    setEditingTitle('');
    setEditingDescription('');
    setEditingDuration(30);
  }

  async function handleDelete(clip: Clip) {
    if (!confirm(`Delete clip "${clip.title}"? This will also remove it from all playlists.`)) {
      return;
    }

    try {
      // Delete save state file
      await deleteSaveState(clip.saveStateFileName);

      // Remove from all playlists
      for (const playlist of playlists()) {
        if (playlist.clipIds.includes(clip.id)) {
          await updatePlaylist(playlist.id, {
            clipIds: playlist.clipIds.filter(id => id !== clip.id)
          });
        }
      }

      // Delete clip
      await deleteClip(clip.id);

      await loadData();
      showToast('Clip deleted');
      props.onClipsChanged?.();
    } catch (err) {
      setError('Failed to delete clip');
    }
  }

  function openAddToPlaylist(clip: Clip) {
    setSelectedClipForPlaylist(clip);
    setShowAddToPlaylist(true);
  }

  async function handleAddToPlaylist(playlistId: string) {
    const clip = selectedClipForPlaylist();
    if (!clip) return;

    try {
      const playlist = playlists().find(p => p.id === playlistId);
      if (!playlist) return;

      if (playlist.clipIds.includes(clip.id)) {
        showToast('Clip already in playlist');
        return;
      }

      await updatePlaylist(playlistId, {
        clipIds: [...playlist.clipIds, clip.id]
      });

      await loadData();
      setShowAddToPlaylist(false);
      setSelectedClipForPlaylist(null);
      showToast(`Added to "${playlist.name}"`);
    } catch (err) {
      setError('Failed to add to playlist');
    }
  }

  // Play a clip in isolation for testing
  async function handlePlayClip(clip: Clip) {
    setIsPlayingLoading(true);
    setPlayingClip(clip);

    try {
      // Set up clip manager events
      clipManager.clearEvents();
      clipManager.setEvents({
        onClipEnd: () => {
          // Clip ended, stop playing
          handleStopPlaying();
        },
        onError: (err) => {
          console.error('Playback error:', err);
          setError(`Playback error: ${err.message}`);
          handleStopPlaying();
        },
      });

      await clipManager.playClip(clip.id);
      setIsPlayingLoading(false);
    } catch (err) {
      console.error('Failed to play clip:', err);
      setError('Failed to play clip');
      setPlayingClip(null);
      setIsPlayingLoading(false);
    }
  }

  async function handleStopPlaying() {
    try {
      await clipManager.stop();
    } catch (err) {
      console.warn('Error stopping clip:', err);
    }
    setPlayingClip(null);
    setIsPlayingLoading(false);
  }

  // Cleanup on unmount
  onCleanup(async () => {
    if (playingClip()) {
      try {
        await clipManager.stop();
      } catch (err) {
        console.warn('Cleanup error:', err);
      }
    }
  });

  // Start editing conditions for a clip
  async function startEditingConditions(clip: Clip) {
    setEditingConditionsClipId(clip.id);
    setLoadingConditions(true);
    setMemoryProfile(null);
    setAvailableProfiles([]);
    setWinConditions([]);
    setLoseConditions([]);
    setConditionTimeout(undefined);

    try {
      // Load all available profiles for manual selection
      console.log('[ClipLibrary] Loading memory profiles...');
      const profilesResult = await getMemoryProfiles();
      console.log('[ClipLibrary] Profiles result:', profilesResult);
      if (profilesResult.profiles.length > 0) {
        setAvailableProfiles(profilesResult.profiles);
        console.log('[ClipLibrary] Set available profiles:', profilesResult.profiles.length);
      } else {
        console.log('[ClipLibrary] No profiles returned, error:', profilesResult.error);
      }

      // Fetch existing conditions from server
      const existing = await getClipConditions(clip.id);
      if (existing && existing.settings) {
        setConditionTimeout(existing.settings.conditionTimeout ?? undefined);

        // Separate conditions by type
        const winEventIds = existing.exitConditions
          .filter((ec) => ec.eventId && ec.conditionType === 'win')
          .map((ec) => ec.eventId as string);
        const loseEventIds = existing.exitConditions
          .filter((ec) => ec.eventId && ec.conditionType === 'lose')
          .map((ec) => ec.eventId as string);

        setWinConditions(winEventIds);
        setLoseConditions(loseEventIds);

        // If settings has a profileId, load that profile directly
        if (existing.settings.profileId) {
          console.log('[ClipLibrary] Loading saved profile:', existing.settings.profileId);
          const savedProfile = await getMemoryProfileById(existing.settings.profileId);
          if (savedProfile) {
            setMemoryProfile(savedProfile);
            console.log('[ClipLibrary] Loaded saved profile:', savedProfile.profile.gameName);
          }
        }
      }

      // If no profile loaded yet, try to auto-detect from ROM hash
      if (!memoryProfile()) {
        const rom = await getDbRom(clip.gameId);
        console.log('[ClipLibrary] ROM for clip:', rom?.id, 'sha256Hash:', rom?.sha256Hash);
        if (rom?.sha256Hash) {
          const profile = await getMemoryProfileByRomHash(rom.sha256Hash);
          console.log('[ClipLibrary] Profile by hash:', profile ? profile.profile.gameName : 'not found');
          if (profile) {
            setMemoryProfile(profile);
          }
        }
      }
    } catch (err) {
      console.error('[ClipLibrary] Error loading conditions:', err);
    } finally {
      setLoadingConditions(false);
    }
  }

  // Manually select a memory profile
  async function selectMemoryProfile(profileId: string) {
    if (!profileId) {
      setMemoryProfile(null);
      return;
    }
    try {
      const profile = await getMemoryProfileById(profileId);
      setMemoryProfile(profile);
    } catch (err) {
      console.error('Error loading profile:', err);
    }
  }

  async function saveConditions() {
    const clipId = editingConditionsClipId();
    if (!clipId) return;

    // Get the clip being edited so we can pass its data to create it on server if needed
    const clip = clips().find((c) => c.id === clipId);
    if (!clip) {
      setError('Clip not found in local storage');
      return;
    }

    try {
      const winEventIds = winConditions();
      const loseEventIds = loseConditions();
      const timeout = conditionTimeout();
      const profile = memoryProfile();

      const totalConditions = winEventIds.length + loseEventIds.length;

      // Prepare clip data to send to server (in case clip doesn't exist there)
      const clipDataForServer = {
        title: clip.title,
        gameName: clip.gameName,
        system: clip.system,
        romFileName: clip.romFileName,
        romHash: clip.romHash || '',  // Include ROM hash for server
        saveStateFileName: clip.saveStateFileName,
        durationSeconds: clip.durationSeconds,
        description: clip.description,
        gameId: clip.gameId,
      };

      if (totalConditions === 0) {
        // No conditions - clear them (still pass clipData to ensure clip exists)
        const result = await updateClipConditions(clipId, {}, [], clipDataForServer);
        if (result.success) {
          showToast('Conditions cleared');
        } else {
          setError(result.error || 'Failed to clear conditions');
          return;
        }
      } else {
        // Combine win and lose conditions with their types
        const allConditions = [
          ...winEventIds.map((eventId) => ({ eventId, conditionType: 'win' as const })),
          ...loseEventIds.map((eventId) => ({ eventId, conditionType: 'lose' as const })),
        ];

        // Include the profileId so ClipManager knows which profile to load
        const result = await updateClipConditions(
          clipId,
          {
            profileId: profile?.profile.id ?? null,
            exitLogic: 'OR',
            conditionTimeout: timeout ?? null,
            minPlayTime: 1,
            onTimeout: 'next',
            debounceMs: 2000,
            showConditionHint: true,
          },
          allConditions,
          clipDataForServer
        );
        if (result.success) {
          showToast('Conditions saved');
          // Update the condition summary for this clip
          refreshClipConditionSummary(clipId, profile?.profile.gameName);
        } else {
          setError(result.error || 'Failed to save conditions');
          return;
        }
      }

      cancelEditingConditions();
    } catch (err) {
      setError('Failed to save conditions');
    }
  }

  function cancelEditingConditions() {
    setEditingConditionsClipId(null);
    setMemoryProfile(null);
    setWinConditions([]);
    setLoseConditions([]);
    setConditionTimeout(undefined);
    setShowConditionPicker(false);
    setPickingConditionType('win');
    setUseDeathAsLose(false);
  }

  // Get death events from the current profile
  function getDeathEvents(): GameEvent[] {
    const profile = memoryProfile();
    if (!profile) return [];
    return profile.events.filter((e) => e.category === 'death');
  }

  // Toggle death as lose condition
  function toggleDeathAsLose() {
    const deathEvents = getDeathEvents();
    if (deathEvents.length === 0) return;

    const newValue = !useDeathAsLose();
    setUseDeathAsLose(newValue);

    if (newValue) {
      // Add all death events as lose conditions (if not already present)
      const deathIds = deathEvents.map((e) => e.id);
      setLoseConditions((prev) => {
        const newLose = [...prev];
        for (const id of deathIds) {
          if (!newLose.includes(id)) {
            newLose.push(id);
          }
        }
        return newLose;
      });
    } else {
      // Remove death events from lose conditions
      const deathIds = new Set(deathEvents.map((e) => e.id));
      setLoseConditions((prev) => prev.filter((id) => !deathIds.has(id)));
    }
  }

  // Calculate timeout result based on explicit conditions
  function getTimeoutResult(): 'win' | 'lose' | 'none' {
    const hasWin = winConditions().length > 0;
    const hasLose = loseConditions().length > 0 || useDeathAsLose();

    if (hasWin && !hasLose) {
      // Only win conditions set - timeout = lose (failed to meet win condition)
      return 'lose';
    } else if (hasLose && !hasWin) {
      // Only lose conditions set - timeout = win (survived without losing)
      return 'win';
    } else {
      // Both or neither - timeout uses the configured onTimeout behavior
      return 'none';
    }
  }

  function getWinEvents(): GameEvent[] {
    const profile = memoryProfile();
    if (!profile) return [];
    return winConditions()
      .map((id) => profile.events.find((e) => e.id === id))
      .filter((e): e is GameEvent => e !== undefined);
  }

  function getLoseEvents(): GameEvent[] {
    const profile = memoryProfile();
    if (!profile) return [];
    return loseConditions()
      .map((id) => profile.events.find((e) => e.id === id))
      .filter((e): e is GameEvent => e !== undefined);
  }

  function handleRemoveWinCondition(eventId: string) {
    setWinConditions((prev) => prev.filter((id) => id !== eventId));
  }

  function handleRemoveLoseCondition(eventId: string) {
    setLoseConditions((prev) => prev.filter((id) => id !== eventId));
  }

  function openConditionPicker(type: 'win' | 'lose') {
    setPickingConditionType(type);
    setShowConditionPicker(true);
  }

  function handleConditionPickerSelect(ids: string[]) {
    if (pickingConditionType() === 'win') {
      setWinConditions(ids);
    } else {
      setLoseConditions(ids);
    }
    setShowConditionPicker(false);
  }

  return (
    <div class="fixed inset-0 bg-gt-dark flex flex-col z-50">
      {/* Header */}
      <div class="flex items-center justify-between p-3 sm:p-4 border-b border-white/10 bg-gt-surface">
        <div class="flex items-center gap-2 sm:gap-4">
          <button
            class="p-2 rounded-lg hover:bg-white/10 transition-colors"
            onClick={props.onClose}
          >
            <svg class="w-5 h-5 sm:w-6 sm:h-6" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
            </svg>
          </button>
          <div>
            <h1 class="text-lg sm:text-xl font-bold">Clip Library</h1>
            <p class="text-xs sm:text-sm text-white/50">
              {stats().total} clips • {stats().systems} systems • {formatDuration(stats().totalDuration)} total
            </p>
          </div>
        </div>
        <button
          class="p-2 rounded-lg hover:bg-white/10 transition-colors"
          onClick={props.onClose}
        >
          <svg class="w-5 h-5 sm:w-6 sm:h-6" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      {/* Toast */}
      <Show when={toastMessage()}>
        <div class="absolute top-20 left-1/2 -translate-x-1/2 bg-green-500/90 text-white px-4 py-2 rounded-lg z-60">
          {toastMessage()}
        </div>
      </Show>

      {/* Error */}
      <Show when={error()}>
        <div class="mx-4 mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 text-sm flex justify-between items-center">
          <span>{error()}</span>
          <button class="underline" onClick={() => setError(null)}>Dismiss</button>
        </div>
      </Show>

      {/* Filters */}
      <div class="p-3 sm:p-4 border-b border-white/10 space-y-2 sm:space-y-0 sm:flex sm:flex-wrap sm:gap-3">
        {/* Search */}
        <div class="w-full sm:flex-1 sm:min-w-[200px]">
          <input
            type="text"
            placeholder="Search clips..."
            class="w-full px-3 sm:px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none text-sm sm:text-base"
            value={searchQuery()}
            onInput={(e) => setSearchQuery(e.currentTarget.value)}
          />
        </div>

        {/* System Filter and Sort row */}
        <div class="flex gap-2">
          <select
            class="flex-1 sm:flex-none px-3 sm:px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none text-sm sm:text-base"
            value={systemFilter()}
            onChange={(e) => setSystemFilter(e.currentTarget.value as System | 'all')}
          >
            <option value="all">All Systems</option>
            <option value="nes">NES</option>
            <option value="snes">SNES</option>
            <option value="genesis">Genesis</option>
            <option value="gba">GBA</option>
            <option value="psx">PlayStation</option>
          </select>

          {/* Sort */}
          <select
            class="flex-1 sm:flex-none px-3 sm:px-4 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none text-sm sm:text-base"
            value={sortBy()}
            onChange={(e) => setSortBy(e.currentTarget.value as SortBy)}
          >
            <option value="date">Newest First</option>
            <option value="name">Name (A-Z)</option>
            <option value="game">Game Name</option>
            <option value="duration">Duration</option>
            <option value="system">By System</option>
          </select>
        </div>
      </div>

      {/* Content */}
      <div class="flex-1 overflow-auto p-4">
        <Show when={loading()}>
          <div class="flex items-center justify-center py-12">
            <div class="spinner" />
          </div>
        </Show>

        <Show when={!loading() && filteredClips().length === 0}>
          <div class="text-center py-12 text-white/50">
            <svg class="w-16 h-16 mx-auto mb-4 opacity-50" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z" />
            </svg>
            <p class="text-lg">No clips found</p>
            <p class="text-sm mt-1">Create clips from the Clip Editor</p>
          </div>
        </Show>

        <Show when={!loading() && filteredClips().length > 0}>
          <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <For each={filteredClips()}>
              {(clip) => (
                <Show
                  when={editingClipId() === clip.id}
                  fallback={
                    <div class="bg-white/5 rounded-xl p-4 hover:bg-white/10 transition-colors group">
                      {/* Header */}
                      <div class="flex items-start gap-3 mb-3">
                        <span class={`system-badge ${clip.system} shrink-0`}>
                          {SYSTEM_NAMES[clip.system]}
                        </span>
                        <div class="flex-1 min-w-0">
                          <h3 class="font-medium truncate">{clip.title}</h3>
                          <p class="text-sm text-white/50 truncate">{clip.gameName}</p>
                        </div>
                      </div>

                      {/* Details */}
                      <div class="text-xs text-white/40 space-y-1 mb-3">
                        <div class="flex justify-between">
                          <span>Duration</span>
                          <span>{formatDuration(clip.durationSeconds)}</span>
                        </div>
                        <div class="flex justify-between">
                          <span>Created</span>
                          <span>{formatDateTime(clip.createdAt)}</span>
                        </div>
                        <Show when={clip.description}>
                          <div class="pt-1 text-white/50 italic truncate">
                            "{clip.description}"
                          </div>
                        </Show>
                      </div>

                      {/* Condition Indicator */}
                      {(() => {
                        const summary = clipConditions().get(clip.id);
                        if (!summary) {
                          return (
                            <div class="mb-3 px-2 py-1.5 rounded-lg bg-white/5 text-xs text-white/40 flex items-center gap-2">
                              <span class="text-base">⏱️</span>
                              <span>Timed ({formatDuration(clip.durationSeconds)})</span>
                            </div>
                          );
                        }
                        if (!summary.hasConditions) {
                          return (
                            <div class="mb-3 px-2 py-1.5 rounded-lg bg-white/5 text-xs text-white/40 flex items-center gap-2">
                              <span class="text-base">⏱️</span>
                              <span>Timed ({formatDuration(clip.durationSeconds)})</span>
                            </div>
                          );
                        }
                        return (
                          <div class="mb-3 px-2 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-500/30 text-xs">
                            <div class="flex items-center gap-2 text-indigo-300">
                              <span class="text-base">🎯</span>
                              <span class="font-medium">Conditional</span>
                              {summary.profileName && (
                                <span class="text-white/40 truncate">({summary.profileName})</span>
                              )}
                            </div>
                            <div class="flex gap-3 mt-1 ml-6">
                              {summary.winCount > 0 && (
                                <span class="text-green-400 flex items-center gap-1">
                                  <span>🏆</span> {summary.winCount} win
                                </span>
                              )}
                              {summary.loseCount > 0 && (
                                <span class="text-red-400 flex items-center gap-1">
                                  <span>💀</span> {summary.loseCount} lose
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Actions Row 1 - Play and Edit */}
                      <div class="flex gap-2 mb-2">
                        <button
                          class="flex-1 px-3 py-2 text-sm bg-green-600/80 rounded-lg hover:bg-green-600 transition-colors flex items-center justify-center gap-1"
                          onClick={() => handlePlayClip(clip)}
                          title="Play this clip"
                        >
                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                          Play
                        </button>
                        <button
                          class="flex-1 px-3 py-2 text-sm bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                          onClick={() => startEditing(clip)}
                        >
                          Edit
                        </button>
                      </div>

                      {/* Actions Row 2 - Conditions and Playlist */}
                      <div class="flex gap-2 mb-2">
                        <button
                          class="flex-1 px-3 py-2 text-sm bg-indigo-500/30 text-indigo-300 rounded-lg hover:bg-indigo-500/40 transition-colors flex items-center justify-center gap-1"
                          onClick={() => startEditingConditions(clip)}
                          title="Edit exit conditions"
                        >
                          <span>🎯</span>
                          Conditions
                        </button>
                        <button
                          class="flex-1 px-3 py-2 text-sm bg-gt-primary/80 rounded-lg hover:bg-gt-primary transition-colors"
                          onClick={() => openAddToPlaylist(clip)}
                        >
                          Add to Playlist
                        </button>
                      </div>

                      {/* Actions Row 3 - Delete */}
                      <div class="flex gap-2">
                        <button
                          class="w-full p-2 text-sm bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors flex items-center justify-center gap-1"
                          onClick={() => handleDelete(clip)}
                          title="Delete"
                        >
                          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                          </svg>
                          Delete
                        </button>
                      </div>
                    </div>
                  }
                >
                  {/* Editing Mode - Full Form */}
                  <div class="bg-gt-primary/10 border border-gt-primary/30 rounded-xl p-4">
                    <div class="flex items-center gap-2 mb-4">
                      <span class={`system-badge ${clip.system} shrink-0`}>
                        {SYSTEM_NAMES[clip.system]}
                      </span>
                      <span class="text-sm text-white/50">{clip.gameName}</span>
                    </div>

                    {/* Title */}
                    <div class="mb-3">
                      <label class="block text-xs text-white/50 mb-1">Title</label>
                      <input
                        type="text"
                        value={editingTitle()}
                        onInput={(e) => setEditingTitle(e.currentTarget.value)}
                        class="w-full px-3 py-2 text-sm bg-white/10 border border-white/20 rounded-lg focus:border-gt-primary focus:outline-none"
                        autofocus
                      />
                    </div>

                    {/* Description */}
                    <div class="mb-3">
                      <label class="block text-xs text-white/50 mb-1">Description</label>
                      <input
                        type="text"
                        value={editingDescription()}
                        onInput={(e) => setEditingDescription(e.currentTarget.value)}
                        placeholder="Optional description..."
                        class="w-full px-3 py-2 text-sm bg-white/10 border border-white/20 rounded-lg focus:border-gt-primary focus:outline-none"
                      />
                    </div>

                    {/* Duration */}
                    <div class="mb-4">
                      <label class="block text-xs text-white/50 mb-1">Duration (seconds)</label>
                      <div class="flex items-center gap-3">
                        <input
                          type="range"
                          min="5"
                          max="120"
                          value={editingDuration()}
                          onInput={(e) => setEditingDuration(parseInt(e.currentTarget.value))}
                          class="flex-1"
                        />
                        <input
                          type="number"
                          min="5"
                          max="300"
                          value={editingDuration()}
                          onInput={(e) => setEditingDuration(parseInt(e.currentTarget.value) || 30)}
                          class="w-20 px-2 py-1 text-sm bg-white/10 border border-white/20 rounded focus:border-gt-primary focus:outline-none text-center"
                        />
                      </div>
                      <div class="text-xs text-white/40 mt-1">
                        {formatDuration(editingDuration())}
                      </div>
                    </div>

                    {/* Actions */}
                    <div class="flex gap-2">
                      <button
                        class="flex-1 px-3 py-2 text-sm bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors font-medium"
                        onClick={saveEdit}
                      >
                        Save Changes
                      </button>
                      <button
                        class="flex-1 px-3 py-2 text-sm bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                        onClick={cancelEdit}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </Show>
              )}
            </For>
          </div>
        </Show>
      </div>

      {/* Footer */}
      <div class="p-4 border-t border-white/10 text-center text-sm text-white/40">
        {filteredClips().length} of {stats().total} clips shown
      </div>

      {/* Add to Playlist Modal */}
      <Show when={showAddToPlaylist() && selectedClipForPlaylist()}>
        <div
          class="fixed inset-0 bg-black/80 flex items-center justify-center z-60"
          onClick={() => setShowAddToPlaylist(false)}
        >
          <div
            class="bg-gt-surface rounded-2xl max-w-md w-full mx-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="p-4 border-b border-white/10 flex justify-between items-center">
              <h3 class="text-lg font-bold">Add to Playlist</h3>
              <button
                class="p-2 rounded-lg hover:bg-white/10 transition-colors"
                onClick={() => setShowAddToPlaylist(false)}
              >
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                </svg>
              </button>
            </div>

            <div class="p-4 max-h-80 overflow-auto">
              <Show when={playlists().length === 0}>
                <div class="text-center py-8 text-white/50">
                  <p>No playlists yet</p>
                  <p class="text-sm mt-1">Create a playlist first</p>
                </div>
              </Show>

              <div class="space-y-2">
                <For each={playlists()}>
                  {(playlist) => {
                    const isInPlaylist = () => playlist.clipIds.includes(selectedClipForPlaylist()!.id);
                    return (
                      <button
                        class={`w-full p-3 rounded-xl text-left transition-colors ${
                          isInPlaylist()
                            ? 'bg-gt-primary/10 border border-gt-primary/30 cursor-default'
                            : 'bg-white/5 hover:bg-white/10 border border-transparent'
                        }`}
                        onClick={() => !isInPlaylist() && handleAddToPlaylist(playlist.id)}
                        disabled={isInPlaylist()}
                      >
                        <div class="flex items-center justify-between">
                          <div>
                            <div class="font-medium">{playlist.name}</div>
                            <div class="text-xs text-white/40">
                              {playlist.clipIds.length} clip{playlist.clipIds.length !== 1 ? 's' : ''}
                            </div>
                          </div>
                          <Show when={isInPlaylist()}>
                            <span class="text-xs text-gt-primary">Already added</span>
                          </Show>
                        </div>
                      </button>
                    );
                  }}
                </For>
              </div>
            </div>
          </div>
        </div>
      </Show>

      {/* Solo Play Modal */}
      <Show when={playingClip()}>
        <div class="fixed inset-0 bg-black z-70 flex flex-col">
          {/* Header */}
          <div class="p-4 border-b border-white/10 flex items-center justify-between bg-gt-surface/80 backdrop-blur-sm">
            <div class="flex items-center gap-3">
              <span class={`system-badge ${playingClip()!.system}`}>
                {SYSTEM_NAMES[playingClip()!.system]}
              </span>
              <div>
                <h3 class="font-medium">{playingClip()!.title}</h3>
                <p class="text-sm text-white/50">{playingClip()!.gameName}</p>
              </div>
            </div>
            <button
              class="px-4 py-2 bg-red-500/80 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-2"
              onClick={handleStopPlaying}
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 6h12v12H6z" />
              </svg>
              Stop
            </button>
          </div>

          {/* Game container */}
          <div class="flex-1 relative bg-black">
            <div id="game-container" class="w-full h-full" />
            <Show when={isPlayingLoading()}>
              <div class="absolute inset-0 bg-black/80 flex items-center justify-center">
                <div class="text-center">
                  <div class="spinner mx-auto mb-4" />
                  <p class="text-white/60">Loading...</p>
                </div>
              </div>
            </Show>
          </div>

          {/* Controls hint */}
          <div class="p-2 bg-gt-surface/80 backdrop-blur-sm text-center text-xs text-white/40">
            Press ESC or click Stop to exit • Keyboard/gamepad controls work in the game area
          </div>
        </div>
      </Show>

      {/* Condition Editing Modal */}
      <Show when={editingConditionsClipId()}>
        {(() => {
          const clip = clips().find((c) => c.id === editingConditionsClipId());
          if (!clip) return null;

          return (
            <div
              class="fixed inset-0 bg-black/80 flex items-center justify-center z-60"
              onClick={cancelEditingConditions}
            >
              <div
                class="bg-gt-surface rounded-2xl max-w-lg w-full mx-4 max-h-[80vh] overflow-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div class="p-4 border-b border-white/10 flex justify-between items-center">
                  <div>
                    <h3 class="text-lg font-bold">Exit Conditions</h3>
                    <p class="text-sm text-white/50">{clip.title}</p>
                  </div>
                  <button
                    class="p-2 rounded-lg hover:bg-white/10 transition-colors"
                    onClick={cancelEditingConditions}
                  >
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                    </svg>
                  </button>
                </div>

                <div class="p-4">
                  <Show when={loadingConditions()}>
                    <div class="flex items-center justify-center py-8">
                      <div class="spinner" />
                    </div>
                  </Show>

                  <Show when={!loadingConditions()}>
                    {/* Memory profile status */}
                    <Show when={memoryProfile()}>
                      <div class="mb-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg text-sm">
                        <div class="flex items-center justify-between">
                          <div class="flex items-center gap-2">
                            <span class="text-green-400">✓</span>
                            <span>Memory profile: <strong>{memoryProfile()!.profile.gameName}</strong></span>
                          </div>
                          <Show when={availableProfiles().length > 1}>
                            <select
                              class="px-2 py-1 bg-gt-dark border border-white/20 rounded text-xs focus:border-gt-primary focus:outline-none"
                              value={memoryProfile()!.profile.id}
                              onChange={(e) => selectMemoryProfile(e.currentTarget.value)}
                            >
                              <For each={availableProfiles()}>
                                {(profile) => (
                                  <option value={profile.id}>
                                    {profile.gameName}
                                  </option>
                                )}
                              </For>
                            </select>
                          </Show>
                        </div>
                        <p class="text-xs text-white/50 mt-1">
                          {memoryProfile()!.events.length} events available
                        </p>
                      </div>
                    </Show>

                    <Show when={!memoryProfile()}>
                      <div class="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg text-sm">
                        <div class="flex items-start gap-2">
                          <span class="text-yellow-400">⚠️</span>
                          <div class="flex-1">
                            <p class="text-yellow-200">No memory profile auto-detected</p>
                            <Show
                              when={availableProfiles().length > 0}
                              fallback={
                                <p class="text-xs text-white/50 mt-1">
                                  No memory profiles available on server.
                                </p>
                              }
                            >
                              <p class="text-xs text-white/50 mt-1 mb-2">
                                Select a profile manually:
                              </p>
                              <select
                                class="w-full px-3 py-2 bg-gt-dark border border-white/20 rounded-lg text-sm focus:border-gt-primary focus:outline-none"
                                onChange={(e) => selectMemoryProfile(e.currentTarget.value)}
                              >
                                <option value="">-- Select Profile --</option>
                                <For each={availableProfiles()}>
                                  {(profile) => (
                                    <option value={profile.id}>
                                      {profile.gameName} ({profile.system.toUpperCase()})
                                    </option>
                                  )}
                                </For>
                              </select>
                            </Show>
                          </div>
                        </div>
                      </div>
                    </Show>

                    {/* Win/Lose Conditions */}
                    <Show when={memoryProfile()}>
                      {/* Win Conditions - Green */}
                      <div class="mb-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
                        <div class="flex items-center gap-2 mb-2">
                          <span class="text-green-400 text-lg">🏆</span>
                          <h4 class="text-sm font-medium text-green-300">Win Conditions</h4>
                          <span class="text-xs text-white/40 ml-auto">
                            Triggers when player succeeds
                          </span>
                        </div>
                        <Show
                          when={getWinEvents().length > 0}
                          fallback={
                            <p class="text-white/40 text-sm mb-2">No win conditions</p>
                          }
                        >
                          <div class="flex flex-wrap gap-2 mb-2">
                            <For each={getWinEvents()}>
                              {(event) => (
                                <ConditionBadge
                                  event={event}
                                  onRemove={() => handleRemoveWinCondition(event.id)}
                                />
                              )}
                            </For>
                          </div>
                        </Show>
                        <button
                          class="w-full px-3 py-2 border border-dashed border-green-500/40 rounded-lg text-sm text-green-300/70 hover:bg-green-500/10 hover:border-green-500/60 transition-colors flex items-center justify-center gap-2"
                          onClick={() => openConditionPicker('win')}
                        >
                          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                          </svg>
                          {winConditions().length > 0 ? 'Change Win Conditions' : 'Add Win Condition'}
                        </button>
                      </div>

                      {/* Lose Conditions - Red */}
                      <div class="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
                        <div class="flex items-center gap-2 mb-2">
                          <span class="text-red-400 text-lg">💀</span>
                          <h4 class="text-sm font-medium text-red-300">Lose Conditions</h4>
                          <span class="text-xs text-white/40 ml-auto">
                            Triggers when player fails
                          </span>
                        </div>

                        {/* Death = Lose Toggle */}
                        <Show when={getDeathEvents().length > 0}>
                          <label class="flex items-center gap-2 mb-3 p-2 bg-red-500/20 rounded-lg cursor-pointer hover:bg-red-500/30 transition-colors">
                            <input
                              type="checkbox"
                              checked={useDeathAsLose()}
                              onChange={toggleDeathAsLose}
                              class="w-4 h-4 rounded border-red-400 text-red-500 focus:ring-red-500"
                            />
                            <span class="text-sm text-red-200">Death = Lose</span>
                            <span class="text-xs text-white/40 ml-auto">
                              Auto-add death events
                            </span>
                          </label>
                        </Show>

                        <Show
                          when={getLoseEvents().length > 0}
                          fallback={
                            <p class="text-white/40 text-sm mb-2">No lose conditions</p>
                          }
                        >
                          <div class="flex flex-wrap gap-2 mb-2">
                            <For each={getLoseEvents()}>
                              {(event) => (
                                <ConditionBadge
                                  event={event}
                                  onRemove={() => handleRemoveLoseCondition(event.id)}
                                />
                              )}
                            </For>
                          </div>
                        </Show>
                        <button
                          class="w-full px-3 py-2 border border-dashed border-red-500/40 rounded-lg text-sm text-red-300/70 hover:bg-red-500/10 hover:border-red-500/60 transition-colors flex items-center justify-center gap-2"
                          onClick={() => openConditionPicker('lose')}
                        >
                          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                          </svg>
                          {loseConditions().length > 0 ? 'Change Lose Conditions' : 'Add Lose Condition'}
                        </button>
                      </div>

                      {/* Info about conditions */}
                      <Show when={winConditions().length === 0 && loseConditions().length === 0}>
                        <p class="text-white/40 text-sm text-center mb-4">
                          No conditions set - clip will use fixed duration timer
                        </p>
                      </Show>

                      {/* Timeout setting and behavior */}
                      <Show when={winConditions().length > 0 || loseConditions().length > 0}>
                        <div class="mb-4 pt-4 border-t border-white/10">
                          <label class="flex items-center justify-between text-sm mb-2">
                            <span class="text-white/70">Timeout (seconds)</span>
                            <input
                              type="number"
                              min="10"
                              max="300"
                              placeholder="No timeout"
                              value={conditionTimeout() || ''}
                              onInput={(e) => {
                                const val = parseInt(e.currentTarget.value);
                                setConditionTimeout(isNaN(val) ? undefined : val);
                              }}
                              class="w-24 px-2 py-1 text-right bg-white/10 border border-white/20 rounded focus:border-gt-primary focus:outline-none"
                            />
                          </label>

                          {/* Timeout behavior explanation */}
                          <div class={`p-2 rounded-lg text-xs ${
                            getTimeoutResult() === 'win'
                              ? 'bg-green-500/20 text-green-300'
                              : getTimeoutResult() === 'lose'
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-white/10 text-white/60'
                          }`}>
                            <Show when={getTimeoutResult() === 'win'}>
                              <span class="flex items-center gap-1">
                                <span>🏆</span> Timeout = WIN (survived without losing)
                              </span>
                            </Show>
                            <Show when={getTimeoutResult() === 'lose'}>
                              <span class="flex items-center gap-1">
                                <span>💀</span> Timeout = LOSE (failed to meet win condition)
                              </span>
                            </Show>
                            <Show when={getTimeoutResult() === 'none'}>
                              <span>Timeout ends clip and moves to next</span>
                            </Show>
                          </div>
                        </div>
                      </Show>
                    </Show>

                    {/* Actions */}
                    <div class="flex gap-2 pt-4 border-t border-white/10">
                      <button
                        class="flex-1 px-4 py-2 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors font-medium"
                        onClick={saveConditions}
                      >
                        Save Conditions
                      </button>
                      <button
                        class="flex-1 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                        onClick={cancelEditingConditions}
                      >
                        Cancel
                      </button>
                    </div>
                  </Show>
                </div>
              </div>
            </div>
          );
        })()}
      </Show>

      {/* Condition Picker Modal */}
      <Show when={showConditionPicker() && memoryProfile()}>
        <ConditionPicker
          events={memoryProfile()!.events}
          selectedEventIds={pickingConditionType() === 'win' ? winConditions() : loseConditions()}
          onSelect={handleConditionPickerSelect}
          onClose={() => setShowConditionPicker(false)}
          gameName={memoryProfile()!.profile.gameName}
          multiSelect={true}
          title={pickingConditionType() === 'win' ? 'Select Win Conditions' : 'Select Lose Conditions'}
        />
      </Show>
    </div>
  );
};

export default ClipLibrary;
