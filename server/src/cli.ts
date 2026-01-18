#!/usr/bin/env npx ts-node
/**
 * GameTok Admin CLI
 *
 * Command-line tool for managing the GameTok database
 *
 * Usage:
 *   npx ts-node src/cli.ts <command> [options]
 *
 * Or via npm script:
 *   npm run cli <command> [options]
 */

import {
  getDB,
  closeDB,
  getAllUsers,
  getAllClips,
  getAllSaveStates,
  getAllPlaylists,
  getUserById,
  getUserByEmail,
  getClipById,
  deleteUser,
  deleteClip,
  deleteSaveState,
  deletePlaylist,
  setUserAdmin,
  getStats,
  User,
  getAllGameMemoryProfiles,
  getMemoryAddressesByProfileId,
  getGameEventsByProfileId,
} from './db';
import { runAllSeeds, runSeed } from './db/seeds';
import bcrypt from 'bcrypt';
import path from 'path';
import fs from 'fs';

const SAVE_STATES_DIR = path.join(__dirname, '../data/save-states');

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
};

function log(message: string, color: string = colors.reset): void {
  console.log(`${color}${message}${colors.reset}`);
}

function error(message: string): void {
  log(`Error: ${message}`, colors.red);
}

function success(message: string): void {
  log(message, colors.green);
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString();
}

// ============ Commands ============

function showHelp(): void {
  console.log(`
${colors.bold}${colors.cyan}GameTok Admin CLI${colors.reset}

${colors.bold}Usage:${colors.reset}
  npm run cli <command> [options]

${colors.bold}Commands:${colors.reset}
  ${colors.yellow}stats${colors.reset}                    Show database statistics

  ${colors.yellow}users${colors.reset}                    List all users
  ${colors.yellow}users:delete <id|email>${colors.reset}  Delete a user by ID or email
  ${colors.yellow}users:admin <id|email>${colors.reset}   Toggle admin status for a user
  ${colors.yellow}users:create${colors.reset}             Create a new admin user (interactive)

  ${colors.yellow}clips${colors.reset}                    List all clips
  ${colors.yellow}clips:delete <id>${colors.reset}        Delete a clip by ID

  ${colors.yellow}playlists${colors.reset}                List all playlists
  ${colors.yellow}playlists:delete <id>${colors.reset}    Delete a playlist by ID

  ${colors.yellow}save-states${colors.reset}              List all save states
  ${colors.yellow}save-states:delete <id>${colors.reset}  Delete a save state by ID
  ${colors.yellow}save-states:orphans${colors.reset}      List orphaned save state files
  ${colors.yellow}save-states:cleanup${colors.reset}      Delete orphaned save state files

  ${colors.yellow}profiles${colors.reset}                 List all memory profiles
  ${colors.yellow}profiles:detail <id>${colors.reset}    Show profile details (addresses and events)
  ${colors.yellow}seed${colors.reset}                     Run all database seeds (memory profiles)
  ${colors.yellow}seed <name>${colors.reset}              Run a specific seed (smb1, smb3, super-metroid, wario-land-4)

  ${colors.yellow}backup [path]${colors.reset}            Create a database backup
  ${colors.yellow}help${colors.reset}                     Show this help message

${colors.bold}Examples:${colors.reset}
  npm run cli stats
  npm run cli users
  npm run cli users:admin admin@example.com
  npm run cli users:delete user_123456789_abc
  npm run cli clips:delete clip_123456789_abc
  npm run cli backup ./backups/
`);
}

function showStats(): void {
  const stats = getStats();
  const profiles = getAllGameMemoryProfiles();

  console.log(`
${colors.bold}${colors.cyan}Database Statistics${colors.reset}
${'─'.repeat(40)}
  Users:           ${stats.users}
  Clips:           ${stats.clips}
  Save States:     ${stats.saveStates}
  Playlists:       ${stats.playlists}
  Memory Profiles: ${profiles.length}
  Storage:         ${formatBytes(stats.totalStorageBytes)}
`);
}

