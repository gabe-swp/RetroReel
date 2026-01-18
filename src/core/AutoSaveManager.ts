import { emulatorManager } from './EmulatorManager';
import type { System } from '@/types';

/**
 * Represents a save state in the auto-save pool
 */
export interface AutoSaveState {
  id: string;
  slotIndex: number;        // 0-4 for round-robin
  data: ArrayBuffer;        // State data (in memory only)
  system: System;
  romId: string;
  createdAt: number;        // Timestamp in milliseconds
  isManual: boolean;        // false for auto-saves, true for manual saves
}

/**
 * Events emitted by AutoSaveManager
 */
export interface AutoSaveEvents {
  onAutoSaveCreated: (state: AutoSaveState) => void;
  onAutoSaveError: (error: Error) => void;
  onPoolCleared: () => void;
}

/**
 * Generate a unique ID for save states
 */
function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * AutoSaveManager - Manages automatic save state creation with round-robin pool
 *
 * Features:
 * - Creates save states at configurable intervals (default 10 seconds)
 * - Maintains a round-robin pool of save states (default 5 slots)
 * - Tracks both auto-saves and manual saves to determine "most recent"
 * - In-memory storage only (cleared on page refresh or game change)
 *
 * Usage:
 * 1. Set the current game context with setGameContext()
 * 2. Enable auto-save with enable()
 * 3. When creating a clip, use getMostRecentState() to get the best available state
 */
class AutoSaveManager {
  private pool: AutoSaveState[] = [];
  private currentSlotIndex: number = 0;
  private intervalId: number | null = null;
  private enabled: boolean = false;
  private events: Partial<AutoSaveEvents> = {};

  // Configuration
  private intervalMs: number = 10000; // 10 seconds
  private maxSlots: number = 5;

  // Current game context
  private currentSystem: System | null = null;
  private currentRomId: string | null = null;

  /**
   * Set event handlers
   */
  setEvents(events: Partial<AutoSaveEvents>): void {
    this.events = { ...this.events, ...events };
  }

  /**
   * Clear event handlers
   */
  clearEvents(): void {
    this.events = {};
  }

  /**
   * Set the current game context (must be called before enabling)
   */
  setGameContext(system: System, romId: string): void {
    // If game changed, clear the pool
    if (this.currentRomId !== romId) {
      this.clearPool();
    }
    this.currentSystem = system;
    this.currentRomId = romId;
  }

  /**
   * Check if auto-save is enabled
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Get current pool size
   */
  getPoolSize(): number {
    return this.pool.length;
  }

  /**
   * Get max pool slots
   */
  getMaxSlots(): number {
    return this.maxSlots;
  }

  /**
   * Get the auto-save interval in milliseconds
   */
  getInterval(): number {
    return this.intervalMs;
  }

  /**
   * Set the auto-save interval in milliseconds
   */
  setInterval(ms: number): void {
    this.intervalMs = Math.max(1000, ms); // Minimum 1 second
    // Restart if currently running
    if (this.enabled) {
      this.disable();
      this.enable();
    }
  }

  /**
   * Enable auto-save functionality
   * Starts creating save states at the configured interval
   */
  enable(): void {
    if (this.enabled) return;
    if (!this.currentSystem || !this.currentRomId) {
      console.warn('AutoSaveManager: Cannot enable without game context. Call setGameContext() first.');
      return;
    }

    this.enabled = true;
    console.log(`AutoSaveManager: Enabled (interval: ${this.intervalMs}ms, max slots: ${this.maxSlots})`);

    // Start the interval
    this.intervalId = window.setInterval(async () => {
      await this.createAutoSave();
    }, this.intervalMs);
  }

  /**
   * Disable auto-save functionality
   */
  disable(): void {
    if (!this.enabled) return;

    this.enabled = false;

    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }

