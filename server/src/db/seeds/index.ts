/**
 * Database Seeds Index
 *
 * This file runs all seed functions to populate the database with initial data.
 * Seeds are idempotent - safe to run multiple times.
 */

import { seedSMB3Profile } from './smb3-profile';
import { seedSMB1Profile } from './smb1-profile';
import { seedSuperMetroidProfile } from './super-metroid-profile';
import { seedWarioLand4Profile } from './wario-land-4-profile';

export interface SeedResult {
  name: string;
  success: boolean;
  message: string;
}

/**
 * Run all database seeds
 */
export function runAllSeeds(): SeedResult[] {
  const results: SeedResult[] = [];

  console.log('Running database seeds...');

  // NES Profiles
  const smb3Result = seedSMB3Profile();
  results.push({
    name: 'SMB3 Profile',
    ...smb3Result,
  });

  const smb1Result = seedSMB1Profile();
  results.push({
    name: 'SMB1 Profile',
    ...smb1Result,
  });

  // SNES Profiles
  const superMetroidResult = seedSuperMetroidProfile();
  results.push({
    name: 'Super Metroid Profile',
    ...superMetroidResult,
  });

  // GBA Profiles
  const warioLand4Result = seedWarioLand4Profile();
  results.push({
    name: 'Wario Land 4 Profile',
    ...warioLand4Result,
  });

  console.log('Seeds complete:', results);
  return results;
}

/**
 * Seed a specific game profile by name
 */
export function runSeed(seedName: string, options?: { romHash?: string }): SeedResult {
  switch (seedName.toLowerCase()) {
    // NES
    case 'smb3':
    case 'super mario bros 3':
    case 'super mario bros. 3':
      return {
        name: 'SMB3 Profile',
        ...seedSMB3Profile(options?.romHash),
      };
    case 'smb1':
    case 'smb':
    case 'super mario bros':
    case 'super mario bros.':
      return {
        name: 'SMB1 Profile',
        ...seedSMB1Profile(options?.romHash),
      };

    // SNES
    case 'super metroid':
    case 'supermetroid':
      return {
        name: 'Super Metroid Profile',
        ...seedSuperMetroidProfile(options?.romHash),
      };

    // GBA
    case 'wario land 4':
    case 'warioland4':
    case 'wl4':
      return {
        name: 'Wario Land 4 Profile',
        ...seedWarioLand4Profile(options?.romHash),
      };

    default:
      return {
        name: seedName,
        success: false,
        message: `Unknown seed: ${seedName}`,
      };
  }
}

export { seedSMB3Profile, updateSMB3RomHash } from './smb3-profile';
export { seedSMB1Profile } from './smb1-profile';
export { seedSuperMetroidProfile } from './super-metroid-profile';
export { seedWarioLand4Profile } from './wario-land-4-profile';
