#!/usr/bin/env node

/**
 * GameTok Clip Importer CLI
 *
 * Batch imports ROMs and save states into a ZIP bundle that can be
 * imported directly into GameTok's browser interface.
 *
 * Usage:
 *   npx gametok-import --input ./my-clips --output ./bundle.zip
 *   npx gametok-import --init ./my-clips  # Create template folder structure
 */

import { program } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import fs from 'fs/promises';
import path from 'path';
import { createWriteStream } from 'fs';
import archiver from 'archiver';
import { glob } from 'glob';

// Supported systems
const VALID_SYSTEMS = [
  'nes', 'snes', 'gb', 'gbc', 'gba', 'n64', 'nds',
  'genesis', 'segaMS', 'segaGG', 'segaCD', 'sega32x', 'saturn',
  'psx', 'pce', 'atari2600', 'atari7800', 'lynx'
];

const SYSTEM_EXTENSIONS = {
  nes: ['.nes'],
  snes: ['.sfc', '.smc'],
  gb: ['.gb'],
  gbc: ['.gbc'],
  gba: ['.gba'],
  n64: ['.n64', '.z64', '.v64'],
  nds: ['.nds'],
  genesis: ['.md', '.gen', '.bin'],
  segaMS: ['.sms'],
  segaGG: ['.gg'],
  segaCD: ['.iso', '.bin', '.cue'],
  sega32x: ['.32x'],
  saturn: ['.iso', '.bin', '.cue'],
  psx: ['.iso', '.bin', '.cue', '.pbp'],
  pce: ['.pce'],
  atari2600: ['.a26'],
  atari7800: ['.a78'],
  lynx: ['.lnx']
};

program
  .name('gametok-import')
  .description('Batch import ROMs and save states into GameTok')
  .version('1.0.0');

program
  .command('init')
  .description('Create a template folder structure with example manifest')
  .argument('<directory>', 'Directory to create the template in')
  .action(initTemplate);

program
  .command('build')
  .description('Build an import bundle from a manifest')
  .argument('<input>', 'Input directory containing manifest.json')
  .option('-o, --output <file>', 'Output ZIP file', 'gametok-import.zip')
  .option('--validate-only', 'Only validate, do not create bundle')
  .action(buildBundle);

program
  .command('scan')
  .description('Scan a folder for ROMs and save states, generate manifest')
  .argument('<directory>', 'Directory to scan')
  .option('-o, --output <file>', 'Output manifest file', 'manifest.json')
  .option('-d, --duration <seconds>', 'Default clip duration', '15')
  .action(scanFolder);

program.parse();

/**
 * Initialize a template folder structure
 */
