# GameTok - Game Taster Platform
## Project Plan & Technical Analysis

---

## 1. Executive Summary

**GameTok** is a "TikTok for retro games" - a browser-based platform where users experience curated "clips" of different games in rapid succession. Each clip is a timed segment from a specific save state, allowing users to taste various games from different systems (NES, SNES, Genesis, GBA, PS1, etc.) in a continuous, engaging flow.

### Core Value Proposition
- **Discovery**: Help users discover games they've never played
- **Nostalgia**: Quick hits of memorable gaming moments
- **Engagement**: Swipe-through gameplay keeps users engaged
- **Accessibility**: Browser-based, no installation required

---

## 2. Technical Requirements

### Must Have (MVP)
- [ ] Browser-based emulation for multiple systems (NES, SNES, Genesis, GBA)
- [ ] Save state loading/management
- [ ] Playlist system with timed clips
- [ ] Controller support (Gamepad API)
- [ ] Responsive canvas/screen output
- [ ] Timer-based clip transitions
- [ ] Local ROM/save state storage

### Should Have (Phase 2)
- [ ] PS1/N64 support (heavier systems)
- [ ] Random playlist pools
- [ ] Clip metadata management (game name, description, difficulty)
- [ ] User preferences/history
- [ ] Skip/replay controls
- [ ] Mobile-responsive touch controls

### Could Have (Phase 3)
- [ ] Multiplayer synchronized "play rooms"
- [ ] Clip creation/editor tool
- [ ] User-generated playlists
- [ ] Social features (sharing, reactions)
- [ ] Leaderboards for challenge clips

---

## 3. Technical Architecture Analysis

### 3.1 Emulation Layer Options

#### **Option A: EmulatorJS** ⭐ RECOMMENDED
- **What**: RetroArch compiled to WebAssembly via Emscripten
- **Pros**:
  - Supports 40+ systems (NES, SNES, Genesis, GBA, PS1, N64, etc.)
  - Well-documented, active development
  - Built-in save state support with URL loading
  - Threading support for performance
  - Gamepad API integration
  - Large community
- **Cons**:
  - Heavier bundle size (~2-5MB per core)
  - Less programmatic control out-of-the-box
  - UI is opinionated (needs customization)
- **Performance**: Chromium browsers optimal, Firefox works with reduced performance
- **Save State Speed**: Near-instant loading from IndexedDB/URL

#### **Option B: Nostalgist.js**
- **What**: Lightweight wrapper around RetroArch cores, designed for programmatic control
- **Pros**:
  - Designed for embedding/automation
  - Clean API for save states, ROM loading
  - Lower overhead than full EmulatorJS
  - Good for custom UIs
- **Cons**:
  - Smaller community
  - Fewer systems supported
  - Less documentation
- **Best For**: If heavy customization is needed

#### **Option C: Webretro**
- **What**: RetroArch ported to WebAssembly
- **Pros**:
  - Direct RetroArch experience
  - Cloud storage integration (Google Drive, Dropbox)
  - All libretro cores potentially available
- **Cons**:
  - More complex to customize
  - Designed as standalone player, not embeddable library
- **Best For**: Full RetroArch experience needs

#### **Option D: Individual Emulators**
- **What**: Standalone WASM emulators (JSNES, bsnes-wasm, etc.)
- **Pros**:
  - Minimal bundle size per system
  - Maximum control
  - Can cherry-pick best emulator per system
- **Cons**:
  - No unified API - must integrate each separately
  - Inconsistent save state formats
  - Much more development work
- **Best For**: Single-system focus or extreme optimization needs

### 3.2 Frontend Framework Options

#### **Option A: SolidJS** ⭐ RECOMMENDED FOR PERFORMANCE
- **Pros**:
  - Fastest runtime performance (no Virtual DOM)
  - Fine-grained reactivity (only updates what changed)
  - JSX syntax (familiar to React devs)
  - Small bundle size (~7KB)
  - Excellent for real-time/interactive applications
- **Cons**:
  - Smaller ecosystem than React
  - Fewer ready-made component libraries
  - Steeper learning curve for React devs (despite JSX)

#### **Option B: Svelte 5**
- **Pros**:
  - Compiles to vanilla JS (no runtime)
  - Smallest bundle size
  - Intuitive syntax
  - New "runes" system for fine-grained reactivity
- **Cons**:
  - Different mental model (compiler-based)
  - Smaller ecosystem
  - TypeScript integration not as mature

#### **Option C: React**
- **Pros**:
  - Largest ecosystem
  - Most developers know it
  - Extensive component libraries
  - Excellent tooling
- **Cons**:
  - Heavier runtime (~40KB)
  - Virtual DOM overhead
  - Overkill for real-time rendering

#### **Option D: Vanilla JS + Web Components**
- **Pros**:
  - Zero framework overhead
  - Maximum control
  - Future-proof (native standards)
