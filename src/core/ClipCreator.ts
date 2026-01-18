import { emulatorManager } from './EmulatorManager';
import type { MultiFileConfig, KeyEventData } from './EmulatorManager';
import { storeSaveState, getSaveStateAsUrl, deleteSaveState as deleteStateFile, isCueFile, getCueGameFiles, getRomAsUrl, getRom as getRomData } from '@/storage/opfs';
import { saveClip, saveSaveStateMetadata, getClip, getAllSaveStates, deleteSaveStateMetadata, updateRomMetadata } from '@/storage/db';
import type { Clip, StoredRom, StoredSaveState, ConditionalClipSettings } from '@/types';
import { computeRomHash } from '@/services/romValidator';

// Extended save state with display name
export interface NamedSaveState extends StoredSaveState {
  displayName?: string;
  romId?: string;
  romFileName?: string;
}

// Auto-save state stored in memory (not persisted)
export interface AutoSaveState {
  id: string;           // Unique ID for tracking
  data: ArrayBuffer;
  timestamp: number;
  isManual: boolean;
  sizeBytes: number;    // For display
}

export interface ClipCreatorEvents {
  onRomLoaded: () => void;
  onSaveStateCreated: (clip: Clip) => void;
  onError: (error: Error) => void;
  onAutoSaveStateCreated?: (count: number) => void;
  onAutoSaveDeleted?: (count: number) => void;
  onAutoSaveArchived?: (savedState: StoredSaveState) => void;
  onAutoSaveBufferWrapped?: (count: number) => void;  // Called when buffer is full and overwrites oldest
  onKeyDown?: (event: KeyEventData) => void;
  onKeyUp?: (event: KeyEventData) => void;
}

// Constants for auto-save round robin
const AUTO_SAVE_MAX_STATES = 10;  // 10 states max
const AUTO_SAVE_INTERVAL_MS = 10000; // 10 seconds

/**
 * Generates unique IDs
 */
function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * ClipCreator - Utility for creating clips from ROMs
 *
 * Usage:
 * 1. Load a ROM using loadRomForEditing()
 * 2. Play the game to reach the desired moment
 * 3. Call createClipFromCurrentState() to save the clip
 */
class ClipCreator {
  private currentRom: StoredRom | null = null;
  private events: Partial<ClipCreatorEvents> = {};
  private isEditing: boolean = false;

  // Auto-save round robin state
  private autoSaveBuffer: AutoSaveState[] = [];
  private autoSaveInterval: number | null = null;
  private _autoSaveEnabled: boolean = false;
  private lastManualSave: AutoSaveState | null = null;

  /**
   * Set event handlers
   */
  setEvents(events: Partial<ClipCreatorEvents>): void {
    this.events = { ...this.events, ...events };
  }

  /**
   * Check if currently in edit mode
   */
  get editing(): boolean {
    return this.isEditing;
  }

  /**
   * Get the ROM currently being edited
   */
  get rom(): StoredRom | null {
    return this.currentRom;
  }

