/**
 * SaveGameManager - Manages battery/SRAM saves (.sav files)
 *
 * Unlike save states (full emulator snapshots), save games are the actual
 * in-game saves stored in battery-backed RAM or flash memory.
 *
 * Typical save sizes:
 * - NES: 8KB (battery RAM)
 * - SNES: 8-32KB (SRAM)
 * - Genesis: 8-32KB (SRAM)
 * - GBA: 32-128KB (SRAM/EEPROM/Flash)
 * - PS1: 128KB per memory card block
 */

import { storeSaveGame, getSaveGame, deleteSaveGame, listSaveGames, exportSaveGame } from '@/storage/opfs';
import { getSaveGamesByRom, saveSaveGameMetadata, deleteSaveGameMetadata, updateSaveGameMetadata, getAllSaveGames } from '@/storage/db';
import type { StoredSaveGame, StoredRom, System } from '@/types';

export interface SaveGameEvents {
  onSaveGameImported?: (saveGame: StoredSaveGame) => void;
  onSaveGameDeleted?: (id: string) => void;
  onSaveGameExported?: (saveGame: StoredSaveGame) => void;
}

class SaveGameManager {
  private events: SaveGameEvents = {};

  /**
   * Set event handlers
   */
  setEvents(events: SaveGameEvents): void {
    this.events = { ...this.events, ...events };
  }

  /**
   * Import a .sav file for a ROM
   */
  async importSaveGame(
    file: File,
    rom: StoredRom,
    displayName?: string
  ): Promise<StoredSaveGame> {
    const data = await file.arrayBuffer();
    const timestamp = new Date().toISOString();

    // Generate a unique filename
    const saveGameId = `savegame_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const fileName = `${saveGameId}.sav`;

    // Determine slot number (next available)
    const existingSaves = await getSaveGamesByRom(rom.id);
    const slotNumber = existingSaves.length + 1;

    // Store in OPFS
    await storeSaveGame(fileName, data);

    // Create metadata
    const saveGame: StoredSaveGame = {
      id: saveGameId,
      fileName,
      romId: rom.id,
      romFileName: rom.fileName,
      system: rom.system,
      sizeBytes: data.byteLength,
      displayName: displayName || `Save ${slotNumber}`,
      addedAt: timestamp,
      updatedAt: timestamp,
      slotNumber,
    };

    // Store metadata
    await saveSaveGameMetadata(saveGame);

    this.events.onSaveGameImported?.(saveGame);
    return saveGame;
  }

  /**
   * Import a .sav file from raw data (e.g., from EmulatorJS)
   */
  async importSaveGameFromData(
    data: ArrayBuffer,
    rom: StoredRom,
    displayName?: string
  ): Promise<StoredSaveGame> {
    const timestamp = new Date().toISOString();

    // Generate a unique filename
    const saveGameId = `savegame_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const fileName = `${saveGameId}.sav`;

    // Determine slot number (next available)
    const existingSaves = await getSaveGamesByRom(rom.id);
    const slotNumber = existingSaves.length + 1;

    // Store in OPFS
    await storeSaveGame(fileName, data);

    // Create metadata
    const saveGame: StoredSaveGame = {
      id: saveGameId,
      fileName,
      romId: rom.id,
      romFileName: rom.fileName,
      system: rom.system,
      sizeBytes: data.byteLength,
      displayName: displayName || `Save ${slotNumber}`,
      addedAt: timestamp,
      updatedAt: timestamp,
      slotNumber,
    };

    // Store metadata
    await saveSaveGameMetadata(saveGame);

    this.events.onSaveGameImported?.(saveGame);
    return saveGame;
  }

  /**
   * Get save game data as ArrayBuffer
   */
  async getSaveGameData(saveGame: StoredSaveGame): Promise<ArrayBuffer | null> {
    return getSaveGame(saveGame.fileName);
  }

  /**
   * Get save game data as Blob URL (for EmulatorJS)
   */
  async getSaveGameAsUrl(saveGame: StoredSaveGame): Promise<string | null> {
    const data = await getSaveGame(saveGame.fileName);
    if (!data) return null;
    const blob = new Blob([data]);
    return URL.createObjectURL(blob);
  }

  /**
   * Get all save games for a ROM
   */
  async getSaveGamesForRom(romId: string): Promise<StoredSaveGame[]> {
    const saves = await getSaveGamesByRom(romId);
    // Sort by slot number or date
    return saves.sort((a, b) => {
      if (a.slotNumber && b.slotNumber) {
        return a.slotNumber - b.slotNumber;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }

  /**
   * Get all save games
   */
  async getAllSaveGames(): Promise<StoredSaveGame[]> {
    return getAllSaveGames();
  }

  /**
   * Export a save game (triggers browser download)
   */
  async exportSaveGame(saveGame: StoredSaveGame): Promise<boolean> {
    // Use ROM filename for the download name (replace extension with .sav)
    const downloadName = saveGame.romFileName.replace(/\.[^.]+$/, '') +
      (saveGame.slotNumber ? `_slot${saveGame.slotNumber}` : '') + '.sav';

    const success = await exportSaveGame(saveGame.fileName, downloadName);
    if (success) {
      this.events.onSaveGameExported?.(saveGame);
    }
    return success;
  }

  /**
   * Delete a save game
   */
  async deleteSaveGame(saveGame: StoredSaveGame): Promise<void> {
    // Delete from OPFS
    await deleteSaveGame(saveGame.fileName);

    // Delete metadata
    await deleteSaveGameMetadata(saveGame.id);

    this.events.onSaveGameDeleted?.(saveGame.id);
  }

  /**
   * Update save game metadata (e.g., rename)
   */
  async updateSaveGame(
    id: string,
    updates: Partial<Pick<StoredSaveGame, 'displayName'>>
  ): Promise<StoredSaveGame | undefined> {
    return updateSaveGameMetadata(id, {
      ...updates,
      updatedAt: new Date().toISOString(),
    });
  }

  /**
   * Overwrite a save game with new data
   */
  async overwriteSaveGame(
    saveGame: StoredSaveGame,
    data: ArrayBuffer
  ): Promise<StoredSaveGame> {
    // Update the file in OPFS
    await storeSaveGame(saveGame.fileName, data);

    // Update metadata
    const updated = await updateSaveGameMetadata(saveGame.id, {
      sizeBytes: data.byteLength,
      updatedAt: new Date().toISOString(),
    });

    return updated || saveGame;
  }

  /**
   * Get save games count per system
   */
  async getSaveGamesStats(): Promise<Record<System, number>> {
    const allSaves = await getAllSaveGames();
    const stats: Record<string, number> = {};

    for (const save of allSaves) {
      stats[save.system] = (stats[save.system] || 0) + 1;
    }

    return stats as Record<System, number>;
  }

  /**
   * Sync OPFS with metadata (remove orphaned files)
   */
  async syncStorage(): Promise<{ removed: number }> {
    const opfsFiles = await listSaveGames();
    const metadataSaves = await getAllSaveGames();
    const metadataFileNames = new Set(metadataSaves.map(s => s.fileName));

    let removed = 0;

    // Remove OPFS files that don't have metadata
    for (const fileName of opfsFiles) {
      if (!metadataFileNames.has(fileName)) {
        await deleteSaveGame(fileName);
        removed++;
        console.log(`Removed orphaned save game: ${fileName}`);
      }
    }

    return { removed };
  }
}

// Export singleton instance
export const saveGameManager = new SaveGameManager();
export { SaveGameManager };
