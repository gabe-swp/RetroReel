# GameTok - Game Taster Platform

## Project Overview

GameTok is a browser-based "TikTok for retro games" platform. Users experience curated "clips" - timed segments of different games loaded from save states - in rapid succession. Think of it as gaming discovery through bite-sized gameplay moments.

### Core Concept
- **Clips**: 10-60 second gameplay segments from specific save states
- **Playlists**: Curated or randomized sequences of clips
- **Systems**: NES, SNES, Genesis, GBA, PS1, N64 (via browser emulation)
- **Client-hosted**: Everything runs locally in the browser

## Tech Stack

- **Frontend**: SolidJS (fine-grained reactivity, ~7KB runtime)
- **Emulation**: EmulatorJS (RetroArch compiled to WebAssembly)
- **Build Tool**: Vite
- **Language**: TypeScript
- **Storage**:
  - OPFS (Origin Private File System) for ROMs and save states
  - IndexedDB for metadata, playlists, and preferences
- **Styling**: Tailwind CSS (utility-first, purged for production)

## MVP Target Systems

Priority systems for initial release (in order of complexity):
1. **NES** - Nintendo Entertainment System (~50-100KB states)
2. **SNES** - Super Nintendo (~200-500KB states)
3. **Genesis** - Sega Genesis/Mega Drive (~200-400KB states)
4. **GBA** - Game Boy Advance (~300-700KB states)
5. **PS1** - PlayStation 1 (~2-5MB states) - Note: heavier, may impact mobile

## Directory Structure

```
src/
├── components/     # UI components (GameCanvas, Overlay, Timer, Controls, SyncManager)
├── core/           # Core logic (EmulatorManager, ClipManager, PlaylistEngine)
├── storage/        # Data layer (IndexedDB, OPFS helpers)
├── services/       # Server sync (apiClient, syncService)
├── hooks/          # Reactive hooks (useEmulator, usePlaylist, useGamepad)
├── utils/          # Utilities and constants
├── types/          # TypeScript type definitions
└── App.tsx         # Root component

server/             # Express server for remote sync
├── src/
│   ├── index.ts           # Express app with API routes
│   └── services/
│       └── metadata.ts    # Read JSON files, list ROM/state files
└── data/
    ├── roms/              # ROM files to sync
    ├── save-states/       # Save state files to sync
    ├── roms.json          # ROM metadata
    ├── clips.json         # Clip definitions
    ├── save-states.json   # Save state metadata
    └── playlists.json     # Playlist definitions

public/
├── cores/          # EmulatorJS WASM cores
└── assets/         # Static assets
```

## Common Commands

```bash
# Development
npm run dev         # Start both Vite + server (recommended)
npm run dev:client  # Start Vite only (port 3000)
npm run dev:server  # Start server only (port 3001)

# Building
npm run build       # Build client only
npm run build:all   # Build client + server
npm run start       # Run production server (serves built client)

# Code Quality
npm run lint        # Run ESLint
npm run type-check  # TypeScript type checking
npm run format      # Format with Prettier

# Testing
npm run test        # Run tests
npm run test:watch  # Run tests in watch mode
```

## Code Style

- **Indentation**: 2 spaces
- **Quotes**: Single quotes for strings
- **Semicolons**: Required
- **Naming**:
  - `camelCase` for variables and functions
  - `PascalCase` for components, classes, types, and interfaces
  - `UPPER_SNAKE_CASE` for constants
- **File naming**:
  - Components: `PascalCase.tsx`
  - Utilities/hooks: `camelCase.ts`
  - Types: `types.ts` or `*.types.ts`

## Key Architecture Patterns

### Emulation Management
- EmulatorJS cores are loaded on-demand, not all at once
- Save states are pre-loaded for the next clip while current clip plays
- Use Web Workers for non-blocking state loading
- Core instances are pooled and reused when possible

### State Management
- Keep app state minimal and close to components
- Use reactive primitives (signals/stores) for UI state
- Game state lives in the emulator, not in app state

### Storage Strategy
- **OPFS**: Binary files (ROMs, save states) - fastest for large files
- **IndexedDB**: Structured data (clips, playlists, preferences) - supports indexing

### Clip Transitions
- Target <500ms transition between clips
- Pre-load mechanism: while clip N plays, load clip N+1
- Graceful fallback if pre-load fails

## Data Models

```typescript
// Core data structures - see src/types/ for full definitions

interface Clip {
  id: string;
  gameId: string;
  system: 'nes' | 'snes' | 'genesis' | 'gba' | 'psx' | 'n64';
  title: string;
  romPath: string;           // OPFS path
  saveStatePath: string;     // OPFS path
  durationSeconds: number;   // 10-60 typically
}

interface Playlist {
  id: string;
  name: string;
  clipIds: string[];
  mode: 'curated' | 'random';
}
```

