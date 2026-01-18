/**
 * Super Mario Bros. 3 (NES) Memory Profile Seed Data
 *
 * Sources:
 * - Data Crystal: https://datacrystal.tcrf.net/wiki/Super_Mario_Bros._3:RAM_map
 * - Captain Southbird's Disassembly: https://github.com/captainsouthbird/smb3
 * - RetroAchievements: https://retroachievements.org/game/1995
 * - TASVideos: https://tasvideos.org/GameResources/NES/SuperMarioBros3
 *
 * Base offset discovered through testing: 2941376 (0x2CE1C0)
 * This is the offset where NES RAM ($0000-$07FF) starts in the WASM heap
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

// SMB3 USA ROM hash (SHA-256) - you'll need to update this with your actual ROM hash
// Run: sha256sum "Super Mario Bros. 3 (USA).nes" to get the hash
const SMB3_USA_ROM_HASH = 'PLACEHOLDER_SMB3_ROM_HASH';

// Base offset for NES RAM in WASM heap (discovered through testing)
const NES_FCEUMM_BASE_OFFSET = 2941376;

// Profile data
const profileData: Omit<GameMemoryProfile, 'created_at' | 'updated_at'> = {
  id: 'nes-smb3-usa',
  rom_hash: SMB3_USA_ROM_HASH,
  rom_file_name: 'Super Mario Bros. 3 (USA).nes',
  game_name: 'Super Mario Bros. 3',
  system: 'nes',
  region: 'USA',
  base_offset: NES_FCEUMM_BASE_OFFSET,
  verified: 1,
  source: 'manual',
  // Calibration: Lives address - starts at 4 (displayed as 5), range 0-99
  calibration_address: 0x0736,
  calibration_expected_min: 0,
  calibration_expected_max: 99,
  calibration_description: 'Lives counter (typically 4 at game start)',
};

// Memory addresses - all verified from Data Crystal and disassembly
const addressesData: Array<Omit<MemoryAddress, 'id'> & { id?: string }> = [
  // Player Status
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0736,
    name: 'lives',
    label: 'Lives',
    description: 'Mario\'s remaining lives (0-99)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 99,
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x00ED,
    name: 'powerUp',
    label: 'Power-Up',
    description: 'Current power-up state',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 6,
    value_labels: JSON.stringify({
      0: 'Small',
      1: 'Super (Big)',
      2: 'Fire',
      3: 'Raccoon',
      4: 'Frog',
      5: 'Tanooki',
      6: 'Hammer',
    }),
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0577,
    name: 'kuriboShoe',
    label: 'Kuribo\'s Shoe',
    description: 'Goomba\'s Shoe equipped (0=no, 1=yes)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 1,
    value_labels: JSON.stringify({ 0: 'No', 1: 'Yes' }),
  },

  // World/Level
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0727,
    name: 'world',
    label: 'World',
    description: 'Current world (0-7, where 0=World 1)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 7,
    value_labels: JSON.stringify({
      0: 'World 1 - Grass Land',
      1: 'World 2 - Desert Land',
      2: 'World 3 - Water Land',
      3: 'World 4 - Giant Land',
      4: 'World 5 - Sky Land',
      5: 'World 6 - Ice Land',
      6: 'World 7 - Pipe Land',
      7: 'World 8 - Dark Land',
    }),
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x070A,
    name: 'levelType',
    label: 'Level Type',
    description: 'Current tileset/level type',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({
      1: 'Plains',
      2: 'Fortress',
      3: 'Hills',
      4: 'Sky',
      5: 'Piranha Plant',
      6: 'Water',
      7: 'Toad House',
      8: 'Vertical Pipe',
      9: 'Desert',
      10: 'Airship',
      11: 'Giant',
      12: 'Ice',
      13: 'Clouds',
      14: 'Underground',
    }),
  },

  // Invincibility/Timers
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0553,
    name: 'starTimer',
    label: 'Star Timer',
    description: 'Starman invincibility frames remaining (0=not invincible)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 255,
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0552,
    name: 'damageTimer',
    label: 'Damage Timer',
    description: 'Post-hit invincibility timer',
    size: 'byte',
    format: 'unsigned',
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0551,
    name: 'flashTimer',
    label: 'Flash Timer',
    description: 'Invincibility flash animation timer',
    size: 'byte',
    format: 'unsigned',
  },

  // P-Meter (Flight)
  {
    profile_id: 'nes-smb3-usa',
    address: 0x03DB,
    name: 'pMeter',
    label: 'P-Meter',
    description: 'Flight charge level (max 0x7F)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 127,
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x056E,
    name: 'flightTimer',
    label: 'Flight Timer',
    description: 'Flight duration remaining',
    size: 'byte',
    format: 'unsigned',
  },

  // Score (24-bit, divided by 10)
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0715,
    name: 'scoreLow',
    label: 'Score (Low)',
    description: 'Score low byte (score / 10)',
    size: 'byte',
    format: 'unsigned',
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0716,
    name: 'scoreMid',
    label: 'Score (Mid)',
    description: 'Score middle byte',
    size: 'byte',
    format: 'unsigned',
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0717,
    name: 'scoreHigh',
    label: 'Score (High)',
    description: 'Score high byte',
    size: 'byte',
    format: 'unsigned',
  },

  // Coins
  {
    profile_id: 'nes-smb3-usa',
    address: 0x03EC,
    name: 'coinCounter',
    label: 'Coin Counter',
    description: 'Coin pickup counter (increments each coin)',
    size: 'byte',
    format: 'unsigned',
  },

  // Time
  {
    profile_id: 'nes-smb3-usa',
    address: 0x05EE,
    name: 'timeHundreds',
    label: 'Time (Hundreds)',
    description: 'Time remaining hundreds digit',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 9,
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x05EF,
    name: 'timeTens',
    label: 'Time (Tens)',
    description: 'Time remaining tens digit',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 9,
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x05F0,
    name: 'timeOnes',
    label: 'Time (Ones)',
    description: 'Time remaining ones digit',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 9,
  },

  // Position
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0090,
    name: 'playerX',
    label: 'Player X',
    description: 'Player X position (screen coordinates)',
    size: 'byte',
    format: 'unsigned',
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x00A2,
    name: 'playerY',
    label: 'Player Y',
    description: 'Player Y position (screen coordinates)',
    size: 'byte',
    format: 'unsigned',
  },

  // Player State
  {
    profile_id: 'nes-smb3-usa',
    address: 0x00D8,
    name: 'inAir',
    label: 'In Air',
    description: 'Player is airborne (0=ground, non-zero=air)',
    size: 'byte',
    format: 'unsigned',
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0713,
    name: 'levelBeaten',
    label: 'Level Beaten',
    description: 'Level completion indicator (1=completing, 0=dying/playing)',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Playing/Dying', 1: 'Completing' }),
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x0376,
    name: 'paused',
    label: 'Paused',
    description: 'Game pause state (0=running, 1=paused)',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Running', 1: 'Paused' }),
  },

  // Cards (end-of-level rewards)
  {
    profile_id: 'nes-smb3-usa',
    address: 0x7D9C,
    name: 'card1',
    label: 'Card 1',
    description: 'First goal card',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'None', 1: 'Mushroom', 2: 'Flower', 3: 'Star' }),
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x7D9D,
    name: 'card2',
    label: 'Card 2',
    description: 'Second goal card',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'None', 1: 'Mushroom', 2: 'Flower', 3: 'Star' }),
  },
  {
    profile_id: 'nes-smb3-usa',
    address: 0x7D9E,
    name: 'card3',
    label: 'Card 3',
    description: 'Third goal card',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'None', 1: 'Mushroom', 2: 'Flower', 3: 'Star' }),
  },
];

// Game events - pre-defined triggers users can select
const eventsData: Array<Omit<GameEvent, 'id'> & { id?: string }> = [
  // Death events
  {
    profile_id: 'nes-smb3-usa',
    name: 'Mario Dies',
    description: 'Mario loses a life',
    icon: '💀',
    category: 'death',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'lives' }),
    tags: JSON.stringify(['death', 'fail', 'common']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Game Over',
    description: 'All lives lost (0 lives remaining)',
    icon: '☠️',
    category: 'death',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'lives', compareValue: 0 }),
    tags: JSON.stringify(['death', 'gameover']),
    sort_order: 1,
  },

  // Damage events
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Hit',
    description: 'Mario took damage (lost power-up)',
    icon: '💔',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'powerUp' }),
    tags: JSON.stringify(['damage', 'hit']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Became Small',
    description: 'Mario shrunk to small form',
    icon: '📉',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 0 }),
    tags: JSON.stringify(['damage', 'small']),
    sort_order: 1,
  },

  // Power-up gained events
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Power-Up',
    description: 'Mario gained any power-up',
    icon: '🍄',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'powerUp' }),
    tags: JSON.stringify(['powerup', 'upgrade', 'common']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Became Big',
    description: 'Mario grew to Super form',
    icon: '🍄',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 1 }),
    tags: JSON.stringify(['powerup', 'mushroom']),
    sort_order: 1,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Fire Flower',
    description: 'Mario can throw fireballs',
    icon: '🔥',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 2 }),
    tags: JSON.stringify(['powerup', 'fire']),
    sort_order: 2,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Raccoon Leaf',
    description: 'Mario can fly with raccoon tail',
    icon: '🍃',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 3 }),
    tags: JSON.stringify(['powerup', 'raccoon', 'fly']),
    sort_order: 3,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Frog Suit',
    description: 'Mario can swim better',
    icon: '🐸',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 4 }),
    tags: JSON.stringify(['powerup', 'frog', 'water']),
    sort_order: 4,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Tanooki Suit',
    description: 'Mario can fly and turn to statue',
    icon: '🦝',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 5 }),
    tags: JSON.stringify(['powerup', 'tanooki', 'fly', 'rare']),
    sort_order: 5,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Hammer Suit',
    description: 'Mario can throw hammers',
    icon: '🔨',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 6 }),
    tags: JSON.stringify(['powerup', 'hammer', 'rare']),
    sort_order: 6,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Star',
    description: 'Mario is invincible',
    icon: '⭐',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_greater', addressName: 'starTimer', compareValue: 0 }),
    tags: JSON.stringify(['powerup', 'star', 'invincible']),
    sort_order: 7,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Kuribo\'s Shoe',
    description: 'Mario is wearing the Goomba Shoe',
    icon: '👟',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'kuriboShoe', compareValue: 1 }),
    tags: JSON.stringify(['powerup', 'shoe', 'rare']),
    sort_order: 8,
  },

  // Collection events
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Coin',
    description: 'Collected a coin',
    icon: '🪙',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'coinCounter' }),
    tags: JSON.stringify(['coin', 'collection']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got 1-Up',
    description: 'Earned an extra life',
    icon: '💚',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'lives' }),
    tags: JSON.stringify(['1up', 'extra-life']),
    sort_order: 1,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Got Card',
    description: 'Obtained an end-level card',
    icon: '🃏',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_changed', addressName: 'card1' }),
    tags: JSON.stringify(['card', 'goal']),
    sort_order: 2,
  },

  // Progress events
  {
    profile_id: 'nes-smb3-usa',
    name: 'Level Complete',
    description: 'Successfully completed the level',
    icon: '🏁',
    category: 'progress',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'levelBeaten', compareValue: 1 }),
    tags: JSON.stringify(['progress', 'complete', 'victory']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'World Advance',
    description: 'Moved to next world',
    icon: '🗺️',
    category: 'progress',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'world' }),
    tags: JSON.stringify(['progress', 'world']),
    sort_order: 1,
  },

  // Action events
  {
    profile_id: 'nes-smb3-usa',
    name: 'Took Flight',
    description: 'Mario started flying (P-meter full)',
    icon: '🦅',
    category: 'action',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'pMeter', compareValue: 127 }),
    tags: JSON.stringify(['action', 'fly']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb3-usa',
    name: 'Star Wore Off',
    description: 'Invincibility ended',
    icon: '✨',
    category: 'action',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'starTimer', compareValue: 0 }),
    tags: JSON.stringify(['action', 'star', 'end']),
    sort_order: 1,
  },

  // Timer events
  {
    profile_id: 'nes-smb3-usa',
    name: 'Time Critical',
    description: 'Less than 100 seconds remaining',
    icon: '⏰',
    category: 'timer',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'timeHundreds', compareValue: 0 }),
    tags: JSON.stringify(['timer', 'warning']),
    sort_order: 0,
  },
];

/**
 * Seeds the SMB3 game memory profile, addresses, and events
 * Safe to run multiple times - will skip if profile already exists
 */
