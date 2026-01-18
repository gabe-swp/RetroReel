import { emulatorManager } from './EmulatorManager';
import type { MultiFileConfig } from './EmulatorManager';
import { getClip, getRom } from '@/storage/db';
import { getRomAsUrl, getSaveStateAsUrl, revokeUrl, isCueFile, getCueGameFiles } from '@/storage/opfs';
import { PRELOAD_THRESHOLD, CLIP_TRANSITION_DURATION } from '@/utils/constants';
import type {
  Clip,
  PlayerState,
  PlayerStatus,
  StoredRom,
  ConditionalClip,
  ConditionalClipSettings,
  GameEvent,
  GameMemoryProfile,
  ConditionEvalResult,
} from '@/types';
import { getRomForClip, getRomOverride } from '@/services/romValidator';
import { conditionEvaluator, getMemoryProfileByRomHash, getMemoryProfileById, getClipConditions, type FullMemoryProfile } from '@/services';

export interface ClipManagerEvents {
  onStateChange: (state: PlayerState) => void;
  onClipStart: (clip: Clip) => void;
  onClipEnd: (clip: Clip) => void;
  onTimeUpdate: (remaining: number, progress: number) => void;
  onError: (error: Error) => void;
  onMissingRom: (clip: Clip, romHash: string | undefined, romFileName: string) => void;
  // Conditional clip events
  onConditionTriggered: (result: ConditionEvalResult, event: GameEvent | null) => void;
  onConditionWaiting: (event: GameEvent | null, timeRemaining: number | null) => void;
  onConditionTimeout: () => void;
}

export interface RomNotFoundError extends Error {
  clipId: string;
  romHash?: string;
  romFileName: string;
}

interface PreloadedClip {
  clip: Clip;
  romUrl: string;
  companionFiles: Array<{ name: string; data: ArrayBuffer }>;  // For .cue/.bin pairs
  cueContent?: string;  // Original .cue content for path modification
  stateUrl: string | null;
  romHash?: string;  // For conditional clip memory profile lookup
}

/**
 * Mobile control settings for emulator
 */
interface MobileControlSettings {
  enabled: boolean;
  orientation: 'portrait' | 'landscape';
}

/**
 * Manages clip loading, playback, and transitions
 */
class ClipManager {
  private currentClip: Clip | null = null;
  private preloadedNext: PreloadedClip | null = null;
  private state: PlayerState = 'idle';
  private timerInterval: number | null = null;
  private startTime: number = 0;
  private pausedTime: number = 0;
  private events: Partial<ClipManagerEvents> = {};

  // Current blob URLs that need cleanup
  private currentRomUrl: string | null = null;
  private currentStateUrl: string | null = null;
  // Note: companion files are now passed as ArrayBuffer data via postMessage, no cleanup needed

  // Mobile control settings
  private mobileSettings: MobileControlSettings = {
    enabled: false,
    orientation: 'landscape',
  };

  // Conditional clips
  private currentConditionalSettings: ConditionalClipSettings | null = null;
  private currentProfile: GameMemoryProfile | null = null;
  private currentEvents: GameEvent[] = [];
  private conditionTimeoutId: number | null = null;
  private waitingForCondition: boolean = false;
  private triggeredEvent: GameEvent | null = null;
  private victoryDisplayTimeout: number | null = null;

  /**
   * Get current player status
   */
  get status(): PlayerStatus {
    const timeRemaining = this.getTimeRemaining();
    const duration = this.currentClip?.durationSeconds ?? 0;
    const elapsed = duration - timeRemaining;
    const progress = duration > 0 ? elapsed / duration : 0;

    return {
      state: this.state,
      currentClip: this.currentClip,
      nextClip: this.preloadedNext?.clip ?? null,
      timeRemaining,
      progress,
    };
  }

