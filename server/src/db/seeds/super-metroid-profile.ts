/**
 * Super Metroid (SNES) Memory Profile Seed Data
 *
 * Sources:
 * - Data Crystal: https://datacrystal.tcrf.net/wiki/Super_Metroid/RAM_map
 * - Kejardon's RAM Map: https://jathys.zophar.net/supermetroid/kejardon/RAMMap.txt
 * - RetroAchievements: https://retroachievements.org/game/236
 *
 * SNES WRAM is at bank 7E, addresses like 7E:09C2 become 0x09C2 relative to WRAM start
 * Base offset needs to be discovered through testing for the snes9x/bsnes core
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

const SUPER_METROID_ROM_HASH = 'PLACEHOLDER_SUPER_METROID_ROM_HASH';

// SNES WRAM base offset - needs to be discovered through testing
// This is a placeholder value
const SNES_WRAM_BASE_OFFSET = 0;

const profileData: Omit<GameMemoryProfile, 'created_at' | 'updated_at'> = {
  id: 'snes-super-metroid-usa',
  rom_hash: SUPER_METROID_ROM_HASH,
  rom_file_name: 'Super Metroid (JU) [!].smc',
  game_name: 'Super Metroid',
  system: 'snes',
  region: 'USA',
  base_offset: SNES_WRAM_BASE_OFFSET,
  verified: 0, // Not yet tested
  source: 'datacrystal',
  // Calibration: Energy - starts at 99, range 0-1499
  calibration_address: 0x09C2,
  calibration_expected_min: 0,
  calibration_expected_max: 1499,
  calibration_description: 'Energy/health (typically 99 at game start)',
};

const addressesData: Array<Omit<MemoryAddress, 'id'> & { id?: string }> = [
  // Health & Resources
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09C2,
    name: 'health',
    label: 'Energy',
    description: 'Samus current energy/health',
    size: 'word',
    format: 'unsigned',
    min_value: 0,
    max_value: 1499,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09C4,
    name: 'healthMax',
    label: 'Max Energy',
    description: 'Samus maximum energy capacity',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09C6,
    name: 'missiles',
    label: 'Missiles',
    description: 'Current missile count',
    size: 'word',
    format: 'unsigned',
    min_value: 0,
    max_value: 230,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09C8,
    name: 'missilesMax',
    label: 'Max Missiles',
    description: 'Maximum missile capacity',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09CA,
    name: 'superMissiles',
    label: 'Super Missiles',
    description: 'Current super missile count',
    size: 'word',
    format: 'unsigned',
    min_value: 0,
    max_value: 50,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09CC,
    name: 'superMissilesMax',
    label: 'Max Super Missiles',
    description: 'Maximum super missile capacity',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09CE,
    name: 'powerBombs',
    label: 'Power Bombs',
    description: 'Current power bomb count',
    size: 'word',
    format: 'unsigned',
    min_value: 0,
    max_value: 50,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09D0,
    name: 'powerBombsMax',
    label: 'Max Power Bombs',
    description: 'Maximum power bomb capacity',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09D6,
    name: 'reserveTanks',
    label: 'Reserve Energy',
    description: 'Current reserve tank energy',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09D4,
    name: 'reserveTanksMax',
    label: 'Max Reserve Energy',
    description: 'Maximum reserve tank capacity',
    size: 'word',
    format: 'unsigned',
  },

  // Equipment
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09A2,
    name: 'equippedItems',
    label: 'Equipped Items',
    description: 'Currently equipped suit items (bitfield)',
    size: 'word',
    format: 'bitfield',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09A4,
    name: 'collectedItems',
    label: 'Collected Items',
    description: 'All collected suit items (bitfield)',
    size: 'word',
    format: 'bitfield',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09A6,
    name: 'equippedBeams',
    label: 'Equipped Beams',
    description: 'Currently equipped beam weapons',
    size: 'byte',
    format: 'bitfield',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09A8,
    name: 'collectedBeams',
    label: 'Collected Beams',
    description: 'All collected beam weapons',
    size: 'byte',
    format: 'bitfield',
  },

  // Location
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x079B,
    name: 'roomId',
    label: 'Room ID',
    description: 'Current room database entry',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x079F,
    name: 'area',
    label: 'Area',
    description: 'Current area/region index',
    size: 'word',
    format: 'unsigned',
    value_labels: JSON.stringify({
      0: 'Crateria',
      1: 'Brinstar',
      2: 'Norfair',
      3: 'Wrecked Ship',
      4: 'Maridia',
      5: 'Tourian',
      6: 'Ceres Station',
    }),
  },

  // Game State
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x0998,
    name: 'gameState',
    label: 'Game State',
    description: 'Current game state',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({
      0x01: 'Title Screen',
      0x04: 'Menus',
      0x05: 'Loading Area',
      0x06: 'Loading',
      0x08: 'Gameplay',
      0x0C: 'Pausing',
      0x0F: 'Paused',
    }),
  },

  // Position
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x0AF6,
    name: 'playerX',
    label: 'Player X',
    description: 'Samus X position (pixels)',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x0AFA,
    name: 'playerY',
    label: 'Player Y',
    description: 'Samus Y position (pixels)',
    size: 'word',
    format: 'unsigned',
  },

  // Timer
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09DC,
    name: 'gameTimeSeconds',
    label: 'Game Time (Seconds)',
    description: 'In-game timer seconds component',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09DE,
    name: 'gameTimeMinutes',
    label: 'Game Time (Minutes)',
    description: 'In-game timer minutes component',
    size: 'word',
    format: 'unsigned',
  },
  {
    profile_id: 'snes-super-metroid-usa',
    address: 0x09E0,
    name: 'gameTimeHours',
    label: 'Game Time (Hours)',
    description: 'In-game timer hours component',
    size: 'word',
    format: 'unsigned',
  },
];

const eventsData: Array<Omit<GameEvent, 'id'> & { id?: string }> = [
  // Death events
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Samus Dies',
    description: 'Samus loses all health',
    icon: '💀',
    category: 'death',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'health', compareValue: 0 }),
    tags: JSON.stringify(['death', 'fail']),
    sort_order: 0,
  },

  // Damage events
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Took Damage',
    description: 'Samus took damage',
    icon: '💔',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'health' }),
    tags: JSON.stringify(['damage', 'hit']),
    sort_order: 0,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Critical Health',
    description: 'Health below 30',
    icon: '⚠️',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_less', addressName: 'health', compareValue: 30 }),
    tags: JSON.stringify(['damage', 'warning']),
    sort_order: 1,
  },

  // Resource events
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Fired Missile',
    description: 'Used a missile',
    icon: '🚀',
    category: 'action',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'missiles' }),
    tags: JSON.stringify(['action', 'weapon']),
    sort_order: 0,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Fired Super Missile',
    description: 'Used a super missile',
    icon: '💥',
    category: 'action',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'superMissiles' }),
    tags: JSON.stringify(['action', 'weapon']),
    sort_order: 1,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Used Power Bomb',
    description: 'Deployed a power bomb',
    icon: '💣',
    category: 'action',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'powerBombs' }),
    tags: JSON.stringify(['action', 'weapon']),
    sort_order: 2,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Out of Missiles',
    description: 'No missiles remaining',
    icon: '❌',
    category: 'resource',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'missiles', compareValue: 0 }),
    tags: JSON.stringify(['resource', 'empty']),
    sort_order: 0,
  },

  // Collection events
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Got Missile Pack',
    description: 'Collected missiles',
    icon: '🚀',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'missilesMax' }),
    tags: JSON.stringify(['collection', 'upgrade']),
    sort_order: 0,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Got Energy Tank',
    description: 'Collected an energy tank',
    icon: '💗',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'healthMax' }),
    tags: JSON.stringify(['collection', 'upgrade']),
    sort_order: 1,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Got Reserve Tank',
    description: 'Collected a reserve tank',
    icon: '🔋',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'reserveTanksMax' }),
    tags: JSON.stringify(['collection', 'upgrade']),
    sort_order: 2,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Got Super Missiles',
    description: 'Collected super missiles',
    icon: '💥',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'superMissilesMax' }),
    tags: JSON.stringify(['collection', 'upgrade']),
    sort_order: 3,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Got Power Bombs',
    description: 'Collected power bombs',
    icon: '💣',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'powerBombsMax' }),
    tags: JSON.stringify(['collection', 'upgrade']),
    sort_order: 4,
  },

  // Progress events
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Area Changed',
    description: 'Entered a new area',
    icon: '🗺️',
    category: 'progress',
    condition: JSON.stringify({ type: 'value_changed', addressName: 'area' }),
    tags: JSON.stringify(['progress', 'area']),
    sort_order: 0,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Room Changed',
    description: 'Entered a new room',
    icon: '🚪',
    category: 'progress',
    condition: JSON.stringify({ type: 'value_changed', addressName: 'roomId' }),
    tags: JSON.stringify(['progress', 'room']),
    sort_order: 1,
  },

  // Heal events
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Healed',
    description: 'Recovered health',
    icon: '💚',
    category: 'healing',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'health' }),
    tags: JSON.stringify(['healing', 'recovery']),
    sort_order: 0,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Full Health',
    description: 'Health fully restored',
    icon: '💖',
    category: 'healing',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'health', compareValue: 0 }), // Will need dynamic check
    tags: JSON.stringify(['healing', 'full']),
    sort_order: 1,
  },

  // Equipment events
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Got New Item',
    description: 'Acquired a new suit item or ability',
    icon: '🎁',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_changed', addressName: 'collectedItems' }),
    tags: JSON.stringify(['collection', 'item', 'ability']),
    sort_order: 5,
  },
  {
    profile_id: 'snes-super-metroid-usa',
    name: 'Got New Beam',
    description: 'Acquired a new beam weapon',
    icon: '⚡',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_changed', addressName: 'collectedBeams' }),
    tags: JSON.stringify(['collection', 'beam', 'weapon']),
    sort_order: 6,
  },
];

export function seedSuperMetroidProfile(actualRomHash?: string): { success: boolean; message: string } {
  const existingProfile = getGameMemoryProfileByRomHash(actualRomHash || SUPER_METROID_ROM_HASH);

  if (existingProfile) {
    return {
      success: true,
      message: `Super Metroid profile already exists (id: ${existingProfile.id})`,
    };
  }

  try {
    const profileToCreate = {
      ...profileData,
      rom_hash: actualRomHash || SUPER_METROID_ROM_HASH,
    };

    const profile = createGameMemoryProfile(profileToCreate);
    console.log(`Created Super Metroid profile: ${profile.id}`);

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
      message: `Successfully seeded Super Metroid profile with ${addressCount} addresses and ${eventCount} events`,
    };
  } catch (error) {
    console.error('Error seeding Super Metroid profile:', error);
    return {
      success: false,
      message: `Failed to seed Super Metroid profile: ${error}`,
    };
  }
}

export default seedSuperMetroidProfile;
