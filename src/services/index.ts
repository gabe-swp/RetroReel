// Auth Service (JWT-based)
export {
  getAuthState,
  getCurrentUser,
  getToken,
  isAuthenticated,
  isAuthLoading,
  register,
  login,
  logout,
  verifyToken,
  initializeAuth,
  updateUser,
  authState,
  type User,
  type AuthState,
  type LoginCredentials,
  type RegisterCredentials,
  type AuthResponse,
} from './authService';

// API Client
export {
  // Server
  isServerAvailable,
  getServerHealth,
  setServerUrl,
  getConfiguredServerUrl,
  SERVER_API_URL,
  // Read
  getManifest,
  getClips,
  getSaveStates,
  getPlaylists,
  downloadSaveState,
  // Write
  createClip,
  updateClip,
  deleteClip,
  uploadSaveState,
  deleteSaveState,
  createPlaylist,
  updatePlaylist,
  deletePlaylist,
  // Utils
  formatBytes,
  type SyncManifest,
  type HealthResponse,
  type ProgressCallback as ApiProgressCallback,
} from './apiClient';

// Sync Service
export {
  checkSyncStatus,
  syncFromServer,
  resetAndSync,
  cancelSync,
  getSyncStatusMessage,
  getUploadableClips,
  uploadLocalClips,
  getUploadablePlaylists,
  uploadLocalPlaylists,
  type SyncPhase,
  type SyncProgress,
  type SyncStatus,
  type SyncResult,
  type UploadResult,
  type ProgressCallback as SyncProgressCallback,
} from './syncService';

// Condition Evaluator (Conditional Clips)
export {
  conditionEvaluator,
  ConditionEvaluator,
  type ConditionEvaluatorConfig,
  type WatchedCondition,
} from './conditionEvaluator';

// Memory Profile API
export {
  getMemoryProfiles,
  getMemoryProfileByRomHash,
  getMemoryProfileById,
  getEventsGroupedByCategory,
  type FullMemoryProfile,
  type EventsGroupedResponse,
} from './apiClient';

// Clip Conditional Settings API
export {
  getClipConditions,
  updateClipConditions,
  deleteClipConditions,
  type ClipConditionsResponse,
} from './apiClient';
