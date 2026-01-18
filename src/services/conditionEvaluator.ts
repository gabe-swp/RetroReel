/**
 * ConditionEvaluator Service
 *
 * Evaluates memory-based conditions for conditional clips.
 * Polls emulator memory and triggers events when conditions are met.
 */

import type {
  GameMemoryProfile,
  MemoryAddress,
  GameEvent,
  EventCondition,
  ConditionEvalResult,
  MemoryWatchState,
  MemorySize,
} from '@/types';

export interface ConditionEvaluatorConfig {
  profile: GameMemoryProfile;
  addresses: MemoryAddress[];
  events: GameEvent[];
  pollingIntervalMs?: number;
  debounceMs?: number;
  onConditionMet?: (result: ConditionEvalResult) => void;
  onMemoryChanged?: (addressName: string, oldValue: number, newValue: number) => void;
}

export interface WatchedCondition {
  eventId: string;
  event: GameEvent;
  condition: EventCondition;
}

/**
 * ConditionEvaluator - monitors game memory and evaluates conditions
 */
class ConditionEvaluator {
  private config: ConditionEvaluatorConfig | null = null;
  private watches: Map<string, MemoryWatchState> = new Map();
  private watchedConditions: WatchedCondition[] = [];
  private pollingInterval: number | null = null;
  private isActive: boolean = false;
  private debounceUntil: number = 0;
  private triggeredEventId: string | null = null;
  private minPlayTimeStart: number = 0;
  private minPlayTimeMs: number = 1000; // Default 1 second

  // Addresss lookup map for quick access
  private addressMap: Map<string, MemoryAddress> = new Map();

  // Track initialization state for each address
  // We need to see stable readings before we can evaluate change conditions
  private addressReadCount: Map<string, number> = new Map();
  private static readonly MIN_STABLE_READS = 3; // Require 3 stable reads before evaluating

  /**
   * Initialize the evaluator with a game profile
   */
  initialize(config: ConditionEvaluatorConfig): void {
    this.config = config;
    this.addressMap.clear();
    this.watches.clear();
    this.watchedConditions = [];
    this.isActive = false;
    this.debounceUntil = 0;
    this.triggeredEventId = null;

    // Build address lookup map
    for (const addr of config.addresses) {
      this.addressMap.set(addr.name, addr);
    }

    console.log(
      `ConditionEvaluator initialized for: ${config.profile.gameName}`,
      `(${config.addresses.length} addresses, ${config.events.length} events)`
    );
  }

  /**
   * Start watching specific events/conditions
   */
  watchEvents(eventIds: string[]): void {
    if (!this.config) {
      console.error('ConditionEvaluator not initialized');
      return;
    }

    this.watchedConditions = [];
    this.watches.clear();
    this.addressReadCount.clear();

    for (const eventId of eventIds) {
      const event = this.config.events.find((e) => e.id === eventId);
      if (!event) {
        console.warn(`Event not found: ${eventId}`);
        continue;
      }

      // Parse the condition if it's a string
      let condition: EventCondition;
      if (typeof event.condition === 'string') {
        try {
          condition = JSON.parse(event.condition);
        } catch {
          console.error(`Invalid condition JSON for event: ${event.name}`);
          continue;
        }
      } else {
        condition = event.condition as EventCondition;
      }

      this.watchedConditions.push({
        eventId,
        event,
        condition,
      });

      // Add address to watch list
      const addressName = condition.addressName;
      if (!this.watches.has(addressName)) {
        const addrDef = this.addressMap.get(addressName);
        if (addrDef) {
          const absoluteAddr = this.config.profile.baseOffset + addrDef.address;
          this.watches.set(addressName, {
            address: addrDef.address,
            absoluteAddress: absoluteAddr,
            name: addressName,
            size: addrDef.size as MemorySize,
            currentValue: 0,
            previousValue: undefined,
            lastChangeTime: undefined,
          });
        }
      }
    }

    console.log(
      `Watching ${this.watchedConditions.length} conditions on ${this.watches.size} addresses`
    );
  }

  /**
   * Watch a custom condition (not from predefined events)
   */
  watchCustomCondition(condition: EventCondition, customId: string = 'custom'): void {
    if (!this.config) {
      console.error('ConditionEvaluator not initialized');
      return;
    }

    this.watchedConditions.push({
      eventId: customId,
      event: {
        id: customId,
        profileId: this.config.profile.id,
        name: 'Custom Condition',
        description: `Custom condition on ${condition.addressName}`,
        icon: '⚙️',
        category: 'custom',
        condition: condition,
      },
      condition,
    });

    // Add address to watch list
    const addressName = condition.addressName;
    if (!this.watches.has(addressName)) {
      const addrDef = this.addressMap.get(addressName);
      if (addrDef) {
        const absoluteAddr = this.config.profile.baseOffset + addrDef.address;
        this.watches.set(addressName, {
          address: addrDef.address,
          absoluteAddress: absoluteAddr,
          name: addressName,
          size: addrDef.size as MemorySize,
          currentValue: 0,
          previousValue: undefined,
          lastChangeTime: undefined,
        });
      }
    }
  }