- **Cons**:
  - More boilerplate
  - Manual state management
  - Slower development velocity

### 3.3 Storage Options

#### **Option A: IndexedDB** ⭐ RECOMMENDED FOR MVP
- **Pros**:
  - Well-supported across all browsers
  - Good for structured data (clip metadata, playlists)
  - Supports large binary blobs (ROMs, save states)
  - Built-in indexing
- **Cons**:
  - Transaction overhead can slow large file operations
  - API is callback-based (needs wrapper)
- **Libraries**: Dexie.js, idb, localforage

#### **Option B: OPFS (Origin Private File System)** ⭐ RECOMMENDED FOR PERFORMANCE
- **Pros**:
  - 2-4x faster than IndexedDB for large files
  - Byte-level access
  - Better for ROM storage
  - Good for streaming large files
- **Cons**:
  - Requires exclusive file locks
  - No built-in indexing (need separate metadata store)
  - Newer API (but well-supported in 2025)
- **Best For**: ROM storage, save state files

#### **Recommended Hybrid Approach**:
- **OPFS**: Store ROMs and save state binary files
- **IndexedDB**: Store metadata, playlists, user preferences, indexes

### 3.4 Build Tool Options

#### **Option A: Vite** ⭐ RECOMMENDED
- **Pros**:
  - Fastest dev server (native ES modules)
  - Excellent WASM support
  - Works with all frameworks
  - Plugin ecosystem
- **Cons**:
  - Rollup-based (some edge cases)

#### **Option B: esbuild**
- **Pros**:
  - Fastest builds (Go-based)
  - Simple configuration
- **Cons**:
  - Less feature-rich
  - Manual WASM handling

---

## 4. Recommended Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        BROWSER CLIENT                           │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐              │
│  │   UI Layer  │  │  Emulation  │  │   Storage   │              │
│  │  (SolidJS)  │  │   Manager   │  │   Manager   │              │
│  │             │  │             │  │             │              │
│  │ - Overlay   │  │ - EmulatorJS│  │ - OPFS      │              │
│  │ - Controls  │  │ - Core Pool │  │   (ROMs)    │              │
│  │ - Playlists │  │ - State Mgr │  │ - IndexedDB │              │
│  │ - Timer     │  │ - Input Mgr │  │   (Meta)    │              │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘              │
│         │                │                │                     │
│  ┌──────┴────────────────┴────────────────┴──────┐              │
│  │              Core Services Layer              │              │
│  │                                               │              │
│  │  - ClipManager (loading, timing, transitions) │              │
│  │  - PlaylistEngine (sequencing, random pools)  │              │
│  │  - InputHandler (Gamepad API, keyboard)       │              │
│  │  - StateManager (app state, user prefs)       │              │
│  └───────────────────────────────────────────────┘              │
│                                                                 │
│  ┌───────────────────────────────────────────────┐              │
│  │                 Data Layer                     │              │
│  │                                                │              │
│  │  - ROM Files (OPFS)                           │              │
│  │  - Save States (OPFS)                         │              │
│  │  - Clip Definitions (IndexedDB)               │              │
│  │  - Playlist Data (IndexedDB)                  │              │
│  │  - User Preferences (IndexedDB)               │              │
│  └───────────────────────────────────────────────┘              │
└─────────────────────────────────────────────────────────────────┘
```

### Data Models

```typescript
interface Clip {
  id: string;
  gameId: string;
  system: 'nes' | 'snes' | 'genesis' | 'gba' | 'psx' | 'n64';
  title: string;
  description?: string;
  romPath: string;           // Path in OPFS
  saveStatePath: string;     // Path in OPFS
  durationSeconds: number;   // 10-60 seconds typically
  difficulty?: 'easy' | 'medium' | 'hard';
  tags?: string[];
  thumbnailPath?: string;
}

interface Playlist {
  id: string;
  name: string;
  description?: string;
  clipIds: string[];         // Ordered for curated, shuffled for random
  mode: 'curated' | 'random';
  poolFilters?: {            // For random mode
    systems?: string[];
    tags?: string[];
    difficulty?: string[];
  };
}

