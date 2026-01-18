import { clipManager } from './ClipManager';
import { getPlaylist, getAllClips } from '@/storage/db';
import { PRELOAD_THRESHOLD } from '@/utils/constants';
import type { Playlist, Clip, GameSession, PlaylistPoolFilters } from '@/types';

export interface PlaylistEngineEvents {
  onSessionStart: (session: GameSession) => void;
  onSessionEnd: (session: GameSession) => void;
  onClipChange: (index: number, clip: Clip) => void;
  onQueueUpdate: (queue: string[]) => void;
}

/**
 * Manages playlist playback, clip sequencing, and session state
 */
class PlaylistEngine {
  private session: GameSession | null = null;
  private clips: Map<string, Clip> = new Map();
  private events: Partial<PlaylistEngineEvents> = {};
  private autoAdvance: boolean = true;

  /**
   * Get current session
   */
  get currentSession(): GameSession | null {
    return this.session;
  }

  /**
   * Get current clip index
   */
  get currentIndex(): number {
    return this.session?.currentClipIndex ?? -1;
  }

  /**
   * Get total clips in current session
   */
  get totalClips(): number {
    return this.session?.clipQueue.length ?? 0;
  }

  /**
   * Check if there's a next clip
   */
  get hasNext(): boolean {
    if (!this.session) return false;
    return this.session.currentClipIndex < this.session.clipQueue.length - 1;
  }

  /**
   * Check if there's a previous clip
   */
  get hasPrevious(): boolean {
    if (!this.session) return false;
    return this.session.currentClipIndex > 0;
  }

  /**
   * Set event handlers
   */
  setEvents(events: Partial<PlaylistEngineEvents>): void {
    this.events = { ...this.events, ...events };
  }

  /**
   * Set auto-advance behavior
   */
  setAutoAdvance(enabled: boolean): void {
    this.autoAdvance = enabled;
  }

  /**
   * Start a playlist session
   */
  async startPlaylist(playlistId: string): Promise<void> {
    const playlist = await getPlaylist(playlistId);
    if (!playlist) {
      throw new Error(`Playlist not found: ${playlistId}`);
    }

    // Load all clips data
    const allClips = await getAllClips();
    this.clips = new Map(allClips.map(c => [c.id, c]));

    // Build clip queue
    let queue: string[];
    if (playlist.mode === 'random') {
      queue = await this.buildRandomQueue(playlist);
    } else {
      queue = [...playlist.clipIds];
    }

    if (queue.length === 0) {
      throw new Error('Playlist has no valid clips');
    }

    // Create session
    this.session = {
      playlistId,
      currentClipIndex: 0,
      clipQueue: queue,
      startedAt: Date.now(),
      totalPlayTime: 0,
      clipsPlayed: 0,
      isPaused: false,
    };

    // Set up clip manager events
    clipManager.setEvents({
      onClipEnd: () => {
        this.handleClipEnd();
      },
      onTimeUpdate: (remaining) => {
        // Preload next clip when approaching end
        if (remaining <= PRELOAD_THRESHOLD / 1000 && this.hasNext) {
          this.preloadNext();
        }
      },
    });

    this.events.onSessionStart?.(this.session);
    this.events.onQueueUpdate?.(queue);

    // Start first clip
    await this.playCurrentClip();
  }

  /**
   * Start a random session from all available clips
   */
  async startRandomSession(filters?: PlaylistPoolFilters): Promise<void> {
    const allClips = await getAllClips();
    this.clips = new Map(allClips.map(c => [c.id, c]));

    // Filter clips
    let filtered = allClips;
    if (filters) {
      filtered = this.applyFilters(allClips, filters);
    }

    if (filtered.length === 0) {
      throw new Error('No clips match the selected filters');
    }

    // Shuffle and create queue
    const queue = this.shuffle(filtered.map(c => c.id));

    // Create session
    this.session = {
      playlistId: 'random',
      currentClipIndex: 0,
      clipQueue: queue,
      startedAt: Date.now(),
      totalPlayTime: 0,
      clipsPlayed: 0,
      isPaused: false,
    };

    clipManager.setEvents({
      onClipEnd: () => {
        this.handleClipEnd();
      },
      onTimeUpdate: (remaining) => {
        if (remaining <= PRELOAD_THRESHOLD / 1000 && this.hasNext) {
          this.preloadNext();
        }
      },
    });

    this.events.onSessionStart?.(this.session);
    this.events.onQueueUpdate?.(queue);

    await this.playCurrentClip();
  }

  /**
   * Advance to next clip
   */
  async next(): Promise<void> {
    if (!this.session || !this.hasNext) return;

    this.session.currentClipIndex++;
    this.session.clipsPlayed++;
    await this.playCurrentClip();
  }

  /**
   * Go to previous clip
   */
  async previous(): Promise<void> {
    if (!this.session || !this.hasPrevious) return;

    this.session.currentClipIndex--;
    await this.playCurrentClip();
  }

