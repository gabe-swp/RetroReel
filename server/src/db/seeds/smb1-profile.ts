/**
 * Super Mario Bros. (NES) Memory Profile Seed Data
 *
 * Sources:
 * - Data Crystal: https://datacrystal.tcrf.net/wiki/Super_Mario_Bros./RAM_map
 * - Comprehensive Disassembly: https://gist.github.com/1wErt3r/4048722
 * - ROM Detectives: http://www.romdetectives.com/Wiki/index.php?title=Super_Mario_Bros._(NES)_-_RAM
 *
 * Base offset needs to be discovered through testing (same as SMB3: 2941376 for fceumm)
 * This is for the (JU) (PRG0) version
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

const SMB1_ROM_HASH = 'PLACEHOLDER_SMB1_ROM_HASH';
const NES_FCEUMM_BASE_OFFSET = 2941376; // Same as SMB3, needs verification

const profileData: Omit<GameMemoryProfile, 'created_at' | 'updated_at'> = {
  id: 'nes-smb1-usa',
  rom_hash: SMB1_ROM_HASH,
  rom_file_name: 'Super Mario Bros. (World).nes',
  game_name: 'Super Mario Bros.',
  system: 'nes',
  region: 'USA',
  base_offset: NES_FCEUMM_BASE_OFFSET,
  verified: 0, // Not yet tested
  source: 'datacrystal',
  // Calibration: Lives address - starts at 2 (displayed as 3 lives), range 0-99
  calibration_address: 0x075A,
  calibration_expected_min: 0,
  calibration_expected_max: 99,
  calibration_description: 'Lives counter (typically 2 at game start = 3 lives)',
};

const addressesData: Array<Omit<MemoryAddress, 'id'> & { id?: string }> = [
  // Player Status
  {
    profile_id: 'nes-smb1-usa',
    address: 0x075A,
    name: 'lives',
    label: 'Lives',
    description: 'Mario\'s remaining lives (starts at 2)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 99,
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x0756,
    name: 'powerUp',
    label: 'Power-Up',
    description: 'Current power-up state',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 2,
    value_labels: JSON.stringify({
      0: 'Small Mario',
      1: 'Super Mario',
      2: 'Fire Mario',
    }),
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x0754,
    name: 'tallFlag',
    label: 'Tall Flag',
    description: 'Whether Mario is tall (0=Tall, 1=Short)',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({ 0: 'Tall', 1: 'Short' }),
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x000E,
    name: 'playerState',
    label: 'Player State',
    description: 'Current player state (normal, dying, transforming, etc.)',
    size: 'byte',
    format: 'unsigned',
  },

  // World/Level
  {
    profile_id: 'nes-smb1-usa',
    address: 0x075F,
    name: 'world',
    label: 'World',
    description: 'Current world number (0-7)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 7,
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x0760,
    name: 'level',
    label: 'Level',
    description: 'Current level number (0-3)',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 3,
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x072C,
    name: 'levelLayout',
    label: 'Level Layout',
    description: 'Current level layout index',
    size: 'byte',
    format: 'unsigned',
  },

  // Coins & Score
  {
    profile_id: 'nes-smb1-usa',
    address: 0x075E,
    name: 'coins',
    label: 'Coins',
    description: 'On-screen coin count',
    size: 'byte',
    format: 'unsigned',
    min_value: 0,
    max_value: 99,
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x07DD,
    name: 'scoreLow',
    label: 'Score (Low)',
    description: 'Score ones digit (BCD)',
    size: 'byte',
    format: 'bcd',
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x07DE,
    name: 'scoreMid1',
    label: 'Score (Mid1)',
    description: 'Score tens digit (BCD)',
    size: 'byte',
    format: 'bcd',
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x07DF,
    name: 'scoreMid2',
    label: 'Score (Mid2)',
    description: 'Score hundreds digit (BCD)',
    size: 'byte',
    format: 'bcd',
  },

  // Invincibility
  {
    profile_id: 'nes-smb1-usa',
    address: 0x079F,
    name: 'starTimer',
    label: 'Star Timer',
    description: 'Starman invincibility timer (0=not invincible)',
    size: 'byte',
    format: 'unsigned',
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x079E,
    name: 'damageTimer',
    label: 'Damage Timer',
    description: 'Post-hit invincibility timer',
    size: 'byte',
    format: 'unsigned',
  },

  // Timer
  {
    profile_id: 'nes-smb1-usa',
    address: 0x07F8,
    name: 'timeHundreds',
    label: 'Time (Hundreds)',
    description: 'Timer hundreds digit (BCD)',
    size: 'byte',
    format: 'bcd',
    min_value: 0,
    max_value: 9,
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x07F9,
    name: 'timeTens',
    label: 'Time (Tens)',
    description: 'Timer tens digit (BCD)',
    size: 'byte',
    format: 'bcd',
    min_value: 0,
    max_value: 9,
  },
  {
    profile_id: 'nes-smb1-usa',
    address: 0x07FA,
    name: 'timeOnes',
    label: 'Time (Ones)',
    description: 'Timer ones digit (BCD)',
    size: 'byte',
    format: 'bcd',
    min_value: 0,
    max_value: 9,
  },

  // Game State
  {
    profile_id: 'nes-smb1-usa',
    address: 0x0770,
    name: 'gameMode',
    label: 'Game Mode',
    description: 'Current game mode (03=End game/death)',
    size: 'byte',
    format: 'unsigned',
  },

  // Powerup on screen
  {
    profile_id: 'nes-smb1-usa',
    address: 0x0039,
    name: 'powerupType',
    label: 'Powerup Type',
    description: 'Type of powerup currently on screen',
    size: 'byte',
    format: 'unsigned',
    value_labels: JSON.stringify({
      0: 'Mushroom',
      1: 'Fire Flower',
      2: 'Star',
      3: '1-Up',
    }),
  },
];

const eventsData: Array<Omit<GameEvent, 'id'> & { id?: string }> = [
  // Death events
  {
    profile_id: 'nes-smb1-usa',
    name: 'Mario Dies',
    description: 'Mario loses a life',
    icon: '💀',
    category: 'death',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'lives' }),
    tags: JSON.stringify(['death', 'fail', 'common']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb1-usa',
    name: 'Game Over',
    description: 'All lives lost',
    icon: '☠️',
    category: 'death',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'lives', compareValue: 0 }),
    tags: JSON.stringify(['death', 'gameover']),
    sort_order: 1,
  },

  // Damage events
  {
    profile_id: 'nes-smb1-usa',
    name: 'Got Hit',
    description: 'Mario took damage (lost power-up)',
    icon: '💔',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_decreased', addressName: 'powerUp' }),
    tags: JSON.stringify(['damage', 'hit']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb1-usa',
    name: 'Became Small',
    description: 'Mario shrunk to small form',
    icon: '📉',
    category: 'damage',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 0 }),
    tags: JSON.stringify(['damage', 'small']),
    sort_order: 1,
  },

  // Power-up events
  {
    profile_id: 'nes-smb1-usa',
    name: 'Got Power-Up',
    description: 'Mario gained any power-up',
    icon: '🍄',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'powerUp' }),
    tags: JSON.stringify(['powerup', 'upgrade', 'common']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb1-usa',
    name: 'Became Big',
    description: 'Mario grew to Super form',
    icon: '🍄',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 1 }),
    tags: JSON.stringify(['powerup', 'mushroom']),
    sort_order: 1,
  },
  {
    profile_id: 'nes-smb1-usa',
    name: 'Got Fire Flower',
    description: 'Mario can throw fireballs',
    icon: '🔥',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'powerUp', compareValue: 2 }),
    tags: JSON.stringify(['powerup', 'fire']),
    sort_order: 2,
  },
  {
    profile_id: 'nes-smb1-usa',
    name: 'Got Star',
    description: 'Mario is invincible',
    icon: '⭐',
    category: 'powerup',
    condition: JSON.stringify({ type: 'value_greater', addressName: 'starTimer', compareValue: 0 }),
    tags: JSON.stringify(['powerup', 'star', 'invincible']),
    sort_order: 3,
  },

  // Collection events
  {
    profile_id: 'nes-smb1-usa',
    name: 'Got Coin',
    description: 'Collected a coin',
    icon: '🪙',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'coins' }),
    tags: JSON.stringify(['coin', 'collection']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb1-usa',
    name: 'Got 1-Up',
    description: 'Earned an extra life',
    icon: '💚',
    category: 'collection',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'lives' }),
    tags: JSON.stringify(['1up', 'extra-life']),
    sort_order: 1,
  },

  // Progress events
  {
    profile_id: 'nes-smb1-usa',
    name: 'World Advance',
    description: 'Moved to next world',
    icon: '🗺️',
    category: 'progress',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'world' }),
    tags: JSON.stringify(['progress', 'world']),
    sort_order: 0,
  },
  {
    profile_id: 'nes-smb1-usa',
    name: 'Level Advance',
    description: 'Moved to next level',
    icon: '🏁',
    category: 'progress',
    condition: JSON.stringify({ type: 'value_increased', addressName: 'level' }),
    tags: JSON.stringify(['progress', 'level']),
    sort_order: 1,
  },

  // Action events
  {
    profile_id: 'nes-smb1-usa',
    name: 'Star Wore Off',
    description: 'Invincibility ended',
    icon: '✨',
    category: 'action',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'starTimer', compareValue: 0 }),
    tags: JSON.stringify(['action', 'star', 'end']),
    sort_order: 0,
  },

  // Timer events
  {
    profile_id: 'nes-smb1-usa',
    name: 'Time Critical',
    description: 'Less than 100 seconds remaining',
    icon: '⏰',
    category: 'timer',
    condition: JSON.stringify({ type: 'value_equals', addressName: 'timeHundreds', compareValue: 0 }),
    tags: JSON.stringify(['timer', 'warning']),
    sort_order: 0,
  },
];

export function seedSMB1Profile(actualRomHash?: string): { success: boolean; message: string } {
  const existingProfile = getGameMemoryProfileByRomHash(actualRomHash || SMB1_ROM_HASH);

  if (existingProfile) {
    return {
      success: true,
      message: `SMB1 profile already exists (id: ${existingProfile.id})`,
    };
  }

  try {
    const profileToCreate = {
      ...profileData,
      rom_hash: actualRomHash || SMB1_ROM_HASH,
    };

    const profile = createGameMemoryProfile(profileToCreate);
    console.log(`Created SMB1 profile: ${profile.id}`);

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
      message: `Successfully seeded SMB1 profile with ${addressCount} addresses and ${eventCount} events`,
    };
  } catch (error) {
    console.error('Error seeding SMB1 profile:', error);
    return {
      success: false,
      message: `Failed to seed SMB1 profile: ${error}`,
    };
  }
}

export default seedSMB1Profile;
