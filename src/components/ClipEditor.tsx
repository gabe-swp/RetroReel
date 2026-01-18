import { Component, createSignal, For, Index, Show, onCleanup, createEffect, createMemo } from 'solid-js';
import { clipCreator, getImportedRoms, formatFileSize, saveGameManager, emulatorManager } from '@/core';
import type { AutoSaveState as ClipCreatorAutoSaveState } from '@/core/ClipCreator';
import { getClipsByGameId, updateClip, deleteClip, updateSaveStateMetadata, getAllPlaylists, savePlaylist, updatePlaylist, getSystemBindings } from '@/storage';
import { updateClip as updateServerClip, isServerAvailable } from '@/services/apiClient';
import { SYSTEM_NAMES } from '@/types';
import type { StoredRom, Clip, StoredSaveState, StoredSaveGame, Playlist, GameEvent, ConditionalClipSettings, SystemBindings } from '@/types';
import AddToPlaylistModal from './AddToPlaylistModal';
import ConditionPicker from './ConditionPicker';
import ConditionBadge from './ConditionBadge';
import MemoryCalibrator from './MemoryCalibrator';
import { getMemoryProfileByRomHash, getMemoryProfiles, getMemoryProfileById, type FullMemoryProfile } from '@/services';
import type { GameMemoryProfile } from '@/types';
import { getSpeedControlKeys, type SpeedControlKeys, getWorkflowControlKeys, type WorkflowControlKeys, formatGamepadName, formatKeyName } from '@/utils/defaultKeyBindings';

interface ClipEditorProps {
  onClipCreated?: (clip: Clip) => void;
  onClose?: () => void;
}

type EditorStep = 'select-rom' | 'play-game';