  /**
   * Skip current clip
   */
  async skip(): Promise<void> {
    await this.next();
  }

  /**
   * Replay current clip
   */
  replay(): void {
    clipManager.replay();
  }

  /**
   * Pause session
   */
  pause(): void {
    if (this.session) {
      this.session.isPaused = true;
      clipManager.pause();
    }
  }

  /**
   * Resume session
   */
  resume(): void {
    if (this.session) {
      this.session.isPaused = false;
      clipManager.resume();
    }
  }

  /**
   * Toggle pause
   */
  togglePause(): void {
    if (this.session?.isPaused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  /**
   * End current session
   */
  async endSession(): Promise<void> {
    if (this.session) {
      this.session.totalPlayTime = Date.now() - this.session.startedAt;
      this.events.onSessionEnd?.(this.session);
    }

    await clipManager.stop();
    this.session = null;
    this.clips.clear();
  }

  /**
   * Get clip at index
   */
  getClipAt(index: number): Clip | undefined {
    if (!this.session) return undefined;
    const clipId = this.session.clipQueue[index];
    return clipId ? this.clips.get(clipId) : undefined;
  }

  /**
   * Get current clip
   */
  getCurrentClip(): Clip | undefined {
    return this.getClipAt(this.currentIndex);
  }

  // ============ Private Methods ============

  private async playCurrentClip(): Promise<void> {
    if (!this.session) return;

    const clipId = this.session.clipQueue[this.session.currentClipIndex];
    const clip = this.clips.get(clipId);

    console.log(`PlaylistEngine: Playing clip ${this.session.currentClipIndex + 1}/${this.session.clipQueue.length}: ${clipId}`);

    if (!clip) {
      console.error(`Clip not found in cache: ${clipId}`);
      // Try to skip to next
      if (this.hasNext) {
        await this.next();
      }
      return;
    }

    console.log(`PlaylistEngine: Clip details - title: "${clip.title}", ROM: ${clip.romFileName}, state: ${clip.saveStateFileName}`);

    this.events.onClipChange?.(this.session.currentClipIndex, clip);
    await clipManager.playClip(clipId);
  }

  private async preloadNext(): Promise<void> {
    if (!this.session || !this.hasNext) return;

    const nextIndex = this.session.currentClipIndex + 1;
    const nextClipId = this.session.clipQueue[nextIndex];

    if (nextClipId) {
      await clipManager.preloadClip(nextClipId);
    }
  }

  private handleClipEnd(): void {
    if (!this.session) return;

    console.log(`PlaylistEngine: Clip ended. autoAdvance: ${this.autoAdvance}, hasNext: ${this.hasNext}`);

    if (this.autoAdvance && this.hasNext) {
      // Use the preloaded clip if available
      console.log('PlaylistEngine: Attempting transition to preloaded clip...');
      clipManager.transitionToNext().then(() => {
        console.log('PlaylistEngine: Transition successful');
        if (this.session) {
          this.session.currentClipIndex++;
          this.session.clipsPlayed++;
          const clip = this.getCurrentClip();
          if (clip) {
            this.events.onClipChange?.(this.session.currentClipIndex, clip);
          }
        }
      }).catch((err) => {
        // Fall back to regular next
        console.log('PlaylistEngine: Transition failed, falling back to next()', err);
        this.next();
      });
    } else if (!this.hasNext) {
      // Playlist complete - could loop or end
      console.log('PlaylistEngine: No more clips, ending session');
      this.endSession();
    }
  }

  private async buildRandomQueue(playlist: Playlist): Promise<string[]> {
    let clipIds = [...playlist.clipIds];

    // If pool filters are defined, filter from all clips
    if (playlist.poolFilters) {
      const allClips = await getAllClips();
      const filtered = this.applyFilters(allClips, playlist.poolFilters);
      clipIds = filtered.map(c => c.id);
    }

    return this.shuffle(clipIds);
  }

  private applyFilters(clips: Clip[], filters: PlaylistPoolFilters): Clip[] {
    return clips.filter(clip => {
      // System filter
      if (filters.systems && filters.systems.length > 0) {
        if (!filters.systems.includes(clip.system)) return false;
      }

      // Difficulty filter
      if (filters.difficulty && filters.difficulty.length > 0) {
        if (clip.difficulty && !filters.difficulty.includes(clip.difficulty)) return false;
      }

      // Tags filter
      if (filters.tags && filters.tags.length > 0) {
        if (!clip.tags || !filters.tags.some(t => clip.tags!.includes(t))) return false;
      }

      // Duration filters
      if (filters.minDuration && clip.durationSeconds < filters.minDuration) return false;
      if (filters.maxDuration && clip.durationSeconds > filters.maxDuration) return false;

      return true;
    });
  }

  private shuffle<T>(array: T[]): T[] {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
}

// Export singleton instance
export const playlistEngine = new PlaylistEngine();

// Export class for testing
export { PlaylistEngine };