async function initTemplate(directory) {
  const spinner = ora('Creating template folder structure...').start();

  try {
    // Create directories
    await fs.mkdir(path.join(directory, 'roms'), { recursive: true });
    await fs.mkdir(path.join(directory, 'states'), { recursive: true });

    // Create example manifest
    const exampleManifest = {
      "$schema": "https://gametok.app/schemas/manifest.json",
      "version": "1.0",
      "description": "My GameTok clip collection",
      "clips": [
        {
          "id": "smw-yoshi-intro",
          "rom": "super-mario-world.sfc",
          "state": "smw-yoshi-intro.state",
          "title": "Meeting Yoshi",
          "gameName": "Super Mario World",
          "system": "snes",
          "duration": 15,
          "difficulty": "easy",
          "tags": ["platformer", "classic", "yoshi"],
          "description": "The iconic moment when Mario first meets Yoshi"
        },
        {
          "id": "smw-castle-boss",
          "rom": "super-mario-world.sfc",
          "state": "smw-castle-boss.state",
          "title": "Castle Boss Fight",
          "gameName": "Super Mario World",
          "system": "snes",
          "duration": 30,
          "difficulty": "medium",
          "tags": ["platformer", "boss"],
          "description": "First castle boss encounter"
        }
      ],
      "playlists": [
        {
          "id": "snes-classics",
          "name": "SNES Classics",
          "description": "Best moments from SNES games",
          "clipIds": ["smw-yoshi-intro", "smw-castle-boss"],
          "mode": "curated"
        }
      ]
    };

    await fs.writeFile(
      path.join(directory, 'manifest.json'),
      JSON.stringify(exampleManifest, null, 2)
    );

    // Create README
    const readme = `# GameTok Import Folder

## Folder Structure

\`\`\`
${path.basename(directory)}/
├── manifest.json     # Clip definitions and playlists
├── roms/             # ROM files (.sfc, .nes, .gba, etc.)
│   ├── super-mario-world.sfc
│   └── ...
└── states/           # Save state files (.state)
    ├── smw-yoshi-intro.state
    └── ...
\`\`\`

## Manifest Format

The manifest.json file defines your clips and playlists:

\`\`\`json
{
  "version": "1.0",
  "clips": [
    {
      "id": "unique-clip-id",        // Required: Unique identifier
      "rom": "game.sfc",              // Required: ROM filename in roms/
      "state": "clip.state",          // Required: Save state filename in states/
      "title": "Clip Title",          // Required: Display title
      "gameName": "Game Name",        // Required: Game name
      "system": "snes",               // Required: System (see below)
      "duration": 15,                 // Required: Duration in seconds (10-60)
      "difficulty": "easy",           // Optional: easy, medium, hard
      "tags": ["tag1", "tag2"],       // Optional: Tags for filtering
      "description": "Description"    // Optional: Clip description
    }
  ],
  "playlists": [
    {
      "id": "playlist-id",
      "name": "Playlist Name",
      "clipIds": ["clip-id-1", "clip-id-2"],
      "mode": "curated"               // curated or random
    }
  ]
}
\`\`\`

## Supported Systems

${VALID_SYSTEMS.map(s => `- \`${s}\``).join('\n')}

## Building the Import Bundle

Once you have your ROMs, save states, and manifest ready:

\`\`\`bash
cd ${path.basename(directory)}
npx gametok-import build . -o my-clips.zip
\`\`\`

Then import the ZIP file in GameTok via Extra Tools > Import Bundle.
`;

    await fs.writeFile(path.join(directory, 'README.md'), readme);

    spinner.succeed(chalk.green('Template created successfully!'));
    console.log('');
    console.log(chalk.cyan('Next steps:'));
    console.log(`  1. Add your ROM files to ${chalk.yellow(path.join(directory, 'roms/'))}`);
    console.log(`  2. Add your save states to ${chalk.yellow(path.join(directory, 'states/'))}`);
    console.log(`  3. Edit ${chalk.yellow(path.join(directory, 'manifest.json'))} with your clip definitions`);
    console.log(`  4. Run ${chalk.yellow(`npx gametok-import build ${directory}`)} to create the bundle`);

  } catch (error) {
    spinner.fail(chalk.red('Failed to create template'));
    console.error(error.message);
    process.exit(1);
  }
}

/**
 * Scan a folder and generate a manifest
 */