function listUsers(): void {
  const users = getAllUsers();

  if (users.length === 0) {
    log('No users found.', colors.yellow);
    return;
  }

  console.log(`\n${colors.bold}Users (${users.length})${colors.reset}`);
  console.log('─'.repeat(80));
  console.log(`${'ID'.padEnd(30)} ${'Username'.padEnd(15)} ${'Email'.padEnd(25)} Admin`);
  console.log('─'.repeat(80));

  for (const user of users) {
    const adminBadge = user.is_admin ? `${colors.green}Yes${colors.reset}` : 'No';
    console.log(`${user.id.padEnd(30)} ${user.username.padEnd(15)} ${user.email.padEnd(25)} ${adminBadge}`);
  }
  console.log();
}

function findUser(identifier: string): User | undefined {
  // Try by ID first
  let user = getUserById(identifier);
  if (user) return user;

  // Try by email
  user = getUserByEmail(identifier.toLowerCase());
  return user;
}

function deleteUserCmd(identifier: string): void {
  const user = findUser(identifier);

  if (!user) {
    error(`User not found: ${identifier}`);
    return;
  }

  log(`Deleting user: ${user.username} (${user.email})`, colors.yellow);

  if (deleteUser(user.id)) {
    success(`User deleted successfully.`);
  } else {
    error('Failed to delete user.');
  }
}

function toggleAdminCmd(identifier: string): void {
  const user = findUser(identifier);

  if (!user) {
    error(`User not found: ${identifier}`);
    return;
  }

  const newStatus = user.is_admin !== 1;
  const updated = setUserAdmin(user.id, newStatus);

  if (updated) {
    if (newStatus) {
      success(`${user.username} is now an admin.`);
    } else {
      success(`${user.username} is no longer an admin.`);
    }
  } else {
    error('Failed to update user.');
  }
}

async function createAdminUser(): Promise<void> {
  const readline = await import('readline');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const question = (prompt: string): Promise<string> => {
    return new Promise((resolve) => {
      rl.question(prompt, resolve);
    });
  };

  try {
    console.log(`\n${colors.bold}Create Admin User${colors.reset}\n`);

    const username = await question('Username: ');
    const email = await question('Email: ');
    const password = await question('Password: ');

    if (!username || username.length < 3) {
      error('Username must be at least 3 characters.');
      return;
    }

    if (!email || !email.includes('@')) {
      error('Invalid email address.');
      return;
    }

    if (!password || password.length < 6) {
      error('Password must be at least 6 characters.');
      return;
    }

    // Check if user exists
    const existing = getUserByEmail(email.toLowerCase());
    if (existing) {
      error('Email already registered.');
      return;
    }

    // Create user directly in database
    const { createUser, generateId } = await import('./db');
    const passwordHash = await bcrypt.hash(password, 10);

    const user = createUser({
      id: generateId('user'),
      username,
      email: email.toLowerCase(),
      password_hash: passwordHash,
      is_admin: 1,
    });

    success(`Admin user created: ${user.username} (${user.email})`);
  } finally {
    rl.close();
  }
}

function listClips(): void {
  const clips = getAllClips();

  if (clips.length === 0) {
    log('No clips found.', colors.yellow);
    return;
  }

  console.log(`\n${colors.bold}Clips (${clips.length})${colors.reset}`);
  console.log('─'.repeat(100));
  console.log(`${'ID'.padEnd(30)} ${'Title'.padEnd(30)} ${'System'.padEnd(8)} ${'Game'.padEnd(20)} Created`);
  console.log('─'.repeat(100));

  for (const clip of clips) {
    const title = clip.title.length > 28 ? clip.title.substring(0, 25) + '...' : clip.title;
    const game = clip.game_name.length > 18 ? clip.game_name.substring(0, 15) + '...' : clip.game_name;
    console.log(`${clip.id.padEnd(30)} ${title.padEnd(30)} ${clip.system.padEnd(8)} ${game.padEnd(20)} ${formatDate(clip.created_at)}`);
  }
  console.log();
}