  /**
   * Load a ROM for clip creation/editing
   * Handles .cue/.bin pairs for disc-based games (Saturn, PSX, etc.)
   */
  async loadRomForEditing(rom: StoredRom): Promise<void> {
    try {
      // Prepare ROM loading - handle .cue/.bin pairs specially
      let romUrl: string;
      let companionFiles: Array<{ name: string; data: ArrayBuffer }> = [];
      let cueContent: string | undefined;

      if (isCueFile(rom.fileName)) {
        // Multi-file game (.cue/.bin pairs)
        console.log('ClipCreator: Loading .cue file with companion files:', rom.fileName);
        const gameFiles = await getCueGameFiles(rom.fileName);
        if (!gameFiles) {
          throw new Error(`ROM file not found: ${rom.fileName}`);
        }

        // Create blob URL for the main .cue file
        const cueBlob = new Blob([gameFiles.mainFile.data]);
        romUrl = URL.createObjectURL(cueBlob);

        // Store the .cue content as string for path modification
        cueContent = new TextDecoder().decode(gameFiles.mainFile.data);

        // Pass the raw ArrayBuffer data (not blob URLs - they don't work cross-document)
        companionFiles = gameFiles.companionFiles.map(file => ({
          name: file.name,
          data: file.data,
        }));

        console.log(`ClipCreator: Loaded .cue game with ${companionFiles.length} companion files:`, companionFiles.map(f => f.name));
      } else {
        // Single-file ROM
        const url = await getRomAsUrl(rom.fileName);
        if (!url) {
          throw new Error(`ROM file not found: ${rom.fileName}`);
        }
        romUrl = url;
      }

      // Build emulator config
      const emulatorConfig: MultiFileConfig = {
        system: rom.system,
        romUrl,
        enableThreads: true,
        volume: 0.7,
        gameId: rom.id,
      };

      // Add companion files and cue content if this is a multi-file game
      if (companionFiles.length > 0) {
        emulatorConfig.companionFiles = companionFiles;
        emulatorConfig.cueContent = cueContent;
      }

      await emulatorManager.load(emulatorConfig);

      this.currentRom = rom;
      this.isEditing = true;

      emulatorManager.setEvents({
        onReady: () => {
          this.events.onRomLoaded?.();
        },
        onError: (error) => {
          this.events.onError?.(error);
        },
        onKeyDown: (event) => {
          // Forward keyboard events from iframe for speed control hotkeys
          this.events.onKeyDown?.(event);
        },
        onKeyUp: (event) => {
          // Forward keyboard events from iframe for speed control hotkeys
          this.events.onKeyUp?.(event);
        },
      });
    } catch (error) {
      this.events.onError?.(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }

  /**
   * Create a clip from the current game state
   */
  async createClipFromCurrentState(clipData: {
    title: string;
    description?: string;
    gameName: string;
    durationSeconds: number;
    difficulty?: 'easy' | 'medium' | 'hard';
    tags?: string[];
  }): Promise<Clip> {
    if (!this.currentRom) {
      throw new Error('No ROM loaded for editing');
    }

    // Wait for emulator to be ready if not already
    if (!emulatorManager.ready) {
      const isReady = await emulatorManager.waitForReady(10000);
      if (!isReady) {
        throw new Error('Emulator not ready - please wait for the game to fully load');
      }
    }

    // Pause emulator to ensure consistent state
    emulatorManager.pause();

    // Get save state from emulator (use async version for better compatibility)
    const stateBuffer = await emulatorManager.saveStateAsync();
    if (!stateBuffer || stateBuffer.byteLength === 0) {
      throw new Error('Failed to capture save state - make sure the game is running');
    }

    // Get or compute ROM hash for clip matching
    let romHash = this.currentRom.sha256Hash;
    if (!romHash) {
      console.log('Computing ROM hash for clip...');
      const romData = await getRomData(this.currentRom.fileName);
      if (romData) {
        romHash = await computeRomHash(romData);
        // Store hash in ROM metadata for future use
        await updateRomMetadata(this.currentRom.id, { sha256Hash: romHash });
        this.currentRom = { ...this.currentRom, sha256Hash: romHash };
      } else {
        console.warn('Could not read ROM data for hash computation');
        romHash = ''; // Empty hash as fallback
      }
    }

    // Generate IDs and filenames
    const clipId = generateId('clip');
    const saveStateId = generateId('state');
    const saveStateFileName = `${clipId}.state`;

    // Store save state in OPFS
    await storeSaveState(saveStateFileName, stateBuffer);

    // Create save state metadata
    const saveStateMeta: StoredSaveState = {
      id: saveStateId,
      clipId,
      fileName: saveStateFileName,
      system: this.currentRom.system,
      sizeBytes: stateBuffer.byteLength,
      addedAt: new Date().toISOString(),
    };
    await saveSaveStateMetadata(saveStateMeta);

    // Create clip with ROM hash for matching
    const clip: Clip = {
      id: clipId,
      gameId: this.currentRom.id,
      system: this.currentRom.system,
      title: clipData.title,
      description: clipData.description,
      gameName: clipData.gameName,
      romFileName: this.currentRom.fileName,
      romHash, // SHA-256 hash for matching local ROMs
      saveStateFileName,
      durationSeconds: clipData.durationSeconds,
      difficulty: clipData.difficulty,
      tags: clipData.tags,
      createdAt: new Date().toISOString(),
    };
    await saveClip(clip);

    // Resume emulator
    emulatorManager.play();

    this.events.onSaveStateCreated?.(clip);

    return clip;
  }

  /**
   * Load an existing clip for preview/testing
   */
  async loadClipForPreview(clipId: string): Promise<void> {
    const clip = await getClip(clipId);
    if (!clip) {
      throw new Error(`Clip not found: ${clipId}`);
    }

    const romUrl = await getRomAsUrl(clip.romFileName);
    if (!romUrl) {
      throw new Error(`ROM not found: ${clip.romFileName}`);
    }

    const stateUrl = await getSaveStateAsUrl(clip.saveStateFileName);

    await emulatorManager.load({
      system: clip.system,
      romUrl,
      saveStateUrl: stateUrl ?? undefined,
      enableThreads: true,
      volume: 0.7,
    });
  }

  /**
   * Exit editing mode
   */
  async exitEditing(): Promise<void> {
    // Stop auto-save if running
    this.stopAutoSave();

    await emulatorManager.cleanup();
    this.currentRom = null;
    this.isEditing = false;
  }

  /**
   * Get current emulator controls
   */
  get emulator() {
    return {
      play: () => emulatorManager.play(),
      pause: () => emulatorManager.pause(),
      togglePlay: () => emulatorManager.togglePlay(),
      restart: () => emulatorManager.restart(),
      setVolume: (v: number) => emulatorManager.setVolume(v),
      toggleFullscreen: () => emulatorManager.toggleFullscreen(),
      // Speed controls
      setFastForward: (enabled: boolean) => emulatorManager.setFastForward(enabled),
      setSlowMotion: (enabled: boolean) => emulatorManager.setSlowMotion(enabled),
      rewind: () => emulatorManager.rewind(),
      setRewind: (enabled: boolean) => emulatorManager.setRewind(enabled),
    };
  }

  // ===== AUTO-SAVE ROUND ROBIN =====

  /**
   * Start auto-save round robin
   * Automatically captures save states every 10 seconds, keeping up to 10 in a circular buffer
   */
  startAutoSave(): void {
    if (this.autoSaveInterval) return; // Already running

    this._autoSaveEnabled = true;
    // Don't clear buffer on restart - preserve existing states
    this.lastManualSave = null;

    this.autoSaveInterval = window.setInterval(async () => {
      if (!this.isEditing || !emulatorManager.ready) return;

      try {
        const stateBuffer = await emulatorManager.saveStateAsync();
        if (!stateBuffer || stateBuffer.byteLength === 0) return;

        const state: AutoSaveState = {
          id: generateId('autosave'),
          data: stateBuffer,
          timestamp: Date.now(),
          isManual: false,
          sizeBytes: stateBuffer.byteLength,
        };

        // Round robin: if at max, remove oldest and notify
        const isWrapping = this.autoSaveBuffer.length >= AUTO_SAVE_MAX_STATES;
        if (isWrapping) {
          this.autoSaveBuffer.shift(); // Remove oldest
        }
        this.autoSaveBuffer.push(state);

        console.log(`AutoSave: Captured state ${this.autoSaveBuffer.length}/${AUTO_SAVE_MAX_STATES} (${(stateBuffer.byteLength / 1024).toFixed(1)} KB)${isWrapping ? ' [wrapped]' : ''}`);
        this.events.onAutoSaveStateCreated?.(this.autoSaveBuffer.length);

        // Notify when buffer wrapped around (overwriting old states)
        if (isWrapping) {
          this.events.onAutoSaveBufferWrapped?.(this.autoSaveBuffer.length);
        }
      } catch (err) {
        console.warn('AutoSave failed:', err);
      }
    }, AUTO_SAVE_INTERVAL_MS);

    console.log(`AutoSave round robin started (10s interval, max ${AUTO_SAVE_MAX_STATES} states)`);
  }

  /**
   * Get the max number of auto-save slots
   */
  get maxAutoSaveSlots(): number {
    return AUTO_SAVE_MAX_STATES;
  }

  /**
   * Stop auto-save round robin and clear buffer
   */
  stopAutoSave(): void {
    if (this.autoSaveInterval) {
      clearInterval(this.autoSaveInterval);
      this.autoSaveInterval = null;
    }
    this._autoSaveEnabled = false;
    this.autoSaveBuffer = [];
    this.lastManualSave = null;
    console.log('AutoSave stopped and buffer cleared');
  }

  /**
   * Check if auto-save is enabled
   */
  get isAutoSaveEnabled(): boolean {
    return this._autoSaveEnabled;
  }

  /**
   * Get the number of auto-saved states in buffer
   */
  get autoSaveCount(): number {
    return this.autoSaveBuffer.length;
  }

  /**
   * Get all auto-saved states for UI display
   * Returns a copy of the buffer sorted by timestamp (newest first)
   */
  getAllAutoSaveStates(): AutoSaveState[] {
    return [...this.autoSaveBuffer].sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Load a specific auto-save state into the emulator by ID
   * Returns true if successful
   */
  loadAutoSaveStateById(id: string): boolean {
    const state = this.autoSaveBuffer.find(s => s.id === id);
    if (!state) {
      console.error('Auto-save state not found:', id);
      return false;
    }

    if (!emulatorManager.ready) {
      console.error('Emulator not ready to load state');
      return false;
    }

    try {
      emulatorManager.loadState(state.data);
      console.log(`Loaded auto-save state from ${new Date(state.timestamp).toLocaleTimeString()} (${(state.sizeBytes / 1024).toFixed(1)} KB)`);
      return true;
    } catch (err) {
      console.error('Failed to load auto-save state:', err);
      return false;
    }
  }

  /**
   * Load a specific auto-save state into the emulator by index (from sorted list)
   * Returns true if successful
   */
  loadAutoSaveState(index: number): boolean {
    const states = this.getAllAutoSaveStates();
    if (index < 0 || index >= states.length) {
      console.error('Invalid auto-save state index');
      return false;
    }

    return this.loadAutoSaveStateById(states[index].id);
  }

  /**
   * Load the most recent auto-save state
   * Returns true if successful, false if no states available
   */
  loadLastAutoSave(): boolean {
    if (this.autoSaveBuffer.length === 0) {
      console.warn('No auto-save states available');
      return false;
    }

    // Get the most recent (last in buffer)
    const lastState = this.autoSaveBuffer[this.autoSaveBuffer.length - 1];
    return this.loadAutoSaveStateById(lastState.id);
  }

  /**
   * Delete a specific auto-save state by ID
   * Returns true if deleted
   */
  deleteAutoSaveState(id: string): boolean {
    const index = this.autoSaveBuffer.findIndex(s => s.id === id);
    if (index === -1) {
      console.error('Auto-save state not found:', id);
      return false;
    }

    this.autoSaveBuffer.splice(index, 1);
    console.log(`Deleted auto-save state, ${this.autoSaveBuffer.length} remaining`);
    this.events.onAutoSaveDeleted?.(this.autoSaveBuffer.length);
    return true;
  }

  /**
   * Archive an auto-save state to persistent storage (IndexedDB + OPFS)
   * Returns the saved state metadata if successful
   */
  async archiveAutoSaveState(id: string, displayName?: string): Promise<StoredSaveState | null> {
    const state = this.autoSaveBuffer.find(s => s.id === id);
    if (!state) {
      console.error('Auto-save state not found:', id);
      return null;
    }

    if (!this.currentRom) {
      console.error('No ROM loaded, cannot archive state');
      return null;
    }

    try {
      const fileName = `${generateId('archived_state')}.state`;
      const finalDisplayName = displayName || `Archived ${new Date(state.timestamp).toLocaleTimeString()}`;

      // Store to OPFS
      await storeSaveState(fileName, state.data);

      // Create metadata
      const savedState: StoredSaveState = {
        id: generateId('state'),
        fileName,
        system: this.currentRom.system,
        sizeBytes: state.sizeBytes,
        addedAt: new Date().toISOString(),
        displayName: finalDisplayName,
        romId: this.currentRom.id,
        romFileName: this.currentRom.fileName,
        isStandalone: true,
      };

      // Save metadata to IndexedDB
      await saveSaveStateMetadata(savedState);

      console.log(`Archived auto-save state as "${finalDisplayName}"`);
      this.events.onAutoSaveArchived?.(savedState);
      return savedState;
    } catch (err) {
      console.error('Failed to archive auto-save state:', err);
      return null;
    }
  }

  /**
   * Get total memory used by auto-save buffer in bytes
   */
  getAutoSaveMemoryUsage(): number {
    return this.autoSaveBuffer.reduce((total, state) => total + state.sizeBytes, 0);
  }

  /**
   * Track a manual save for clip creation priority
   * Called when user creates a save state manually
   */
  trackManualSave(stateBuffer: ArrayBuffer): void {
    this.lastManualSave = {
      id: generateId('manual'),
      data: stateBuffer,
      timestamp: Date.now(),
      isManual: true,
      sizeBytes: stateBuffer.byteLength,
    };
    console.log('Manual save tracked for clip creation');
  }

  /**
   * Clear the tracked manual save
   * Useful after creating a clip from it
   */
  clearManualSave(): void {
    this.lastManualSave = null;
  }

  /**
   * Get the best state for clip creation
   * Priority: manual save if available, otherwise most recent auto-save
   * Returns null if no states are available
   */
  getStateForClipCreation(): { state: AutoSaveState; source: 'manual' | 'auto' } | null {
    // Check manual save first (takes priority)
    if (this.lastManualSave) {
      return { state: this.lastManualSave, source: 'manual' };
    }

    // Fall back to most recent auto-save
    if (this.autoSaveBuffer.length > 0) {
      return {
        state: this.autoSaveBuffer[this.autoSaveBuffer.length - 1],
        source: 'auto',
      };
    }

    return null;
  }

  /**
   * Check if there's any state available for clip creation
   * (either manual save or auto-save buffer has states)
   */
  hasStateForClipCreation(): boolean {
    return this.lastManualSave !== null || this.autoSaveBuffer.length > 0;
  }

  /**
   * Create a clip using the best available state from round robin or manual save
   * Returns the created clip, or null if no state is available
   */
  async createClipFromBestState(clipData: {
    title: string;
    description?: string;
    gameName: string;
    durationSeconds: number;
    difficulty?: 'easy' | 'medium' | 'hard';
    tags?: string[];
  }): Promise<{ clip: Clip; source: 'manual' | 'auto' | 'current' }> {
    if (!this.currentRom) {
      throw new Error('No ROM loaded for editing');
    }

    const stateInfo = this.getStateForClipCreation();

    if (stateInfo) {
      // Create clip from the saved state (manual or auto)
      const clip = await this.createClipFromStateBuffer(stateInfo.state.data, clipData);
      return { clip, source: stateInfo.source };
    }

    // No saved state available, capture current state
    const clip = await this.createClipFromCurrentState(clipData);
    return { clip, source: 'current' };
  }

  /**
   * Create a clip from a raw state buffer (internal helper)
   */
  private async createClipFromStateBuffer(
    stateBuffer: ArrayBuffer,
    clipData: {
      title: string;
      description?: string;
      gameName: string;
      durationSeconds: number;
      difficulty?: 'easy' | 'medium' | 'hard';
      tags?: string[];
    }
  ): Promise<Clip> {
    if (!this.currentRom) {
      throw new Error('No ROM loaded');
    }

    // Get or compute ROM hash for clip matching
    let romHash = this.currentRom.sha256Hash;
    if (!romHash) {
      console.log('Computing ROM hash for clip...');
      const romData = await getRomData(this.currentRom.fileName);
      if (romData) {
        romHash = await computeRomHash(romData);
        await updateRomMetadata(this.currentRom.id, { sha256Hash: romHash });
        this.currentRom = { ...this.currentRom, sha256Hash: romHash };
      } else {
        console.warn('Could not read ROM data for hash computation');
        romHash = '';
      }
    }

    // Generate IDs and filenames
    const clipId = generateId('clip');
    const saveStateId = generateId('state');
    const saveStateFileName = `${clipId}.state`;

    // Store save state in OPFS
    await storeSaveState(saveStateFileName, stateBuffer);

    // Create save state metadata
    const saveStateMeta: StoredSaveState = {
      id: saveStateId,
      clipId,
      fileName: saveStateFileName,
      system: this.currentRom.system,
      sizeBytes: stateBuffer.byteLength,
      addedAt: new Date().toISOString(),
    };
    await saveSaveStateMetadata(saveStateMeta);

    // Create clip with ROM hash for matching
    const clip: Clip = {
      id: clipId,
      gameId: this.currentRom.id,
      system: this.currentRom.system,
      title: clipData.title,
      description: clipData.description,
      gameName: clipData.gameName,
      romFileName: this.currentRom.fileName,
      romHash,
      saveStateFileName,
      durationSeconds: clipData.durationSeconds,
      difficulty: clipData.difficulty,
      tags: clipData.tags,
      createdAt: new Date().toISOString(),
    };
    await saveClip(clip);

    this.events.onSaveStateCreated?.(clip);

    return clip;
  }

  // ===== END AUTO-SAVE ROUND ROBIN =====

  /**
   * Create a standalone save state (not tied to a clip)
   */
  async createSaveState(displayName: string): Promise<StoredSaveState> {
    console.log('ClipCreator.createSaveState called with:', displayName);

    if (!this.currentRom) {
      console.error('ClipCreator: No ROM loaded');
      throw new Error('No ROM loaded');
    }
    console.log('ClipCreator: Current ROM:', this.currentRom.fileName);

    // Wait for emulator to be ready
    console.log('ClipCreator: Checking emulator ready state:', emulatorManager.ready);
    if (!emulatorManager.ready) {
      console.log('ClipCreator: Waiting for emulator to be ready...');
      const isReady = await emulatorManager.waitForReady(10000);
      if (!isReady) {
        console.error('ClipCreator: Emulator not ready after waiting');
        throw new Error('Emulator not ready');
      }
    }
    console.log('ClipCreator: Emulator is ready, calling saveStateAsync...');

    // Get save state from emulator (use async version for better compatibility)
    const stateBuffer = await emulatorManager.saveStateAsync();
    console.log('ClipCreator: saveStateAsync returned:', stateBuffer ? `${stateBuffer.byteLength} bytes` : 'null');

    if (!stateBuffer || stateBuffer.byteLength === 0) {
      console.error('ClipCreator: Failed to capture save state');
      throw new Error('Failed to capture save state - make sure the game is running');
    }

    // Track this as a manual save for round robin clip creation priority
    this.trackManualSave(stateBuffer);

    // Generate IDs and filenames
    const saveStateId = generateId('state');
    const saveStateFileName = `${saveStateId}.state`;

    // Store save state in OPFS
    await storeSaveState(saveStateFileName, stateBuffer);

    // Create save state metadata
    const saveStateMeta: StoredSaveState = {
      id: saveStateId,
      fileName: saveStateFileName,
      system: this.currentRom.system,
      sizeBytes: stateBuffer.byteLength,
      addedAt: new Date().toISOString(),
      displayName,
      romId: this.currentRom.id,
      romFileName: this.currentRom.fileName,
      isStandalone: true,
    };
    await saveSaveStateMetadata(saveStateMeta);

    return saveStateMeta;
  }

  /**
   * Load a save state into the current game
   */
  async loadSaveState(saveState: StoredSaveState): Promise<void> {
    if (!this.currentRom) {
      throw new Error('No ROM loaded');
    }

    // Check if save state is for the same ROM
    if (saveState.romId && saveState.romId !== this.currentRom.id) {
      throw new Error('Save state is for a different ROM');
    }

    // Check system compatibility
    if (saveState.system !== this.currentRom.system) {
      throw new Error('Save state is for a different system');
    }

    const stateUrl = await getSaveStateAsUrl(saveState.fileName);
    if (!stateUrl) {
      throw new Error('Save state file not found');
    }

    // Fetch the state data and load it
    const response = await fetch(stateUrl);
    const stateBuffer = await response.arrayBuffer();
    emulatorManager.loadState(stateBuffer);
  }

  /**
   * Get all standalone save states
   */
  async getStandaloneSaveStates(): Promise<StoredSaveState[]> {
    const allStates = await getAllSaveStates();
    return allStates.filter(s => s.isStandalone);
  }

  /**
   * Get save states for the currently loaded ROM
   */
  async getSaveStatesForCurrentRom(): Promise<StoredSaveState[]> {
    if (!this.currentRom) return [];

    const allStates = await getAllSaveStates();
    return allStates.filter(s => s.romId === this.currentRom!.id && s.isStandalone);
  }

  /**
   * Delete a save state
   */
  async deleteSaveState(saveStateId: string, fileName: string): Promise<void> {
    await deleteStateFile(fileName);
    await deleteSaveStateMetadata(saveStateId);
  }

  /**
   * Create a clip from an existing save state
   */
  async createClipFromSaveState(
    saveState: StoredSaveState,
    clipData: {
      title: string;
      description?: string;
      gameName: string;
      durationSeconds: number;
      difficulty?: 'easy' | 'medium' | 'hard';
      tags?: string[];
      conditionalSettings?: ConditionalClipSettings;
    }
  ): Promise<Clip> {
    if (!this.currentRom) {
      throw new Error('No ROM loaded');
    }

    // Verify save state belongs to current ROM
    if (saveState.romId && saveState.romId !== this.currentRom.id) {
      throw new Error('Save state is for a different ROM');
    }

    // Get the save state file
    const stateUrl = await getSaveStateAsUrl(saveState.fileName);
    if (!stateUrl) {
      throw new Error('Save state file not found');
    }

    // Get or compute ROM hash for clip matching
    let romHash = this.currentRom.sha256Hash;
    if (!romHash) {
      console.log('Computing ROM hash for clip...');
      const romData = await getRomData(this.currentRom.fileName);
      if (romData) {
        romHash = await computeRomHash(romData);
        // Store hash in ROM metadata for future use
        await updateRomMetadata(this.currentRom.id, { sha256Hash: romHash });
        this.currentRom = { ...this.currentRom, sha256Hash: romHash };
      } else {
        console.warn('Could not read ROM data for hash computation');
        romHash = ''; // Empty hash as fallback
      }
    }

    // Fetch the state data
    const response = await fetch(stateUrl);
    const stateBuffer = await response.arrayBuffer();

    // Generate IDs and filenames for the clip's copy of the state
    const clipId = generateId('clip');
    const clipStateId = generateId('state');
    const clipStateFileName = `${clipId}.state`;

    // Store a copy of the save state for the clip
    await storeSaveState(clipStateFileName, stateBuffer);

    // Create save state metadata for the clip's state
    const clipStateMeta: StoredSaveState = {
      id: clipStateId,
      clipId,
      fileName: clipStateFileName,
      system: this.currentRom.system,
      sizeBytes: stateBuffer.byteLength,
      addedAt: new Date().toISOString(),
    };
    await saveSaveStateMetadata(clipStateMeta);

    // Create clip with ROM hash for matching
    // Include conditionalSettings if provided (stored as part of clip object)
    const clip: Clip & { conditionalSettings?: ConditionalClipSettings } = {
      id: clipId,
      gameId: this.currentRom.id,
      system: this.currentRom.system,
      title: clipData.title,
      description: clipData.description,
      gameName: clipData.gameName,
      romFileName: this.currentRom.fileName,
      romHash, // SHA-256 hash for matching local ROMs
      saveStateFileName: clipStateFileName,
      durationSeconds: clipData.durationSeconds,
      difficulty: clipData.difficulty,
      tags: clipData.tags,
      createdAt: new Date().toISOString(),
      conditionalSettings: clipData.conditionalSettings,
    };
    await saveClip(clip as Clip);

    this.events.onSaveStateCreated?.(clip);

    return clip;
  }
}

// Export singleton
export const clipCreator = new ClipCreator();

// Export class for testing
export { ClipCreator };