interface GameSession {
  playlistId: string;
  currentClipIndex: number;
  clipHistory: string[];
  startedAt: Date;
  totalPlayTime: number;
}
```

---

## 5. Development Phases

### Phase 1: Foundation (MVP)
1. **Project Setup**
   - Initialize Vite + SolidJS project
   - Configure TypeScript
   - Set up EmulatorJS integration
   - Create basic storage layer (IndexedDB + OPFS)

2. **Core Emulation**
   - Integrate EmulatorJS with custom container
   - Implement save state loading
   - Add Gamepad API support
   - Canvas rendering pipeline

3. **Clip System**
   - Clip data model and storage
   - Timer-based transitions
   - Basic clip loading/unloading

4. **Basic UI**
   - Full-screen game canvas
   - Overlay controls (pause, skip, replay)
   - Timer display
   - Simple playlist display

5. **Testing & Polish**
   - Test with NES, SNES, Genesis games
   - Performance optimization
   - Error handling

### Phase 2: Features
1. Playlist management UI
2. Random pool system
3. Clip metadata display
4. Mobile-responsive layout
5. Touch controls
6. More systems (GBA, PS1)

### Phase 3: Advanced
1. Clip editor/creator
2. Import/export playlists
3. User accounts (optional)
4. Multiplayer sync (WebRTC/WebSocket)

---

## 6. Performance Considerations

### Save State Loading Optimization
- **Pre-load next clip**: While current clip plays, load next save state into memory
- **Core pooling**: Keep frequently-used cores initialized
- **State caching**: Cache recent states in memory (LRU)
- **WASM streaming**: Use streaming compilation for cores

### Memory Management
- **Unload unused cores**: Don't keep all systems loaded
- **Save state size reference**:
  - NES: ~50-100 KB
  - SNES: ~200-500 KB
  - Genesis: ~200-400 KB
  - GBA: ~300-700 KB
  - PS1: ~2-5 MB
  - N64: ~5-15 MB

### Browser Optimization
- Target Chromium browsers for best WASM performance
- Use Web Workers for non-blocking operations
- Enable threading when available (SharedArrayBuffer)
- Use OffscreenCanvas if supported

---

## 7. File Structure

```
gametok_V2/
├── src/
│   ├── index.tsx              # Entry point
│   ├── App.tsx                # Root component
│   ├── components/
│   │   ├── GameCanvas.tsx     # Emulator display
│   │   ├── Overlay.tsx        # UI overlay
│   │   ├── Timer.tsx          # Clip timer
│   │   ├── Controls.tsx       # Navigation controls
│   │   └── PlaylistView.tsx   # Playlist display
│   ├── core/
│   │   ├── EmulatorManager.ts # Emulator lifecycle
│   │   ├── ClipManager.ts     # Clip loading/transitions
│   │   ├── PlaylistEngine.ts  # Playlist logic
│   │   └── InputHandler.ts    # Controller/keyboard
│   ├── storage/
│   │   ├── db.ts              # IndexedDB setup
│   │   ├── opfs.ts            # OPFS helpers
│   │   └── types.ts           # Data models
│   ├── hooks/
│   │   ├── useEmulator.ts     # Emulator state
│   │   ├── usePlaylist.ts     # Playlist state
│   │   └── useGamepad.ts      # Controller input
│   └── utils/
│       ├── timer.ts           # Timer utilities
│       └── constants.ts       # App constants
├── public/
│   ├── cores/                 # EmulatorJS cores (WASM)
│   └── assets/                # Static assets
├── data/
│   ├── clips/                 # Clip definitions (JSON)
│   └── playlists/             # Playlist definitions (JSON)
├── CLAUDE.md                  # Project documentation for AI
├── package.json
├── vite.config.ts
├── tsconfig.json
└── README.md
```

---

## 8. Risk Assessment

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| iOS Safari limitations (265MB RAM) | High | High | Focus on desktop first, lighter cores for iOS |
| EmulatorJS updates breaking changes | Medium | Medium | Pin version, maintain fork if needed |
| Save state compatibility issues | Medium | Medium | Test extensively, maintain state format docs |
| Performance on lower-end devices | Medium | Medium | Adaptive quality, skip heavy systems |
| Legal concerns (ROM distribution) | High | N/A | User provides own ROMs, clear disclaimers |

---

## 9. Success Metrics (MVP)

- [ ] Load and play NES/SNES/Genesis clips
- [ ] Smooth transitions between clips (<500ms)
- [ ] Controller input working
- [ ] Timer-based automatic progression
- [ ] Basic playlist functionality
- [ ] Responsive to window resize
- [ ] Works in Chrome/Edge/Firefox

---

## 10. Finalized Tech Stack

Based on user decisions:

| Component | Choice | Rationale |
|-----------|--------|-----------|
| Frontend | **SolidJS** | Fastest runtime, fine-grained reactivity, ~7KB |
| Emulation | **EmulatorJS** | 40+ systems, active community, built-in features |
| Styling | **Tailwind CSS** | Fast development, small production bundle |
| Build | **Vite** | Fastest dev server, excellent WASM support |
| Language | **TypeScript** | Type safety, better DX |
| Storage | **OPFS + IndexedDB** | Hybrid for performance |

**MVP Systems**: NES, SNES, Genesis, GBA, PS1

---

## 11. Next Steps

1. **Project Init**: Scaffold Vite + SolidJS + TypeScript + Tailwind project
2. **EmulatorJS Integration**: Get basic emulation working in custom container
3. **Storage Layer**: Implement OPFS + IndexedDB for ROMs/states/metadata
4. **Clip System**: Build clip loading and timed transitions
5. **UI Shell**: Create overlay, controls, and timer components
6. **Testing**: Validate with clips from each target system