  /**
   * Start polling for condition changes
   */
  start(minPlayTimeMs: number = 1000): void {
    if (this.isActive) {
      console.log('ConditionEvaluator already active');
      return;
    }

    if (!this.config) {
      console.error('ConditionEvaluator not initialized');
      return;
    }

    if (this.watchedConditions.length === 0) {
      console.warn('No conditions to watch');
      return;
    }

    this.isActive = true;
    this.minPlayTimeMs = minPlayTimeMs;
    this.minPlayTimeStart = Date.now();
    this.triggeredEventId = null;
    this.debounceUntil = 0;

    // Initial read to set baseline values
    this.readAllWatches();

    // Start polling
    const intervalMs = this.config.pollingIntervalMs || 100; // 10Hz default
    this.pollingInterval = window.setInterval(() => {
      this.poll();
    }, intervalMs);

    console.log(
      `ConditionEvaluator started (${intervalMs}ms interval, ${minPlayTimeMs}ms min play time)`
    );
  }

  /**
   * Stop polling
   */
  stop(): void {
    if (this.pollingInterval !== null) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
    this.isActive = false;
    console.log('ConditionEvaluator stopped');
  }

  /**
   * Reset state (for new clip)
   */
  reset(): void {
    this.stop();
    this.watches.clear();
    this.watchedConditions = [];
    this.triggeredEventId = null;
    this.debounceUntil = 0;
    this.addressReadCount.clear();
  }

  /**
   * Full cleanup
   */
  destroy(): void {
    this.reset();
    this.config = null;
    this.addressMap.clear();
  }

  /**
   * Check if evaluator is active
   */
  get active(): boolean {
    return this.isActive;
  }

  /**
   * Get the triggered event ID (if any)
   */
  get triggered(): string | null {
    return this.triggeredEventId;
  }

  /**
   * Apply debounce after a condition is triggered
   */
  applyDebounce(durationMs?: number): void {
    const duration = durationMs ?? this.config?.debounceMs ?? 2000;
    this.debounceUntil = Date.now() + duration;
    console.log(`Debounce applied for ${duration}ms`);
  }

  /**
   * Read current values for all watched addresses
   */
  private readAllWatches(): void {
    for (const [_name, watch] of this.watches) {
      const value = this.readMemorySync(watch.absoluteAddress, watch.size);
      if (value !== null) {
        watch.previousValue = watch.currentValue;
        watch.currentValue = value;
      }
    }
  }

  /**
   * Poll memory and evaluate conditions
   */
  private poll(): void {
    if (!this.isActive || !this.config) return;

    const now = Date.now();

    // Check debounce
    if (now < this.debounceUntil) {
      return;
    }

    // Check minimum play time
    if (now - this.minPlayTimeStart < this.minPlayTimeMs) {
      return;
    }

    // Read all watched addresses and track stability
    for (const [name, watch] of this.watches) {
      const value = this.readMemorySync(watch.absoluteAddress, watch.size);
      if (value === null) continue;

      const currentReadCount = this.addressReadCount.get(name) ?? 0;

      // Check if value changed
      if (value !== watch.currentValue) {
        const oldValue = watch.currentValue;
        watch.previousValue = oldValue;
        watch.currentValue = value;
        watch.lastChangeTime = now;

        // Reset stability counter on value change during initialization
        if (currentReadCount < ConditionEvaluator.MIN_STABLE_READS) {
          // Still initializing - reset counter because value is unstable
          this.addressReadCount.set(name, 0);
          // Don't notify during initialization - this is likely save state loading
          continue;
        }

        // Notify of change (only after initialization is complete)
        this.config.onMemoryChanged?.(name, oldValue, value);
      } else {
        // Value is stable - increment counter if still initializing
        if (currentReadCount < ConditionEvaluator.MIN_STABLE_READS) {
          this.addressReadCount.set(name, currentReadCount + 1);
          if (currentReadCount + 1 >= ConditionEvaluator.MIN_STABLE_READS) {
            console.log(`Address ${name} stabilized at value ${value}`);
            // CRITICAL: Reset previousValue to current stable value
            // This ensures only changes AFTER stabilization trigger conditions
            // Without this, previousValue could be an unstable init value (e.g., 255)
            // which would cause immediate false triggers (e.g., 255->4 = "died")
            watch.previousValue = value;
          }
        }
      }
    }

    // Evaluate all watched conditions (only for addresses that have stabilized)
    for (const { eventId, event, condition } of this.watchedConditions) {
      // Skip if address hasn't stabilized yet
      const readCount = this.addressReadCount.get(condition.addressName) ?? 0;
      if (readCount < ConditionEvaluator.MIN_STABLE_READS) {
        continue;
      }

      const result = this.evaluateCondition(condition);
      if (result) {
        console.log(`Condition triggered: ${event.name} (${eventId})`);

        this.triggeredEventId = eventId;

        // Notify
        this.config.onConditionMet?.({
          triggered: true,
          eventId,
          eventName: event.name,
          conditionType: condition.type,
          addressName: condition.addressName,
          oldValue: this.watches.get(condition.addressName)?.previousValue,
          newValue: this.watches.get(condition.addressName)?.currentValue,
          timestamp: now,
        });

        // Apply debounce immediately
        this.applyDebounce();

        // Only trigger once per poll cycle
        return;
      }
    }
  }