async function scanFolder(directory, options) {
  const spinner = ora('Scanning folder...').start();

  try {
    const romsDir = path.join(directory, 'roms');
    const statesDir = path.join(directory, 'states');

    // Check if directories exist
    const romsDirExists = await fs.access(romsDir).then(() => true).catch(() => false);
    const statesDirExists = await fs.access(statesDir).then(() => true).catch(() => false);

    if (!romsDirExists) {
      spinner.fail(chalk.red(`ROMs directory not found: ${romsDir}`));
      console.log(chalk.yellow('Run `gametok-import init <directory>` to create the folder structure'));
      process.exit(1);
    }

    // Find all ROMs
    const allExtensions = Object.values(SYSTEM_EXTENSIONS).flat();
    const romPatterns = allExtensions.map(ext => path.join(romsDir, `*${ext}`));
    const romFiles = [];

    for (const pattern of romPatterns) {
      const matches = await glob(pattern, { nocase: true });
      romFiles.push(...matches);
    }

    // Find all save states
    let stateFiles = [];
    if (statesDirExists) {
      stateFiles = await glob(path.join(statesDir, '*.state'));
    }

    spinner.succeed(`Found ${romFiles.length} ROMs and ${stateFiles.length} save states`);

    // Group save states by ROM name (heuristic matching)
    const clips = [];
    const romMap = new Map();

    for (const romPath of romFiles) {
      const romFile = path.basename(romPath);
      const romName = path.parse(romFile).name.toLowerCase();
      const system = detectSystem(romFile);

      romMap.set(romName, { romFile, system });
    }

    // Match save states to ROMs
    for (const statePath of stateFiles) {
      const stateFile = path.basename(statePath);
      const stateName = path.parse(stateFile).name.toLowerCase();

      // Try to match to a ROM
      let matchedRom = null;
      for (const [romName, romInfo] of romMap) {
        if (stateName.startsWith(romName) || romName.includes(stateName.split('-')[0])) {
          matchedRom = romInfo;
          break;
        }
      }

      if (matchedRom) {
        const clipId = stateName.replace(/[^a-z0-9-]/g, '-');
        clips.push({
          id: clipId,
          rom: matchedRom.romFile,
          state: stateFile,
          title: formatTitle(stateFile),
          gameName: formatTitle(matchedRom.romFile),
          system: matchedRom.system,
          duration: parseInt(options.duration),
          tags: []
        });
      } else {
        console.log(chalk.yellow(`  Warning: Could not match save state to ROM: ${stateFile}`));
      }
    }

    // Generate manifest
    const manifest = {
      version: '1.0',
      description: `Auto-generated from ${path.basename(directory)}`,
      clips,
      playlists: clips.length > 0 ? [
        {
          id: 'auto-generated',
          name: 'All Clips',
          description: 'Auto-generated playlist with all clips',
          clipIds: clips.map(c => c.id),
          mode: 'curated'
        }
      ] : []
    };

    const outputPath = path.join(directory, options.output);
    await fs.writeFile(outputPath, JSON.stringify(manifest, null, 2));

    console.log('');
    console.log(chalk.green(`Manifest generated: ${outputPath}`));
    console.log(chalk.cyan(`  ${clips.length} clips defined`));
    console.log('');
    console.log(chalk.yellow('Review the manifest and edit clip titles/descriptions as needed.'));

  } catch (error) {
    spinner.fail(chalk.red('Scan failed'));
    console.error(error.message);
    process.exit(1);
  }
}

/**
 * Build the import bundle
 */
