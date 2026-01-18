import type { Playlist } from '@/types';

/**
 * Sample playlist definitions for demo/testing
 */
const samplePlaylists: Playlist[] = [
  {
    id: 'playlist-classics',
    name: 'Retro Classics',
    description: 'Iconic moments from gaming history',
    clipIds: [
      'clip-nes-smb-1-1',
      'clip-snes-smw-yoshi',
      'clip-gen-sonic-ghz',
      'clip-nes-zelda-intro',
      'clip-snes-ct-pendant',
    ],
    mode: 'curated',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'playlist-boss-rush',
    name: 'Boss Rush',
    description: 'Face off against legendary bosses',
    clipIds: [
      'clip-nes-smb-8-4',
      'clip-gen-sonic-boss',
      'clip-gba-metroid-boss',
    ],
    mode: 'curated',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'playlist-rpg-moments',
    name: 'RPG Moments',
    description: 'Memorable scenes from classic RPGs',
    clipIds: [
      'clip-snes-ct-pendant',
      'clip-snes-ff6-opera',
      'clip-gba-pokemon-battle',
      'clip-psx-ff7-intro',
    ],
    mode: 'curated',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'playlist-speed-run',
    name: 'Speed Demons',
    description: 'Fast-paced action clips',
    clipIds: [
      'clip-gen-sonic-ghz',
      'clip-psx-crash-boulder',
      'clip-snes-smw-yoshi',
    ],
    mode: 'curated',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'playlist-nintendo',
    name: 'Nintendo Nostalgia',
    description: 'Classic Nintendo moments',
    clipIds: [],
    mode: 'random',
    poolFilters: {
      systems: ['nes', 'snes', 'gba'],
      tags: ['nintendo'],
    },
    createdAt: new Date().toISOString(),
  },
  {
    id: 'playlist-sega',
    name: 'Sega Genesis Hits',
    description: 'The best of Sega Genesis',
    clipIds: [
      'clip-gen-sonic-ghz',
      'clip-gen-sonic-boss',
      'clip-gen-streets-rage',
    ],
    mode: 'random',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'playlist-challenge',
    name: 'Challenge Mode',
    description: 'Hard clips for experienced players',
    clipIds: [],
    mode: 'random',
    poolFilters: {
      difficulty: ['hard'],
    },
    createdAt: new Date().toISOString(),
  },
];

export default samplePlaylists;