  /**
   * Evaluate a single condition against current memory state
   */
  private evaluateCondition(condition: EventCondition): boolean {
    const watch = this.watches.get(condition.addressName);
    if (!watch) return false;

    const current = watch.currentValue;
    const previous = watch.previousValue;

    // Can't evaluate change-based conditions without a previous value
    if (previous === undefined) {
      return false;
    }

    switch (condition.type) {
      case 'value_decreased':
        return current < previous;

      case 'value_increased':
        return current > previous;

      case 'value_changed':
        return current !== previous;

      case 'value_equals':
        return current === condition.compareValue;

      case 'value_not_equals':
        return current !== condition.compareValue;

      case 'value_greater':
        return current > (condition.compareValue ?? 0);

      case 'value_less':
        return current < (condition.compareValue ?? 0);

      case 'value_in_range':
        return (
          current >= (condition.minValue ?? 0) &&
          current <= (condition.maxValue ?? 255)
        );

      case 'bit_set':
        return (current & (1 << (condition.bitIndex ?? 0))) !== 0;

      case 'bit_clear':
        return (current & (1 << (condition.bitIndex ?? 0))) === 0;

      default:
        console.warn(`Unknown condition type: ${condition.type}`);
        return false;
    }
  }

  /**
   * Read memory synchronously from the emulator
   */
  private readMemorySync(absoluteAddress: number, size: MemorySize): number | null {
    try {
      // Access the iframe's memoryDebug directly
      const iframe = document.querySelector('iframe');
      if (!iframe) return null;

      const win = iframe.contentWindow as Window & {
        memoryDebug?: {
          readByte: (addr: number) => number | null;
          readWord: (addr: number) => number | null;
        };
      };

      if (!win?.memoryDebug) return null;

      switch (size) {
        case 'byte':
          return win.memoryDebug.readByte(absoluteAddress);
        case 'word':
          return win.memoryDebug.readWord(absoluteAddress);
        case 'dword':
          // Read as two words
          const low = win.memoryDebug.readWord(absoluteAddress);
          const high = win.memoryDebug.readWord(absoluteAddress + 2);
          if (low === null || high === null) return null;
          return low | (high << 16);
        default:
          return win.memoryDebug.readByte(absoluteAddress);
      }
    } catch (e) {
      console.error('Error reading memory:', e);
      return null;
    }
  }

  /**
   * Get current value of a watched address
   */
  getCurrentValue(addressName: string): number | undefined {
    return this.watches.get(addressName)?.currentValue;
  }

  /**
   * Get all current watch states
   */
  getWatchStates(): Map<string, MemoryWatchState> {
    return new Map(this.watches);
  }

  /**
   * Manually read a specific address (for debugging/UI)
   */
  readAddress(addressName: string): number | null {
    if (!this.config) return null;

    const addrDef = this.addressMap.get(addressName);
    if (!addrDef) return null;

    const absoluteAddr = this.config.profile.baseOffset + addrDef.address;
    return this.readMemorySync(absoluteAddr, addrDef.size as MemorySize);
  }

  /**
   * Get profile info
   */
  getProfile(): GameMemoryProfile | null {
    return this.config?.profile ?? null;
  }

  /**
   * Get all available events
   */
  getAvailableEvents(): GameEvent[] {
    return this.config?.events ?? [];
  }

  /**
   * Get events grouped by category
   */
  getEventsGroupedByCategory(): Record<string, GameEvent[]> {
    if (!this.config) return {};

    const grouped: Record<string, GameEvent[]> = {};
    for (const event of this.config.events) {
      const category = event.category;
      if (!grouped[category]) {
        grouped[category] = [];
      }
      grouped[category].push(event);
    }
    return grouped;
  }
}

// Export singleton instance
export const conditionEvaluator = new ConditionEvaluator();

// Export class for testing
export { ConditionEvaluator };