    console.log('AutoSaveManager: Disabled');
  }

  /**
   * Toggle auto-save on/off
   */
  toggle(): void {
    if (this.enabled) {
      this.disable();
    } else {
      this.enable();
    }
  }

  /**
   * Create an auto-save state and add it to the pool
   * Uses round-robin: new state replaces oldest when pool is full
   */
  async createAutoSave(): Promise<AutoSaveState | null> {
    if (!this.currentSystem || !this.currentRomId) {
      console.warn('AutoSaveManager: No game context set');
      return null;
    }

    if (!emulatorManager.ready) {
      console.warn('AutoSaveManager: Emulator not ready, skipping auto-save');
      return null;
    }

    try {
      // Use requestIdleCallback if available to avoid frame drops
      const saveState = await new Promise<ArrayBuffer | null>((resolve) => {
        const doSave = async () => {
          const state = await emulatorManager.saveStateAsync();
          resolve(state);
        };

        if ('requestIdleCallback' in window) {
          window.requestIdleCallback(() => doSave(), { timeout: 2000 });
        } else {
          doSave();
        }
      });

      if (!saveState || saveState.byteLength === 0) {
        console.warn('AutoSaveManager: Failed to capture save state');
        return null;
      }

      const autoSave: AutoSaveState = {
        id: generateId('autosave'),
        slotIndex: this.currentSlotIndex,
        data: saveState,
        system: this.currentSystem,
        romId: this.currentRomId,
        createdAt: Date.now(),
        isManual: false,
      };

      // Add to pool (round-robin)
      const existingIndex = this.pool.findIndex(s => s.slotIndex === this.currentSlotIndex);
      if (existingIndex !== -1) {
        // Replace existing slot
        this.pool[existingIndex] = autoSave;
      } else {
        // Add new slot
        this.pool.push(autoSave);
      }

      // Move to next slot (round-robin)
      this.currentSlotIndex = (this.currentSlotIndex + 1) % this.maxSlots;

      console.log(`AutoSaveManager: Created auto-save in slot ${autoSave.slotIndex} (${(saveState.byteLength / 1024).toFixed(1)} KB)`);

      this.events.onAutoSaveCreated?.(autoSave);
      return autoSave;
    } catch (error) {
      console.error('AutoSaveManager: Error creating auto-save', error);
      this.events.onAutoSaveError?.(error instanceof Error ? error : new Error(String(error)));
      return null;
    }
  }

  /**
   * Track a manual save state
   * Call this when user manually saves a state to update "most recent" tracking
   */
  trackManualSave(stateId: string, data: ArrayBuffer): void {
    if (!this.currentSystem || !this.currentRomId) return;

    const manualSave: AutoSaveState = {
      id: stateId,
      slotIndex: -1, // Manual saves don't use slots
      data,
      system: this.currentSystem,
      romId: this.currentRomId,
      createdAt: Date.now(),
      isManual: true,
    };

    // We don't add manual saves to the pool - they're tracked separately
    // But we do keep a reference to the last one
    this._lastManualSave = manualSave;

    console.log(`AutoSaveManager: Tracked manual save ${stateId}`);
  }

  // Store the last manual save separately
  private _lastManualSave: AutoSaveState | null = null;

  /**
   * Get the most recent save state (either auto or manual)
   * Returns the state that was created/tracked most recently
   */
  getMostRecentState(): AutoSaveState | null {
    // If we have a manual save tracked and it's more recent than any auto-save
    if (this._lastManualSave) {
      const latestAutoSave = this.getLatestAutoSave();
      if (!latestAutoSave || this._lastManualSave.createdAt > latestAutoSave.createdAt) {
        return this._lastManualSave;
      }
    }

    // Otherwise return the latest auto-save
    return this.getLatestAutoSave();
  }

  /**
   * Get the latest auto-save from the pool
   */
  getLatestAutoSave(): AutoSaveState | null {
    if (this.pool.length === 0) return null;

    // Find the most recently created auto-save
    return this.pool.reduce((latest, current) => {
      return current.createdAt > latest.createdAt ? current : latest;
    });
  }

  /**
   * Get the state for clip creation
   * Returns most recent state, preferring the actual most recent regardless of source
   */
  getStateForClipCreation(): { state: AutoSaveState; isFromPool: boolean } | null {
    const mostRecent = this.getMostRecentState();
    if (!mostRecent) return null;

    return {
      state: mostRecent,
      isFromPool: !mostRecent.isManual,
    };
  }

  /**
   * Get all states in the pool (for debugging/UI)
   */
  getAllStates(): AutoSaveState[] {
    return [...this.pool];
  }

  /**
   * Clear the entire pool
   * Call this when changing games or cleaning up
   */
  clearPool(): void {
    this.pool = [];
    this.currentSlotIndex = 0;
    this._lastManualSave = null;

    console.log('AutoSaveManager: Pool cleared');
    this.events.onPoolCleared?.();
  }

  /**
   * Full cleanup - disable and clear pool
   */
  cleanup(): void {
    this.disable();
    this.clearPool();
    this.currentSystem = null;
    this.currentRomId = null;
  }
}

// Export singleton instance
export const autoSaveManager = new AutoSaveManager();

// Export class for testing
export { AutoSaveManager };
