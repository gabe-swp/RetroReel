import { Component, Show, createSignal } from 'solid-js';
import { storeRom, storeSaveState } from '@/storage/opfs';
import { saveClip, saveRomMetadata, saveSaveStateMetadata, savePlaylist } from '@/storage/db';
import type { System, Clip, Playlist, StoredRom, StoredSaveState } from '@/types';

interface ExtraToolsProps {
  onImportComplete?: () => void;
  onClose: () => void;
}

interface ManifestClip {
  id: string;
  rom: string;
  state: string;
  title: string;
  gameName: string;
  system: System;
  duration: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  tags?: string[];
  description?: string;
}

interface ManifestPlaylist {
  id: string;
  name: string;
  description?: string;
  clipIds: string[];
  mode: 'curated' | 'random';
}

interface ImportManifest {
  version: string;
  clips: ManifestClip[];
  playlists?: ManifestPlaylist[];
}

const ExtraTools: Component<ExtraToolsProps> = (props) => {
  const [activeTab, setActiveTab] = createSignal<'import' | 'tools' | 'guide'>('tools');
  const [importing, setImporting] = createSignal(false);
  const [importProgress, setImportProgress] = createSignal<string>('');
  const [importError, setImportError] = createSignal<string | null>(null);
  const [importSuccess, setImportSuccess] = createSignal<{ clips: number; playlists: number } | null>(null);

  async function handleBundleImport(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    setImporting(true);
    setImportError(null);
    setImportSuccess(null);
    setImportProgress('Reading ZIP file...');

    try {
      // Use native ZIP extraction via Response + Blob
      const zipData = await file.arrayBuffer();

      // We'll use a simple approach: extract using the browser's native capabilities
      // via the File System Access API or by parsing the ZIP manually
      const { entries, getEntry } = await parseZip(zipData);

      // Find and parse manifest
      setImportProgress('Parsing manifest...');
      const manifestEntry = entries.find(e => e.name === 'manifest.json');
      if (!manifestEntry) {
        throw new Error('manifest.json not found in ZIP');
      }

      const manifestData = await getEntry(manifestEntry);
      const manifest: ImportManifest = JSON.parse(new TextDecoder().decode(manifestData));

      if (!manifest.clips || !Array.isArray(manifest.clips)) {
        throw new Error('Invalid manifest: clips array required');
      }

      // Track imported ROMs to avoid duplicates
      const importedRoms = new Map<string, string>(); // filename -> id
      let clipsImported = 0;
      let playlistsImported = 0;

      // Import each clip
      for (const [index, clip] of manifest.clips.entries()) {
        setImportProgress(`Importing clip ${index + 1}/${manifest.clips.length}: ${clip.title}`);

        // Import ROM if not already imported
        if (!importedRoms.has(clip.rom)) {
          const romEntry = entries.find(e => e.name === `roms/${clip.rom}`);
          if (!romEntry) {
            throw new Error(`ROM file not found in ZIP: roms/${clip.rom}`);
          }

          const romData = await getEntry(romEntry);
          await storeRom(clip.rom, romData.buffer as ArrayBuffer);

          const romMetadata: StoredRom = {
            id: crypto.randomUUID(),
            fileName: clip.rom,
            displayName: clip.gameName,
            system: clip.system,
            sizeBytes: romData.byteLength,
            addedAt: new Date().toISOString(),
          };
          await saveRomMetadata(romMetadata);
          importedRoms.set(clip.rom, romMetadata.id);
        }

        // Import save state
        const stateEntry = entries.find(e => e.name === `states/${clip.state}`);
        if (!stateEntry) {
          throw new Error(`Save state not found in ZIP: states/${clip.state}`);
        }

        const stateData = await getEntry(stateEntry);
        await storeSaveState(clip.state, stateData.buffer as ArrayBuffer);

        // Create clip record
        const clipRecord: Clip = {
          id: clip.id,
          gameId: importedRoms.get(clip.rom) || clip.rom,
          system: clip.system,
          title: clip.title,
          description: clip.description,
          gameName: clip.gameName,
          romFileName: clip.rom,
          saveStateFileName: clip.state,
          durationSeconds: clip.duration,
          difficulty: clip.difficulty,
          tags: clip.tags,
          createdAt: new Date().toISOString(),
        };
        await saveClip(clipRecord);

        // Save save state metadata
        const stateMetadata: StoredSaveState = {
          id: crypto.randomUUID(),
          clipId: clip.id,
          fileName: clip.state,
          system: clip.system,
          sizeBytes: stateData.byteLength,
          addedAt: new Date().toISOString(),
          romFileName: clip.rom,
        };
        await saveSaveStateMetadata(stateMetadata);

        clipsImported++;
      }

      // Import playlists
      if (manifest.playlists) {
        for (const playlist of manifest.playlists) {
          setImportProgress(`Creating playlist: ${playlist.name}`);

          const playlistRecord: Playlist = {
            id: playlist.id,
            name: playlist.name,
            description: playlist.description,
            clipIds: playlist.clipIds,
            mode: playlist.mode,
            createdAt: new Date().toISOString(),
          };
          await savePlaylist(playlistRecord);
          playlistsImported++;
        }
      }

      setImportSuccess({ clips: clipsImported, playlists: playlistsImported });
      setImportProgress('');
      props.onImportComplete?.();

    } catch (error) {
      console.error('Import failed:', error);
      setImportError(error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setImporting(false);
      // Reset input
      input.value = '';
    }
  }

  function downloadCliTool() {
    // Create the CLI tool instructions as a downloadable file
    const instructions = `# GameTok CLI Import Tool

## Quick Install

\`\`\`bash
# Navigate to where you want to create your clips folder
cd ~/Documents

# Create and initialize a new import folder
npx gametok-import@latest init my-clips

# This creates:
# my-clips/
# ├── manifest.json  (edit this with your clips)
# ├── roms/          (put ROM files here)
# └── states/        (put save states here)
\`\`\`

## Usage

### 1. Add your files
- Put ROM files in the \`roms/\` folder
- Put save state files (.state) in the \`states/\` folder

### 2. Edit manifest.json
Define your clips and playlists in the manifest.

### 3. Build the import bundle
\`\`\`bash
cd my-clips
npx gametok-import@latest build . -o my-clips.zip
\`\`\`

### 4. Import into GameTok
1. Open GameTok in your browser
2. Click "Extra Tools" on the home page
3. Go to "Import" tab
4. Select your .zip file

## Commands

\`\`\`bash
# Initialize template folder
npx gametok-import init <directory>

# Scan folder and auto-generate manifest
npx gametok-import scan <directory>

# Build import bundle
npx gametok-import build <directory> -o output.zip

# Validate only (no build)
npx gametok-import build <directory> --validate-only
\`\`\`

## Manifest Format

\`\`\`json
{
  "version": "1.0",
  "clips": [
    {
      "id": "unique-id",
      "rom": "game.sfc",
      "state": "clip.state",
      "title": "Clip Title",
      "gameName": "Game Name",
      "system": "snes",
      "duration": 15,
      "difficulty": "easy",
      "tags": ["tag1", "tag2"]
    }
  ],
  "playlists": [
    {
      "id": "playlist-id",
      "name": "Playlist Name",
      "clipIds": ["clip-1", "clip-2"],
      "mode": "curated"
    }
  ]
}
\`\`\`

## Supported Systems

nes, snes, gb, gbc, gba, n64, nds, genesis, segaMS, segaGG,
segaCD, sega32x, saturn, psx, pce, atari2600, atari7800, lynx
`;

    const blob = new Blob([instructions], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gametok-cli-instructions.md';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      class="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
      onClick={() => props.onClose()}
    >
      <div
        class="bg-gt-surface rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div class="flex items-center justify-between p-4 border-b border-white/10">
          <h2 class="text-xl font-bold">Extra Tools</h2>
          <button
            class="p-2 rounded-lg hover:bg-white/10 transition-colors"
            onClick={() => props.onClose()}
          >
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        {/* Tabs */}
        <div class="flex border-b border-white/10">
          <button
            class={`flex-1 py-3 text-sm font-medium transition-colors ${
              activeTab() === 'tools' ? 'text-gt-accent border-b-2 border-gt-accent' : 'text-white/60 hover:text-white'
            }`}
            onClick={() => setActiveTab('tools')}
          >
            CLI Tools
          </button>
          <button
            class={`flex-1 py-3 text-sm font-medium transition-colors ${
              activeTab() === 'import' ? 'text-gt-accent border-b-2 border-gt-accent' : 'text-white/60 hover:text-white'
            }`}
            onClick={() => setActiveTab('import')}
          >
            Import Bundle
          </button>
          <button
            class={`flex-1 py-3 text-sm font-medium transition-colors ${
              activeTab() === 'guide' ? 'text-gt-accent border-b-2 border-gt-accent' : 'text-white/60 hover:text-white'
            }`}
            onClick={() => setActiveTab('guide')}
          >
            Clip Guide
          </button>
        </div>

        {/* Content */}
        <div class="flex-1 overflow-y-auto p-4">
          {/* Tools Tab */}
          <Show when={activeTab() === 'tools'}>
            <div class="space-y-6">
              <div class="glass rounded-xl p-4">
                <h3 class="font-semibold mb-2 flex items-center gap-2">
                  <svg class="w-5 h-5 text-gt-primary" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z" />
                  </svg>
                  CLI Import Tool
                </h3>
                <p class="text-sm text-white/60 mb-4">
                  Batch import ROMs and save states using our command-line tool.
                  Perfect for importing multiple clips at once.
                </p>

                <div class="bg-black/30 rounded-lg p-3 font-mono text-sm mb-4 overflow-x-auto">
                  <code class="text-gt-accent">npx gametok-import init my-clips</code>
                </div>

                <button
                  class="w-full py-2 px-4 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors flex items-center justify-center gap-2"
                  onClick={downloadCliTool}
                >
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                  </svg>
                  Download Instructions
                </button>
              </div>

              <div class="glass rounded-xl p-4">
                <h3 class="font-semibold mb-2 flex items-center gap-2">
                  <svg class="w-5 h-5 text-gt-secondary" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                  </svg>
                  Quick Start
                </h3>
                <ol class="text-sm text-white/70 space-y-2 list-decimal list-inside">
                  <li>Install Node.js 18+ if you haven't already</li>
                  <li>Run <code class="bg-black/30 px-1 rounded">npx gametok-import init my-clips</code></li>
                  <li>Add your ROM files to <code class="bg-black/30 px-1 rounded">my-clips/roms/</code></li>
                  <li>Add save states to <code class="bg-black/30 px-1 rounded">my-clips/states/</code></li>
                  <li>Edit <code class="bg-black/30 px-1 rounded">manifest.json</code> with clip details</li>
                  <li>Run <code class="bg-black/30 px-1 rounded">npx gametok-import build my-clips</code></li>
                  <li>Import the generated ZIP in the "Import Bundle" tab</li>
                </ol>
              </div>
            </div>
          </Show>

          {/* Import Tab */}
          <Show when={activeTab() === 'import'}>
            <div class="space-y-6">
              <div class="glass rounded-xl p-4">
                <h3 class="font-semibold mb-2">Import Bundle</h3>
                <p class="text-sm text-white/60 mb-4">
                  Import a ZIP bundle created by the CLI tool. The bundle should contain
                  a manifest.json, ROMs, and save states.
                </p>

                <Show when={!importing()}>
                  <label class="block">
                    <div class="border-2 border-dashed border-white/20 rounded-xl p-8 text-center hover:border-gt-primary/50 transition-colors cursor-pointer">
                      <svg class="w-12 h-12 mx-auto mb-3 text-white/40" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
                      </svg>
                      <p class="text-white/60 mb-1">Click to select or drag & drop</p>
                      <p class="text-sm text-white/40">.zip bundle file</p>
                    </div>
                    <input
                      type="file"
                      accept=".zip"
                      class="hidden"
                      onChange={handleBundleImport}
                    />
                  </label>
                </Show>

                <Show when={importing()}>
                  <div class="text-center py-8">
                    <div class="spinner mx-auto mb-4" />
                    <p class="text-white/60">{importProgress()}</p>
                  </div>
                </Show>

                <Show when={importError()}>
                  <div class="mt-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg">
                    <p class="text-red-400 text-sm">{importError()}</p>
                  </div>
                </Show>

                <Show when={importSuccess()}>
                  <div class="mt-4 p-3 bg-green-500/20 border border-green-500/50 rounded-lg">
                    <p class="text-green-400 text-sm">
                      Successfully imported {importSuccess()!.clips} clips
                      {importSuccess()!.playlists > 0 && ` and ${importSuccess()!.playlists} playlists`}!
                    </p>
                  </div>
                </Show>
              </div>

              <div class="text-sm text-white/40">
                <p class="font-medium mb-1">Expected bundle structure:</p>
                <pre class="bg-black/30 rounded-lg p-3 overflow-x-auto">
{`bundle.zip
├── manifest.json
├── roms/
│   └── game.sfc
└── states/
    └── clip.state`}
                </pre>
              </div>
            </div>
          </Show>

          {/* Guide Tab */}
          <Show when={activeTab() === 'guide'}>
            <div class="space-y-6">
              <div class="glass rounded-xl p-4">
                <h3 class="font-semibold mb-2 flex items-center gap-2">
                  <svg class="w-5 h-5 text-gt-accent" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z" />
                  </svg>
                  SNES Clip Creation Guide
                </h3>
                <p class="text-sm text-white/60 mb-4">
                  A comprehensive guide with cheat codes and shortcuts for quickly
                  reaching interesting gameplay moments in popular SNES games.
                </p>

                <div class="space-y-3 text-sm">
                  <div class="flex items-center gap-3 p-2 bg-black/20 rounded-lg">
                    <span class="system-badge snes">SNES</span>
                    <span>Super Mario World</span>
                  </div>
                  <div class="flex items-center gap-3 p-2 bg-black/20 rounded-lg">
                    <span class="system-badge snes">SNES</span>
                    <span>The Legend of Zelda: A Link to the Past</span>
                  </div>
                  <div class="flex items-center gap-3 p-2 bg-black/20 rounded-lg">
                    <span class="system-badge snes">SNES</span>
                    <span>Super Metroid</span>
                  </div>
                  <div class="flex items-center gap-3 p-2 bg-black/20 rounded-lg">
                    <span class="system-badge snes">SNES</span>
                    <span>Street Fighter II Turbo</span>
                  </div>
                  <div class="flex items-center gap-3 p-2 bg-black/20 rounded-lg">
                    <span class="system-badge snes">SNES</span>
                    <span>Donkey Kong Country</span>
                  </div>
                </div>

                <div class="mt-4 p-3 bg-black/30 rounded-lg">
                  <p class="text-xs text-white/50 mb-2">Includes:</p>
                  <ul class="text-sm text-white/70 space-y-1">
                    <li>• Game Genie & Pro Action Replay codes</li>
                    <li>• Level select & warp shortcuts</li>
                    <li>• Suggested clip moments per game</li>
                    <li>• RetroArch setup instructions</li>
                  </ul>
                </div>

                <a
                  href="/docs/snes-clip-creation-guide.md"
                  target="_blank"
                  class="mt-4 w-full py-2 px-4 bg-gt-accent rounded-lg hover:bg-gt-accent/80 transition-colors flex items-center justify-center gap-2 text-gt-dark font-medium"
                >
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" />
                  </svg>
                  View Guide
                </a>
              </div>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
};

/**
 * Simple ZIP parser for browser
 * Parses ZIP file and extracts entries
 */
async function parseZip(data: ArrayBuffer): Promise<{
  entries: Array<{ name: string; compressedSize: number; uncompressedSize: number; offset: number }>;
  getEntry: (entry: { name: string; offset: number; compressedSize: number; uncompressedSize: number }) => Promise<Uint8Array>;
}> {
  const view = new DataView(data);
  const entries: Array<{
    name: string;
    compressedSize: number;
    uncompressedSize: number;
    offset: number;
    compressionMethod: number;
  }> = [];

  // Find end of central directory
  let eocdOffset = data.byteLength - 22;
  while (eocdOffset >= 0) {
    if (view.getUint32(eocdOffset, true) === 0x06054b50) {
      break;
    }
    eocdOffset--;
  }

  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP file: EOCD not found');
  }

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const cdEntries = view.getUint16(eocdOffset + 10, true);

  // Read central directory
  let offset = cdOffset;
  for (let i = 0; i < cdEntries; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP file: bad central directory');
    }

    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const nameBytes = new Uint8Array(data, offset + 46, nameLength);
    const name = new TextDecoder().decode(nameBytes);

    entries.push({
      name,
      compressedSize,
      uncompressedSize,
      offset: localHeaderOffset,
      compressionMethod,
    });

    offset += 46 + nameLength + extraLength + commentLength;
  }

  async function getEntry(entry: {
    name: string;
    offset: number;
    compressedSize: number;
    uncompressedSize: number;
    compressionMethod?: number;
  }): Promise<Uint8Array> {
    // Read local file header
    const localOffset = entry.offset;
    if (view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid local header for ${entry.name}`);
    }

    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;

    const compressedData = new Uint8Array(data, dataOffset, entry.compressedSize);

    // Find the entry in our list to get compression method
    const fullEntry = entries.find(e => e.name === entry.name);
    const compressionMethod = fullEntry?.compressionMethod ?? 0;

    if (compressionMethod === 0) {
      // Stored (no compression)
      return compressedData;
    } else if (compressionMethod === 8) {
      // Deflate
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const reader = ds.readable.getReader();

      writer.write(compressedData);
      writer.close();

      const chunks: Uint8Array[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }

      const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const result = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
      }

      return result;
    } else {
      throw new Error(`Unsupported compression method: ${compressionMethod}`);
    }
  }

  return { entries, getEntry };
}

export default ExtraTools;
