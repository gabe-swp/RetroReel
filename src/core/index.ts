// Re-export core managers
export { emulatorManager, EmulatorManager } from './EmulatorManager';
export { clipManager, ClipManager } from './ClipManager';
export { playlistEngine, PlaylistEngine } from './PlaylistEngine';
export { inputHandler, InputHandler } from './InputHandler';
export { clipCreator, ClipCreator } from './ClipCreator';
export { autoSaveManager, AutoSaveManager } from './AutoSaveManager';
export { saveGameManager, SaveGameManager } from './SaveGameManager';
export {
  importRom,
  importRoms,
  importMultiFileGame,
  getImportedRoms,
  getRomsBySystem,
  removeRom,
  detectSystem,
  detectSystemFromExtension,
  detectDiscSystemFromCue,
  isDiscFile,
  isLikelyCompanionFile,
  updateRomDisplayName,
  updateRomSystem,
  getRomById,
  downloadRom,
  renameRom,
  formatFileSize,
  syncRomsFromOPFS,
  SUPPORTED_EXTENSIONS,
  ACCEPTED_ROM_TYPES,
} from './RomManager';

export type { EmulatorEvents } from './EmulatorManager';
export type { ClipManagerEvents } from './ClipManager';
export type { PlaylistEngineEvents } from './PlaylistEngine';
export type { InputEvents } from './InputHandler';
export type { ClipCreatorEvents, AutoSaveState as ClipCreatorAutoSaveState } from './ClipCreator';
export type { RomImportResult } from './RomManager';
export type { AutoSaveState, AutoSaveEvents } from './AutoSaveManager';
export type { SaveGameEvents } from './SaveGameManager';
