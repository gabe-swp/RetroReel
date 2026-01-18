import { Component, createEffect, createSignal, onCleanup, Show } from 'solid-js';
import GameCanvas from './GameCanvas';
import Overlay from './Overlay';
import MobileControls from './MobileControls';
import KeyBindingsEditor from './KeyBindingsEditor';
import MissingRomsDialog from './MissingRomsDialog';
import ConditionOverlay from './ConditionOverlay';
import RoomSidebar from './RoomSidebar';
import { usePlayer, useOrientation } from '@/hooks';
import { autoSaveManager, emulatorManager, clipManager, playlistEngine } from '@/core';
import { storeSaveState } from '@/storage/opfs';
import { saveSaveStateMetadata, saveClip, getClip } from '@/storage/db';
import { setRomOverride } from '@/services/romValidator';
import {
  currentPlaylistSignal,
  currentRoomSignal,
  finishClip as reportFinishClip,
  onRoomEvent,
  RoomEventType,
} from '@/services/roomService';
import type { StoredSaveState, Clip, StoredRom } from '@/types';

interface PlayerProps {
  playlistId?: string;
  randomMode?: boolean;
  roomMode?: boolean;
  roomClipIndex?: number;
  onExit?: () => void;
}

/**
 * Generate unique IDs
 */
function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Main player component - combines canvas and overlay
 * Now includes mobile controls with orientation detection, auto-save support,
 * and multiplayer room integration.
 */
