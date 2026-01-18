/**
 * API Client - HTTP client for GameTok v3 server
 *
 * Uses JWT authentication from authService.
 * No ROMs on server - only clips, save states, and playlists.
 *
 * Memory profile functions include offline fallback to IndexedDB.
 */

import type { Clip, Playlist, StoredSaveState, ManifestClip } from '@/types';
import { getToken } from './authService';
import {
  getAllMemoryProfiles as getLocalMemoryProfiles,
  getMemoryProfile as getLocalMemoryProfile,
  getMemoryProfileByRomHash as getLocalMemoryProfileByRomHash,
} from '@/storage/db';
import {
  getServerUrl,
  setServerUrl,
  getConfiguredServerUrl,
} from './serverConfig';

// Re-export server URL utilities for backwards compatibility
export { setServerUrl, getConfiguredServerUrl };

// DEPRECATED: This constant is cached at module load time and won't update
// if the server URL changes. Use getServerUrl() from serverConfig instead.
// Kept only for backwards compatibility - DO NOT USE in new code.
export const SERVER_API_URL = getServerUrl();

// ============ Auth Headers ============

/**
 * Get auth headers for requests (JWT Bearer token)
 */
function getAuthHeaders(): HeadersInit {
  const token = getToken();
  if (token) {
    return { Authorization: `Bearer ${token}` };
  }
  return {};
}

// ============ Types ============

export interface SyncManifest {
  version: number;
  generatedAt: string;
  clips: ManifestClip[];  // v3+: includes conditionalSettings and exitConditions
  saveStates: StoredSaveState[];
  playlists: Playlist[];
  memoryProfiles?: FullMemoryProfile[];  // v4+: memory profiles for offline conditional clips
  totalSize: number;
}

export interface HealthResponse {
  status: string;
  timestamp: string;
  version: string;
  authType: string;
}

export type ProgressCallback = (loaded: number, total: number) => void;

// ============ Server Health ============

/**
 * Check if the server is available
 */
export async function isServerAvailable(): Promise<boolean> {
  try {
    const response = await fetch(`${getServerUrl()}/api/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Get server health info
 */
export async function getServerHealth(): Promise<HealthResponse | null> {
  try {
    const response = await fetch(`${getServerUrl()}/api/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      return response.json();
    }
    return null;
  } catch {
    return null;
  }
}

// ============ Sync Manifest ============

export interface CheckExistingRequest {
  clipIds?: string[];
  saveStateFileNames?: string[];
  playlistIds?: string[];
}

export interface CheckExistingResponse {
  existingClipIds: string[];
  existingSaveStateFileNames: string[];
  existingPlaylistIds: string[];
}

/**
 * Check which items already exist on server (for upload deduplication)
 */
export async function checkExisting(request: CheckExistingRequest): Promise<CheckExistingResponse> {
  const response = await fetch(`${getServerUrl()}/api/sync/check-existing`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(request),
  });

  if (response.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  if (!response.ok) {
    throw new Error(`Failed to check existing items: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Get the sync manifest from the server
 */
export async function getManifest(): Promise<SyncManifest> {
  const response = await fetch(`${getServerUrl()}/api/sync/manifest`, {
    headers: getAuthHeaders(),
  });

  if (response.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch manifest: ${response.statusText}`);
  }

  return response.json();
}

// ============ Clips API ============

/**
 * Get all clips from server
 */