async function buildBundle(inputDir, options) {
  const spinner = ora('Reading manifest...').start();

  try {
    // Read manifest
    const manifestPath = path.join(inputDir, 'manifest.json');
    const manifestContent = await fs.readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestContent);

    spinner.text = 'Validating manifest...';

    // Validate manifest
    const errors = [];
    const warnings = [];

    if (!manifest.clips || !Array.isArray(manifest.clips)) {
      errors.push('manifest.clips must be an array');
    }

    const clipIds = new Set();
    const requiredRoms = new Set();
    const requiredStates = new Set();

    for (const [index, clip] of (manifest.clips || []).entries()) {
      const prefix = `clips[${index}]`;

      // Required fields
      if (!clip.id) errors.push(`${prefix}: missing 'id'`);
      if (!clip.rom) errors.push(`${prefix}: missing 'rom'`);
      if (!clip.state) errors.push(`${prefix}: missing 'state'`);
      if (!clip.title) errors.push(`${prefix}: missing 'title'`);
      if (!clip.gameName) errors.push(`${prefix}: missing 'gameName'`);
      if (!clip.system) errors.push(`${prefix}: missing 'system'`);
      if (!clip.duration) errors.push(`${prefix}: missing 'duration'`);

      // Validate values
      if (clip.id && clipIds.has(clip.id)) {
        errors.push(`${prefix}: duplicate id '${clip.id}'`);
      }
      clipIds.add(clip.id);

      if (clip.system && !VALID_SYSTEMS.includes(clip.system)) {
        errors.push(`${prefix}: invalid system '${clip.system}'. Valid: ${VALID_SYSTEMS.join(', ')}`);
      }

      if (clip.duration && (clip.duration < 5 || clip.duration > 120)) {
        warnings.push(`${prefix}: duration ${clip.duration}s is outside typical range (5-120s)`);
      }

      if (clip.difficulty && !['easy', 'medium', 'hard'].includes(clip.difficulty)) {
        errors.push(`${prefix}: invalid difficulty '${clip.difficulty}'`);
      }

      if (clip.rom) requiredRoms.add(clip.rom);
      if (clip.state) requiredStates.add(clip.state);
    }

    // Validate playlists
    for (const [index, playlist] of (manifest.playlists || []).entries()) {
      const prefix = `playlists[${index}]`;

      if (!playlist.id) errors.push(`${prefix}: missing 'id'`);
      if (!playlist.name) errors.push(`${prefix}: missing 'name'`);
      if (!playlist.clipIds) errors.push(`${prefix}: missing 'clipIds'`);
      if (!playlist.mode) errors.push(`${prefix}: missing 'mode'`);

      if (playlist.mode && !['curated', 'random'].includes(playlist.mode)) {
        errors.push(`${prefix}: invalid mode '${playlist.mode}'`);
      }

      // Check clip references
      for (const clipId of (playlist.clipIds || [])) {
        if (!clipIds.has(clipId)) {
          errors.push(`${prefix}: references unknown clip '${clipId}'`);
        }
      }
    }

    // Check files exist
    spinner.text = 'Checking files...';

    const romsDir = path.join(inputDir, 'roms');
    const statesDir = path.join(inputDir, 'states');

    for (const rom of requiredRoms) {
      const romPath = path.join(romsDir, rom);
      try {
        await fs.access(romPath);
      } catch {
        errors.push(`ROM file not found: roms/${rom}`);
      }
    }

    for (const state of requiredStates) {
      const statePath = path.join(statesDir, state);
      try {
        await fs.access(statePath);
      } catch {
        errors.push(`Save state file not found: states/${state}`);
      }
    }

    // Report validation results
    if (warnings.length > 0) {
      spinner.warn(chalk.yellow('Validation warnings:'));
      for (const warning of warnings) {
        console.log(chalk.yellow(`  - ${warning}`));
      }
    }

    if (errors.length > 0) {
      spinner.fail(chalk.red('Validation failed:'));
      for (const error of errors) {
        console.log(chalk.red(`  - ${error}`));
      }
      process.exit(1);
    }

    spinner.succeed(chalk.green(`Validated: ${manifest.clips.length} clips, ${manifest.playlists?.length || 0} playlists`));

    if (options.validateOnly) {
      console.log(chalk.green('\nValidation passed!'));
      return;
    }

    // Build ZIP bundle
    const outputPath = path.resolve(options.output);
    spinner.start(`Creating bundle: ${outputPath}`);

    const output = createWriteStream(outputPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    archive.pipe(output);

    // Add manifest
    archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });

    // Add ROMs
    for (const rom of requiredRoms) {
      const romPath = path.join(romsDir, rom);
      archive.file(romPath, { name: `roms/${rom}` });
    }

    // Add save states
    for (const state of requiredStates) {
      const statePath = path.join(statesDir, state);
      archive.file(statePath, { name: `states/${state}` });
    }

    await archive.finalize();

    await new Promise((resolve, reject) => {
      output.on('close', resolve);
      output.on('error', reject);
    });

    const stats = await fs.stat(outputPath);
    const sizeMB = (stats.size / 1024 / 1024).toFixed(2);

    spinner.succeed(chalk.green(`Bundle created: ${outputPath} (${sizeMB} MB)`));
    console.log('');
    console.log(chalk.cyan('Next steps:'));
    console.log(`  1. Open GameTok in your browser`);
    console.log(`  2. Click "Extra Tools" on the home page`);
    console.log(`  3. Select "Import Bundle" and choose ${chalk.yellow(path.basename(outputPath))}`);

  } catch (error) {
    spinner.fail(chalk.red('Build failed'));
    console.error(error.message);
    if (error.stack) console.error(error.stack);
    process.exit(1);
  }
}

/**
 * Detect system from file extension
 */
function detectSystem(filename) {
  const ext = path.extname(filename).toLowerCase();

  for (const [system, extensions] of Object.entries(SYSTEM_EXTENSIONS)) {
    if (extensions.includes(ext)) {
      return system;
    }
  }

  return 'snes'; // Default
}

/**
 * Format filename into title
 */
function formatTitle(filename) {
  return path.parse(filename).name
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