function deleteClipCmd(id: string): void {
  const clip = getClipById(id);

  if (!clip) {
    error(`Clip not found: ${id}`);
    return;
  }

  log(`Deleting clip: ${clip.title}`, colors.yellow);

  // Delete save state file
  if (clip.save_state_file_name) {
    const filePath = path.join(SAVE_STATES_DIR, clip.save_state_file_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      log(`  Deleted file: ${clip.save_state_file_name}`, colors.cyan);
    }
  }

  if (deleteClip(id)) {
    success('Clip deleted successfully.');
  } else {
    error('Failed to delete clip.');
  }
}

function listPlaylists(): void {
  const playlists = getAllPlaylists();

  if (playlists.length === 0) {
    log('No playlists found.', colors.yellow);
    return;
  }

  console.log(`\n${colors.bold}Playlists (${playlists.length})${colors.reset}`);
  console.log('─'.repeat(80));
  console.log(`${'ID'.padEnd(30)} ${'Name'.padEnd(25)} ${'Mode'.padEnd(10)} Clips`);
  console.log('─'.repeat(80));

  for (const playlist of playlists) {
    const name = playlist.name.length > 23 ? playlist.name.substring(0, 20) + '...' : playlist.name;
    const clipCount = JSON.parse(playlist.clip_ids).length;
    console.log(`${playlist.id.padEnd(30)} ${name.padEnd(25)} ${playlist.mode.padEnd(10)} ${clipCount}`);
  }
  console.log();
}

function deletePlaylistCmd(id: string): void {
  const playlist = getAllPlaylists().find(p => p.id === id);

  if (!playlist) {
    error(`Playlist not found: ${id}`);
    return;
  }

  log(`Deleting playlist: ${playlist.name}`, colors.yellow);

  if (deletePlaylist(id)) {
    success('Playlist deleted successfully.');
  } else {
    error('Failed to delete playlist.');
  }
}

function listSaveStates(): void {
  const states = getAllSaveStates();

  if (states.length === 0) {
    log('No save states found.', colors.yellow);
    return;
  }

  const totalSize = states.reduce((sum, s) => sum + s.size_bytes, 0);

  console.log(`\n${colors.bold}Save States (${states.length}) - Total: ${formatBytes(totalSize)}${colors.reset}`);
  console.log('─'.repeat(90));
  console.log(`${'ID'.padEnd(30)} ${'File Name'.padEnd(30)} ${'System'.padEnd(8)} Size`);
  console.log('─'.repeat(90));

  for (const state of states) {
    const fileName = state.file_name.length > 28 ? state.file_name.substring(0, 25) + '...' : state.file_name;
    console.log(`${state.id.padEnd(30)} ${fileName.padEnd(30)} ${state.system.padEnd(8)} ${formatBytes(state.size_bytes)}`);
  }
  console.log();
}

function deleteSaveStateCmd(id: string): void {
  const states = getAllSaveStates();
  const state = states.find(s => s.id === id);

  if (!state) {
    error(`Save state not found: ${id}`);
    return;
  }

  log(`Deleting save state: ${state.file_name}`, colors.yellow);

  // Delete file
  const filePath = path.join(SAVE_STATES_DIR, state.file_name);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    log(`  Deleted file: ${state.file_name}`, colors.cyan);
  }

  if (deleteSaveState(id)) {
    success('Save state deleted successfully.');
  } else {
    error('Failed to delete save state.');
  }
}

function listOrphanedFiles(): void {
  if (!fs.existsSync(SAVE_STATES_DIR)) {
    log('Save states directory does not exist.', colors.yellow);
    return;
  }

  const files = fs.readdirSync(SAVE_STATES_DIR);
  const states = getAllSaveStates();
  const knownFiles = new Set(states.map(s => s.file_name));

  const orphans = files.filter(f => !knownFiles.has(f));

  if (orphans.length === 0) {
    success('No orphaned files found.');
    return;
  }

  console.log(`\n${colors.bold}${colors.yellow}Orphaned Files (${orphans.length})${colors.reset}`);
  console.log('These files exist on disk but have no database entry:\n');

  let totalSize = 0;
  for (const file of orphans) {
    const filePath = path.join(SAVE_STATES_DIR, file);
    const stat = fs.statSync(filePath);
    totalSize += stat.size;
    console.log(`  ${file} (${formatBytes(stat.size)})`);
  }

  console.log(`\nTotal: ${formatBytes(totalSize)}`);
  log('\nRun "npm run cli save-states:cleanup" to delete these files.', colors.cyan);
}

