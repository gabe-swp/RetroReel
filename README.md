# RetroReel

A browser-based "TikTok for retro games" platform - experience curated gameplay clips from classic gaming systems in rapid succession.

## 🎮 Overview

RetroReel lets you discover retro games through bite-sized gameplay moments. Explore 10-60 second clips from your favorite classic systems, curated or randomized into playlists, all running directly in your browser.

### Core Features
- **Instant Clips**: 10-60 second gameplay segments from save states
- **Curated Playlists**: Create or enjoy pre-made clip sequences
- **Multiple Systems**: NES, SNES, Genesis, GBA, PS1, N64 (via browser emulation)
- **Zero Installation**: Everything runs client-side in your browser
- **Network Sync**: Optional Express server to sync ROMs and clips across devices
- **Full Controller Support**: Play with gamepads and keyboard

## 🛠️ Tech Stack

- **Frontend**: [SolidJS](https://www.solidjs.com/) - Fine-grained reactivity with minimal overhead
- **Emulation**: [EmulatorJS](https://emulatorjs.org/) - Retro system cores compiled to WebAssembly
- **Build Tool**: [Vite](https://vitejs.dev/) - Lightning-fast development and production builds
- **Language**: [TypeScript](https://www.typescriptlang.org/) - Type-safe JavaScript
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) - Utility-first CSS framework
- **Storage**: OPFS (Origin Private File System) + IndexedDB for client-side persistence

## 📋 Supported Systems

Priority systems for current release:

1. **NES** - Nintendo Entertainment System
2. **SNES** - Super Nintendo Entertainment System
3. **Genesis** - Sega Genesis / Mega Drive
4. **GBA** - Game Boy Advance
5. **PS1** - PlayStation 1
6. **N64** - Nintendo 64

## 🚀 Getting Started

### Prerequisites
- Node.js 16+ (LTS recommended)
- npm or yarn

### Installation

```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/RetroReel.git
cd RetroReel

# Install dependencies
npm install

# Start development servers (client + optional server)
npm run dev

# Or run separately
npm run dev:client  # Vite dev server on port 3000
npm run dev:server  # Express server on port 3001
```

### Production Build

```bash
# Build client only
npm run build

# Build client + server
npm run build:all

# Start production server
npm start
```

## 📁 Project Structure

```
src/
├── components/     # UI components (Player, Controls, Timer, etc.)
├── core/           # Core logic (EmulatorManager, ClipManager, PlaylistEngine)
├── storage/        # Data persistence (IndexedDB, OPFS helpers)
├── services/       # Server sync and API client
├── hooks/          # Reactive hooks (useEmulator, usePlaylist, useGamepad)
├── utils/          # Utilities and constants
├── types/          # TypeScript type definitions
└── App.tsx         # Root component

server/             # Optional Express server for network sync
├── src/
│   ├── index.ts
│   └── services/
│       └── metadata.ts
└── data/
    ├── roms/              # ROM files for syncing
    ├── save-states/       # Save state files for syncing
    └── *.json            # Metadata files

public/
├── cores/          # EmulatorJS WASM cores
└── assets/         # Static assets
```

## 🎯 Core Architecture

### Clip Management
- **ClipManager**: Handles loading, playing, and transitioning between clips
- **Pre-loading**: Next clip loads while current clip plays for smooth transitions
- **Worker Support**: Non-blocking state loading via Web Workers

### State Management
- Minimal, close-to-component state using SolidJS signals and stores
- Game state lives in the emulator, not in application state
- Reactive primitives handle UI updates efficiently

### Storage Strategy
- **OPFS**: Fast, efficient storage for large binary files (ROMs, save states)
- **IndexedDB**: Structured metadata storage with indexing (clips, playlists, preferences)

### Performance Targets
- <500ms clip transitions
- 60fps gameplay rendering
- Lazy-loaded emulation cores (load only when needed)

## 🎮 Playing Clips

1. **Browse Playlists**: Select a curated or random playlist
2. **Play**: Clips auto-play with configurable duration
3. **Control**: Use keyboard or gamepad to navigate and interact
4. **Create**: Build custom playlists by selecting individual clips

## 🔄 Server Sync (Optional)

RetroReel includes an optional Express server for syncing content across devices on your local network.

### Setup
1. Add ROMs to `server/data/roms/`
2. Add save states to `server/data/save-states/`
3. Configure metadata in `server/data/*.json`
4. Run `npm run dev` (includes server)
5. Use the "Server Sync" button in the app

## 📚 Development

### Code Quality
```bash
npm run lint        # ESLint
npm run type-check  # TypeScript type checking
npm run format      # Prettier formatting
```

### Testing
```bash
npm run test        # Run tests
npm run test:watch  # Watch mode
```

### Code Style

- **Indentation**: 2 spaces
- **Quotes**: Single quotes
- **Semicolons**: Required
- **Naming**:
  - `camelCase` for variables and functions
  - `PascalCase` for components, types, and interfaces
  - `UPPER_SNAKE_CASE` for constants
- **Files**:
  - Components: `PascalCase.tsx`
  - Utilities/hooks: `camelCase.ts`

## 🔐 Browser Compatibility

- **Primary**: Chromium browsers (Chrome, Edge, Brave) - best WASM performance
- **Secondary**: Firefox - full support with slightly reduced performance
- **Limited**: Safari iOS - RAM constraints may affect heavier systems

## ⚠️ Important Notes

- **ROMs Not Included**: This project does not include game ROMs. You must provide your own.
- **Save States**: Save states are stored locally in your browser and not synchronized to this repo.
- **CORS**: Ensure EmulatorJS cores are served from the same origin or with proper CORS headers.
- **SharedArrayBuffer**: Threading features require appropriate cross-origin headers.

## 📖 Documentation

For detailed guides, see the `docs/` directory:
- `emulator-setup.md` - EmulatorJS configuration
- `storage-guide.md` - OPFS and IndexedDB implementation
- `clip-creation.md` - How to create new clips

## 🤝 Contributing

Contributions are welcome! Please ensure:
1. Code passes linting and type checking
2. New features include appropriate tests
3. Follow the code style guidelines above
4. Create clear, atomic commits

## 📜 License

This project is licensed under the GNU General Public License v3 - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [EmulatorJS](https://emulatorjs.org/) - Retro system emulation in the browser
- [SolidJS](https://www.solidjs.com/) - Reactive JavaScript library
- [Vite](https://vitejs.dev/) - Build tool
- Retro gaming community for preserving and documenting classic games

## 📝 Project Status

**Phase**: MVP Implementation
- [x] Tech stack finalized
- [x] Storage layer (OPFS + IndexedDB)
- [x] EmulatorManager with gamepad support
- [x] Clip and Playlist management
- [x] Server sync infrastructure
- [ ] Production testing with actual ROMs
- [ ] Mobile-responsive touch controls
- [ ] Bidirectional sync

## 🔗 Resources

- [EmulatorJS Documentation](https://emulatorjs.org/docs/)
- [EmulatorJS GitHub](https://github.com/EmulatorJS/EmulatorJS)
- [Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API)
- [Origin Private File System](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API)
- [SolidJS Documentation](https://docs.solidjs.com/)
