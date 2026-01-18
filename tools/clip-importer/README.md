# GameTok Clip Importer CLI

A command-line tool for batch importing ROMs and save states into GameTok.

## Installation

The tool runs via `npx` - no installation required:

```bash
npx gametok-import --help
```

Or install globally:

```bash
npm install -g gametok-clip-importer
gametok-import --help
```

## Quick Start

### 1. Create a new import folder

```bash
npx gametok-import init my-clips
```

This creates:
```
my-clips/
├── manifest.json     # Clip definitions (edit this!)
├── roms/             # Put ROM files here
├── states/           # Put save state files here
└── README.md         # Help file
```

### 2. Add your files

- Copy ROM files (`.sfc`, `.nes`, `.gba`, etc.) to `my-clips/roms/`
- Copy save state files (`.state`) to `my-clips/states/`

### 3. Edit the manifest

Edit `manifest.json` to define your clips:

```json
{
  "version": "1.0",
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
      "tags": ["platformer", "classic"]
    }
  ],
  "playlists": [
    {
      "id": "snes-classics",
      "name": "SNES Classics",
      "clipIds": ["smw-yoshi-intro"],
      "mode": "curated"
    }
  ]
}
```

### 4. Build the import bundle

```bash
cd my-clips
npx gametok-import build . -o my-clips.zip
```

### 5. Import into GameTok

1. Open GameTok in your browser
2. Click **"Extra Tools"** on the home page
3. Go to the **"Import Bundle"** tab
4. Select your `.zip` file

## Commands

### `init <directory>`

Create a template folder structure with example manifest.

```bash
npx gametok-import init my-clips
```

### `build <input> [options]`

Build an import bundle from a manifest.

```bash
npx gametok-import build ./my-clips -o bundle.zip
```

Options:
- `-o, --output <file>` - Output ZIP filename (default: `gametok-import.zip`)
- `--validate-only` - Only validate, don't create bundle

### `scan <directory> [options]`

Scan a folder and auto-generate a manifest. Useful for quickly setting up clips when you have many save states.

```bash
npx gametok-import scan ./my-clips -o manifest.json
```

Options:
- `-o, --output <file>` - Output manifest filename (default: `manifest.json`)
- `-d, --duration <seconds>` - Default clip duration (default: `15`)

## Manifest Reference

### Clip Fields

| Field | Required | Type | Description |
|-------|----------|------|-------------|
| `id` | Yes | string | Unique identifier |
| `rom` | Yes | string | ROM filename in `roms/` |
| `state` | Yes | string | Save state filename in `states/` |
| `title` | Yes | string | Display title |
| `gameName` | Yes | string | Game name |
| `system` | Yes | string | System identifier (see below) |
| `duration` | Yes | number | Duration in seconds (5-120) |
| `difficulty` | No | string | `easy`, `medium`, or `hard` |
| `tags` | No | string[] | Tags for filtering |
| `description` | No | string | Clip description |

### Playlist Fields

| Field | Required | Type | Description |
|-------|----------|------|-------------|
| `id` | Yes | string | Unique identifier |
| `name` | Yes | string | Display name |
| `clipIds` | Yes | string[] | Array of clip IDs |
| `mode` | Yes | string | `curated` or `random` |
| `description` | No | string | Playlist description |

### Supported Systems

| ID | System |
|----|--------|
| `nes` | Nintendo Entertainment System |
| `snes` | Super Nintendo |
| `gb` | Game Boy |
| `gbc` | Game Boy Color |
| `gba` | Game Boy Advance |
| `n64` | Nintendo 64 |
| `nds` | Nintendo DS |
| `genesis` | Sega Genesis / Mega Drive |
| `segaMS` | Sega Master System |
| `segaGG` | Sega Game Gear |
| `segaCD` | Sega CD |
| `sega32x` | Sega 32X |
| `saturn` | Sega Saturn |
| `psx` | PlayStation |
| `pce` | TurboGrafx-16 / PC Engine |
| `atari2600` | Atari 2600 |
| `atari7800` | Atari 7800 |
| `lynx` | Atari Lynx |

## Creating Save States

GameTok uses EmulatorJS with RetroArch cores. For best compatibility, create save states using:

1. **RetroArch** with the appropriate core (e.g., `snes9x` for SNES)
2. **EmulatorJS** directly (via the Clip Editor in GameTok)

### RetroArch Workflow

1. Load your ROM in RetroArch with the correct core
2. Play to an interesting moment
3. Press **F2** to save state
4. Find the `.state` file in RetroArch's `states/` folder
5. Copy to your import folder

### Quick Tips

- Use cheat codes to skip to interesting moments faster
- See `docs/snes-clip-creation-guide.md` for SNES-specific cheats and shortcuts
- Target 15-30 second clips for best user experience
- Choose moments with immediate action (boss fights, iconic scenes)

## Example: Batch Import Workflow

```bash
# 1. Create folder
npx gametok-import init snes-collection

# 2. Add files
cp ~/roms/snes/*.sfc snes-collection/roms/
cp ~/states/snes/*.state snes-collection/states/

# 3. Auto-generate manifest
npx gametok-import scan snes-collection

# 4. Edit manifest (add proper titles, descriptions, tags)
code snes-collection/manifest.json

# 5. Validate
npx gametok-import build snes-collection --validate-only

# 6. Build bundle
npx gametok-import build snes-collection -o snes-collection.zip

# 7. Import in browser via Extra Tools > Import Bundle
```

## Troubleshooting

### "ROM file not found"

Ensure the ROM filename in your manifest matches exactly (case-sensitive) with the file in `roms/`.

### "Save state not found"

Ensure the save state filename in your manifest matches exactly with the file in `states/`.

### "Invalid system"

Use one of the supported system IDs listed above.

### Save states not loading in GameTok

- Ensure save states were created with a compatible emulator (RetroArch/snes9x)
- ZSNES save states are NOT compatible
- Save states from different emulator versions may not work

## License

MIT