function cleanupOrphanedFiles(): void {
  if (!fs.existsSync(SAVE_STATES_DIR)) {
    log('Save states directory does not exist.', colors.yellow);
    return;
  }

  const files = fs.readdirSync(SAVE_STATES_DIR);
  const states = getAllSaveStates();
  const knownFiles = new Set(states.map(s => s.file_name));

  const orphans = files.filter(f => !knownFiles.has(f));

  if (orphans.length === 0) {
    success('No orphaned files to clean up.');
    return;
  }

  log(`Deleting ${orphans.length} orphaned files...`, colors.yellow);

  let deleted = 0;
  let freedBytes = 0;

  for (const file of orphans) {
    const filePath = path.join(SAVE_STATES_DIR, file);
    try {
      const stat = fs.statSync(filePath);
      freedBytes += stat.size;
      fs.unlinkSync(filePath);
      deleted++;
      log(`  Deleted: ${file}`, colors.cyan);
    } catch (err) {
      error(`  Failed to delete: ${file}`);
    }
  }

  success(`\nDeleted ${deleted} files, freed ${formatBytes(freedBytes)}.`);
}

function listMemoryProfiles(): void {
  const profiles = getAllGameMemoryProfiles();

  if (profiles.length === 0) {
    log('No memory profiles found.', colors.yellow);
    log('Run "npm run cli seed" to create default profiles.', colors.cyan);
    return;
  }

  console.log(`\n${colors.bold}Memory Profiles (${profiles.length})${colors.reset}`);
  console.log('─'.repeat(90));
  console.log(`${'ID'.padEnd(25)} ${'Game Name'.padEnd(25)} ${'System'.padEnd(8)} ${'ROM Hash'.padEnd(20)} Verified`);
  console.log('─'.repeat(90));

  for (const profile of profiles) {
    const gameName = profile.game_name.length > 23 ? profile.game_name.substring(0, 20) + '...' : profile.game_name;
    const romHash = profile.rom_hash.length > 18 ? profile.rom_hash.substring(0, 15) + '...' : profile.rom_hash;
    const verified = profile.verified ? `${colors.green}Yes${colors.reset}` : 'No';
    console.log(`${profile.id.padEnd(25)} ${gameName.padEnd(25)} ${profile.system.padEnd(8)} ${romHash.padEnd(20)} ${verified}`);
  }
  console.log();
}

function showProfileDetail(profileId: string): void {
  const profiles = getAllGameMemoryProfiles();
  const profile = profiles.find(p => p.id === profileId);

  if (!profile) {
    error(`Profile not found: ${profileId}`);
    return;
  }

  const addresses = getMemoryAddressesByProfileId(profileId);
  const events = getGameEventsByProfileId(profileId);

  console.log(`\n${colors.bold}${colors.cyan}Memory Profile: ${profile.game_name}${colors.reset}`);
  console.log('─'.repeat(60));
  console.log(`  ID:          ${profile.id}`);
  console.log(`  System:      ${profile.system}`);
  console.log(`  ROM Hash:    ${profile.rom_hash}`);
  console.log(`  ROM File:    ${profile.rom_file_name || 'N/A'}`);
  console.log(`  Region:      ${profile.region || 'N/A'}`);
  console.log(`  Base Offset: 0x${profile.base_offset.toString(16).toUpperCase()}`);
  console.log(`  Verified:    ${profile.verified ? 'Yes' : 'No'}`);
  console.log(`  Source:      ${profile.source || 'N/A'}`);

  console.log(`\n${colors.bold}Addresses (${addresses.length})${colors.reset}`);
  console.log('─'.repeat(60));
  for (const addr of addresses) {
    console.log(`  0x${addr.address.toString(16).toUpperCase().padStart(4, '0')} - ${addr.name.padEnd(15)} (${addr.label})`);
  }

  console.log(`\n${colors.bold}Events (${events.length})${colors.reset}`);
  console.log('─'.repeat(60));
  for (const event of events) {
    console.log(`  ${event.icon || '•'} ${event.name.padEnd(25)} [${event.category}]`);
  }
  console.log();
}