## Browser Compatibility

- **Primary**: Chromium browsers (Chrome, Edge, Brave) - best WASM performance
- **Secondary**: Firefox - works with reduced performance
- **Limited**: Safari iOS - RAM limitations (~265MB) prevent heavier systems
- **Note**: iOS 18.2+ has additional emulation restrictions

## Performance Guidelines

- Keep bundle size minimal - lazy load cores
- Use `requestAnimationFrame` for rendering loops
- Avoid layout thrashing - batch DOM updates
- Profile with Chrome DevTools for bottlenecks
- Target 60fps during gameplay, smooth transitions

## EmulatorJS Integration

EmulatorJS configuration lives in `src/core/EmulatorManager.ts`. Key options:
- `EJS_core`: System core to load
- `EJS_gameUrl`: ROM file URL/blob
- `EJS_loadStateURL`: Save state to load on start
- `EJS_threads`: Enable threading for better performance

See [EmulatorJS docs](https://emulatorjs.org/docs/) for full options.

## Development Workflow

1. Create feature branch from `main`
2. Make changes with clear, atomic commits
3. Run `npm run lint && npm run type-check` before committing
4. Test in Chrome and Firefox
5. Create PR with description of changes

## Testing Strategy

- Unit tests for core logic (ClipManager, PlaylistEngine)
- Integration tests for storage layer
- Manual testing for emulation (automated testing is complex)
- Test clips from different systems

## Common Gotchas

1. **CORS with EmulatorJS**: Cores must be served from same origin or with proper CORS headers
2. **SharedArrayBuffer**: Required for threading, needs `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers
3. **OPFS in dev**: May behave differently than production, test both
4. **Save state format**: Different between EmulatorJS versions - pin version
5. **iOS RAM limits**: Avoid loading N64/PS1 cores on iOS Safari

## Task-Specific Documentation

For detailed guides, see:
- `@docs/emulator-setup.md` - EmulatorJS configuration and core management
- `@docs/storage-guide.md` - OPFS and IndexedDB implementation details
- `@docs/clip-creation.md` - How to create and add new clips

## Server Sync

GameTok includes an Express server for syncing ROMs and clips across devices on your local network.

### How It Works
1. Server stores ROMs and save states in `server/data/`
2. Metadata defined in JSON files (`roms.json`, `clips.json`, etc.)
3. Browser fetches manifest, downloads missing files to OPFS
4. "Server Sync" button on home screen shows connection status (green=connected, red=offline)

### Adding Content to Server
1. Put ROM files in `server/data/roms/`
2. Put save state files in `server/data/save-states/`
3. Edit `server/data/roms.json`:
```json
[
  {
    "id": "rom_123",
    "fileName": "Game.nes",
    "displayName": "My Game",
    "system": "nes",
    "sizeBytes": 40976,
    "addedAt": "2024-01-15T10:00:00Z"
  }
]
```
4. Similarly populate `clips.json`, `save-states.json`, `playlists.json`

### Server API Endpoints
- `GET /api/health` - Health check
- `GET /api/sync/manifest` - Full metadata for sync
- `GET /api/roms` - List ROMs
- `GET /api/clips` - List clips
- `GET /data/roms/:fileName` - Download ROM file
- `GET /data/save-states/:fileName` - Download save state

### Reset & Re-Sync
The SyncManager UI includes a "Reset" button that clears all local browser storage (OPFS + IndexedDB) and re-downloads everything from the server.

## Project Status

**Current Phase**: MVP Complete - Ready for Testing
- [x] Tech stack finalized (SolidJS + EmulatorJS + Tailwind + Vite)
- [x] Project scaffolded (TypeScript, ESLint, Prettier configured)
- [x] Storage layer (OPFS + IndexedDB) implemented
- [x] EmulatorManager with full gamepad support
- [x] ClipManager and PlaylistEngine implemented
- [x] UI components (Player, Overlay, Timer, Controls)
- [x] ROM Importer with auto-detection (drag & drop)
- [x] Clip Editor for creating clips from ROMs
- [x] Complete controller/gamepad support
- [x] Playlist creation/editing UI (create, edit, delete, reorder clips)
- [x] Server sync for remote access (Express server + SyncManager UI)
- [ ] Test with actual ROMs and save states
- [ ] Mobile-responsive touch controls
- [ ] Bidirectional sync (upload clips from browser to server)

## Links & Resources

- [EmulatorJS Documentation](https://emulatorjs.org/docs/)
- [EmulatorJS GitHub](https://github.com/EmulatorJS/EmulatorJS)
- [Nostalgist.js](https://nostalgist.js.org/) (alternative emulation wrapper)
- [Gamepad API MDN](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API)
- [OPFS MDN](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system)
