import { createSignal, createResource, createEffect } from 'solid-js';
import {
  getAllClips,
  getAllPlaylists,
  getPreferences,
  savePreferences,
  getStorageInfo,
  initializeStorage,
} from '@/storage';
import { DEFAULT_PREFERENCES } from '@/utils/constants';
import type { UserPreferences, System } from '@/types';

/**
 * Hook for accessing stored clips
 */
export function useClips() {
  const [clips, { refetch }] = createResource(getAllClips);

  return {
    clips,
    loading: () => clips.loading,
    error: () => clips.error,
    refetch,
  };
}

/**
 * Hook for accessing stored playlists
 */
export function usePlaylists() {
  const [playlists, { refetch }] = createResource(getAllPlaylists);

  return {
    playlists,
    loading: () => playlists.loading,
    error: () => playlists.error,
    refetch,
  };
}

/**
 * Hook for user preferences
 */
export function usePreferences() {
  const defaultPrefs: UserPreferences = {
    volume: DEFAULT_PREFERENCES.volume,
    autoAdvance: DEFAULT_PREFERENCES.autoAdvance,
    showTimer: DEFAULT_PREFERENCES.showTimer,
    showClipInfo: DEFAULT_PREFERENCES.showClipInfo,
    preferredSystems: [...DEFAULT_PREFERENCES.preferredSystems] as System[],
  };
  const [preferences, setPreferences] = createSignal<UserPreferences>(defaultPrefs);
  const [loaded, setLoaded] = createSignal(false);

  // Load preferences on mount
  createEffect(async () => {
    try {
      const stored = await getPreferences();
      if (stored) {
        setPreferences(stored);
      }
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  });

  async function updatePreferences(updates: Partial<UserPreferences>): Promise<void> {
    const newPrefs = { ...preferences(), ...updates };
    setPreferences(newPrefs);
    await savePreferences(newPrefs);
  }

  return {
    preferences,
    loaded,
    updatePreferences,
  };
}

/**
 * Hook for storage initialization and status
 */
export function useStorageInit() {
  const [initialized, setInitialized] = createSignal(false);
  const [opfsAvailable, setOpfsAvailable] = createSignal(false);
  const [persistent, setPersistent] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  async function init(): Promise<boolean> {
    try {
      const result = await initializeStorage();
      setInitialized(result.success);
      setOpfsAvailable(result.opfsAvailable);
      setPersistent(result.persistent);
      if (result.error) {
        setError(result.error);
      }
      return result.success;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Storage initialization failed';
      setError(message);
      return false;
    }
  }

  return {
    initialized,
    opfsAvailable,
    persistent,
    error,
    init,
  };
}

/**
 * Hook for storage statistics
 */
export function useStorageStats() {
  const [stats, { refetch }] = createResource(getStorageInfo);

  return {
    stats,
    loading: () => stats.loading,
    refetch,
  };
}
