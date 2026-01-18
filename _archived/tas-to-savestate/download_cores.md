# Downloading Libretro Cores

This tool requires libretro cores that match what EmulatorJS uses. Here's how to get them:

## Option 1: From RetroArch (Recommended)

1. **Install RetroArch**: https://www.retroarch.com/
2. **Open RetroArch** and go to: `Main Menu → Online Updater → Core Updater`
3. **Download the cores you need** (see table below)
4. **Locate the cores**:
   - Windows: `%APPDATA%\RetroArch\cores\`
   - Linux: `~/.config/retroarch/cores/`
   - macOS: `~/Library/Application Support/RetroArch/cores/`
5. **Copy to this tool's `cores/` directory**

## Option 2: From Buildbot (Direct Download)

Cores are available at: https://buildbot.libretro.com/nightly/

- Windows: `windows/x86_64/latest/`
- Linux: `linux/x86_64/latest/`
- macOS: `apple/osx/x86_64/latest/` or `apple/osx/arm64/latest/`

## Required Cores

| System | Core Name | Filename |
|--------|-----------|----------|
| NES | FCEUmm | `fceumm_libretro.dll` |
| SNES | Snes9x | `snes9x_libretro.dll` |
| Genesis/MD | Genesis Plus GX | `genesis_plus_gx_libretro.dll` |
| GBA | mGBA | `mgba_libretro.dll` |
| GB/GBC | Gambatte | `gambatte_libretro.dll` |
| N64 | Mupen64Plus-Next | `mupen64plus_next_libretro.dll` |
| PS1 | PCSX ReARMed | `pcsx_rearmed_libretro.dll` |

**Note**: Replace `.dll` with `.so` (Linux) or `.dylib` (macOS) as appropriate.

## Matching EmulatorJS Cores

**IMPORTANT**: For save states to be compatible with EmulatorJS, you must use the
exact same core that EmulatorJS uses. The cores listed above are the defaults.

Check your GameTok `SYSTEM_CORES` constant in `src/utils/constants.ts` to confirm
which cores your app uses.

## Quick Check

After placing cores, verify with:

```bash
ls -la cores/
# Should show files like:
# fceumm_libretro.dll
# snes9x_libretro.dll
# genesis_plus_gx_libretro.dll
# etc.
```

## Troubleshooting

### "Core not found" error
- Ensure the core filename matches exactly (including `_libretro` suffix)
- Check file extension matches your OS

### "Failed to load core" error
- 32-bit vs 64-bit mismatch - ensure Python and core architecture match
- On Windows, you may need Visual C++ Redistributable

### Save states don't load in EmulatorJS
- Core version mismatch - try downloading the exact version EmulatorJS uses
- EmulatorJS CDN cores: `https://cdn.emulatorjs.org/stable/data/cores/`
