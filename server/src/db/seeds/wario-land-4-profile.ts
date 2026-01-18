/**
 * Wario Land 4 (GBA) Memory Profile Seed Data
 *
 * Sources:
 * - CodeBreaker/GameShark codes from various cheat databases
 * - RetroAchievements: https://retroachievements.org/game/800
 *
 * GBA has IWRAM (0x03000000, 32KB) and WRAM (0x02000000, 256KB)
 * Addresses here are IWRAM offsets (0x0000-0x7FFF range)
 * Base offset needs to be discovered through testing for mgba/vba-m core
 */

import {
  createGameMemoryProfile,
  createMemoryAddress,
  createGameEvent,
  getGameMemoryProfileByRomHash,
  generateId,
  type GameMemoryProfile,
  type MemoryAddress,
  type GameEvent,
} from '../index';

const WARIO_LAND_4_ROM_HASH = 'PLACEHOLDER_WARIO_LAND_4_ROM_HASH';

// GBA IWRAM base offset - needs to be discovered through testing
const GBA_IWRAM_BASE_OFFSET = 0;

const profileData: Omit<GameMemoryProfile, 'created_at' | 'updated_at'> = {
  id: 'gba-wario-land-4-usa',
  rom_hash: WARIO_LAND_4_ROM_HASH,
  rom_file_name: 'Wario Land 4 (USA, Europe).gba',
  game_name: 'Wario Land 4',
  system: 'gba',
  region: 'USA',
  base_offset: GBA_IWRAM_BASE_OFFSET,
  verified: 0,
  source: 'cheatcodes',
  // Calibration: Hearts - starts at 8 (full health), range 0-8
  calibration_address: 0x1910,
  calibration_expected_min: 0,
  calibration_expected_max: 8,
  calibration_description: 'Hearts (8 = full health)',
};

const addressesData: Array<Omit<MemoryAddress, 'id'> & { id?: string }> = [
  // Health
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x1910,
    name: 'hearts',
    label: 'Hearts',
    description: 'Wario current hearts (max 8)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 8,
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x1914,
    name: 'heartsMax',
    label: 'Max Hearts',
    description: 'Maximum heart gauge capacity',
    size: 'byte',
    format: 'unsigned',
    max_value: 8,
  },

  // Boss
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0A41,
    name: 'bossHP',
    label: 'Boss HP',
    description: 'Current boss health points',
    size: 'byte',
    format: 'unsigned',
  },

  // Gems (4 pieces per level)
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0C07,
    name: 'gemUpperRight',
    label: 'Gem (Upper Right)',
    description: 'Upper-right gem piece collected',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Not Collected', 1: 'Collected' }),
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0C08,
    name: 'gemLowerRight',
    label: 'Gem (Lower Right)',
    description: 'Lower-right gem piece collected',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Not Collected', 1: 'Collected' }),
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0C09,
    name: 'gemUpperLeft',
    label: 'Gem (Upper Left)',
    description: 'Upper-left gem piece collected',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Not Collected', 1: 'Collected' }),
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0C0A,
    name: 'gemLowerLeft',
    label: 'Gem (Lower Left)',
    description: 'Lower-left gem piece collected',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Not Collected', 1: 'Collected' }),
  },

  // CD
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0C0B,
    name: 'cdCollected',
    label: 'CD',
    description: 'Level CD collected',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Not Collected', 1: 'Collected' }),
  },

  // Timer
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0BF0,
    name: 'timer',
    label: 'Timer',
    description: 'Level escape timer',
    size: 'word',
    format: 'unsigned',
  },

  // Coins
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0BF8,
    name: 'coins',
    label: 'Coins',
    description: 'Coins collected in level',
    size: 'word',
    format: 'unsigned',
  },

  // Medals (shop currency)
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0008,
    name: 'medals',
    label: 'Medals',
    description: 'Frog medals for item shop',
    size: 'word',
    format: 'unsigned',
  },

  // Debug mode address (useful for detection)
  {
    profile_id: 'gba-wario-land-4-usa',
    address: 0x0C3C,
    name: 'debugMode',
    label: 'Debug Mode',
    description: 'Debug mode flag (08 = enabled)',
    size: 'byte',
    format: 'unsigned',
  },
];