const Player: Component<PlayerProps> = (props) => {
  const player = usePlayer();
  const { isMobile, isPortrait, shouldShowMobileControls } = useOrientation();
  const [autoSaveEnabled, setAutoSaveEnabled] = createSignal(false);
  const [showSaveSuccess, setShowSaveSuccess] = createSignal(false);
  const [showClipSuccess, setShowClipSuccess] = createSignal(false);
  const [showKeyBindings, setShowKeyBindings] = createSignal(false);
  const [roomWaiting, setRoomWaiting] = createSignal(false);
  const [overlayHidden, setOverlayHidden] = createSignal(false);

  // Room mode state
  const [roomClips, setRoomClips] = createSignal<Clip[]>([]);
  const [currentRoomClipIndex, setCurrentRoomClipIndex] = createSignal(0);
  const [clipStarted, setClipStarted] = createSignal(false); // Track if clip actually started playing
  const [clipCompleted, setClipCompleted] = createSignal(false);

  let gamepadInterval: number | null = null;
  let lastStartBackState = false;

  const currentRoom = currentRoomSignal;
  const roomPlaylist = currentPlaylistSignal;

  // Configure mobile controls on the clip manager based on device detection
  createEffect(() => {
    const isMobileDevice = shouldShowMobileControls();
    const orientation = isPortrait() ? 'portrait' : 'landscape';
    clipManager.setMobileControls(isMobileDevice, orientation);
  });

  // Load room clips when in room mode
  createEffect(async () => {
    if (props.roomMode && roomPlaylist()) {
      // Reset state when entering room mode
      setClipStarted(false);
      setClipCompleted(false);
      setRoomWaiting(false);

      const playlist = roomPlaylist();
      if (playlist?.clipIds) {
        const loadedClips: Clip[] = [];
        for (const clipId of playlist.clipIds) {
          const clip = await getClip(clipId);
          if (clip) {
            loadedClips.push(clip);
          }
        }
        setRoomClips(loadedClips);

        // Load the initial clip
        if (typeof props.roomClipIndex === 'number' && loadedClips.length > 0) {
          setCurrentRoomClipIndex(props.roomClipIndex);
          const clip = loadedClips[props.roomClipIndex];
          if (clip) {
            await clipManager.playClip(clip.id);
            setClipCompleted(false);
          }
        }
      }
    }
  });

  // React to room clip index changes
  createEffect(async () => {
    if (props.roomMode && typeof props.roomClipIndex === 'number') {
      const clips = roomClips();
      if (clips.length > 0 && props.roomClipIndex !== currentRoomClipIndex()) {
        // Reset clip state for new clip
        setClipStarted(false);
        setClipCompleted(false);
        setRoomWaiting(false);
        console.log('[Player] Loading new room clip at index:', props.roomClipIndex);

        setCurrentRoomClipIndex(props.roomClipIndex);
        const clip = clips[props.roomClipIndex];
        if (clip) {
          await clipManager.playClip(clip.id);
        }
      }
    }
  });

  // Start normal playback on mount (non-room mode)
  createEffect(() => {
    if (!props.roomMode) {
      if (props.randomMode) {
        player.startRandom();
      } else if (props.playlistId) {
        player.startPlaylist(props.playlistId);
      }
    }
  });

  // Set up auto-save when clip starts playing
  createEffect(() => {
    const clip = player.currentClip();
    if (clip && player.isPlaying()) {
      // Set game context for auto-save
      autoSaveManager.setGameContext(clip.system, clip.gameId);

      // Enable auto-save if the toggle is on
      if (autoSaveEnabled()) {
        autoSaveManager.enable();
      }
    }
  });

  // React to auto-save toggle changes
  createEffect(() => {
    if (autoSaveEnabled() && player.isPlaying()) {
      autoSaveManager.enable();
    } else {
      autoSaveManager.disable();
    }
  });

  // Track when clip actually starts playing (not just idle/loading)
  createEffect(() => {
    if (props.roomMode && player.state() === 'playing' && !clipStarted()) {
      console.log('[Player] Room clip started playing');
      setClipStarted(true);
    }
  });

  // Handle clip end event in room mode (when timer runs out)
  createEffect(() => {
    if (!props.roomMode) return;

    // Set up onClipEnd handler for room mode
    clipManager.setEvents({
      onClipEnd: (_clip) => {
        console.log('[Player] onClipEnd fired in room mode');
        if (clipStarted() && !clipCompleted()) {
          console.log('[Player] Room clip timer ended, reporting to server');
          setClipCompleted(true);
          reportFinishClip('completed', 100).catch(err => {
            console.error('Failed to report clip finish:', err);
          });
        }
      },
    });

    onCleanup(() => {
      // Clear the handler when leaving room mode
      clipManager.setEvents({ onClipEnd: undefined });
    });
  });

  // Listen for room events
  createEffect(() => {
    if (!props.roomMode) return;

    const unsubscribe = onRoomEvent((event: RoomEventType, data: unknown) => {
      if (event === 'all-finished') {
        setRoomWaiting(true);
      } else if (event === 'clip-started') {
        setRoomWaiting(false);
        setClipCompleted(false);
      }
    });

    onCleanup(() => {
      unsubscribe();
    });
  });

  // Cleanup on unmount
  onCleanup(() => {
    player.stop();
    autoSaveManager.cleanup();
    if (gamepadInterval) {
      clearInterval(gamepadInterval);
    }
  });

  // Gamepad polling for Start+Back to skip to next clip
  createEffect(() => {
    gamepadInterval = window.setInterval(() => {
      const gamepads = navigator.getGamepads();
      for (const gamepad of gamepads) {
        if (!gamepad) continue;

        // Start is typically button 9, Back/Select is typically button 8
        const startPressed = gamepad.buttons[9]?.pressed ?? false;
        const backPressed = gamepad.buttons[8]?.pressed ?? false;
        const bothPressed = startPressed && backPressed;

        // Start + Back = Skip to next clip immediately
        if (bothPressed && !lastStartBackState) {
          if (props.roomMode) {
            // In room mode, report as completed and wait
            if (!clipCompleted()) {
              setClipCompleted(true);
              reportFinishClip('completed', 50).catch(console.error);
            }
          } else {
            player.skip();
          }
        }

        lastStartBackState = bothPressed;
      }
    }, 100);

    onCleanup(() => {
      if (gamepadInterval) {
        clearInterval(gamepadInterval);
        gamepadInterval = null;
      }
    });
  });

  // Handle keyboard shortcuts
  createEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.key === 'Escape' && props.onExit) {
        props.onExit();
      } else if (e.key.toLowerCase() === 'h') {
        // Toggle overlay visibility (H key)
        setOverlayHidden(!overlayHidden());
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    onCleanup(() => window.removeEventListener('keydown', handleKeyDown));
  });

  /**
   * Handle manual save state from mobile controls
   */
  const handleSaveState = async () => {
    const clip = player.currentClip();
    if (!clip) return;

    // Wait for emulator to be ready
    if (!emulatorManager.ready) {
      const isReady = await emulatorManager.waitForReady(5000);
      if (!isReady) {
        console.error('Emulator not ready for save state');
        return;
      }
    }

    try {
      // Capture save state
      const stateBuffer = await emulatorManager.saveStateAsync();
      if (!stateBuffer || stateBuffer.byteLength === 0) {
        console.error('Failed to capture save state');
        return;
      }

      // Generate IDs and filename
      const saveStateId = generateId('state');
      const saveStateFileName = `${saveStateId}.state`;

      // Store in OPFS
      await storeSaveState(saveStateFileName, stateBuffer);

      // Create metadata
      const saveStateMeta: StoredSaveState = {
        id: saveStateId,
        fileName: saveStateFileName,
        system: clip.system,
        sizeBytes: stateBuffer.byteLength,
        addedAt: new Date().toISOString(),
        displayName: `Quick Save - ${new Date().toLocaleTimeString()}`,
        romId: clip.gameId,
        romFileName: clip.romFileName,
        isStandalone: true,
      };
      await saveSaveStateMetadata(saveStateMeta);

      // Track in auto-save manager
      autoSaveManager.trackManualSave(saveStateId, stateBuffer);

      // Show success indicator
      setShowSaveSuccess(true);
      setTimeout(() => setShowSaveSuccess(false), 1500);

      console.log('Manual save state created:', saveStateId);
    } catch (error) {
      console.error('Error creating save state:', error);
    }
  };

  /**
   * Handle create clip from mobile controls
   * Uses the most recent save state (manual or from auto-save pool)
   */
  const handleCreateClip = async () => {
    const currentClip = player.currentClip();
    if (!currentClip) return;

    try {
      // Get the most recent state (from auto-save pool or manual save)
      const stateInfo = autoSaveManager.getStateForClipCreation();
      let stateBuffer: ArrayBuffer;
      let stateSource: 'auto' | 'manual' | 'current';

      if (stateInfo) {
        // Use state from pool or manual save
        stateBuffer = stateInfo.state.data;
        stateSource = stateInfo.state.isManual ? 'manual' : 'auto';
        console.log(`Creating clip from ${stateSource} save state`);
      } else {
        // No saved state available, capture current state
        if (!emulatorManager.ready) {
          const isReady = await emulatorManager.waitForReady(5000);
          if (!isReady) {
            console.error('Emulator not ready for clip creation');
            return;
          }
        }

        const buffer = await emulatorManager.saveStateAsync();
        if (!buffer || buffer.byteLength === 0) {
          console.error('Failed to capture state for clip');
          return;
        }
        stateBuffer = buffer;
        stateSource = 'current';
        console.log('Creating clip from current state (no saved state available)');
      }

      // Generate IDs and filename for clip
      const clipId = generateId('clip');
      const clipStateId = generateId('state');
      const clipStateFileName = `${clipId}.state`;

      // Store save state in OPFS
      await storeSaveState(clipStateFileName, stateBuffer);

      // Create save state metadata for the clip
      const clipStateMeta: StoredSaveState = {
        id: clipStateId,
        clipId,
        fileName: clipStateFileName,
        system: currentClip.system,
        sizeBytes: stateBuffer.byteLength,
        addedAt: new Date().toISOString(),
      };
      await saveSaveStateMetadata(clipStateMeta);

      // Create the clip
      const newClip: Clip = {
        id: clipId,
        gameId: currentClip.gameId,
        system: currentClip.system,
        title: `Clip from ${currentClip.title}`,
        description: `Created from ${stateSource} save on ${new Date().toLocaleString()}`,
        gameName: currentClip.gameName,
        romFileName: currentClip.romFileName,
        saveStateFileName: clipStateFileName,
        durationSeconds: currentClip.durationSeconds,
        difficulty: currentClip.difficulty,
        tags: currentClip.tags,
        createdAt: new Date().toISOString(),
      };
      await saveClip(newClip);

      // Show success indicator
      setShowClipSuccess(true);
      setTimeout(() => setShowClipSuccess(false), 2000);

      console.log('Clip created:', clipId, 'from', stateSource, 'state');
    } catch (error) {
      console.error('Error creating clip:', error);
    }
  };

  const handleToggleAutoSave = () => {
    setAutoSaveEnabled(!autoSaveEnabled());
  };

  const handleOpenKeyBindings = () => {
    // Pause the game when opening key bindings
    if (!player.isPaused()) {
      player.togglePause();
    }
    setShowKeyBindings(true);
  };

  const handleCloseKeyBindings = () => {
    setShowKeyBindings(false);
  };

  // Handle skip in room mode
  const handleSkip = () => {
    if (props.roomMode) {
      // In room mode, report completion instead of skipping
      if (!clipCompleted()) {
        setClipCompleted(true);
        reportFinishClip('completed', 50).catch(console.error);
      }
    } else {
      player.skip();
    }
  };

  return (
    <div
      class="fixed inset-0 bg-black"
      classList={{
        'flex flex-col': isPortrait() && isMobile(),
      }}
    >
      {/* Game canvas */}
      <GameCanvas
        class={isPortrait() && isMobile() ? 'h-[55%] w-full' : 'w-full h-full'}
      />

      {/* Mobile controls overlay */}
      <Show when={shouldShowMobileControls()}>
        <MobileControls
          clip={player.currentClip()}
          isPlaying={player.isPlaying()}
          orientation={isPortrait() ? 'portrait' : 'landscape'}
          onSaveState={handleSaveState}
          onCreateClip={handleCreateClip}
          autoSaveEnabled={autoSaveEnabled()}
          onToggleAutoSave={handleToggleAutoSave}
          isLoading={player.isLoading()}
        />
      </Show>

      {/* Overlay UI - z-index 10 to stay above emulator */}
      <Overlay
        clip={player.currentClip()}
        nextClip={props.roomMode ? (roomClips()[currentRoomClipIndex() + 1] ?? null) : player.nextClip()}
        isPlaying={player.isPlaying()}
        isPaused={player.isPaused()}
        isLoading={player.isLoading()}
        timeRemaining={player.timeRemaining()}
        progress={player.progress()}
        currentIndex={props.roomMode ? currentRoomClipIndex() : player.currentIndex()}
        totalClips={props.roomMode ? roomClips().length : player.totalClips()}
        hasNext={props.roomMode ? currentRoomClipIndex() < roomClips().length - 1 : player.hasNext()}
        hasPrevious={props.roomMode ? currentRoomClipIndex() > 0 : player.hasPrevious()}
        onPlayPause={player.togglePause}
        onSkip={handleSkip}
        onReplay={player.replay}
        onPrevious={props.roomMode ? undefined : player.previous}
        onNext={props.roomMode ? undefined : player.next}
        isMobile={isMobile()}
        isPortrait={isPortrait()}
        onOpenKeyBindings={handleOpenKeyBindings}
        isHidden={overlayHidden()}
        onToggleHidden={() => setOverlayHidden(!overlayHidden())}
      />

      {/* Room Sidebar - shows members and scores during multiplayer */}
      <Show when={props.roomMode && currentRoom()}>
        <RoomSidebar
          currentClipIndex={currentRoomClipIndex()}
          totalClips={roomClips().length}
          isWaiting={roomWaiting()}
        />
      </Show>

      {/* Condition Overlay for conditional clips */}
      <ConditionOverlay
        state={player.conditionState()}
        waitingForEvent={player.waitingEvent() ?? undefined}
        triggeredEvent={player.triggeredEvent() ?? undefined}
        timeRemaining={player.conditionTimeRemaining() ?? undefined}
      />

      {/* Exit button - positioned top-left to avoid settings button */}
      <button
        class={`absolute z-50 control-btn pointer-events-auto ${
          isPortrait() && isMobile() ? 'top-2 left-2' : 'top-4 left-4'
        }`}
        onClick={(e) => {
          e.stopPropagation();
          props.onExit?.();
        }}
        title="Exit (Esc)"
      >
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
        </svg>
      </button>

      {/* Room waiting indicator */}
      <Show when={props.roomMode && clipCompleted() && !roomWaiting()}>
        <div class="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-green-500/90 text-white px-4 py-2 rounded-lg">
          Clip Complete! Waiting for others...
        </div>
      </Show>

      {/* Success notifications */}
      <Show when={showSaveSuccess()}>
        <div class="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-green-500/90 text-white px-4 py-2 rounded-lg animate-fade-in">
          State Saved!
        </div>
      </Show>

      <Show when={showClipSuccess()}>
        <div class="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-gt-accent/90 text-black px-4 py-2 rounded-lg animate-fade-in">
          Clip Created!
        </div>
      </Show>

      {/* Error display */}
      <Show when={player.error()}>
        <div class="absolute bottom-20 left-1/2 -translate-x-1/2 z-20 bg-red-500/90 text-white px-4 py-2 rounded-lg max-w-md text-center">
          {player.error()}
        </div>
      </Show>

      {/* Key Bindings Editor Modal */}
      <KeyBindingsEditor
        isOpen={showKeyBindings()}
        onClose={handleCloseKeyBindings}
        initialSystem={player.currentClip()?.system}
      />

      {/* Missing ROM Dialog */}
      <Show when={player.missingRom()}>
        {(missing) => (
          <MissingRomsDialog
            clip={missing().clip}
            romHash={missing().romHash}
            romFileName={missing().romFileName}
            onClose={() => {
              player.clearMissingRom();
              // Optionally skip to next clip or exit
              if (player.hasNext()) {
                player.skip();
              } else {
                props.onExit?.();
              }
            }}
            onSelectRom={(rom: StoredRom) => {
              // Store the override for future use
              const hash = missing().romHash;
              if (hash) {
                setRomOverride(missing().clip.id, hash, rom.id);
              }
              // Retry with the selected ROM
              player.retryWithRom(rom.id);
            }}
            onImportRom={() => {
              // For now, just close and let user go to ROM manager
              player.clearMissingRom();
              props.onExit?.();
            }}
          />
        )}
      </Show>
    </div>
  );
};

export default Player;
