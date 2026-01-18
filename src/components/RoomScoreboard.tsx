/**
 * Room Scoreboard - End game results screen for multiplayer
 *
 * Shows final scores, rankings, and options to play again or leave.
 */

import { For, Show } from 'solid-js';
import {
  currentRoomSignal,
  currentPlaylistSignal,
  getCurrentUserId,
  leaveRoom,
  RoomMember,
} from '../services/roomService';

interface RoomScoreboardProps {
  onPlayAgain?: () => void;
  onLeave: () => void;
}

export default function RoomScoreboard(props: RoomScoreboardProps) {
  const currentRoom = currentRoomSignal;
  const currentPlaylist = currentPlaylistSignal;
  const userId = getCurrentUserId();

  function getSortedMembers(): RoomMember[] {
    const room = currentRoom();
    if (!room) return [];

    // Sort by score descending
    return [...room.members].sort((a, b) => b.score - a.score);
  }

  function getRankEmoji(rank: number): string {
    switch (rank) {
      case 1: return 'first';
      case 2: return 'second';
      case 3: return 'third';
      default: return '';
    }
  }

  function getRankColor(rank: number): string {
    switch (rank) {
      case 1: return 'text-yellow-400 bg-yellow-400/20';
      case 2: return 'text-gray-300 bg-gray-300/20';
      case 3: return 'text-orange-400 bg-orange-400/20';
      default: return 'text-gray-400 bg-gray-700';
    }
  }

  function getWinner(): RoomMember | null {
    const sorted = getSortedMembers();
    return sorted.length > 0 ? sorted[0] : null;
  }

  function getUserRank(): number {
    const sorted = getSortedMembers();
    const index = sorted.findIndex(m => m.userId === userId);
    return index >= 0 ? index + 1 : 0;
  }

  function getUserScore(): number {
    const room = currentRoom();
    if (!room) return 0;
    const member = room.members.find(m => m.userId === userId);
    return member?.score || 0;
  }

  async function handleLeave() {
    try {
      await leaveRoom();
    } catch (err) {
      console.error('Error leaving room:', err);
    }
    props.onLeave();
  }

  const room = () => currentRoom();
  const playlist = () => currentPlaylist();
  const winner = () => getWinner();

  if (!room()) {
    return (
      <div class="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
        <div class="bg-gray-900 rounded-lg p-6 max-w-sm text-center">
          <div class="text-gray-400 mb-4">Room not found</div>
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
      <div class="bg-gray-900 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div class="p-6 bg-gradient-to-b from-purple-900/50 to-transparent text-center">
          <h2 class="text-3xl font-bold text-white mb-2">Game Complete!</h2>
          <Show when={playlist()}>
            <p class="text-gray-400">{playlist()?.name}</p>
          </Show>
        </div>

        {/* Winner Announcement */}
        <Show when={winner()}>
          <div class="px-6 pb-4 text-center">
            <div class="inline-block bg-yellow-500/20 rounded-full px-6 py-3 border border-yellow-500/50">
              <div class="text-yellow-400 text-lg font-bold">
                Winner: {winner()?.username}
              </div>
              <div class="text-yellow-300 text-2xl font-mono">
                {winner()?.score} points
              </div>
            </div>
          </div>
        </Show>

        {/* Your Result */}
        <Show when={userId}>
          <div class="px-6 pb-4">
            <div class="bg-purple-900/30 border border-purple-700 rounded-lg p-4 text-center">
              <div class="text-purple-300 text-sm">Your Result</div>
              <div class="text-white text-xl font-bold">
                #{getUserRank()} Place
              </div>
              <div class="text-purple-400 font-mono">
                {getUserScore()} points
              </div>
            </div>
          </div>
        </Show>

        {/* Full Leaderboard */}
        <div class="flex-1 overflow-y-auto px-6">
          <h3 class="text-sm text-gray-400 mb-3">Final Standings</h3>
          <div class="space-y-2">
            <For each={getSortedMembers()}>
              {(member, index) => (
                <div class={`p-4 rounded-lg flex items-center gap-4 ${
                  member.userId === userId
                    ? 'bg-purple-900/30 border border-purple-700'
                    : 'bg-gray-800'
                }`}>
                  {/* Rank */}
                  <div class={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                    getRankColor(index() + 1)
                  }`}>
                    {index() + 1}
                  </div>

                  {/* Player Info */}
                  <div class="flex-1">
                    <div class="text-white font-medium flex items-center gap-2">
                      {member.username}
                      {member.userId === userId && (
                        <span class="text-xs text-purple-400 bg-purple-400/20 px-1.5 py-0.5 rounded">YOU</span>
                      )}
                      {member.userId === room()?.hostUserId && (
                        <span class="text-xs text-yellow-400 bg-yellow-400/20 px-1.5 py-0.5 rounded">HOST</span>
                      )}
                    </div>
                    <div class="text-xs text-gray-400">
                      {member.clipStatus === 'disconnected' ? 'Disconnected' : 'Finished'}
                    </div>
                  </div>

                  {/* Score */}
                  <div class="text-right">
                    <div class={`text-2xl font-mono font-bold ${
                      index() === 0 ? 'text-yellow-400' :
                      index() === 1 ? 'text-gray-300' :
                      index() === 2 ? 'text-orange-400' :
                      'text-green-400'
                    }`}>
                      {member.score}
                    </div>
                    <div class="text-xs text-gray-500">points</div>
                  </div>
                </div>
              )}
            </For>
          </div>
        </div>

        {/* Actions */}
        <div class="p-6 border-t border-gray-700 space-y-3">
          <Show when={props.onPlayAgain}>
            <button
              onClick={props.onPlayAgain}
              class="w-full py-3 bg-purple-600 hover:bg-purple-500 rounded-lg text-white font-medium"
            >
              Play Again
            </button>
          </Show>
          <button
            onClick={handleLeave}
            class="w-full py-3 bg-gray-700 hover:bg-gray-600 rounded-lg text-white font-medium"
          >
            Leave Room
          </button>
        </div>
      </div>
    </div>
  );
}