// Format date/time nicely
function formatDateTime(isoString?: string): string {
  if (!isoString) return 'Unknown';
  const date = new Date(isoString);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Clip Editor - Create clips from ROMs
 */
const ClipEditor: Component<ClipEditorProps> = (props) => {
  const [step, setStep] = createSignal<EditorStep>('select-rom');
  const [roms, setRoms] = createSignal<StoredRom[]>([]);
  const [selectedRom, setSelectedRom] = createSignal<StoredRom | null>(null);
  const [isLoading, setIsLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // Save state management
  const [saveStates, setSaveStates] = createSignal<StoredSaveState[]>([]);
  const [clips, setClips] = createSignal<Clip[]>([]);
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  // Clip creation modal
  const [showClipPicker, setShowClipPicker] = createSignal(false);

  // Add to playlist modal state
  const [showAddToPlaylist, setShowAddToPlaylist] = createSignal(false);
  const [newlyCreatedClip, setNewlyCreatedClip] = createSignal<Clip | null>(null);

  // Editing state
  const [editingClipId, setEditingClipId] = createSignal<string | null>(null);
  const [editingClipTitle, setEditingClipTitle] = createSignal('');
  const [editingSaveStateId, setEditingSaveStateId] = createSignal<string | null>(null);
  const [editingSaveStateName, setEditingSaveStateName] = createSignal('');

  // Conditional clips state
  const [memoryProfile, setMemoryProfile] = createSignal<FullMemoryProfile | null>(null);
  const [selectedExitConditions, setSelectedExitConditions] = createSignal<string[]>([]);
  const [showConditionPicker, setShowConditionPicker] = createSignal(false);
  const [conditionTimeout, setConditionTimeout] = createSignal<number | undefined>(undefined);
  const [showConditionHint] = createSignal(true); // Always show hint for now

  // Auto-save round robin state
  const [autoSaveEnabled, setAutoSaveEnabled] = createSignal(false);
  const [autoSaveCount, setAutoSaveCount] = createSignal(0);
  const [autoSaveExpanded, setAutoSaveExpanded] = createSignal(false);
  const [autoSaveStates, setAutoSaveStates] = createSignal<ClipCreatorAutoSaveState[]>([]);
  // Note: Memory usage tracking removed - can be re-added if UI needs it
  const [archivingStateId, setArchivingStateId] = createSignal<string | null>(null);

  // Memory calibration
  const [showCalibrator, setShowCalibrator] = createSignal(false);

  // Available memory profiles for manual selection
  const [availableProfiles, setAvailableProfiles] = createSignal<GameMemoryProfile[]>([]);

  // Save games (battery/SRAM saves)
  const [saveGames, setSaveGames] = createSignal<StoredSaveGame[]>([]);
  const [saveGamesExpanded, setSaveGamesExpanded] = createSignal(false);
  const [importingSaveGame, setImportingSaveGame] = createSignal(false);

  // Mobile panel visibility
  const [sidePanelOpen, setSidePanelOpen] = createSignal(false);

  // Collapsible panel sections
  const [controlsHintExpanded, setControlsHintExpanded] = createSignal(false); // Default collapsed for space
  const [quickActionsExpanded, setQuickActionsExpanded] = createSignal(false); // Save/Load buttons collapsed by default
  const [memoryProfileExpanded, setMemoryProfileExpanded] = createSignal(false);
  const [clipsExpanded, setClipsExpanded] = createSignal(true); // Default expanded

  // Memo for auto-save slot indices (used in buffer indicator)
  const autoSaveSlotIndices = createMemo(() =>
    Array.from({ length: clipCreator.maxAutoSaveSlots }, (_, i) => i)
  );
  const [saveStatesExpanded, setSaveStatesExpanded] = createSignal(true); // Default expanded

  // Load ROMs and profiles on mount
  (async () => {
    const loadedRoms = await getImportedRoms();

    // Filter out .bin companion files when .cue files exist
    const cueFilesExist = loadedRoms.some(r => r.fileName.toLowerCase().endsWith('.cue'));
    const filteredRoms = cueFilesExist
      ? loadedRoms.filter(r => !r.fileName.toLowerCase().endsWith('.bin'))
      : loadedRoms;

    setRoms(filteredRoms);

    // Load available memory profiles for manual selection
    try {
      const profilesResponse = await getMemoryProfiles();
      if (profilesResponse.profiles) {
        setAvailableProfiles(profilesResponse.profiles);
      }
    } catch (err) {
      console.warn('Could not load memory profiles:', err);
    }
  })();

  // Cleanup on unmount - ensure emulation stops
  onCleanup(async () => {
    try {
      if (clipCreator.editing) {
        await clipCreator.exitEditing();
      }
    } catch (err) {
      console.warn('Error cleaning up emulator on unmount:', err);
    }
  });

  // Speed control state
  const [isFastForward, setIsFastForward] = createSignal(false);
  const [isSlowMotion, setIsSlowMotion] = createSignal(false);
  // Note: Rewind state is managed by the emulator directly via setRewind()
  const [isRewinding] = createSignal(false);

  // Key bindings for speed controls (loaded when ROM is selected)
  // Note: Speed controls go through the emulator's own settings
  const [speedControlKeys, setSpeedControlKeys] = createSignal<SpeedControlKeys | null>(null);

  // Key bindings for workflow controls (save state, load, clip creation)
  const [workflowControlKeys, setWorkflowControlKeys] = createSignal<WorkflowControlKeys | null>(null);

  // Load key bindings when ROM is selected
  createEffect(() => {
    const rom = selectedRom();
    if (rom) {
      getSystemBindings(rom.system).then((bindings: SystemBindings) => {
        const speedKeys = getSpeedControlKeys(bindings);
        setSpeedControlKeys(speedKeys);
        console.log('ClipEditor: Loaded speed control keys for', rom.system, speedKeys);

        const workflowKeys = getWorkflowControlKeys(bindings);
        setWorkflowControlKeys(workflowKeys);
        console.log('ClipEditor: Loaded workflow control keys for', rom.system, workflowKeys);
      });
    }
  });

  // Gamepad polling for workflow and speed control bindings
  let gamepadInterval: number | null = null;

  // Map gamepad button name to standard index
  const GAMEPAD_NAME_TO_INDEX: Record<string, number> = {
    'BUTTON_1': 0, 'BUTTON_2': 1, 'BUTTON_3': 2, 'BUTTON_4': 3,
    'LEFT_TOP_SHOULDER': 4, 'RIGHT_TOP_SHOULDER': 5,
    'LEFT_BOTTOM_SHOULDER': 6, 'RIGHT_BOTTOM_SHOULDER': 7,
    'SELECT': 8, 'START': 9, 'LEFT_STICK': 10, 'RIGHT_STICK': 11,
    'DPAD_UP': 12, 'DPAD_DOWN': 13, 'DPAD_LEFT': 14, 'DPAD_RIGHT': 15,
  };

  // Helper to get gamepad button index from name
  const getGamepadButtonIndex = (name: string): number | null => {
    if (!name) return null;
    return GAMEPAD_NAME_TO_INDEX[name] ?? null;
  };

  // Keyboard shortcuts for workflow controls (configurable via key bindings)
  // Note: Speed controls (fast-forward, rewind, slow-mo) are handled by the emulator's own settings
  createEffect(() => {
    if (step() !== 'play-game') return;

    const keys = workflowControlKeys();
    if (!keys) return; // Wait for keys to load

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (isLoading()) return;

      // Check configurable workflow keyboard shortcuts
      if (e.key === keys.saveState.keyboard && keys.saveState.keyboard) {
        e.preventDefault();
        handleCreateSaveState();
      } else if (e.key === keys.loadLast.keyboard && keys.loadLast.keyboard) {
        e.preventDefault();
        handleLoadLastSaveState();
      } else if (e.key === keys.quickClip.keyboard && keys.quickClip.keyboard) {
        e.preventDefault();
        handleQuickClip();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    onCleanup(() => {
      window.removeEventListener('keydown', handleKeyDown);
    });
  });

  // Track gamepad button states for workflow controls (configurable)
  // LB+RB combo triggers Load Last State instead of individual actions
  let lastSaveStatePressed = false;
  let lastQuickClipPressed = false;
  let lastComboPressed = false;

  createEffect(() => {
    // Only poll gamepad when in play-game step
    if (step() === 'play-game') {
      gamepadInterval = window.setInterval(() => {
        const keys = workflowControlKeys();
        if (!keys) return; // Wait for keys to load

        const gamepads = navigator.getGamepads();

        for (const gamepad of gamepads) {
          if (!gamepad) continue;

          // Check if ANY button is pressed on the gamepad
          // If so, ensure the emulator iframe has focus for game controls
          const anyButtonPressed = gamepad.buttons.some(b => b.pressed);
          if (anyButtonPressed) {
            // Focus the iframe so EmulatorJS can receive gamepad input
            emulatorManager.focusIframe();
          }

          // Get button indices from configured bindings
          const saveStateIdx = getGamepadButtonIndex(keys.saveState.gamepad);
          const quickClipIdx = getGamepadButtonIndex(keys.quickClip.gamepad);

          // Check each configured button (only if bound)
          const saveStatePressed = saveStateIdx !== null && (gamepad.buttons[saveStateIdx]?.pressed ?? false);
          const quickClipPressed = quickClipIdx !== null && (gamepad.buttons[quickClipIdx]?.pressed ?? false);

          // Combo detection: both Save State + Quick Clip buttons = Load Last State
          const comboPressed = saveStatePressed && quickClipPressed;

          // Combo (LB+RB by default) - Load Last State - check first, takes priority
          if (comboPressed && !lastComboPressed && !isLoading()) {
            handleLoadLastSaveState();
          }
          // Save State only (not in combo) - edge detection
          else if (saveStatePressed && !lastSaveStatePressed && !quickClipPressed && !isLoading()) {
            handleCreateSaveState();
          }
          // Quick Clip only (not in combo) - edge detection
          else if (quickClipPressed && !lastQuickClipPressed && !saveStatePressed && !isLoading()) {
            handleQuickClip();
          }

          lastSaveStatePressed = saveStatePressed;
          lastQuickClipPressed = quickClipPressed;
          lastComboPressed = comboPressed;
        }
      }, 100);
    } else {
      if (gamepadInterval) {
        clearInterval(gamepadInterval);
        gamepadInterval = null;
      }
    }
  });

  onCleanup(() => {
    if (gamepadInterval) {
      clearInterval(gamepadInterval);
    }
  });

  // Load last save state
  async function handleLoadLastSaveState() {
    const states = saveStates();
    if (states.length === 0) {
      const keys = workflowControlKeys();
      const hint = keys?.saveState.keyboard ? formatKeyName(keys.saveState.keyboard) : 'Save State button';
      showToast(`No save states yet (${hint} to create)`);
      return;
    }

    // Use the most recent save state
    const lastState = states[states.length - 1];

    setIsLoading(true);
    try {
      await clipCreator.loadSaveState(lastState);
      showToast(`Loaded: ${lastState.displayName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load save state');
    } finally {
      setIsLoading(false);
    }
  }

  // Get or create a ROM-specific playlist
  async function getOrCreateRomPlaylist(rom: StoredRom): Promise<Playlist> {
    const gameName = getGameName(rom);
    const playlistId = `rom-${rom.id}`;

    // Check if playlist already exists
    const allPlaylists = await getAllPlaylists();
    const existing = allPlaylists.find(p => p.id === playlistId);

    if (existing) {
      return existing;
    }

    // Create new playlist for this ROM
    const newPlaylist: Playlist = {
      id: playlistId,
      name: `${gameName} - Clips`,
      description: `Auto-created playlist for ${gameName} clips`,
      clipIds: [],
      mode: 'curated',
      createdAt: new Date().toISOString(),
    };

    await savePlaylist(newPlaylist);
    return newPlaylist;
  }

  // Quick clip creation
  // Uses round robin auto-save state or last manual save, or falls back to persisted save states
  // Automatically adds to ROM-specific playlist - no dialog interruption
  async function handleQuickClip() {
    const rom = selectedRom();
    if (!rom) return;

    // Check if we have a state from round robin (auto-save or manual)
    const hasRoundRobinState = clipCreator.hasStateForClipCreation();

    // If no round robin state, fall back to persisted save states
    if (!hasRoundRobinState) {
      const states = saveStates();
      if (states.length === 0) {
        const keys = workflowControlKeys();
        const hint = keys?.saveState.keyboard ? formatKeyName(keys.saveState.keyboard) : 'Save State button';
        showToast(`Create a save state first (${hint}) or enable auto-save`);
        return;
      }

      // Use persisted save state (legacy behavior)
      const lastState = states[states.length - 1];
      setIsLoading(true);
      setError(null);

      try {
        const clip = await clipCreator.createClipFromSaveState(lastState, {
          title: generateClipName(),
          gameName: getGameName(rom),
          durationSeconds: 15,
          difficulty: 'medium',
        });

        const playlist = await getOrCreateRomPlaylist(rom);
        const updatedClipIds = [...playlist.clipIds, clip.id];
        await updatePlaylist(playlist.id, { clipIds: updatedClipIds });

        props.onClipCreated?.(clip);
        await loadClips();
        showToast(`Clip created: ${clip.title}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create clip');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Use round robin state (auto-save or manual save)
    setIsLoading(true);
    setError(null);

    try {
      const result = await clipCreator.createClipFromBestState({
        title: generateClipName(),
        gameName: getGameName(rom),
        durationSeconds: 15, // 15 seconds for quick clips
        difficulty: 'medium',
      });

      // Auto-add to ROM-specific playlist
      const playlist = await getOrCreateRomPlaylist(rom);
      const updatedClipIds = [...playlist.clipIds, result.clip.id];
      await updatePlaylist(playlist.id, { clipIds: updatedClipIds });

      props.onClipCreated?.(result.clip);
      await loadClips();

      // Show toast with source info
      const sourceLabel = result.source === 'manual' ? 'manual save' : result.source === 'auto' ? 'auto-save' : 'current state';
      showToast(`Clip created from ${sourceLabel}: ${result.clip.title}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create clip');
    } finally {
      setIsLoading(false);
    }
  }

  function showToast(message: string) {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  }

  function getGameName(rom: StoredRom): string {
    return rom.displayName || rom.fileName.replace(/\.[^.]+$/, '');
  }

  async function handleRomSelect(rom: StoredRom) {
    setSelectedRom(rom);
    setIsLoading(true);
    setError(null);

    // Reset conditional clips state
    setMemoryProfile(null);
    setSelectedExitConditions([]);
    setConditionTimeout(undefined);

    // First switch to play-game step so container is rendered
    setStep('play-game');

    // Wait for DOM to update
    await new Promise(resolve => setTimeout(resolve, 100));

    try {
      await clipCreator.loadRomForEditing(rom);
      // Load save states, clips, and save games for this ROM
      await loadSaveStates();
      await loadClips();
      await loadSaveGames();

      // Try to fetch memory profile for conditional clips support
      if (rom.sha256Hash) {
        const profile = await getMemoryProfileByRomHash(rom.sha256Hash);
        if (profile) {
          setMemoryProfile(profile);
          console.log(`Loaded memory profile: ${profile.profile.gameName} (${profile.events.length} events)`);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ROM');
      setStep('select-rom'); // Go back on error
    } finally {
      setIsLoading(false);
    }
  }

  async function loadSaveStates() {
    const states = await clipCreator.getSaveStatesForCurrentRom();
    setSaveStates(states);
  }

  async function loadClips() {
    const rom = selectedRom();
    if (!rom) return;
    const gameClips = await getClipsByGameId(rom.id);
    setClips(gameClips);
  }

  // Load save games for current ROM
  async function loadSaveGames() {
    const rom = selectedRom();
    if (!rom) {
      setSaveGames([]);
      return;
    }
    const games = await saveGameManager.getSaveGamesForRom(rom.id);
    setSaveGames(games);
  }

  // Import a .sav file
  async function handleImportSaveGame() {
    const rom = selectedRom();
    if (!rom) return;

    // Create file input
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.sav,.srm';

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;

      setImportingSaveGame(true);
      try {
        await saveGameManager.importSaveGame(file, rom);
        await loadSaveGames();
        showToast(`Imported save: ${file.name}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to import save game');
      } finally {
        setImportingSaveGame(false);
      }
    };

    input.click();
  }

  // Export a save game
  async function handleExportSaveGame(saveGame: StoredSaveGame) {
    await saveGameManager.exportSaveGame(saveGame);
    showToast(`Exported: ${saveGame.displayName}`);
  }

  // Delete a save game
  async function handleDeleteSaveGame(saveGame: StoredSaveGame) {
    if (!confirm(`Delete save "${saveGame.displayName}"?`)) return;

    try {
      await saveGameManager.deleteSaveGame(saveGame);
      await loadSaveGames();
      showToast('Save game deleted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete save game');
    }
  }

  // Auto-generate clip name
  function generateClipName(): string {
    const rom = selectedRom();
    const gameName = rom ? getGameName(rom) : 'Game';
    const clipCount = clips().length + 1;
    return `${gameName} - Clip ${clipCount}`;
  }

  // Get selected events from IDs
  function getSelectedEvents(): GameEvent[] {
    const profile = memoryProfile();
    if (!profile) return [];
    return selectedExitConditions()
      .map(id => profile.events.find(e => e.id === id))
      .filter((e): e is GameEvent => e !== undefined);
  }

  // Build conditional settings for clip
  function buildConditionalSettings(): ConditionalClipSettings | undefined {
    const exitConditionIds = selectedExitConditions();
    if (exitConditionIds.length === 0) return undefined;

    const profile = memoryProfile();

    return {
      profileId: profile?.profile.id || null, // Include profile ID for server sync
      exitConditions: exitConditionIds.map((eventId, index) => ({
        id: `exit-${index}`,
        clipId: '', // Will be set when clip is created
        eventId,
        sortOrder: index,
      })),
      exitLogic: 'OR',
      conditionTimeout: conditionTimeout(),
      minPlayTime: 1, // 1 second minimum
      onTimeout: 'next',
      debounceMs: 2000,
      showConditionHint: showConditionHint(),
    };
  }

  // Handle condition selection
  function handleConditionSelect(eventIds: string[]) {
    setSelectedExitConditions(eventIds);
  }

  // Remove a selected condition
  function handleRemoveCondition(eventId: string) {
    setSelectedExitConditions(prev => prev.filter(id => id !== eventId));
  }

  // Auto-generate save state name
  function generateSaveStateName(): string {
    const stateCount = saveStates().length + 1;
    return `Save ${stateCount}`;
  }

  // Refresh auto-save states list
  function refreshAutoSaveStates() {
    setAutoSaveStates(clipCreator.getAllAutoSaveStates());
    setAutoSaveCount(clipCreator.autoSaveCount);
  }

  // Track if buffer has started wrapping (for visual indicator)
  const [isBufferWrapping, setIsBufferWrapping] = createSignal(false);

  // Toggle auto-save round robin feature
  function handleToggleAutoSave() {
    if (autoSaveEnabled()) {
      // Disable auto-save (but keep the buffer)
      clipCreator.stopAutoSave();
      setAutoSaveEnabled(false);
      setIsBufferWrapping(false);
      showToast('Auto-save paused (states preserved)');
    } else {
      // Enable auto-save and set up event listeners
      clipCreator.setEvents({
        onAutoSaveStateCreated: () => refreshAutoSaveStates(),
        onAutoSaveDeleted: () => refreshAutoSaveStates(),
        onAutoSaveArchived: (savedState) => {
          refreshAutoSaveStates();
          loadSaveStates(); // Refresh the save states list too
          showToast(`Archived as "${savedState.displayName}"`);
        },
        onAutoSaveBufferWrapped: () => {
          // Buffer is full and overwriting old states
          if (!isBufferWrapping()) {
            setIsBufferWrapping(true);
            showToast('Auto-save buffer full - overwriting oldest states');
          }
          refreshAutoSaveStates();
        },
      });
      clipCreator.startAutoSave();
      setAutoSaveEnabled(true);
      // Check if buffer is already full (in case we're resuming)
      setIsBufferWrapping(clipCreator.autoSaveCount >= clipCreator.maxAutoSaveSlots);
      refreshAutoSaveStates();
      showToast(`Auto-save enabled (every 10s, max ${clipCreator.maxAutoSaveSlots} states)`);
    }
  }

  // Load last auto-save state
  function handleLoadLastAutoSave() {
    if (clipCreator.loadLastAutoSave()) {
      showToast('Loaded last auto-save');
    } else {
      showToast('No auto-save states available');
    }
  }

  // Load specific auto-save state by ID
  function handleLoadAutoSaveState(id: string) {
    if (clipCreator.loadAutoSaveStateById(id)) {
      showToast('State loaded');
    } else {
      showToast('Failed to load state - emulator may not be ready');
    }
  }

  // Delete specific auto-save state
  function handleDeleteAutoSaveState(id: string) {
    clipCreator.deleteAutoSaveState(id);
    refreshAutoSaveStates();
  }

  // Archive auto-save state to persistent storage
  async function handleArchiveAutoSaveState(id: string) {
    setArchivingStateId(id);
    try {
      await clipCreator.archiveAutoSaveState(id);
    } finally {
      setArchivingStateId(null);
    }
  }

  // Format bytes for display
  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  // Format relative time
  function formatTimeAgo(timestamp: number): string {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
  }

  // Open clip picker modal
  function handleOpenClipPicker() {
    if (saveStates().length === 0) {
      setError('Create a save state first before making a clip');
      return;
    }
    setShowClipPicker(true);
  }

  // Create clip from selected save state
  async function handleCreateClipFromState(state: StoredSaveState) {
    const rom = selectedRom();
    if (!rom) return;

    setIsLoading(true);
    setError(null);
    setShowClipPicker(false);

    try {
      // Build conditional settings if conditions are selected
      const conditionalSettings = buildConditionalSettings();

      // If using conditions, use condition timeout or a longer duration
      const durationSeconds = conditionalSettings?.conditionTimeout || 60;

      const clip = await clipCreator.createClipFromSaveState(state, {
        title: generateClipName(),
        gameName: getGameName(rom),
        durationSeconds,
        difficulty: 'medium',
        conditionalSettings, // Include conditions - saved to IndexedDB with clip
      });

      if (conditionalSettings) {
        console.log('Clip created with conditional settings:', conditionalSettings);
      }

      props.onClipCreated?.(clip);
      await loadClips();

      // Reset condition selections for next clip
      setSelectedExitConditions([]);
      setConditionTimeout(undefined);

      // Show add to playlist modal
      setNewlyCreatedClip(clip);
      setShowAddToPlaylist(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create clip');
    } finally {
      setIsLoading(false);
    }
  }

  // Handle playlist modal close
  function handlePlaylistModalClose() {
    setShowAddToPlaylist(false);
    setNewlyCreatedClip(null);
    showToast('Clip created!');
  }

  // Handle clip added to playlist
  function handleClipAddedToPlaylist() {
    setShowAddToPlaylist(false);
    setNewlyCreatedClip(null);
    showToast('Clip created and added to playlist!');
  }

  async function handleCreateSaveState() {
    setIsLoading(true);
    setError(null);

    try {
      await clipCreator.createSaveState(generateSaveStateName());
      await loadSaveStates();
      showToast('Save state created!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create save state');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleLoadSaveState(state: StoredSaveState) {
    setIsLoading(true);
    try {
      await clipCreator.loadSaveState(state);
      showToast('Save state loaded!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load save state');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleDeleteSaveState(state: StoredSaveState) {
    if (!confirm(`Delete save state "${state.displayName}"?`)) return;

    try {
      await clipCreator.deleteSaveState(state.id, state.fileName);
      await loadSaveStates();
      showToast('Save state deleted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete save state');
    }
  }

  async function handleDeleteClip(clip: Clip) {
    if (!confirm(`Delete clip "${clip.title}"?`)) return;

    try {
      await deleteClip(clip.id);
      await loadClips();
      showToast('Clip deleted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete clip');
    }
  }

  // Inline editing for clips
  function startEditingClip(clip: Clip) {
    setEditingClipId(clip.id);
    setEditingClipTitle(clip.title);
  }

  async function saveClipEdit() {
    const clipId = editingClipId();
    if (!clipId) return;

    try {
      // Update locally
      await updateClip(clipId, { title: editingClipTitle() });

      // Sync to server if available
      try {
        const serverAvailable = await isServerAvailable();
        if (serverAvailable) {
          const result = await updateServerClip(clipId, { title: editingClipTitle() });
          if (!result.success) {
            console.warn('Failed to sync clip update to server:', result.error);
          } else {
            console.log('Clip synced to server:', clipId);
          }
        }
      } catch (syncErr) {
        console.warn('Server sync failed (will sync later):', syncErr);
      }

      await loadClips();
      setEditingClipId(null);
      showToast('Clip updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update clip');
    }
  }

  function cancelClipEdit() {
    setEditingClipId(null);
    setEditingClipTitle('');
  }

  // Inline editing for save states
  function startEditingSaveState(state: StoredSaveState) {
    setEditingSaveStateId(state.id);
    setEditingSaveStateName(state.displayName || '');
  }

  async function saveSaveStateEdit() {
    const stateId = editingSaveStateId();
    if (!stateId) return;

    try {
      await updateSaveStateMetadata(stateId, { displayName: editingSaveStateName() });
      await loadSaveStates();
      setEditingSaveStateId(null);
      showToast('Save state updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update save state');
    }
  }

  function cancelSaveStateEdit() {
    setEditingSaveStateId(null);
    setEditingSaveStateName('');
  }

  async function handleBack() {
    if (step() === 'play-game') {
      setIsLoading(true);
      try {
        // Ensure emulation is fully stopped
        if (clipCreator.editing) {
          await clipCreator.exitEditing();
        }
      } catch (err) {
        console.warn('Error stopping emulation:', err);
      } finally {
        setSelectedRom(null);
        setClips([]);
        setSaveStates([]);
        setStep('select-rom');
        setIsLoading(false);
      }
    }
  }

  async function handleChangeRom() {
    // Stop current emulation and go back to ROM selection
    await handleBack();
  }

  async function handleClose() {
    // Only close if not in the middle of something
    if (!showClipPicker() && !showAddToPlaylist()) {
      // Clean up emulator before closing
      try {
        if (clipCreator.editing) {
          await clipCreator.exitEditing();
        }
      } catch (err) {
        console.warn('Error stopping emulation on close:', err);
      }
      props.onClose?.();
    }
  }

  return (
    <div class="fixed inset-0 bg-black flex flex-col z-50">
      {/* Header */}
      <div class="bg-gt-surface border-b border-white/10 p-4 flex items-center justify-between">
        <div class="flex items-center gap-4">
          <Show when={step() !== 'select-rom'}>
            <button class="control-btn" onClick={handleBack}>
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
              </svg>
            </button>
          </Show>
          <div>
            <h2 class="text-lg font-bold">Clip Creator</h2>
            <p class="text-sm text-white/50">
              {step() === 'select-rom' && 'Select a ROM to create clips from'}
              {step() === 'play-game' && selectedRom() && getGameName(selectedRom()!)}
            </p>
          </div>
        </div>
        <button class="control-btn" onClick={handleClose}>
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      {/* Error display */}
      <Show when={error()}>
        <div class="bg-red-500/20 border-b border-red-500/30 p-3 text-center text-red-400">
          {error()}
          <button class="ml-4 underline" onClick={() => setError(null)}>Dismiss</button>
        </div>
      </Show>

      {/* Content */}
      <div class="flex-1 overflow-auto">
        {/* Step 1: Select ROM */}
        <Show when={step() === 'select-rom'}>
          <div class="p-6 max-w-2xl mx-auto">
            <Show
              when={roms().length > 0}
              fallback={
                <div class="text-center py-12 text-white/40">
                  <p class="mb-2">No ROMs imported yet</p>
                  <p class="text-sm">Import some ROMs first to create clips</p>
                </div>
              }
            >
              <div class="grid gap-3">
                <For each={roms()}>
                  {(rom) => (
                    <button
                      class="flex items-center gap-4 p-4 bg-white/5 rounded-xl hover:bg-white/10 transition-colors text-left"
                      onClick={() => handleRomSelect(rom)}
                      disabled={isLoading()}
                    >
                      <span class={`system-badge ${rom.system}`}>
                        {SYSTEM_NAMES[rom.system]}
                      </span>
                      <span class="flex-1 truncate">{getGameName(rom)}</span>
                      <svg class="w-5 h-5 text-white/30" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
                      </svg>
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Show>

        {/* Step 2: Play Game - Emulator with side panel */}
        <Show when={step() === 'play-game'}>
          <div class="flex h-full relative">
            {/* Game area */}
            <div class="flex-1 relative bg-black">
              {/* Emulator will render in #game-container */}
              <div id="game-container" class="w-full h-full" />

              {/* Loading overlay for emulator */}
              <Show when={isLoading()}>
                <div class="absolute inset-0 bg-black/90 flex items-center justify-center z-10">
                  <div class="text-center">
                    <div class="spinner mx-auto mb-4" />
                    <p class="text-white/60">Loading...</p>
                  </div>
                </div>
              </Show>

              {/* Toast message */}
              <Show when={toastMessage()}>
                <div class="absolute top-4 left-1/2 -translate-x-1/2 bg-green-500/90 text-white px-4 py-2 rounded-lg z-20">
                  {toastMessage()}
                </div>
              </Show>

              {/* Mobile: Floating panel toggle button */}
              <button
                class="md:hidden fixed bottom-4 right-4 z-30 w-12 h-12 bg-gt-primary rounded-full shadow-lg flex items-center justify-center hover:bg-gt-primary/80 transition-all"
                onClick={() => setSidePanelOpen(!sidePanelOpen())}
              >
                <Show when={sidePanelOpen()} fallback={
                  <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" />
                  </svg>
                }>
                  <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                  </svg>
                </Show>
              </button>
            </div>

            {/* Mobile backdrop */}
            <Show when={sidePanelOpen()}>
              <div
                class="md:hidden fixed inset-0 bg-black/60 z-30"
                onClick={() => setSidePanelOpen(false)}
              />
            </Show>

            {/* Right side panel - responsive: slide-over on mobile, fixed on desktop */}
            <div class={`
              fixed md:relative inset-y-0 right-0 z-40 md:z-auto
              w-72 sm:w-64 md:w-56 lg:w-72 xl:w-80
              bg-gt-surface border-l border-white/10 flex flex-col overflow-hidden
              transform transition-transform duration-300 ease-in-out
              ${sidePanelOpen() ? 'translate-x-0' : 'translate-x-full md:translate-x-0'}
            `}>
              {/* Panel header with ROM info - compact */}
              <div class="px-2 py-1.5 border-b border-white/10">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2 min-w-0 flex-1">
                    {/* Mobile close button */}
                    <button
                      class="md:hidden p-1 hover:bg-white/10 rounded transition-colors"
                      onClick={() => setSidePanelOpen(false)}
                    >
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                      </svg>
                    </button>
                    <Show when={selectedRom()}>
                      <span class={`system-badge ${selectedRom()!.system} text-[8px] px-1 py-0.5 shrink-0`}>
                        {SYSTEM_NAMES[selectedRom()!.system]}
                      </span>
                      <span class="text-[10px] text-white/60 truncate">{getGameName(selectedRom()!)}</span>
                    </Show>
                  </div>
                  <button
                    class="text-[10px] px-1.5 py-0.5 bg-white/10 rounded hover:bg-white/20 transition-colors flex items-center gap-1 shrink-0"
                    onClick={handleChangeRom}
                    disabled={isLoading()}
                    title="Change ROM"
                  >
                    <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
                    </svg>
                    <span class="hidden sm:inline">Change</span>
                  </button>
                </div>
              </div>

              {/* Controls hint - Collapsible, very compact */}
              <div class="border-b border-white/10">
                <div
                  class="px-2 py-1 bg-black/30 flex items-center justify-between cursor-pointer hover:bg-black/40 transition-colors"
                  onClick={() => setControlsHintExpanded(!controlsHintExpanded())}
                >
                  <div class="flex items-center gap-1.5">
                    <svg
                      class={`w-3 h-3 transition-transform text-white/40 ${controlsHintExpanded() ? 'rotate-180' : ''}`}
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M7 10l5 5 5-5z"/>
                    </svg>
                    <span class="text-[10px] text-white/60">Controls</span>
                  </div>
                  {/* Speed control status indicators - always visible */}
                  <div class="flex gap-1">
                    <Show when={isFastForward()}>
                      <span class="px-1 py-0.5 bg-yellow-500/30 text-yellow-400 text-[8px] rounded">FAST</span>
                    </Show>
                    <Show when={isSlowMotion()}>
                      <span class="px-1 py-0.5 bg-blue-500/30 text-blue-400 text-[8px] rounded">SLOW</span>
                    </Show>
                    <Show when={isRewinding()}>
                      <span class="px-1 py-0.5 bg-purple-500/30 text-purple-400 text-[8px] rounded">REW</span>
                    </Show>
                  </div>
                </div>
                <Show when={controlsHintExpanded()}>
                  <div class="px-2 py-1.5 bg-black/20 text-[10px] text-white/40 space-y-0.5">
                    {/* Keyboard Controls */}
                    <div class="text-white/60 font-medium">Keyboard</div>
                    <Show when={workflowControlKeys()?.saveState.keyboard}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatKeyName(workflowControlKeys()!.saveState.keyboard)}</span>
                        <span>Save State</span>
                      </div>
                    </Show>
                    <Show when={workflowControlKeys()?.loadLast.keyboard}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatKeyName(workflowControlKeys()!.loadLast.keyboard)}</span>
                        <span>Load State</span>
                      </div>
                    </Show>
                    <Show when={workflowControlKeys()?.quickClip.keyboard}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatKeyName(workflowControlKeys()!.quickClip.keyboard)}</span>
                        <span>Quick Clip</span>
                      </div>
                    </Show>
                    <Show when={speedControlKeys()?.fastForward.keyboard}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatKeyName(speedControlKeys()!.fastForward.keyboard)}</span>
                        <span>Fast-Fwd</span>
                      </div>
                    </Show>
                    <Show when={speedControlKeys()?.slowMotion.keyboard}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatKeyName(speedControlKeys()!.slowMotion.keyboard)}</span>
                        <span>Slow-Mo</span>
                      </div>
                    </Show>
                    <Show when={speedControlKeys()?.rewind.keyboard}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatKeyName(speedControlKeys()!.rewind.keyboard)}</span>
                        <span>Rewind</span>
                      </div>
                    </Show>
                    {/* Gamepad Controls */}
                    <div class="text-white/60 font-medium mt-1">Gamepad</div>
                    <Show when={workflowControlKeys()?.saveState.gamepad}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatGamepadName(workflowControlKeys()!.saveState.gamepad)}</span>
                        <span>Save State</span>
                      </div>
                    </Show>
                    <Show when={workflowControlKeys()?.quickClip.gamepad}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatGamepadName(workflowControlKeys()!.quickClip.gamepad)}</span>
                        <span>Quick Clip</span>
                      </div>
                    </Show>
                    {/* Show combo for Load State when both Save State and Quick Clip are bound */}
                    <Show when={workflowControlKeys()?.saveState.gamepad && workflowControlKeys()?.quickClip.gamepad}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">
                          {formatGamepadName(workflowControlKeys()!.saveState.gamepad)}+{formatGamepadName(workflowControlKeys()!.quickClip.gamepad)}
                        </span>
                        <span>Load State</span>
                      </div>
                    </Show>
                    <Show when={speedControlKeys()?.fastForward.gamepad}>
                      <div class="flex justify-between">
                        <span class="font-medium text-white/60">{formatGamepadName(speedControlKeys()!.fastForward.gamepad)}</span>
                        <span>Fast-Fwd</span>
                      </div>
                    </Show>
                  </div>
                </Show>
              </div>

              {/* Auto-save round robin section - Collapsible */}
              <div class="border-b border-white/10">
                {/* Header row - clickable to expand/collapse */}
                <div
                  class="w-full px-2 sm:px-3 lg:px-4 py-2 sm:py-3 flex items-center justify-between hover:bg-white/5 transition-colors cursor-pointer"
                  onClick={() => setAutoSaveExpanded(!autoSaveExpanded())}
                >
                  <div class="flex items-center gap-1.5 sm:gap-2">
                    <svg
                      class={`w-3 h-3 sm:w-4 sm:h-4 transition-transform ${autoSaveExpanded() ? 'rotate-180' : ''}`}
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M7 10l5 5 5-5z"/>
                    </svg>
                    <div class="text-left">
                      <div class="text-xs sm:text-sm font-medium">Auto-Save</div>
                      <div class={`text-[10px] sm:text-xs ${isBufferWrapping() ? 'text-yellow-400' : 'text-white/40'}`}>
                        {autoSaveEnabled()
                          ? isBufferWrapping()
                            ? `${autoSaveCount()}/${clipCreator.maxAutoSaveSlots} (cycling)`
                            : `${autoSaveCount()}/${clipCreator.maxAutoSaveSlots}`
                          : 'Off'}
                      </div>
                    </div>
                  </div>
                  <div class="flex items-center gap-1 sm:gap-2" onClick={(e) => e.stopPropagation()}>
                    {/* Load Last button */}
                    <Show when={autoSaveCount() > 0}>
                      <button
                        class="px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10px] sm:text-xs bg-gt-primary/20 hover:bg-gt-primary/30 rounded transition-colors text-gt-primary"
                        onClick={handleLoadLastAutoSave}
                        title="Load most recent auto-save"
                      >
                        Load
                      </button>
                    </Show>
                    {/* Toggle */}
                    <button
                      class={`relative w-9 sm:w-12 h-5 sm:h-6 rounded-full transition-colors ${
                        autoSaveEnabled() ? 'bg-gt-primary' : 'bg-white/20'
                      }`}
                      onClick={handleToggleAutoSave}
                    >
                      <div
                        class={`absolute top-0.5 sm:top-1 w-3.5 sm:w-4 h-3.5 sm:h-4 rounded-full bg-white transition-transform ${
                          autoSaveEnabled() ? 'translate-x-5 sm:translate-x-7' : 'translate-x-0.5 sm:translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Expanded content */}
                <Show when={autoSaveExpanded()}>
                  <div class="px-2 sm:px-3 lg:px-4 pb-2 sm:pb-3">
                    {/* Buffer indicator bar */}
                    <Show when={autoSaveCount() > 0}>
                      <div class="flex flex-col gap-1 mb-2">
                        <div class="flex gap-0.5">
                          <Index each={autoSaveSlotIndices()}>
                            {(i) => (
                              <div
                                class={`flex-1 h-1.5 rounded-full transition-colors ${
                                  i() < autoSaveCount()
                                    ? isBufferWrapping() ? 'bg-yellow-400' : 'bg-gt-primary'
                                    : 'bg-white/10'
                                }`}
                              />
                            )}
                          </Index>
                        </div>
                        <Show when={isBufferWrapping()}>
                          <p class="text-[10px] text-yellow-400/70 text-center">
                            Buffer full - oldest states being replaced
                          </p>
                        </Show>
                      </div>
                    </Show>

                    {/* States list */}
                    <Show when={autoSaveStates().length > 0} fallback={
                      <p class="text-white/40 text-sm text-center py-2">No auto-save states yet</p>
                    }>
                      <div class="space-y-1.5 max-h-48 overflow-auto">
                        <For each={autoSaveStates()}>
                          {(state, index) => (
                            <div
                              class="flex items-center gap-2 p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors group"
                            >
                              {/* Load button (main click area) */}
                              <button
                                class="flex-1 text-left"
                                onClick={() => handleLoadAutoSaveState(state.id)}
                                title="Click to load this state"
                              >
                                <div class="flex items-center gap-2">
                                  <span class="text-xs px-1.5 py-0.5 rounded bg-white/10 font-mono">
                                    #{index() + 1}
                                  </span>
                                  <Show when={index() === 0}>
                                    <span class="text-xs px-1.5 py-0.5 rounded bg-green-500/30 text-green-400">
                                      Latest
                                    </span>
                                  </Show>
                                </div>
                                <div class="flex items-center gap-2 mt-0.5 text-xs text-white/50">
                                  <span>{formatTimeAgo(state.timestamp)}</span>
                                  <span class="text-white/30">•</span>
                                  <span>{formatBytes(state.sizeBytes)}</span>
                                </div>
                              </button>

                              {/* Action buttons */}
                              <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                {/* Archive button */}
                                <button
                                  class="p-1.5 rounded hover:bg-white/10 text-white/40 hover:text-blue-400 transition-colors"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleArchiveAutoSaveState(state.id);
                                  }}
                                  disabled={archivingStateId() === state.id}
                                  title="Archive to saved states"
                                >
                                  <Show when={archivingStateId() === state.id} fallback={
                                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                      <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/>
                                      <polyline points="17 21 17 13 7 13 7 21"/>
                                      <polyline points="7 3 7 8 15 8"/>
                                    </svg>
                                  }>
                                    <svg class="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                      <circle cx="12" cy="12" r="10" stroke-opacity="0.25"/>
                                      <path d="M12 2a10 10 0 0 1 10 10"/>
                                    </svg>
                                  </Show>
                                </button>
                                {/* Delete button */}
                                <button
                                  class="p-1.5 rounded hover:bg-white/10 text-white/40 hover:text-red-400 transition-colors"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteAutoSaveState(state.id);
                                  }}
                                  title="Delete this state"
                                >
                                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                                  </svg>
                                </button>
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>
                </Show>
              </div>

              {/* Save Games Section (Battery/SRAM saves) - Collapsible */}
              <div class="border-b border-white/10">
                {/* Header row - clickable to expand/collapse */}
                <div
                  class="w-full px-2 sm:px-3 lg:px-4 py-2 sm:py-3 flex items-center justify-between hover:bg-white/5 transition-colors cursor-pointer"
                  onClick={() => setSaveGamesExpanded(!saveGamesExpanded())}
                >
                  <div class="flex items-center gap-1.5 sm:gap-2">
                    <svg
                      class={`w-3 h-3 sm:w-4 sm:h-4 transition-transform ${saveGamesExpanded() ? 'rotate-180' : ''}`}
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M7 10l5 5 5-5z"/>
                    </svg>
                    <div class="text-left">
                      <div class="text-xs sm:text-sm font-medium">Save Games ({saveGames().length})</div>
                      <div class="text-[10px] sm:text-xs text-white/40">
                        Battery/SRAM (.sav)
                      </div>
                    </div>
                  </div>
                  <button
                    class="px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10px] sm:text-xs bg-white/10 hover:bg-white/20 rounded transition-colors flex items-center gap-1"
                    onClick={(e) => { e.stopPropagation(); handleImportSaveGame(); }}
                    disabled={importingSaveGame()}
                    title="Import .sav file"
                  >
                    <Show when={importingSaveGame()} fallback={
                      <svg class="w-3 h-3 sm:w-3.5 sm:h-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
                      </svg>
                    }>
                      <svg class="w-3 h-3 sm:w-3.5 sm:h-3.5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10" stroke-opacity="0.25"/>
                        <path d="M12 2a10 10 0 0 1 10 10"/>
                      </svg>
                    </Show>
                    <span class="hidden sm:inline">Import</span>
                    <span class="sm:hidden">+</span>
                  </button>
                </div>

                {/* Expanded content */}
                <Show when={saveGamesExpanded()}>
                  <div class="px-2 sm:px-3 lg:px-4 pb-2 sm:pb-3">
                    <Show when={saveGames().length > 0} fallback={
                      <p class="text-white/40 text-sm text-center py-2">
                        No save games yet. Import a .sav file or use the emulator's save feature.
                      </p>
                    }>
                      <div class="space-y-1.5 max-h-48 overflow-auto">
                        <For each={saveGames()}>
                          {(saveGame) => (
                            <div class="flex items-center gap-2 p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors group">
                              <div class="flex-1 min-w-0">
                                <div class="flex items-center gap-2">
                                  <span class="text-xs px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 font-mono">
                                    .sav
                                  </span>
                                  <span class="text-sm truncate">{saveGame.displayName}</span>
                                </div>
                                <div class="flex items-center gap-2 mt-0.5 text-xs text-white/40">
                                  <span>{formatFileSize(saveGame.sizeBytes)}</span>
                                  <span class="text-white/20">•</span>
                                  <span>{formatDateTime(saveGame.updatedAt)}</span>
                                </div>
                              </div>

                              {/* Action buttons */}
                              <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                {/* Export button */}
                                <button
                                  class="p-1.5 rounded hover:bg-white/10 text-white/40 hover:text-green-400 transition-colors"
                                  onClick={() => handleExportSaveGame(saveGame)}
                                  title="Export as .sav file"
                                >
                                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/>
                                  </svg>
                                </button>
                                {/* Delete button */}
                                <button
                                  class="p-1.5 rounded hover:bg-white/10 text-white/40 hover:text-red-400 transition-colors"
                                  onClick={() => handleDeleteSaveGame(saveGame)}
                                  title="Delete save game"
                                >
                                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                                  </svg>
                                </button>
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    {/* Info about EmulatorJS save support */}
                    <div class="mt-2 text-[10px] text-white/30">
                      Use the emulator's menu to export/import saves during gameplay
                    </div>
                  </div>
                </Show>
              </div>

              {/* Memory Profile Section - Collapsible */}
              <div class="border-b border-white/10">
                <button
                  class="w-full px-2 sm:px-3 lg:px-4 py-2 sm:py-3 flex items-center justify-between hover:bg-white/5 transition-colors"
                  onClick={() => setMemoryProfileExpanded(!memoryProfileExpanded())}
                >
                  <div class="flex items-center gap-1.5 sm:gap-2">
                    <svg
                      class={`w-3 h-3 sm:w-4 sm:h-4 transition-transform ${memoryProfileExpanded() ? 'rotate-180' : ''}`}
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M7 10l5 5 5-5z"/>
                    </svg>
                    <span class="text-xs sm:text-sm font-medium">Memory Profile</span>
                  </div>
                  <Show when={memoryProfile()}>
                    <span class={`text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded ${memoryProfile()!.profile.verified ? 'bg-green-500/20 text-green-400' : 'bg-orange-500/20 text-orange-400'}`}>
                      {memoryProfile()!.profile.verified ? 'Calibrated' : 'Needs Cal.'}
                    </span>
                  </Show>
                </button>

                <Show when={memoryProfileExpanded()}>
                  <div class="px-2 sm:px-3 lg:px-4 pb-2 sm:pb-3">
                    <Show when={memoryProfile()}>
                      <div class="text-xs text-white/60 mb-2">
                        {memoryProfile()!.profile.gameName} ({memoryProfile()!.events.length} events)
                        <Show when={memoryProfile()!.profile.baseOffset}>
                          <span class="ml-2 text-white/40">
                            offset: {memoryProfile()!.profile.baseOffset}
                          </span>
                        </Show>
                      </div>

                      {/* For verified profiles: show Propagate button to copy offset to other profiles */}
                      <Show when={memoryProfile()!.profile.verified && memoryProfile()!.profile.baseOffset}>
                        <button
                          class="w-full px-3 py-2 mb-2 rounded-lg text-sm transition-colors flex items-center justify-center gap-2 bg-green-500/20 border border-green-500/40 text-green-300 hover:bg-green-500/30"
                          onClick={async () => {
                            const profile = memoryProfile()!.profile;
                            try {
                              const response = await fetch(`/api/memory-profiles/${profile.id}`, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  baseOffset: profile.baseOffset,
                                  verified: true,
                                  propagateToSystem: true,
                                }),
                              });
                              const data = await response.json();
                              if (data.propagatedCount > 0) {
                                showToast(`Applied offset to ${data.propagatedCount} other ${profile.system.toUpperCase()} profile${data.propagatedCount > 1 ? 's' : ''}`);
                              } else {
                                showToast(`All other ${profile.system.toUpperCase()} profiles already calibrated`);
                              }
                            } catch (err) {
                              showToast('Failed to propagate calibration');
                            }
                          }}
                        >
                          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                          Copy Offset to Other {memoryProfile()!.profile.system.toUpperCase()} Profiles
                        </button>
                      </Show>

                      {/* Show Calibrate button for unverified, Recalibrate for verified */}
                      <button
                        class={`w-full px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-center gap-2 ${
                          memoryProfile()!.profile.verified
                            ? 'bg-white/10 border border-white/20 text-white/70 hover:bg-white/20'
                            : 'bg-orange-500/20 border border-orange-500/40 text-orange-300 hover:bg-orange-500/30'
                        }`}
                        onClick={() => setShowCalibrator(true)}
                      >
                        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        {memoryProfile()!.profile.verified ? 'Recalibrate' : 'Calibrate'}
                      </button>
                    </Show>

                    <Show when={!memoryProfile()}>
                      <Show when={availableProfiles().length > 0}>
                        <select
                          class="w-full px-2 py-1.5 bg-white/10 border border-white/20 rounded text-white text-sm focus:border-gt-primary focus:outline-none"
                          onChange={async (e) => {
                            const profileId = e.currentTarget.value;
                            if (profileId) {
                              const fullProfile = await getMemoryProfileById(profileId);
                              if (fullProfile) {
                                setMemoryProfile(fullProfile);
                                console.log(`Selected profile: ${fullProfile.profile.gameName}`);
                              }
                            }
                          }}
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
                      <Show when={availableProfiles().length === 0}>
                        <div class="text-xs text-white/40">No profiles available</div>
                      </Show>
                    </Show>
                  </div>
                </Show>
              </div>

              {/* Quick Actions - Collapsible section with Save/Load buttons */}
              <div class="border-b border-white/10">
                {/* Header row with Create Clip button inline */}
                <div class="px-2 py-1.5 flex items-center gap-2">
                  {/* Create Clip - always visible, compact */}
                  <button
                    class="flex-1 px-2 py-1.5 bg-gt-primary rounded-lg text-xs font-medium hover:bg-gt-primary/80 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                    onClick={handleOpenClipPicker}
                    disabled={isLoading()}
                  >
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
                    </svg>
                    <span>Clip</span>
                  </button>
                  {/* Expand toggle for Save/Load */}
                  <button
                    class={`px-2 py-1.5 rounded-lg text-xs transition-colors flex items-center gap-1 ${quickActionsExpanded() ? 'bg-white/20' : 'bg-white/10 hover:bg-white/15'}`}
                    onClick={() => setQuickActionsExpanded(!quickActionsExpanded())}
                    title="Save/Load actions"
                  >
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z" />
                    </svg>
                    <svg class={`w-3 h-3 transition-transform ${quickActionsExpanded() ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="currentColor">
                      <path d="M7 10l5 5 5-5z"/>
                    </svg>
                  </button>
                </div>
                {/* Expandable Save/Load buttons */}
                <Show when={quickActionsExpanded()}>
                  <div class="px-2 pb-2 flex gap-1.5">
                    <button
                      class="flex-1 px-2 py-1.5 bg-white/10 rounded-lg text-[10px] hover:bg-white/20 transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                      onClick={handleCreateSaveState}
                      disabled={isLoading()}
                    >
                      <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M17 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z" />
                      </svg>
                      Save
                    </button>
                    <button
                      class="flex-1 px-2 py-1.5 bg-white/10 rounded-lg text-[10px] hover:bg-white/20 transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                      onClick={handleLoadLastSaveState}
                      disabled={isLoading() || saveStates().length === 0}
                    >
                      <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
                      </svg>
                      Load
                    </button>
                  </div>
                </Show>
              </div>

              {/* Scrollable content area */}
              <div class="flex-1 overflow-auto">
                {/* Clips section - Collapsible */}
                <div class="border-b border-white/10">
                  <div
                    class="w-full px-2 py-1.5 flex items-center justify-between hover:bg-white/5 transition-colors cursor-pointer"
                    onClick={() => setClipsExpanded(!clipsExpanded())}
                  >
                    <div class="flex items-center gap-1.5">
                      <svg
                        class={`w-3 h-3 transition-transform ${clipsExpanded() ? 'rotate-180' : ''}`}
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M7 10l5 5 5-5z"/>
                      </svg>
                      <span class="font-medium text-[10px]">Clips ({clips().length})</span>
                    </div>
                    <button
                      class="text-[10px] text-gt-primary hover:underline"
                      onClick={(e) => { e.stopPropagation(); loadClips(); }}
                    >
                      Refresh
                    </button>
                  </div>
                  <Show when={clipsExpanded()}>
                    <div class="px-2 pb-2">
                      <Show
                        when={clips().length > 0}
                        fallback={
                          <p class="text-white/40 text-[10px] text-center py-1">No clips yet</p>
                        }
                      >
                        <div class="space-y-1 max-h-32 overflow-auto">
                          <For each={clips()}>
                            {(clip) => (
                              <div class="p-1.5 bg-white/5 rounded hover:bg-white/10 transition-colors">
                                <Show
                                  when={editingClipId() === clip.id}
                                  fallback={
                                    <div class="flex items-center gap-1.5">
                                      <div class="flex-1 min-w-0">
                                        <div class="text-[10px] font-medium truncate">{clip.title}</div>
                                        <div class="text-[9px] text-white/40">
                                          {formatDateTime(clip.createdAt)}
                                        </div>
                                      </div>
                                      <button
                                        class="p-1 hover:bg-white/20 rounded transition-colors"
                                        onClick={() => startEditingClip(clip)}
                                        title="Edit"
                                      >
                                        <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                          <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                                        </svg>
                                      </button>
                                      <button
                                        class="p-1 hover:bg-red-500/20 text-red-400 rounded transition-colors"
                                        onClick={() => handleDeleteClip(clip)}
                                        title="Delete"
                                      >
                                        <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                          <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                                        </svg>
                                      </button>
                                    </div>
                                  }
                                >
                                  <div class="space-y-2">
                                    <input
                                      type="text"
                                      value={editingClipTitle()}
                                      onInput={(e) => setEditingClipTitle(e.currentTarget.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') saveClipEdit();
                                        if (e.key === 'Escape') cancelClipEdit();
                                      }}
                                      class="w-full px-2 py-1 text-sm bg-white/10 border border-white/20 rounded focus:border-gt-primary focus:outline-none"
                                      autofocus
                                    />
                                    <div class="flex gap-2">
                                      <button
                                        class="flex-1 px-2 py-1 text-xs bg-gt-primary rounded hover:bg-gt-primary/80"
                                        onClick={saveClipEdit}
                                      >
                                        Save
                                      </button>
                                      <button
                                        class="px-2 py-1 text-xs bg-white/10 rounded hover:bg-white/20"
                                        onClick={cancelClipEdit}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                </Show>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>
                  </Show>
                </div>

                {/* Save States section - Collapsible */}
                <div class="border-b border-white/10">
                  <div
                    class="w-full px-2 py-1.5 flex items-center justify-between hover:bg-white/5 transition-colors cursor-pointer"
                    onClick={() => setSaveStatesExpanded(!saveStatesExpanded())}
                  >
                    <div class="flex items-center gap-1.5">
                      <svg
                        class={`w-3 h-3 transition-transform ${saveStatesExpanded() ? 'rotate-180' : ''}`}
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M7 10l5 5 5-5z"/>
                      </svg>
                      <span class="font-medium text-[10px]">States ({saveStates().length})</span>
                    </div>
                    <button
                      class="text-[10px] text-gt-primary hover:underline"
                      onClick={(e) => { e.stopPropagation(); loadSaveStates(); }}
                    >
                      Refresh
                    </button>
                  </div>
                  <Show when={saveStatesExpanded()}>
                    <div class="px-2 pb-2">
                      <Show
                        when={saveStates().length > 0}
                        fallback={
                          <p class="text-white/40 text-[10px] text-center py-1">No save states yet</p>
                        }
                      >
                        <div class="space-y-1 max-h-40 overflow-auto">
                          <For each={saveStates()}>
                            {(state) => (
                              <div class="p-1.5 bg-white/5 rounded hover:bg-white/10 transition-colors">
                                <Show
                                  when={editingSaveStateId() === state.id}
                                  fallback={
                                    <div class="flex items-center gap-1.5">
                                      <div class="flex-1 min-w-0">
                                        <div class="text-[10px] font-medium truncate">{state.displayName}</div>
                                        <div class="text-[9px] text-white/40 flex items-center gap-1">
                                          <span>{formatDateTime(state.addedAt)}</span>
                                          <span>·</span>
                                          <span>{formatFileSize(state.sizeBytes)}</span>
                                        </div>
                                      </div>
                                      <div class="flex gap-0.5">
                                        <button
                                          class="p-1 bg-gt-primary/20 hover:bg-gt-primary/40 rounded transition-colors"
                                          onClick={() => handleLoadSaveState(state)}
                                          title="Load"
                                        >
                                          <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M8 5v14l11-7z" />
                                          </svg>
                                        </button>
                                        <button
                                          class="p-1 hover:bg-white/20 rounded transition-colors"
                                          onClick={() => startEditingSaveState(state)}
                                          title="Edit"
                                        >
                                          <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                                          </svg>
                                        </button>
                                        <button
                                          class="p-1 hover:bg-red-500/20 text-red-400 rounded transition-colors"
                                          onClick={() => handleDeleteSaveState(state)}
                                          title="Delete"
                                        >
                                          <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                                          </svg>
                                        </button>
                                      </div>
                                    </div>
                                  }
                                >
                                  <div class="space-y-1.5">
                                    <input
                                      type="text"
                                      value={editingSaveStateName()}
                                      onInput={(e) => setEditingSaveStateName(e.currentTarget.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') saveSaveStateEdit();
                                        if (e.key === 'Escape') cancelSaveStateEdit();
                                      }}
                                      class="w-full px-2 py-1 text-[10px] bg-white/10 border border-white/20 rounded focus:border-gt-primary focus:outline-none"
                                      autofocus
                                    />
                                    <div class="flex gap-1.5">
                                      <button
                                        class="flex-1 px-2 py-0.5 text-[10px] bg-gt-primary rounded hover:bg-gt-primary/80"
                                        onClick={saveSaveStateEdit}
                                      >
                                        Save
                                      </button>
                                      <button
                                        class="px-2 py-0.5 text-[10px] bg-white/10 rounded hover:bg-white/20"
                                        onClick={cancelSaveStateEdit}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                </Show>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>
                  </Show>
                </div>
              </div>

              {/* Emulator controls */}
              <div class="p-2 sm:p-3 lg:p-4 border-t border-white/10 space-y-1.5 sm:space-y-2">
                <div class="flex gap-1.5 sm:gap-2">
                  <button
                    class="flex-1 px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-sm bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                    onClick={() => clipCreator.emulator.togglePlay()}
                  >
                    <span class="hidden sm:inline">Pause/Play</span>
                    <span class="sm:hidden">Play</span>
                  </button>
                  <button
                    class="flex-1 px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-sm bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                    onClick={() => clipCreator.emulator.restart()}
                  >
                    Restart
                  </button>
                </div>
                {/* Speed controls */}
                <div class="flex gap-1.5 sm:gap-2">
                  <button
                    class={`flex-1 px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-sm rounded-lg transition-colors ${
                      isFastForward()
                        ? 'bg-yellow-500/30 text-yellow-400'
                        : 'bg-white/10 hover:bg-white/20'
                    }`}
                    onMouseDown={() => {
                      setIsFastForward(true);
                      clipCreator.emulator.setFastForward(true);
                    }}
                    onMouseUp={() => {
                      setIsFastForward(false);
                      clipCreator.emulator.setFastForward(false);
                    }}
                    onMouseLeave={() => {
                      if (isFastForward()) {
                        setIsFastForward(false);
                        clipCreator.emulator.setFastForward(false);
                      }
                    }}
                  >
                    <span class="hidden sm:inline">Fast (3x)</span>
                    <span class="sm:hidden">3x</span>
                  </button>
                  <button
                    class={`flex-1 px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-sm rounded-lg transition-colors ${
                      isSlowMotion()
                        ? 'bg-blue-500/30 text-blue-400'
                        : 'bg-white/10 hover:bg-white/20'
                    }`}
                    onMouseDown={() => {
                      setIsSlowMotion(true);
                      clipCreator.emulator.setSlowMotion(true);
                    }}
                    onMouseUp={() => {
                      setIsSlowMotion(false);
                      clipCreator.emulator.setSlowMotion(false);
                    }}
                    onMouseLeave={() => {
                      if (isSlowMotion()) {
                        setIsSlowMotion(false);
                        clipCreator.emulator.setSlowMotion(false);
                      }
                    }}
                  >
                    <span class="hidden sm:inline">Slow (1/3x)</span>
                    <span class="sm:hidden">1/3x</span>
                  </button>
                </div>
                <button
                  class="w-full px-2 sm:px-3 py-1.5 sm:py-2 text-[10px] sm:text-sm bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
                  onClick={() => clipCreator.emulator.toggleFullscreen()}
                >
                  Fullscreen
                </button>
              </div>
            </div>
          </div>
        </Show>
      </div>

      {/* Save State Picker Modal for Clip Creation */}
      <Show when={showClipPicker()}>
        <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-60" onClick={() => setShowClipPicker(false)}>
          <div class="bg-gt-surface rounded-2xl p-6 max-w-lg w-full mx-4 max-h-[80vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-lg font-bold">Create Clip from Save State</h3>
              <button class="control-btn" onClick={() => setShowClipPicker(false)}>
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                </svg>
              </button>
            </div>

            {/* Exit Conditions Section (if memory profile available) */}
            <Show when={memoryProfile()}>
              <div class="mb-4 p-4 bg-white/5 rounded-xl border border-white/10">
                <div class="flex items-center justify-between mb-2">
                  <div class="flex items-center gap-2">
                    <span class="text-lg">🎯</span>
                    <h4 class="font-medium">Exit Conditions</h4>
                  </div>
                  <span class="text-xs text-green-400 bg-green-500/20 px-2 py-0.5 rounded">
                    {memoryProfile()!.profile.gameName}
                  </span>
                </div>
                <p class="text-xs text-white/50 mb-3">
                  Set events that will end the clip (e.g., "Mario Dies")
                </p>

                {/* Selected conditions */}
                <Show when={getSelectedEvents().length > 0}>
                  <div class="flex flex-wrap gap-2 mb-3">
                    <For each={getSelectedEvents()}>
                      {(event) => (
                        <ConditionBadge
                          event={event}
                          onRemove={() => handleRemoveCondition(event.id)}
                          compact
                        />
                      )}
                    </For>
                  </div>
                </Show>

                {/* Add condition button */}
                <button
                  class="w-full px-3 py-2 border border-dashed border-white/30 rounded-lg text-sm text-white/70 hover:bg-white/5 hover:border-white/50 transition-colors flex items-center justify-center gap-2"
                  onClick={() => setShowConditionPicker(true)}
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                  </svg>
                  {selectedExitConditions().length > 0 ? 'Change Conditions' : 'Add Exit Condition'}
                </button>

                {/* Timeout setting */}
                <Show when={selectedExitConditions().length > 0}>
                  <div class="mt-3 pt-3 border-t border-white/10">
                    <label class="flex items-center justify-between text-sm">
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
                    <p class="text-xs text-white/40 mt-1">
                      If no condition triggers within this time, clip will end. Leave empty for no timeout.
                    </p>
                  </div>
                </Show>
              </div>
            </Show>

            {/* No memory profile notice - with manual selection */}
            <Show when={!memoryProfile()}>
              <div class="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-xl text-sm">
                <div class="flex items-start gap-2">
                  <span class="text-yellow-400">⚠️</span>
                  <div class="flex-1">
                    <p class="text-yellow-200">No memory profile auto-detected for this ROM</p>
                    <Show when={availableProfiles().length > 0}>
                      <div class="mt-2">
                        <label class="text-xs text-white/50 block mb-1">Select a profile manually:</label>
                        <select
                          class="w-full px-2 py-1.5 bg-white/10 border border-white/20 rounded text-white text-sm focus:border-gt-primary focus:outline-none"
                          onChange={async (e) => {
                            const profileId = e.currentTarget.value;
                            if (profileId) {
                              const fullProfile = await getMemoryProfileById(profileId);
                              if (fullProfile) {
                                setMemoryProfile(fullProfile);
                                console.log(`Manually selected profile: ${fullProfile.profile.gameName}`);
                              }
                            }
                          }}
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
                      </div>
                    </Show>
                    <Show when={availableProfiles().length === 0}>
                      <p class="text-xs text-white/50 mt-1">
                        No memory profiles available. Clips will use fixed duration.
                      </p>
                    </Show>
                  </div>
                </div>
              </div>
            </Show>

            {/* Calibration button (show if profile exists but not verified) */}
            <Show when={memoryProfile() && !memoryProfile()!.profile.verified}>
              <button
                class="mb-4 w-full px-3 py-2 bg-orange-500/20 border border-orange-500/40 rounded-xl text-sm text-orange-300 hover:bg-orange-500/30 transition-colors flex items-center justify-center gap-2"
                onClick={() => setShowCalibrator(true)}
              >
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                Calibrate Memory Profile
              </button>
            </Show>

            <p class="text-sm text-white/50 mb-4">
              Select a save state to create a clip from:
            </p>
            <div class="space-y-2">
              <For each={saveStates()}>
                {(state) => (
                  <button
                    class="w-full p-3 bg-white/5 rounded-xl hover:bg-white/10 transition-colors text-left"
                    onClick={() => handleCreateClipFromState(state)}
                  >
                    <div class="font-medium">{state.displayName}</div>
                    <div class="text-xs text-white/40 mt-1 flex items-center gap-2">
                      <span>{formatDateTime(state.addedAt)}</span>
                      <span>•</span>
                      <span>{formatFileSize(state.sizeBytes)}</span>
                    </div>
                  </button>
                )}
              </For>
            </div>
          </div>
        </div>
      </Show>

      {/* Condition Picker Modal */}
      <Show when={showConditionPicker() && memoryProfile()}>
        <ConditionPicker
          events={memoryProfile()!.events}
          selectedEventIds={selectedExitConditions()}
          onSelect={handleConditionSelect}
          onClose={() => setShowConditionPicker(false)}
          gameName={memoryProfile()!.profile.gameName}
          multiSelect={true}
        />
      </Show>

      {/* Add to Playlist Modal */}
      <Show when={showAddToPlaylist() && newlyCreatedClip()}>
        <AddToPlaylistModal
          clip={newlyCreatedClip()!}
          onClose={handlePlaylistModalClose}
          onAdded={handleClipAddedToPlaylist}
          onSkipped={handlePlaylistModalClose}
        />
      </Show>

      {/* Memory Calibrator Modal */}
      <Show when={showCalibrator() && memoryProfile()}>
        <MemoryCalibrator
          profile={memoryProfile()!.profile}
          onCalibrated={(baseOffset, propagatedCount) => {
            // Update the local profile state
            setMemoryProfile(prev => {
              if (!prev) return prev;
              return {
                ...prev,
                profile: { ...prev.profile, baseOffset, verified: true },
              };
            });
            setShowCalibrator(false);
            // Show how many other profiles were also calibrated
            const system = memoryProfile()!.profile.system.toUpperCase();
            if (propagatedCount && propagatedCount > 0) {
              showToast(`Calibrated! Also applied to ${propagatedCount} other ${system} profile${propagatedCount > 1 ? 's' : ''}`);
            } else {
              showToast(`Calibration saved! Base offset: ${baseOffset}`);
            }
          }}
          onClose={() => setShowCalibrator(false)}
        />
      </Show>
    </div>
  );
};

export default ClipEditor;