export async function getClips(): Promise<{ clips: Clip[]; count: number }> {
  const response = await fetch(`${getServerUrl()}/api/clips`, {
    headers: getAuthHeaders(),
  });

  if (response.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch clips: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Create a new clip on the server
 */
export async function createClip(clip: Clip): Promise<{ success: boolean; clip?: Clip; error?: string }> {
  try {
    const response = await fetch(`${getServerUrl()}/api/clips`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(clip),
    });

    if (response.status === 401) {
      return { success: false, error: 'Authentication required' };
    }

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to create clip' };
    }

    return { success: true, clip: data.clip };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

/**
 * Update an existing clip
 */
export async function updateClip(
  id: string,
  updates: Partial<Clip>
): Promise<{ success: boolean; clip?: Clip; error?: string }> {
  try {
    const response = await fetch(`${getServerUrl()}/api/clips/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(updates),
    });

    if (response.status === 401) {
      return { success: false, error: 'Authentication required' };
    }

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to update clip' };
    }

    return { success: true, clip: data.clip };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

/**
 * Delete a clip from the server
 */
export async function deleteClip(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(`${getServerUrl()}/api/clips/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });

    if (response.status === 401) {
      return { success: false, error: 'Authentication required' };
    }

    if (!response.ok) {
      const data = await response.json();
      return { success: false, error: data.error || 'Failed to delete clip' };
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

// ============ Save States API ============

/**
 * Get all save states from server
 */
export async function getSaveStates(): Promise<{
  saveStates: StoredSaveState[];
  count: number;
  totalSize: number;
}> {
  const response = await fetch(`${getServerUrl()}/api/save-states`, {
    headers: getAuthHeaders(),
  });

  if (response.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch save states: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Download a save state file from the server
 */
export async function downloadSaveState(
  fileName: string,
  onProgress?: ProgressCallback,
  abortSignal?: AbortSignal
): Promise<ArrayBuffer> {
  const serverUrl = getServerUrl();
  const url = `${serverUrl}/data/save-states/${encodeURIComponent(fileName)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      signal: abortSignal,
      headers: getAuthHeaders(),
    });
  } catch (error) {
    // Network error - server unreachable
    const message = error instanceof Error ? error.message : 'Network error';
    throw new Error(`Cannot connect to server (${serverUrl}): ${message}`);
  }

  if (response.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  if (response.status === 404) {
    throw new Error(`Save state not found on server: ${fileName}`);
  }

  if (!response.ok) {
    // Try to get more details from the response
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      // Server returned an HTML error page instead of the file
      throw new Error(`Server error (${response.status}): received HTML instead of save state file. Check server logs.`);
    }
    throw new Error(`Failed to download (${response.status}): ${response.statusText}`);
  }

  // Verify we're getting binary data, not HTML
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Server returned HTML instead of save state file. The file may not exist or there may be a server error.');
  }

  const contentLength = parseInt(response.headers.get('Content-Length') || '0', 10);

  if (!response.body) {
    return response.arrayBuffer();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedLength = 0;

  // eslint-disable-next-line no-constant-condition -- standard streaming pattern
  while (true) {
    const { done, value } = await reader.read();

    if (done) break;

    chunks.push(value);
    receivedLength += value.length;

    if (onProgress && contentLength > 0) {
      onProgress(receivedLength, contentLength);
    }
  }

  const result = new Uint8Array(receivedLength);
  let position = 0;
  for (const chunk of chunks) {
    result.set(chunk, position);
    position += chunk.length;
  }

  // Final sanity check - save states should be at least a few KB
  if (result.byteLength < 100) {
    console.warn(`Downloaded save state is suspiciously small: ${result.byteLength} bytes`);
  }

  return result.buffer;
}

/**
 * Upload a save state file to the server
 */
export async function uploadSaveState(
  file: ArrayBuffer,
  metadata: StoredSaveState,
  onProgress?: ProgressCallback
): Promise<{ success: boolean; saveState?: StoredSaveState; error?: string }> {
  try {
    const formData = new FormData();
    formData.append('file', new Blob([file]), metadata.fileName);
    formData.append('metadata', JSON.stringify(metadata));

    const token = getToken();

    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(e.loaded, e.total);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          const data = JSON.parse(xhr.responseText || '{}');
          resolve({ success: true, saveState: data.saveState });
        } else if (xhr.status === 401) {
          resolve({ success: false, error: 'Authentication required' });
        } else {
          const error = JSON.parse(xhr.responseText || '{}');
          resolve({ success: false, error: error.error || `Upload failed: ${xhr.status}` });
        }
      });

      xhr.addEventListener('error', () => {
        resolve({ success: false, error: 'Network error during upload' });
      });

      xhr.open('POST', `${getServerUrl()}/api/save-states`);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);
    });
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Upload failed' };
  }
}

/**
 * Delete a save state from the server
 */
export async function deleteSaveState(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(`${getServerUrl()}/api/save-states/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });

    if (response.status === 401) {
      return { success: false, error: 'Authentication required' };
    }

    if (!response.ok) {
      const data = await response.json();
      return { success: false, error: data.error || 'Failed to delete save state' };
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

// ============ Playlists API ============

/**
 * Get all playlists from server
 */
export async function getPlaylists(): Promise<{ playlists: Playlist[]; count: number }> {
  const response = await fetch(`${getServerUrl()}/api/playlists`, {
    headers: getAuthHeaders(),
  });

  if (response.status === 401) {
    throw new Error('AUTH_REQUIRED');
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch playlists: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Create a new playlist on the server
 */
export async function createPlaylist(
  playlist: Playlist
): Promise<{ success: boolean; playlist?: Playlist; error?: string }> {
  try {
    const response = await fetch(`${getServerUrl()}/api/playlists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(playlist),
    });

    if (response.status === 401) {
      return { success: false, error: 'Authentication required' };
    }

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to create playlist' };
    }

    return { success: true, playlist: data.playlist };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

/**
 * Update an existing playlist
 */
export async function updatePlaylist(
  id: string,
  updates: Partial<Playlist>
): Promise<{ success: boolean; playlist?: Playlist; error?: string }> {
  try {
    const response = await fetch(`${getServerUrl()}/api/playlists/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(updates),
    });

    if (response.status === 401) {
      return { success: false, error: 'Authentication required' };
    }

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to update playlist' };
    }

    return { success: true, playlist: data.playlist };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

/**
 * Delete a playlist from the server
 */
export async function deletePlaylist(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(`${getServerUrl()}/api/playlists/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });

    if (response.status === 401) {
      return { success: false, error: 'Authentication required' };
    }

    if (!response.ok) {
      const data = await response.json();
      return { success: false, error: data.error || 'Failed to delete playlist' };
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

// ============ Memory Profiles API (Conditional Clips) ============

import type {
  GameMemoryProfile,
  MemoryAddress,
  GameEvent,
} from '@/types';

export interface FullMemoryProfile {
  profile: GameMemoryProfile;
  addresses: MemoryAddress[];
  events: GameEvent[];
}

export interface EventsGroupedResponse {
  profileId: string;
  gameName: string;
  events: Record<string, GameEvent[]>;
  totalEvents: number;
}

/**
 * Get all available memory profiles
 * Falls back to IndexedDB if server is unavailable (offline support)
 */
export async function getMemoryProfiles(): Promise<{
  profiles: GameMemoryProfile[];
  error?: string;
  isOffline?: boolean;
}> {
  // Get fresh server URL (in case it was set after module load)
  // Note: serverUrl can be empty string "" for relative URLs in dev mode
  const serverUrl = getServerUrl();

  // Try server first (serverUrl can be "" for relative URLs, so check !== null/undefined)
  if (serverUrl !== null && serverUrl !== undefined) {
    try {
      const response = await fetch(`${serverUrl}/api/memory-profiles`, {
        headers: getAuthHeaders(),
        signal: AbortSignal.timeout(5000), // 5 second timeout
      });

      if (response.ok) {
        const profiles = await response.json();
        return { profiles };
      }
    } catch (error) {
      console.log('Server unavailable, checking local storage for memory profiles');
    }
  }

  // Fallback to IndexedDB
  try {
    const localProfiles = await getLocalMemoryProfiles();
    if (localProfiles.length > 0) {
      return {
        profiles: localProfiles.map(sp => sp.profile),
        isOffline: true,
      };
    }
  } catch (error) {
    console.error('Failed to load local memory profiles:', error);
  }

  return { profiles: [], error: 'No memory profiles available' };
}

/**
 * Get memory profile by ROM hash (for auto-detection)
 * Falls back to IndexedDB if server is unavailable (offline support)
 */
export async function getMemoryProfileByRomHash(
  romHash: string
): Promise<FullMemoryProfile | null> {
  const serverUrl = getServerUrl();

  // Try server first (serverUrl can be "" for relative URLs, so check !== null/undefined)
  if (serverUrl !== null && serverUrl !== undefined) {
    try {
      const response = await fetch(
        `${serverUrl}/api/memory-profiles/by-hash/${encodeURIComponent(romHash)}`,
        {
          headers: getAuthHeaders(),
          signal: AbortSignal.timeout(5000),
        }
      );

      if (response.ok) {
        return await response.json();
      }

      if (response.status === 404) {
        // Server responded - profile doesn't exist
        return null;
      }
    } catch (error) {
      console.log('Server unavailable, checking local storage for profile by hash');
    }
  }

  // Fallback to IndexedDB
  try {
    const localProfile = await getLocalMemoryProfileByRomHash(romHash);
    if (localProfile) {
      return {
        profile: localProfile.profile,
        addresses: localProfile.addresses,
        events: localProfile.events,
      };
    }
  } catch (error) {
    console.error('Failed to load local memory profile by hash:', error);
  }

  return null;
}

/**
 * Get full memory profile by ID
 * Falls back to IndexedDB if server is unavailable (offline support)
 */
export async function getMemoryProfileById(
  profileId: string
): Promise<FullMemoryProfile | null> {
  const serverUrl = getServerUrl();

  // Try server first (serverUrl can be "" for relative URLs, so check !== null/undefined)
  if (serverUrl !== null && serverUrl !== undefined) {
    try {
      const response = await fetch(
        `${serverUrl}/api/memory-profiles/${encodeURIComponent(profileId)}`,
        {
          headers: getAuthHeaders(),
          signal: AbortSignal.timeout(5000),
        }
      );

      if (response.ok) {
        return await response.json();
      }

      if (response.status === 404) {
        // Server responded - profile doesn't exist
        return null;
      }
    } catch (error) {
      console.log('Server unavailable, checking local storage for profile by ID');
    }
  }

  // Fallback to IndexedDB
  try {
    const localProfile = await getLocalMemoryProfile(profileId);
    if (localProfile) {
      return {
        profile: localProfile.profile,
        addresses: localProfile.addresses,
        events: localProfile.events,
      };
    }
  } catch (error) {
    console.error('Failed to load local memory profile by ID:', error);
  }

  return null;
}

/**
 * Get events grouped by category for a profile
 */
export async function getEventsGroupedByCategory(
  profileId: string
): Promise<EventsGroupedResponse | null> {
  const serverUrl = getServerUrl();
  if (serverUrl === null || serverUrl === undefined) {
    return null;
  }

  try {
    const response = await fetch(
      `${serverUrl}/api/memory-profiles/${encodeURIComponent(profileId)}/events`,
      { headers: getAuthHeaders() }
    );

    if (!response.ok) {
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error('Error fetching events:', error);
    return null;
  }
}

// ============ Clip Conditional Settings API ============

export interface ClipConditionsResponse {
  settings: {
    clipId: string;
    profileId: string | null;
    exitLogic: 'AND' | 'OR';
    conditionTimeout: number | null;
    minPlayTime: number;
    onTimeout: 'next' | 'repeat' | 'end';
    debounceMs: number;
    showConditionHint: boolean;
  } | null;
  exitConditions: Array<{
    id: string;
    clipId: string;
    eventId: string | null;
    conditionType: 'win' | 'lose';
    customCondition: object | null;
    sortOrder: number;
  }>;
}

/**
 * Get conditional settings for a clip
 */
export async function getClipConditions(clipId: string): Promise<ClipConditionsResponse | null> {
  const serverUrl = getServerUrl();
  if (serverUrl === null || serverUrl === undefined) {
    return null;
  }

  try {
    const response = await fetch(
      `${serverUrl}/api/clips/${encodeURIComponent(clipId)}/conditions`,
      { headers: getAuthHeaders() }
    );

    if (!response.ok) {
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error('Error fetching clip conditions:', error);
    return null;
  }
}

/**
 * Update conditional settings for a clip
 */
export async function updateClipConditions(
  clipId: string,
  settings: {
    profileId?: string | null;
    exitLogic?: 'AND' | 'OR';
    conditionTimeout?: number | null;
    minPlayTime?: number;
    onTimeout?: 'next' | 'repeat' | 'end';
    debounceMs?: number;
    showConditionHint?: boolean;
  },
  exitConditions: Array<{
    eventId?: string;
    conditionType?: 'win' | 'lose';
    customCondition?: object;
  }>,
  clipData?: {
    title: string;
    gameName: string;
    system: string;
    romFileName: string;
    romHash?: string;
    saveStateFileName: string;
    durationSeconds: number;
    description?: string;
    gameId?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const serverUrl = getServerUrl();
  if (serverUrl === null || serverUrl === undefined) {
    return { success: false, error: 'Server not configured' };
  }

  try {
    const response = await fetch(
      `${serverUrl}/api/clips/${encodeURIComponent(clipId)}/conditions`,
      {
        method: 'PUT',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ settings, exitConditions, clipData }),
      }
    );

    if (!response.ok) {
      const data = await response.json();
      return { success: false, error: data.error || 'Failed to update conditions' };
    }

    return { success: true };
  } catch (error) {
    console.error('Error updating clip conditions:', error);
    return { success: false, error: 'Request failed' };
  }
}

/**
 * Delete conditional settings for a clip
 */
export async function deleteClipConditions(clipId: string): Promise<{ success: boolean; error?: string }> {
  const serverUrl = getServerUrl();
  if (serverUrl === null || serverUrl === undefined) {
    return { success: false, error: 'Server not configured' };
  }

  try {
    const response = await fetch(
      `${serverUrl}/api/clips/${encodeURIComponent(clipId)}/conditions`,
      {
        method: 'DELETE',
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      const data = await response.json();
      return { success: false, error: data.error || 'Failed to delete conditions' };
    }

    return { success: true };
  } catch (error) {
    console.error('Error deleting clip conditions:', error);
    return { success: false, error: 'Request failed' };
  }
}

// ============ Utilities ============

/**
 * Format bytes for display
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}