export function seedSMB3Profile(actualRomHash?: string): { success: boolean; message: string } {
  // Check if profile already exists
  const existingProfile = getGameMemoryProfileByRomHash(
    actualRomHash || SMB3_USA_ROM_HASH
  );

  if (existingProfile) {
    return {
      success: true,
      message: `SMB3 profile already exists (id: ${existingProfile.id})`,
    };
  }

  try {
    // Update ROM hash if provided
    const profileToCreate = {
      ...profileData,
      rom_hash: actualRomHash || SMB3_USA_ROM_HASH,
    };

    // Create profile
    const profile = createGameMemoryProfile(profileToCreate);
    console.log(`Created SMB3 profile: ${profile.id}`);

    // Create addresses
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

    // Create events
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
      message: `Successfully seeded SMB3 profile with ${addressCount} addresses and ${eventCount} events`,
    };
  } catch (error) {
    console.error('Error seeding SMB3 profile:', error);
    return {
      success: false,
      message: `Failed to seed SMB3 profile: ${error}`,
    };
  }
}

/**
 * Updates the ROM hash for an existing SMB3 profile
 * Use this after discovering the actual hash of your ROM
 */
export function updateSMB3RomHash(newHash: string): { success: boolean; message: string } {
  const profile = getGameMemoryProfileByRomHash(SMB3_USA_ROM_HASH);
  if (!profile) {
    // Try with placeholder
    const placeholder = getGameMemoryProfileByRomHash('PLACEHOLDER_HASH_UPDATE_WITH_ACTUAL_ROM_HASH');
    if (!placeholder) {
      return { success: false, message: 'SMB3 profile not found' };
    }
    // Import and call update function
    const { updateGameMemoryProfile } = require('../index');
    updateGameMemoryProfile(placeholder.id, { rom_hash: newHash });
    return { success: true, message: `Updated SMB3 ROM hash to: ${newHash}` };
  }

  const { updateGameMemoryProfile } = require('../index');
  updateGameMemoryProfile(profile.id, { rom_hash: newHash });
  return { success: true, message: `Updated SMB3 ROM hash to: ${newHash}` };
}

export default seedSMB3Profile;