const eventsData: Array<Omit<GameEvent, 'id'> & { id?: string }> = [
  // Death/Damage events
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Wario Hurt',
    description: 'Wario lost a heart',
    icon: '💔',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'hearts' }),
    tags: JSON.stringify(['damage', 'hit', 'common']),
    sort_order: 0,
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Wario Dies',
    description: 'Wario lost all hearts',
    icon: '💀',
    category: 'death',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'hearts', compareValue: 0 }),
    tags: JSON.stringify(['death', 'fail']),
    sort_order: 0,
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Critical Health',
    description: 'Only 1 heart remaining',
    icon: '⚠️',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'hearts', compareValue: 1 }),
    tags: JSON.stringify(['damage', 'warning']),
    sort_order: 1,
  },

  // Collection events
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Got Gem Piece',
    description: 'Collected a gem piece',
    icon: '💎',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'gemUpperRight', compareValue: 1 }),
    tags: JSON.stringify(['collection', 'gem']),
    sort_order: 0,
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Got CD',
    description: 'Collected the level CD',
    icon: '💿',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'cdCollected', compareValue: 1 }),
    tags: JSON.stringify(['collection', 'cd', 'music']),
    sort_order: 1,
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Got Coins',
    description: 'Collected coins',
    icon: '🪙',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'coins' }),
    tags: JSON.stringify(['collection', 'coins']),
    sort_order: 2,
  },

  // Healing
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Healed',
    description: 'Wario recovered a heart',
    icon: '💚',
    category: 'healing',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'hearts' }),
    tags: JSON.stringify(['healing', 'recovery']),
    sort_order: 0,
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Full Health',
    description: 'All 8 hearts restored',
    icon: '💖',
    category: 'healing',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'hearts', compareValue: 8 }),
    tags: JSON.stringify(['healing', 'full']),
    sort_order: 1,
  },

  // Boss events
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Boss Damaged',
    description: 'Dealt damage to boss',
    icon: '👊',
    category: 'action',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'bossHP' }),
    tags: JSON.stringify(['boss', 'damage', 'action']),
    sort_order: 0,
  },
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Boss Defeated',
    description: 'Boss HP reached zero',
    icon: '🏆',
    category: 'progress',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'bossHP', compareValue: 0 }),
    tags: JSON.stringify(['boss', 'victory', 'progress']),
    sort_order: 0,
  },

  // Timer events
  {
    profile_id: 'gba-wario-land-4-usa',
    name: 'Time Running Out',
    description: 'Escape timer is low',
    icon: '⏰',
    category: 'timer',
    condition: JSON.stringify({ type: 'value_less', addressName: 'timer', compareValue: 30 }),
    tags: JSON.stringify(['timer', 'warning', 'escape']),
    sort_order: 0,
  },
];

export function seedWarioLand4Profile(actualRomHash?: string): { success: boolean; message: string } {
  const existingProfile = getGameMemoryProfileByRomHash(actualRomHash || WARIO_LAND_4_ROM_HASH);

  if (existingProfile) {
    return {
      success: true,
      message: `Wario Land 4 profile already exists (id: ${existingProfile.id})`,
    };
  }

  try {
    const profileToCreate = {
      ...profileData,
      rom_hash: actualRomHash || WARIO_LAND_4_ROM_HASH,
    };

    const profile = createGameMemoryProfile(profileToCreate);
    console.log(`Created Wario Land 4 profile: ${profile.id}`);

    let addressCount = 0;
    for (const addr of addressesData) {
      const addressToCreate = {
        ...addr,
        id: generateId('addr'),
      };
      createMemoryAddress(addressToCreate as MemoryAddress);
      addressCount++;
    }
    console.log(`Created ${addressCount} memory addresses`);

    let eventCount = 0;
    for (const event of eventsData) {
      const eventToCreate = {
        ...event,
        id: generateId('evt'),
      };
      createGameEvent(eventToCreate as GameEvent);
      eventCount++;
    }
    console.log(`Created ${eventCount} game events`);

    return {
      success: true,
      message: `Successfully seeded Wario Land 4 profile with ${addressCount} addresses and ${eventCount} events`,
    };
  } catch (error) {
    console.error('Error seeding Wario Land 4 profile:', error);
    return {
      success: false,
      message: `Failed to seed Wario Land 4 profile: ${error}`,
    };
  }
}

export default seedWarioLand4Profile;
