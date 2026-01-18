/**
 * Room Lobby - Waiting room for multiplayer sessions
 *
 * Shows player list, ready states, playlist preview, and game controls.
 */

import { createSignal, createEffect, onCleanup, onMount, For, Show } from 'solid-js';
import {
  setReady,
  startGame,
  leaveRoom,
  onRoomEvent,
  currentRoomSignal,
  currentPlaylistSignal,
  isHost,
  getCurrentMember,
  getCurrentUserId,
  areAllMembersReady,
  RoomMember,
  RoomEventType,
} from '../services/roomService';
import { getClip } from '../storage/db';
import type { Clip } from '../types';

interface RoomLobbyProps {
  onGameStart: (clipIndex: number) => void;
  onLeave: () => void;
}

export default function RoomLobby(props: RoomLobbyProps) {
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [countdown, setCountdown] = createSignal<number | null>(null);
  const [clips, setClips] = createSignal<Clip[]>([]);
  const [loadingClips, setLoadingClips] = createSignal(true);

  const currentRoom = currentRoomSignal;
  const currentPlaylist = currentPlaylistSignal;
  const userId = getCurrentUserId();

  let countdownInterval: number | null = null;

  // Load clip details on mount
  onMount(async () => {
    const playlist = currentPlaylist();
    if (playlist?.clipIds) {
      setLoadingClips(true);
      try {
        const loadedClips: Clip[] = [];
        for (const clipId of playlist.clipIds) {
          const clip = await getClip(clipId);
          if (clip) {
            loadedClips.push(clip);
          }
        }
        setClips(loadedClips);
      } catch (err) {
        console.error('Failed to load clips:', err);
      } finally {
        setLoadingClips(false);
      }
    } else {
      setLoadingClips(false);
    }
  });

  // Listen for room events
  createEffect(() => {
    const unsubscribe = onRoomEvent((event: RoomEventType, data: unknown) => {
      if (event === 'game-started') {
        const eventData = data as { clipIndex: number };
        // Clear countdown if running
        if (countdownInterval) {
          clearInterval(countdownInterval);
          countdownInterval = null;
        }
        props.onGameStart(eventData.clipIndex);
      } else if (event === 'room-closed') {
        const eventData = data as { reason: string };
        setError(`Room closed: ${eventData.reason}`);
        setTimeout(() => props.onLeave(), 2000);
      } else if (event === 'all-ready' && isHost()) {
        // Start countdown when all ready
        startCountdown();
      } else if (event === 'member-ready') {
        // If someone unreadied, cancel countdown
        if (!areAllMembersReady() && countdownInterval) {
          clearInterval(countdownInterval);
          countdownInterval = null;
          setCountdown(null);
        }
      }
    });

    onCleanup(() => {
      unsubscribe();
      if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }
    });
  });

  function startCountdown() {
    // Don't restart if already counting
    if (countdownInterval) return;

    setCountdown(3);
    countdownInterval = window.setInterval(() => {
      setCountdown(prev => {
        if (prev === null || prev <= 1) {
          if (countdownInterval) {
            clearInterval(countdownInterval);
            countdownInterval = null;
          }
          handleStartGame();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  }

  async function handleToggleReady() {
    try {
      setLoading(true);
      setError(null);
      const member = getCurrentMember();
      await setReady(!member?.isReady);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle ready');
    } finally {
      setLoading(false);
    }
  }

  async function handleStartGame() {
    try {
      setLoading(true);
      setError(null);
      await startGame();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start game');
      setCountdown(null);
      if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLeave() {
    try {
      setLoading(true);
      await leaveRoom();
      props.onLeave();
    } catch (err) {
      // Still leave even on error
      props.onLeave();
    }
  }

  function getMemberStatusIcon(member: RoomMember): string {
    if (member.clipStatus === 'disconnected') return 'DISC';
    if (member.isReady) return 'READY';
    return 'WAITING';
  }

  function getMemberStatusColor(member: RoomMember): string {
    if (member.clipStatus === 'disconnected') return 'text-red-400';
    if (member.isReady) return 'text-green-400';
    return 'text-yellow-400';
  }

  function formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }

  function getTotalDuration(): number {
    return clips().reduce((sum, clip) => sum + (clip.durationSeconds || 30), 0);
  }

  const room = () => currentRoom();
  const playlist = () => currentPlaylist();
  const member = () => getCurrentMember();
  const hostMode = () => isHost();
  const allReady = () => areAllMembersReady();

  // If no room, show error
  if (!room()) {
    return (
      <div class="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
        <div class="bg-gray-900 rounded-lg p-6 max-w-sm text-center">
          <div class="text-red-400 text-xl mb-4">Room not found</div>
          <p class="text-gray-400 mb-4">The room may have been closed.</p>
          <button
            onClick={props.onLeave}
            class="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
      <div class="bg-gray-900 rounded-lg w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div class="p-4 border-b border-gray-700 bg-gray-800">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-xl font-bold text-white">{room()?.name || 'Room'}</h2>
              <div class="flex items-center gap-4 mt-1">
                <div class="text-sm text-gray-400">
                  Code: <span class="font-mono text-purple-400 text-lg">{room()?.code}</span>
                </div>
                <div class="text-sm text-gray-400">
                  Status: <span class={
                    room()?.status === 'lobby' ? 'text-green-400' : 'text-yellow-400'
                  }>{room()?.status}</span>
                </div>
              </div>
            </div>
            <button
              onClick={handleLeave}
              disabled={loading()}
              class="px-4 py-2 bg-red-600/80 hover:bg-red-600 rounded text-white"
            >
              Leave Room
            </button>
          </div>
        </div>

        {/* Error Display */}
        <Show when={error()}>
          <div class="mx-4 mt-4 p-3 bg-red-900/50 border border-red-700 rounded text-red-200 text-sm">
            {error()}
          </div>
        </Show>

        {/* Main Content - Two Column Layout */}
        <div class="flex-1 overflow-hidden flex flex-col md:flex-row">
          {/* Left Column - Players */}
          <div class="md:w-1/3 p-4 border-b md:border-b-0 md:border-r border-gray-700 overflow-y-auto">
            <div class="text-sm text-gray-400 mb-3 flex items-center justify-between">
              <span>Players ({room()?.members.length || 0}/{room()?.maxPlayers || 8})</span>
              <Show when={hostMode()}>
                <span class="text-yellow-400 text-xs">You're the host</span>
              </Show>
            </div>
            <div class="space-y-2">
              <For each={room()?.members || []}>
                {(playerMember) => (
                  <div class={`p-3 rounded-lg flex items-center justify-between ${
                    playerMember.userId === userId ? 'bg-purple-900/30 border border-purple-700' : 'bg-gray-800'
                  }`}>
                    <div class="flex items-center gap-3">
                      <div class={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${
                        playerMember.userId === room()?.hostUserId ? 'bg-yellow-600' : 'bg-gray-700'
                      }`}>
                        {playerMember.username[0].toUpperCase()}
                      </div>
                      <div>
                        <div class="text-white font-medium flex items-center gap-2">
                          {playerMember.username}
                          {playerMember.userId === room()?.hostUserId && (
                            <span class="text-xs text-yellow-400 bg-yellow-400/20 px-1.5 py-0.5 rounded">HOST</span>
                          )}
                          {playerMember.userId === userId && (
                            <span class="text-xs text-purple-400 bg-purple-400/20 px-1.5 py-0.5 rounded">YOU</span>
                          )}
                        </div>
                        <Show when={playerMember.score > 0}>
                          <div class="text-xs text-gray-400">Score: {playerMember.score}</div>
                        </Show>
                      </div>
                    </div>
                    <div class={`text-sm font-medium px-2 py-1 rounded ${
                      playerMember.clipStatus === 'disconnected' ? 'bg-red-900/50 text-red-400' :
                      playerMember.isReady ? 'bg-green-900/50 text-green-400' :
                      'bg-yellow-900/50 text-yellow-400'
                    }`}>
                      {getMemberStatusIcon(playerMember)}
                    </div>
                  </div>
                )}
              </For>
            </div>
          </div>

          {/* Right Column - Playlist Preview */}
          <div class="md:w-2/3 p-4 overflow-y-auto">
            <Show when={playlist()}>
              <div class="mb-4">
                <h3 class="text-lg font-medium text-white">{playlist()?.name}</h3>
                <div class="text-sm text-gray-400 flex items-center gap-4">
                  <span>{clips().length} clips</span>
                  <span>~{formatDuration(getTotalDuration())} total</span>
                </div>
              </div>
            </Show>

            <Show when={loadingClips()}>
              <div class="text-center py-8 text-gray-400">
                <div class="animate-spin w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full mx-auto mb-2" />
                Loading playlist...
              </div>
            </Show>

            <Show when={!loadingClips() && clips().length > 0}>
              <div class="space-y-2">
                <For each={clips()}>
                  {(clip, index) => (
                    <div class="p-3 bg-gray-800 rounded-lg flex items-center gap-3">
                      <div class="w-8 h-8 bg-gray-700 rounded flex items-center justify-center text-sm font-mono text-gray-400">
                        {index() + 1}
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="text-white truncate">{clip.title}</div>
                        <div class="text-xs text-gray-400 flex items-center gap-2">
                          <span class="uppercase">{clip.system}</span>
                          <span>|</span>
                          <span>{formatDuration(clip.durationSeconds || 30)}</span>
                          <Show when={clip.difficulty}>
                            <span>|</span>
                            <span class={
                              clip.difficulty === 'easy' ? 'text-green-400' :
                              clip.difficulty === 'medium' ? 'text-yellow-400' :
                              clip.difficulty === 'hard' ? 'text-orange-400' :
                              'text-red-400'
                            }>{clip.difficulty}</span>
                          </Show>
                        </div>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>

            <Show when={!loadingClips() && clips().length === 0}>
              <div class="text-center py-8 text-gray-400">
                No clips in this playlist
              </div>
            </Show>
          </div>
        </div>

        {/* Countdown Overlay */}
        <Show when={countdown() !== null}>
          <div class="p-6 bg-purple-900/50 border-t border-purple-700">
            <div class="text-center">
              <div class="text-6xl font-bold text-white animate-pulse">{countdown()}</div>
              <div class="text-purple-300 text-lg mt-2">Get Ready!</div>
            </div>
          </div>
        </Show>

        {/* Controls */}
        <Show when={countdown() === null}>
          <div class="p-4 border-t border-gray-700 space-y-3 bg-gray-800/50">
            {/* Ready Button */}
            <button
              onClick={handleToggleReady}
              disabled={loading()}
              class={`w-full py-4 rounded-lg font-medium text-lg transition-all ${
                member()?.isReady
                  ? 'bg-green-600 hover:bg-green-500 text-white shadow-lg shadow-green-900/50'
                  : 'bg-gray-700 hover:bg-gray-600 text-white'
              }`}
            >
              {member()?.isReady ? 'Ready!' : 'Click when Ready'}
            </button>

            {/* Host Start Button */}
            <Show when={hostMode()}>
              <button
                onClick={handleStartGame}
                disabled={loading() || !allReady()}
                class="w-full py-3 bg-purple-600 hover:bg-purple-500 rounded-lg text-white font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {!allReady()
                  ? `Waiting for players (${room()?.members.filter(m => m.isReady).length}/${room()?.members.length})`
                  : 'Start Game'}
              </button>
            </Show>

            {/* Non-host waiting message */}
            <Show when={!hostMode() && allReady()}>
              <div class="text-center text-gray-400 py-2">
                All players ready! Waiting for host to start...
              </div>
            </Show>

            {/* Not all ready message for non-hosts */}
            <Show when={!hostMode() && !allReady()}>
              <div class="text-center text-gray-500 text-sm">
                Waiting for all players to ready up ({room()?.members.filter(m => m.isReady).length}/{room()?.members.length})
              </div>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
}