  /**
   * Set event handlers (chains multiple handlers for the same event)
   */
  setEvents(events: Partial<ClipManagerEvents>): void {
    // Chain handlers instead of replacing them
    if (events.onStateChange) {
      const existing = this.events.onStateChange;
      const newHandler = events.onStateChange;
      this.events.onStateChange = existing
        ? (state) => { existing(state); newHandler(state); }
        : newHandler;
    }

    if (events.onClipStart) {
      const existing = this.events.onClipStart;
      const newHandler = events.onClipStart;
      this.events.onClipStart = existing
        ? (clip) => { existing(clip); newHandler(clip); }
        : newHandler;
    }

    if (events.onClipEnd) {
      const existing = this.events.onClipEnd;
      const newHandler = events.onClipEnd;
      this.events.onClipEnd = existing
        ? (clip) => { existing(clip); newHandler(clip); }
        : newHandler;
    }

    if (events.onTimeUpdate) {
      const existing = this.events.onTimeUpdate;
      const newHandler = events.onTimeUpdate;
      this.events.onTimeUpdate = existing
        ? (remaining, progress) => { existing(remaining, progress); newHandler(remaining, progress); }
        : newHandler;
    }

    if (events.onError) {
      const existing = this.events.onError;
      const newHandler = events.onError;
      this.events.onError = existing
        ? (error) => { existing(error); newHandler(error); }
        : newHandler;
    }

    if (events.onMissingRom) {
      const existing = this.events.onMissingRom;
      const newHandler = events.onMissingRom;
      this.events.onMissingRom = existing
        ? (clip, hash, fileName) => { existing(clip, hash, fileName); newHandler(clip, hash, fileName); }
        : newHandler;
    }

    if (events.onConditionTriggered) {
      const existing = this.events.onConditionTriggered;
      const newHandler = events.onConditionTriggered;
      this.events.onConditionTriggered = existing
        ? (result, event) => { existing(result, event); newHandler(result, event); }
        : newHandler;
    }

    if (events.onConditionWaiting) {
      const existing = this.events.onConditionWaiting;
      const newHandler = events.onConditionWaiting;
      this.events.onConditionWaiting = existing
        ? (event, time) => { existing(event, time); newHandler(event, time); }
        : newHandler;
    }

    if (events.onConditionTimeout) {
      const existing = this.events.onConditionTimeout;
      const newHandler = events.onConditionTimeout;
      this.events.onConditionTimeout = existing
        ? () => { existing(); newHandler(); }
        : newHandler;
    }
  }

  /**
   * Clear all event handlers (call before setting up new handlers)
   */
  clearEvents(): void {
    this.events = {};
  }

  /**
   * Set mobile control settings for the emulator
   * Call this before loading clips to enable touch controls
   */
  setMobileControls(enabled: boolean, orientation: 'portrait' | 'landscape' = 'landscape'): void {
    this.mobileSettings = { enabled, orientation };
  }

  /**
   * Update just the orientation (useful when device rotates during playback)
   */
  setMobileOrientation(orientation: 'portrait' | 'landscape'): void {
    this.mobileSettings.orientation = orientation;
  }

