# TAS-to-SaveState

Automated tool to convert BizHawk TAS files (.bk2) into EmulatorJS-compatible save states.

## How It Works

1. **Parse BK2** - Extracts frame-by-frame inputs from TASVideos BK2 files
2. **Run Core** - Uses libretro cores (same as EmulatorJS) to execute the game
3. **Capture States** - Saves states at target frame numbers
4. **Export** - Outputs .state files directly usable in EmulatorJS/GameTok

## Prerequisites

- Python 3.11+
- Libretro cores matching EmulatorJS (download from RetroArch)
- ROM files
- BK2 TAS files from TASVideos

## Installation

```bash
cd tools/tas-to-savestate
pip install -r requirements.txt
```

## Getting Cores

Download cores that match EmulatorJS from RetroArch:

| System | Core | Filename |
|--------|------|----------|
| NES | FCEUmm | fceumm_libretro.dll/so |
| SNES | Snes9x | snes9x_libretro.dll/so |
| Genesis | Genesis Plus GX | genesis_plus_gx_libretro.dll/so |
| GBA | mGBA | mgba_libretro.dll/so |
| N64 | Mupen64Plus-Next | mupen64plus_next_libretro.dll/so |

Place cores in the `cores/` directory.

## Usage

### 1. Create a Config File

```yaml
# configs/super_mario_world.yaml
game:
  name: "Super Mario World"
  system: snes
  rom: "Super Mario World.sfc"
  tas: "smw-any.bk2"
  fps: 60.098814

targets:
  - name: "yoshis_island_2"
    frame: 4500
  - name: "donut_plains_1"
    timestamp: "2:30"
  - name: "castle_1_boss"
    timestamp: "5:45"
```

### 2. Run Extraction

```bash
python -m src.main extract --config configs/super_mario_world.yaml
```

### 3. Find Your States

States are saved to `output/<game_name>/`:
```
output/super_mario_world/
  yoshis_island_2.state
  donut_plains_1.state
  castle_1_boss.state
```

## Finding TAS Files

1. Go to [TASVideos](https://tasvideos.org)
2. Search for your game
3. Download the .bk2 file
4. Note interesting timestamps from the YouTube encode
5. Add them to your config

## Supported Systems

- NES (fceumm)
- SNES (snes9x)
- Genesis/Mega Drive (genesis_plus_gx)
- Game Boy Advance (mgba)
- Game Boy / Color (gambatte)

More systems can be added by implementing input mappers in `src/systems/`.

## Troubleshooting

### "Core not found"
Download the correct libretro core and place in `cores/`

### "Desync after N frames"
BizHawk and libretro cores may have timing differences. Try:
- Using a different TAS for the same game
- Adjusting target frames slightly
- Using a different core if available

### "State doesn't load in EmulatorJS"
Ensure you're using the exact same core version as EmulatorJS uses.

## Architecture

```
src/
├── main.py           # CLI entry point
├── config.py         # YAML config parsing
├── bk2_parser.py     # BK2 archive extraction and input parsing
├── input_mapper.py   # BizHawk → libretro input translation
├── runner.py         # Core execution and state capture
└── systems/          # Per-system input mappings
    ├── nes.py
    ├── snes.py
    ├── genesis.py
    └── gba.py
```