function runSeeds(seedName?: string): void {
  if (seedName) {
    log(`Running seed: ${seedName}`, colors.cyan);
    const result = runSeed(seedName);
    if (result.success) {
      success(`${result.name}: ${result.message}`);
    } else {
      error(`${result.name}: ${result.message}`);
    }
  } else {
    log('Running all database seeds...', colors.cyan);
    const results = runAllSeeds();
    for (const result of results) {
      if (result.success) {
        success(`  ${result.name}: ${result.message}`);
      } else {
        error(`  ${result.name}: ${result.message}`);
      }
    }
  }
}

function backupDatabase(destPath?: string): void {
  const dbPath = path.join(__dirname, '../data/gametok.db');

  if (!fs.existsSync(dbPath)) {
    error('Database file not found.');
    return;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupName = `gametok-backup-${timestamp}.db`;

  let backupPath: string;
  if (destPath) {
    if (!fs.existsSync(destPath)) {
      fs.mkdirSync(destPath, { recursive: true });
    }
    backupPath = path.join(destPath, backupName);
  } else {
    backupPath = path.join(__dirname, '../data', backupName);
  }

  // Close database to ensure clean copy
  closeDB();

  fs.copyFileSync(dbPath, backupPath);

  // Reinitialize database
  getDB();

  success(`Backup created: ${backupPath}`);
}

// ============ Main ============

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0]?.toLowerCase();
  const arg1 = args[1];

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    showHelp();
    return;
  }

  // Initialize database
  getDB();

  try {
    switch (command) {
      case 'stats':
        showStats();
        break;

      case 'users':
        listUsers();
        break;

      case 'users:delete':
        if (!arg1) {
          error('Usage: npm run cli users:delete <id|email>');
          return;
        }
        deleteUserCmd(arg1);
        break;

      case 'users:admin':
        if (!arg1) {
          error('Usage: npm run cli users:admin <id|email>');
          return;
        }
        toggleAdminCmd(arg1);
        break;

      case 'users:create':
        await createAdminUser();
        break;

      case 'clips':
        listClips();
        break;

      case 'clips:delete':
        if (!arg1) {
          error('Usage: npm run cli clips:delete <id>');
          return;
        }
        deleteClipCmd(arg1);
        break;

      case 'playlists':
        listPlaylists();
        break;

      case 'playlists:delete':
        if (!arg1) {
          error('Usage: npm run cli playlists:delete <id>');
          return;
        }
        deletePlaylistCmd(arg1);
        break;

      case 'save-states':
        listSaveStates();
        break;

      case 'save-states:delete':
        if (!arg1) {
          error('Usage: npm run cli save-states:delete <id>');
          return;
        }
        deleteSaveStateCmd(arg1);
        break;

      case 'save-states:orphans':
        listOrphanedFiles();
        break;

      case 'save-states:cleanup':
        cleanupOrphanedFiles();
        break;

      case 'profiles':
        listMemoryProfiles();
        break;

      case 'profiles:detail':
        if (!arg1) {
          error('Usage: npm run cli profiles:detail <id>');
          return;
        }
        showProfileDetail(arg1);
        break;

      case 'seed':
        runSeeds(arg1);
        break;

      case 'backup':
        backupDatabase(arg1);
        break;

      default:
        error(`Unknown command: ${command}`);
        log('Run "npm run cli help" for usage.', colors.cyan);
    }
  } finally {
    closeDB();
  }
}

main().catch(err => {
  error(err.message);
  process.exit(1);
});
