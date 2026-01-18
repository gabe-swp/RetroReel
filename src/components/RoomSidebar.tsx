/**
 * Room Sidebar - Shows room members and scores during multiplayer gameplay
 *
 * Displays in the corner of the screen during active multiplayer games.
 */

import { For, Show, createSignal } from 'solid-js';
import {
  currentRoomSignal,
  currentPlaylistSignal,
  getCurrentUserId,
  isHost,
  RoomMember,
} from '../services/roomService';

interface RoomSidebarProps {
  currentClipIndex: number;
  totalClips: number;
  isWaiting?: boolean;
  onNextClip?: () => void;
}

export default function RoomSidebar(props: RoomSidebarProps) {
  const [collapsed, setCollapsed] = createSignal(false);

  const currentRoom = currentRoomSignal;
  const currentPlaylist = currentPlaylistSignal;
  const userId = getCurrentUserId();

  function getMemberStatusIcon(member: RoomMember): string {
    switch (member.clipStatus) {
      case 'completed': return 'done';
      case 'failed': return 'X';
      case 'playing': return 'playing';
      case 'waiting': return 'wait';
      case 'disconnected': return 'DC';
      default: return '?';
    }
  }

  function getMemberStatusColor(member: RoomMember): string {
    switch (member.clipStatus) {
      case 'completed': return 'bg-green-500';
      case 'failed': return 'bg-red-500';
      case 'playing': return 'bg-blue-500 animate-pulse';
      case 'waiting': return 'bg-yellow-500';
      case 'disconnected': return 'bg-gray-500';
      default: return 'bg-gray-500';
    }
  }

  function getFinishedCount(): number {
    const room = currentRoom();
    if (!room) return 0;
    return room.members.filter(m =>
      m.clipStatus === 'completed' ||
      m.clipStatus === 'failed'
    ).length;
  }

  function getSortedMembers(): RoomMember[] {
    const room = currentRoom();
    if (!room) return [];

    // Sort by score descending, then by status (completed first)
    return [...room.members].sort((a, b) => {
      // First by score
      if (b.score !== a.score) return b.score - a.score;
      // Then by completion status
      const statusOrder = { completed: 0, failed: 1, playing: 2, waiting: 3, disconnected: 4 };
      return (statusOrder[a.clipStatus] || 5) - (statusOrder[b.clipStatus] || 5);
    });
  }

  const room = () => currentRoom();
  const playlist = () => currentPlaylist();
  const hostMode = () => isHost();

  if (!room()) return null;

  return (
    <div class={`fixed top-4 right-4 z-40 transition-all duration-300 ${
      collapsed() ? 'w-12' : 'w-64'
    }`}>
      {/* Collapse Toggle */}
      <button
        onClick={() => setCollapsed(!collapsed())}
        class="absolute -left-3 top-2 w-6 h-6 bg-gray-800 border border-gray-700 rounded-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-700 z-10"
        title={collapsed() ? 'Expand' : 'Collapse'}
      >
        {collapsed() ? '<' : '>'}
      </button>

      {/* Collapsed View */}
      <Show when={collapsed()}>
        <div class="bg-gray-900/90 backdrop-blur rounded-lg p-2 border border-gray-700">
          <div class="text-center">
            <div class="text-xs text-gray-400">{room()?.members.length}</div>
            <div class="text-lg">MP</div>
            <div class="text-xs text-purple-400 mt-1">
              {props.currentClipIndex + 1}/{props.totalClips}
            </div>
          </div>
        </div>
      </Show>

      {/* Expanded View */}
      <Show when={!collapsed()}>
        <div class="bg-gray-900/90 backdrop-blur rounded-lg border border-gray-700 overflow-hidden">
          {/* Header */}
          <div class="p-3 bg-gray-800/50 border-b border-gray-700">
            <div class="flex items-center justify-between">
              <div>
                <div class="text-sm font-medium text-white truncate max-w-[150px]">
                  {room()?.name}
                </div>
                <div class="text-xs text-gray-400">
                  Clip {props.currentClipIndex + 1} of {props.totalClips}
                </div>
              </div>
              <div class="text-xs text-purple-400 font-mono">
                {room()?.code}
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div class="px-3 py-2 bg-gray-800/30">
            <div class="flex items-center justify-between text-xs text-gray-400 mb-1">
              <span>Progress</span>
              <span>{getFinishedCount()}/{room()?.members.length} finished</span>
            </div>
            <div class="h-1.5 bg-gray-700 rounded-full overflow-hidden">
              <div
                class="h-full bg-purple-500 transition-all duration-300"
                style={{
                  width: `${(getFinishedCount() / (room()?.members.length || 1)) * 100}%`
                }}
              />
            </div>
          </div>

          {/* Members List */}
          <div class="max-h-[300px] overflow-y-auto">
            <For each={getSortedMembers()}>
              {(member, index) => (
                <div class={`px-3 py-2 flex items-center gap-2 border-b border-gray-800 last:border-b-0 ${
                  member.userId === userId ? 'bg-purple-900/20' : ''
                }`}>
                  {/* Rank */}
                  <div class="w-5 text-center text-xs font-mono text-gray-500">
                    #{index() + 1}
                  </div>

                  {/* Status Indicator */}
                  <div class={`w-2 h-2 rounded-full ${getMemberStatusColor(member)}`} />

                  {/* Name */}
                  <div class="flex-1 min-w-0">
                    <div class="text-sm text-white truncate flex items-center gap-1">
                      {member.username}
                      {member.userId === userId && (
                        <span class="text-[10px] text-purple-400">(you)</span>
                      )}
                      {member.userId === room()?.hostUserId && (
                        <span class="text-[10px] text-yellow-400">*</span>
                      )}
                    </div>
                  </div>

                  {/* Score */}
                  <div class="text-sm font-mono text-green-400">
                    {member.score}
                  </div>
                </div>
              )}
            </For>
          </div>

          {/* Waiting State */}
          <Show when={props.isWaiting}>
            <div class="p-3 bg-yellow-900/30 border-t border-yellow-700/50">
              <div class="text-center text-yellow-300 text-sm">
                Waiting for players...
              </div>
              <Show when={hostMode() && props.onNextClip}>
                <button
                  onClick={props.onNextClip}
                  class="w-full mt-2 py-2 bg-purple-600 hover:bg-purple-500 rounded text-white text-sm font-medium"
                >
                  Next Clip
                </button>
              </Show>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
}