  /**
   * Load and play a clip by ID
   * @param clipId - The clip ID to play
   * @param manualRomId - Optional ROM ID to use (for manual override)
   */
  async playClip(clipId: string, manualRomId?: string): Promise<void> {
    try {
      this.setState('loading');

      // Get clip data
      const clip = await getClip(clipId);
      if (!clip) {
        throw new Error(`Clip not found: ${clipId}`);
      }

      // Find the ROM to use (hash-based lookup with override support)
      let rom: StoredRom | null = null;
      let romFileName: string;

      if (manualRomId) {
        // Manual override specified - use that ROM
        const foundRom = await getRom(manualRomId);
        if (!foundRom) {
          throw new Error(`Override ROM not found: ${manualRomId}`);
        }
        rom = foundRom;
        romFileName = rom.fileName;
        console.log(`Using manual ROM override: ${rom.fileName}`);
      } else {
        // Check for stored override first
        const override = getRomOverride(clipId);
        if (override) {
          const overrideRom = await getRom(override.overrideRomId);
          if (overrideRom) {
            rom = overrideRom;
            romFileName = rom.fileName;
            console.log(`Using stored ROM override: ${rom.fileName}`);
          }
        }

        // If no override, use hash-based lookup
        if (!rom) {
          const hashRom = await getRomForClip(clip);
          if (hashRom) {
            rom = hashRom;
            romFileName = rom.fileName;
            console.log(`Found ROM by hash/filename: ${rom.fileName}`);
          }
        }
      }

      // If still no ROM found, emit missing ROM event
      if (!rom) {
        this.setState('idle');
        this.events.onMissingRom?.(clip, clip.romHash, clip.romFileName);
        return;
      }

      romFileName = rom.fileName;

      // Prepare ROM loading - handle .cue/.bin pairs specially
      let romUrl: string;
      let companionFiles: Array<{ name: string; data: ArrayBuffer }> = [];

      // Store .cue content for path modification
      let cueContent: string | undefined;

      if (isCueFile(romFileName)) {
        // Multi-file game (.cue/.bin pairs)
        const gameFiles = await getCueGameFiles(romFileName);
        if (!gameFiles) {
          throw new Error(`ROM file not found in storage: ${romFileName}`);
        }

        // Create blob URL for the main .cue file (will be replaced in iframe with modified version)
        const cueBlob = new Blob([gameFiles.mainFile.data]);
        romUrl = URL.createObjectURL(cueBlob);

        // Store the .cue content as string for path modification in the iframe
        cueContent = new TextDecoder().decode(gameFiles.mainFile.data);

        // Pass raw ArrayBuffer data for companion files (blob URLs don't work cross-document)
        companionFiles = gameFiles.companionFiles.map(file => ({
          name: file.name,
          data: file.data,
        }));

        console.log(`Loaded .cue game with ${companionFiles.length} companion files:`, companionFiles.map(f => f.name));
      } else {
        // Single-file ROM
        const url = await getRomAsUrl(romFileName);
        if (!url) {
          throw new Error(`ROM file not found in storage: ${romFileName}`);
        }
        romUrl = url;
      }

      // Get save state URL directly from clip's saveStateFileName
      let stateUrl: string | null = null;
      if (clip.saveStateFileName) {
        stateUrl = await getSaveStateAsUrl(clip.saveStateFileName);
        if (!stateUrl) {
          console.warn(`Save state file not found: ${clip.saveStateFileName}`);
        }
      }

      // Clean up previous URLs and conditional state
      this.cleanupUrls();
      this.cleanupConditional();

      // Store new URLs for cleanup
      this.currentRomUrl = romUrl;
      this.currentStateUrl = stateUrl;

      // Set up conditional clip if clip has conditional settings
      const conditionalClip = clip as ConditionalClip;
      await this.setupConditionalClip(conditionalClip, rom.sha256Hash);

      // Set up emulator events BEFORE loading to avoid race condition
      const clipToPlay = clip;
      emulatorManager.setEvents({
        onReady: () => {
          this.currentClip = clipToPlay;
          this.startTimer();
          this.setState('playing');
          this.events.onClipStart?.(clipToPlay);

          // Start condition evaluation after clip starts
          this.startConditionEvaluation();
        },
        onError: (error) => {
          this.handleError(error);
        },
      });

      // Build emulator config
      const emulatorConfig: MultiFileConfig = {
        system: clip.system,
        romUrl,
        saveStateUrl: stateUrl ?? undefined,
        gameId: clip.id,
        // Mobile control settings
        mobileControlsEnabled: this.mobileSettings.enabled,
        mobileOrientation: this.mobileSettings.orientation,
      };

      // Add companion files and cue content if this is a multi-file game
      if (companionFiles.length > 0) {
        emulatorConfig.companionFiles = companionFiles;
        emulatorConfig.cueContent = cueContent;
      }

      // Load into emulator
      await emulatorManager.load(emulatorConfig);
    } catch (error) {
      this.handleError(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Preload the next clip for smooth transitions
   * Returns false if ROM is not found
   */
  async preloadClip(clipId: string): Promise<boolean> {
    try {
      const clip = await getClip(clipId);
      if (!clip) return false;

      // Find ROM using hash-based lookup (with override support)
      let rom: StoredRom | null = null;

      // Check for stored override first
      const override = getRomOverride(clipId);
      if (override) {
        const overrideRom = await getRom(override.overrideRomId);
        if (overrideRom) {
          rom = overrideRom;
        }
      }

      // If no override, use hash-based lookup
      if (!rom) {
        const hashRom = await getRomForClip(clip);
        if (!hashRom) {
          console.warn(`Cannot preload clip ${clip.title}: ROM not found`);
          return false;
        }
        rom = hashRom;
      }

      const romFileName = rom.fileName;

      // Prepare ROM loading - handle .cue/.bin pairs specially
      let romUrl: string;
      let companionFiles: Array<{ name: string; data: ArrayBuffer }> = [];
      let cueContent: string | undefined;

      if (isCueFile(romFileName)) {
        // Multi-file game (.cue/.bin pairs)
        const gameFiles = await getCueGameFiles(romFileName);
        if (!gameFiles) return false;

        // Create blob URL for the main .cue file
        const cueBlob = new Blob([gameFiles.mainFile.data]);
        romUrl = URL.createObjectURL(cueBlob);

        // Store the .cue content as string for path modification
        cueContent = new TextDecoder().decode(gameFiles.mainFile.data);

        // Pass raw ArrayBuffer data for companion files (blob URLs don't work cross-document)
        companionFiles = gameFiles.companionFiles.map(file => ({
          name: file.name,
          data: file.data,
        }));
      } else {
        // Single-file ROM
        const url = await getRomAsUrl(romFileName);
        if (!url) return false;
        romUrl = url;
      }

      // Get save state URL directly from clip's saveStateFileName
      let stateUrl: string | null = null;
      if (clip.saveStateFileName) {
        stateUrl = await getSaveStateAsUrl(clip.saveStateFileName);
      }

      // Clean up previous preload
      this.cleanupPreload();

      this.preloadedNext = {
        clip,
        romUrl,
        companionFiles,
        cueContent,
        stateUrl,
        romHash: rom.sha256Hash,
      };

      console.log(`Preloaded clip: ${clip.title}, companions: ${companionFiles.length}, state: ${stateUrl ? 'yes' : 'no'}`);
      return true;
    } catch (error) {
      console.error('Preload failed:', error);
      return false;
    }
  }

  /**
   * Transition to the preloaded clip
   */
  async transitionToNext(): Promise<void> {
    if (!this.preloadedNext) {
      throw new Error('No preloaded clip available');
    }

    this.setState('transitioning');

    // Stop current clip timer (onClipEnd already fired by handleClipEnd, don't fire again)
    this.stopTimer();

    // Clean up current URLs and conditional state
    this.cleanupUrls();
    this.cleanupConditional();

    // Move preloaded to current
    const { clip, romUrl, companionFiles, cueContent, stateUrl, romHash } = this.preloadedNext;
    this.currentRomUrl = romUrl;
    this.currentStateUrl = stateUrl;
    this.preloadedNext = null;

    // Small delay for smooth transition
    await this.delay(CLIP_TRANSITION_DURATION);

    // Set up conditional clip if clip has conditional settings
    const conditionalClip = clip as ConditionalClip;
    await this.setupConditionalClip(conditionalClip, romHash);

    // Set up emulator events BEFORE loading to avoid race condition
    const clipToPlay = clip;
    emulatorManager.setEvents({
      onReady: () => {
        this.currentClip = clipToPlay;
        this.startTimer();
        this.setState('playing');
        this.events.onClipStart?.(clipToPlay);

        // Start condition evaluation after clip starts
        this.startConditionEvaluation();
      },
      onError: (error) => {
        this.handleError(error);
      },
    });

    // Build emulator config
    const emulatorConfig: MultiFileConfig = {
      system: clip.system,
      romUrl,
      saveStateUrl: stateUrl ?? undefined,
      gameId: clip.id,
      // Mobile control settings
      mobileControlsEnabled: this.mobileSettings.enabled,
      mobileOrientation: this.mobileSettings.orientation,
    };

    // Add companion files and cue content if this is a multi-file game
    if (companionFiles.length > 0) {
      emulatorConfig.companionFiles = companionFiles;
      emulatorConfig.cueContent = cueContent;
    }

    // Load into emulator
    await emulatorManager.load(emulatorConfig);
  }

  /**
   * Skip to next clip (triggered by user)
   */
  async skip(): Promise<void> {
    if (this.preloadedNext) {
      await this.transitionToNext();
    }
  }

  /**
   * Replay current clip from beginning
   */
  replay(): void {
    if (this.currentClip) {
      emulatorManager.restart();
      this.startTimer();
    }
  }

  /**
   * Pause playback
   */
  pause(): void {
    if (this.state === 'playing') {
      emulatorManager.pause();
      this.pausedTime = this.getTimeRemaining();
      this.stopTimer();
      this.setState('paused');
    }
  }

  /**
   * Resume playback
   */
  resume(): void {
    if (this.state === 'paused') {
      emulatorManager.play();
      this.startTimer(this.pausedTime);
      this.setState('playing');
    }
  }

  /**
   * Toggle pause/play
   */
  togglePause(): void {
    if (this.state === 'playing') {
      this.pause();
    } else if (this.state === 'paused') {
      this.resume();
    }
  }

  /**
   * Stop and cleanup
   */
  async stop(): Promise<void> {
    this.stopTimer();
    this.cleanupConditional();
    await emulatorManager.cleanup();
    this.cleanupUrls();
    this.cleanupPreload();
    this.currentClip = null;
    this.setState('idle');
  }

  /**
   * Set volume
   */
  setVolume(volume: number): void {
    emulatorManager.setVolume(volume);
  }

  // ============ Private Methods ============

  private setState(state: PlayerState): void {
    this.state = state;
    this.events.onStateChange?.(state);
  }

  private startTimer(fromSeconds?: number): void {
    this.stopTimer();

    if (!this.currentClip) return;

    const duration = this.currentClip.durationSeconds;
    const startFrom = fromSeconds ?? duration;

    this.startTime = Date.now() - (duration - startFrom) * 1000;
    this.pausedTime = 0;

    this.timerInterval = window.setInterval(() => {
      const remaining = this.getTimeRemaining();
      const elapsed = duration - remaining;
      const progress = duration > 0 ? elapsed / duration : 0;

      this.events.onTimeUpdate?.(remaining, progress);

      // Trigger preload threshold
      if (remaining <= PRELOAD_THRESHOLD / 1000 && this.preloadedNext === null) {
        // Signal that preload should happen (handled by PlaylistEngine)
      }

      // Clip ended
      if (remaining <= 0) {
        this.handleClipEnd();
      }
    }, 100);
  }

  private stopTimer(): void {
    if (this.timerInterval !== null) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private getTimeRemaining(): number {
    if (!this.currentClip) return 0;

    if (this.state === 'paused') {
      return this.pausedTime;
    }

    const elapsed = (Date.now() - this.startTime) / 1000;
    const remaining = this.currentClip.durationSeconds - elapsed;
    return Math.max(0, remaining);
  }

  private handleClipEnd(): void {
    this.stopTimer();
    if (this.currentClip) {
      this.events.onClipEnd?.(this.currentClip);
    }
  }

  private handleError(error: Error): void {
    console.error('ClipManager error:', error);
    this.setState('error');
    this.events.onError?.(error);
  }

  private cleanupUrls(): void {
    // Store URLs for delayed cleanup to let emulator finish using them
    const romUrl = this.currentRomUrl;
    const stateUrl = this.currentStateUrl;
    this.currentRomUrl = null;
    this.currentStateUrl = null;

    // Delay URL revocation to avoid "Security Error" when emulator still loading
    if (romUrl || stateUrl) {
      setTimeout(() => {
        if (romUrl) revokeUrl(romUrl);
        if (stateUrl) revokeUrl(stateUrl);
        // Note: companion files are now ArrayBuffer data passed via postMessage - no cleanup needed
      }, 2000); // 2 second delay for emulator to finish
    }
  }

  private cleanupPreload(): void {
    if (this.preloadedNext) {
      const { romUrl, stateUrl } = this.preloadedNext;
      this.preloadedNext = null;

      // Delay URL revocation
      setTimeout(() => {
        revokeUrl(romUrl);
        if (stateUrl) revokeUrl(stateUrl);
        // Note: companion files are now ArrayBuffer data, not URLs - nothing to revoke
      }, 2000);
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ============ Conditional Clips Methods ============

  /**
   * Fetch memory profile for a ROM hash from the server
   */
  private async fetchMemoryProfile(romHash: string): Promise<FullMemoryProfile | null> {
    return getMemoryProfileByRomHash(romHash);
  }

  /**
   * Set up conditional clip evaluation
   */
  private async setupConditionalClip(
    clip: ConditionalClip,
    romHash: string | undefined
  ): Promise<void> {
    this.currentProfile = null;
    this.currentEvents = [];
    this.waitingForCondition = false;
    this.triggeredEvent = null;

    // If clip doesn't have conditionalSettings, fetch from server
    let conditionalSettings = clip.conditionalSettings || null;
    if (!conditionalSettings) {
      console.log(`[ClipManager] Fetching conditions for clip ${clip.id}...`);
      const serverConditions = await getClipConditions(clip.id);
      if (serverConditions?.settings) {
        // Convert server response to ConditionalClipSettings format
        conditionalSettings = {
          profileId: serverConditions.settings.profileId,
          exitConditions: serverConditions.exitConditions.map(ec => ({
            id: ec.id,
            clipId: ec.clipId,
            eventId: ec.eventId || undefined,
            conditionType: ec.conditionType,
            sortOrder: ec.sortOrder,
          })),
          exitLogic: serverConditions.settings.exitLogic,
          conditionTimeout: serverConditions.settings.conditionTimeout || undefined,
          minPlayTime: serverConditions.settings.minPlayTime,
          onTimeout: serverConditions.settings.onTimeout,
          debounceMs: serverConditions.settings.debounceMs,
          showConditionHint: serverConditions.settings.showConditionHint,
        };
        console.log(`[ClipManager] Loaded conditions from server:`, conditionalSettings);
      }
    }

    this.currentConditionalSettings = conditionalSettings;

    // No conditional settings - use standard timer
    if (!this.currentConditionalSettings) {
      return;
    }

    // Try to fetch memory profile - prefer profileId, fall back to romHash
    let profileData: FullMemoryProfile | null = null;
    const profileId = (this.currentConditionalSettings as { profileId?: string }).profileId;

    if (profileId) {
      console.log(`[ClipManager] Fetching profile by ID: ${profileId}`);
      profileData = await getMemoryProfileById(profileId);
    } else if (romHash) {
      console.log(`[ClipManager] Fetching profile by ROM hash: ${romHash}`);
      profileData = await this.fetchMemoryProfile(romHash);
    }

    if (profileData) {
      console.log(`[ClipManager] Profile loaded: ${profileData.profile.gameName}`);
      this.currentProfile = profileData.profile;
      this.currentEvents = profileData.events;

      // Initialize the condition evaluator
      conditionEvaluator.initialize({
        profile: profileData.profile,
        addresses: profileData.addresses,
        events: profileData.events,
        pollingIntervalMs: 100, // 10Hz
        debounceMs: this.currentConditionalSettings.debounceMs || 2000,
        onConditionMet: (result) => this.handleConditionTriggered(result),
        onMemoryChanged: (name, oldVal, newVal) => {
          console.log(`Memory changed: ${name} = ${oldVal} -> ${newVal}`);
        },
      });

      // Set up watches for exit conditions
      const eventIds = this.currentConditionalSettings.exitConditions
        ?.filter((ec) => ec.eventId)
        .map((ec) => ec.eventId!) || [];

      if (eventIds.length > 0) {
        console.log(`[ClipManager] Watching ${eventIds.length} events:`, eventIds);
        conditionEvaluator.watchEvents(eventIds);
        this.waitingForCondition = true;

        // Find the first event for display
        const firstEvent = this.currentEvents.find(
          (e) => e.id === eventIds[0]
        );
        this.events.onConditionWaiting?.(
          firstEvent || null,
          this.currentConditionalSettings.conditionTimeout || null
        );
      }
    } else {
      console.warn('[ClipManager] No memory profile found for conditions');
    }

    // Set up condition timeout if specified
    if (this.currentConditionalSettings.conditionTimeout) {
      const timeoutMs = this.currentConditionalSettings.conditionTimeout * 1000;
      this.conditionTimeoutId = window.setTimeout(() => {
        this.handleConditionTimeout();
      }, timeoutMs);
    }
  }

  /**
   * Start condition evaluation (called when clip is ready to play)
   */
  private startConditionEvaluation(): void {
    if (!this.currentConditionalSettings || !this.waitingForCondition) {
      return;
    }

    const minPlayTime =
      (this.currentConditionalSettings.minPlayTime || 1) * 1000;
    conditionEvaluator.start(minPlayTime);
  }

  /**
   * Stop condition evaluation and cleanup
   */
  private stopConditionEvaluation(): void {
    conditionEvaluator.stop();
    this.waitingForCondition = false;

    if (this.conditionTimeoutId !== null) {
      clearTimeout(this.conditionTimeoutId);
      this.conditionTimeoutId = null;
    }

    if (this.victoryDisplayTimeout !== null) {
      clearTimeout(this.victoryDisplayTimeout);
      this.victoryDisplayTimeout = null;
    }
  }

  /**
   * Handle when a condition is triggered
   */
  private handleConditionTriggered(result: ConditionEvalResult): void {
    if (!this.currentClip) return;

    console.log('Condition triggered:', result);

    // Find the event
    const event = result.eventId
      ? this.currentEvents.find((e) => e.id === result.eventId) || null
      : null;

    this.triggeredEvent = event;
    this.waitingForCondition = false;

    // Stop the condition evaluator
    conditionEvaluator.stop();

    // Clear the timeout
    if (this.conditionTimeoutId !== null) {
      clearTimeout(this.conditionTimeoutId);
      this.conditionTimeoutId = null;
    }

    // Notify listeners
    this.events.onConditionTriggered?.(result, event);

    // Pause emulator during victory display
    emulatorManager.pause();

    // Victory/failure display for 3 seconds then end clip
    this.victoryDisplayTimeout = window.setTimeout(() => {
      this.victoryDisplayTimeout = null;
      this.handleClipEnd();
    }, 3000);
  }

  /**
   * Handle when condition timeout expires
   */
  private handleConditionTimeout(): void {
    if (!this.currentClip) return;

    this.conditionTimeoutId = null;
    this.waitingForCondition = false;

    console.log('Condition timeout reached');

    // Stop condition evaluation
    conditionEvaluator.stop();

    // Notify listeners
    this.events.onConditionTimeout?.();

    // Handle based on onTimeout setting
    const action = this.currentConditionalSettings?.onTimeout || 'next';

    if (action === 'repeat') {
      // Replay current clip
      this.replay();
    } else if (action === 'end') {
      // Just end (stop() but don't advance)
      this.handleClipEnd();
    } else {
      // 'next' - advance to next clip
      this.handleClipEnd();
    }
  }

  /**
   * Clean up conditional clip state
   */
  private cleanupConditional(): void {
    this.stopConditionEvaluation();
    this.currentConditionalSettings = null;
    this.currentProfile = null;
    this.currentEvents = [];
    this.triggeredEvent = null;
  }

  /**
   * Get the event being waited for (for UI display)
   */
  getWaitingEvent(): GameEvent | null {
    if (!this.waitingForCondition || !this.currentConditionalSettings) {
      return null;
    }

    const exitConditions = this.currentConditionalSettings.exitConditions;
    if (!exitConditions?.length) return null;

    const firstEventId = exitConditions[0].eventId;
    return this.currentEvents.find((e) => e.id === firstEventId) || null;
  }

  /**
   * Get the triggered event (for victory/failure display)
   */
  getTriggeredEvent(): GameEvent | null {
    return this.triggeredEvent;
  }

  /**
   * Check if currently waiting for a condition
   */
  isWaitingForCondition(): boolean {
    return this.waitingForCondition;
  }

  /**
   * Get available events for current ROM profile
   */
  getAvailableEvents(): GameEvent[] {
    return this.currentEvents;
  }

  /**
   * Get current memory profile
   */
  getMemoryProfile(): GameMemoryProfile | null {
    return this.currentProfile;
  }
}

// Export singleton instance
export const clipManager = new ClipManager();

// Export class for testing
export { ClipManager };
