/**
 * Room Service - Client-side multiplayer room management
 *
 * Manages Socket.io connection and provides reactive state for rooms.
 */

import { createSignal } from 'solid-js';
import { io, Socket } from 'socket.io-client';
import { getSocketUrl } from './serverConfig';
import { getToken } from './authService';

// ============ Types ============

export interface RoomMember {
  roomId: string;
  userId: string;
  username: string;
  isReady: boolean;
  clipStatus: 'waiting' | 'playing' | 'completed' | 'failed' | 'disconnected';
  score: number;
  joinedAt: string;
}

export interface Room {
  id: string;
  code: string;
  name: string;
  hostUserId: string;
  playlistId: string;
  currentClipIndex: number;
  status: 'lobby' | 'playing' | 'paused' | 'waiting' | 'finished';
  isPublic: boolean;
  maxPlayers: number;
  createdAt: string;
  members: RoomMember[];
}

export interface RoomPlaylist {
  id: string;
  name: string;
  clipIds: string[];
  mode: string;
}

export type RoomEventType =
  | 'connected'
  | 'disconnected'
  | 'error'
  | 'member-joined'
  | 'member-left'
  | 'member-ready'
  | 'member-finished'
  | 'member-disconnected'
  | 'all-ready'
  | 'game-started'
  | 'all-finished'
  | 'clip-started'
  | 'game-finished'
  | 'room-closed'
  | 'host-changed'
  | 'paused'
  | 'resumed';

export type RoomEventCallback = (event: RoomEventType, data: unknown) => void;

// ============ Constants ============

const SOCKET_OPERATION_TIMEOUT = 10000; // 10 seconds for socket operations

// ============ Reactive State ============

const [socket, setSocket] = createSignal<Socket | null>(null);
const [isConnected, setIsConnected] = createSignal(false);
const [isConnecting, setIsConnecting] = createSignal(false);
const [connectionError, setConnectionError] = createSignal<string | null>(null);
const [currentRoom, setCurrentRoom] = createSignal<Room | null>(null);
const [currentPlaylist, setCurrentPlaylist] = createSignal<RoomPlaylist | null>(null);
const [publicRooms, setPublicRooms] = createSignal<Room[]>([]);

// Event listeners
const eventListeners = new Set<RoomEventCallback>();

// ============ Helper Functions ============

function emitEvent(type: RoomEventType, data: unknown = {}): void {
  eventListeners.forEach(listener => listener(type, data));
}

function updateRoomFromResponse(roomData: Room | null): void {
  if (roomData) {
    setCurrentRoom(roomData);
  }
}

/**
 * Wrap socket emit with timeout to prevent hanging promises
 */
function emitWithTimeout<T>(
  s: Socket,
  event: string,
  data: unknown,
  timeout: number = SOCKET_OPERATION_TIMEOUT
): Promise<T> {
  return new Promise((resolve, reject) => {
    console.log(`[Room] Emitting '${event}' with data:`, data);

    const timeoutId = setTimeout(() => {
      console.error(`[Room] '${event}' timed out after ${timeout}ms`);
      reject(new Error(`Socket operation '${event}' timed out after ${timeout}ms`));
    }, timeout);

    s.emit(event, data, (response: T) => {
      clearTimeout(timeoutId);
      console.log(`[Room] '${event}' response:`, response);
      resolve(response);
    });
  });
}

/**
 * Wrap socket emit (no data) with timeout
 */
function emitWithTimeoutNoData<T>(
  s: Socket,
  event: string,
  timeout: number = SOCKET_OPERATION_TIMEOUT
): Promise<T> {
  return new Promise((resolve, reject) => {
    console.log(`[Room] Emitting '${event}' (no data)`);

    const timeoutId = setTimeout(() => {
      console.error(`[Room] '${event}' timed out after ${timeout}ms`);
      reject(new Error(`Socket operation '${event}' timed out after ${timeout}ms`));
    }, timeout);

    s.emit(event, (response: T) => {
      clearTimeout(timeoutId);
      console.log(`[Room] '${event}' response:`, response);
      resolve(response);
    });
  });
}

// ============ Socket Connection ============

// Track pending connection promise to avoid duplicate connections
let pendingConnection: Promise<void> | null = null;

/**
 * Connect to the Socket.io server
 */
export function connectSocket(): Promise<void> {
  // Already connected
  if (isConnected() && socket()) {
    return Promise.resolve();
  }

  // Connection already in progress - return existing promise
  if (isConnecting() && pendingConnection) {
    return pendingConnection;
  }

  pendingConnection = new Promise((resolve, reject) => {
    const token = getToken();
    if (!token) {
      const error = 'Not authenticated';
      setConnectionError(error);
      setIsConnecting(false);
      pendingConnection = null;
      reject(new Error(error));
      return;
    }

    setIsConnecting(true);
    setConnectionError(null);

    // Disconnect existing socket if any (but don't clear room state)
    const existingSocket = socket();
    if (existingSocket) {
      existingSocket.removeAllListeners();
      existingSocket.disconnect();
      setSocket(null);
    }

    const socketUrl = getSocketUrl();
    const newSocket = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      // Limit reconnection attempts to prevent infinite loops
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000,
    });

    newSocket.on('connect', () => {
      console.log('Socket connected');
      setIsConnected(true);
      setIsConnecting(false);
      setConnectionError(null);
      pendingConnection = null;
      emitEvent('connected');
      resolve();
    });

    newSocket.on('disconnect', (reason) => {
      console.log('Socket disconnected:', reason);
      setIsConnected(false);
      // DON'T clear room state on disconnect - allow reconnection
      // Only clear on explicit leave or room-closed event
      emitEvent('disconnected');
    });

    newSocket.on('connect_error', (error) => {
      console.error('Socket connection error:', error.message);
      setConnectionError(error.message);
      // Don't immediately reject - let Socket.io retry first
    });

    // Handle when all reconnection attempts failed
    newSocket.io.on('reconnect_failed', () => {
      console.error('Socket reconnection failed after all attempts');
      setIsConnected(false);
      setIsConnecting(false);
      setConnectionError('Failed to connect after multiple attempts');
      pendingConnection = null;
      emitEvent('error', { error: 'Connection failed' });
      reject(new Error('Connection failed'));
    });

    // Handle successful reconnection
    newSocket.io.on('reconnect', (attemptNumber) => {
      console.log('Socket reconnected after', attemptNumber, 'attempts');
      setIsConnected(true);
      setIsConnecting(false);
      setConnectionError(null);

      // Re-join room if we were in one
      const room = currentRoom();
      if (room) {
        console.log('Attempting to rejoin room after reconnection:', room.code);
        newSocket.emit('room:join', { code: room.code }, (response: { success: boolean; room?: Room; playlist?: RoomPlaylist; error?: string }) => {
          if (response.success && response.room) {
            setCurrentRoom(response.room);
            if (response.playlist) {
              setCurrentPlaylist(response.playlist);
            }
            console.log('Successfully rejoined room:', room.code);
          } else {
            console.error('Failed to rejoin room:', response.error);
            // Room might be closed - clear state
            setCurrentRoom(null);
            setCurrentPlaylist(null);
            emitEvent('room-closed', { reason: 'Failed to rejoin after reconnection' });
          }
        });
      }
    });

    // Room events
    newSocket.on('room:member-joined', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('member-joined', data);
    });

    newSocket.on('room:member-left', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('member-left', data);
    });

    newSocket.on('room:member-ready', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('member-ready', data);
    });

    newSocket.on('room:member-finished', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('member-finished', data);
    });

    newSocket.on('room:member-disconnected', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('member-disconnected', data);
    });

    newSocket.on('room:all-ready', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('all-ready', data);
    });

    newSocket.on('room:game-started', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('game-started', data);
    });

    newSocket.on('room:all-finished', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('all-finished', data);
    });

    newSocket.on('room:clip-started', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('clip-started', data);
    });

    newSocket.on('room:game-finished', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('game-finished', data);
    });

    newSocket.on('room:closed', (data) => {
      // Room closed - NOW clear state
      setCurrentRoom(null);
      setCurrentPlaylist(null);
      emitEvent('room-closed', data);
    });

    newSocket.on('room:host-changed', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('host-changed', data);
    });

    newSocket.on('room:paused', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('paused', data);
    });

    newSocket.on('room:resumed', (data) => {
      updateRoomFromResponse(data.room);
      emitEvent('resumed', data);
    });

    setSocket(newSocket);
  });

  return pendingConnection;
}

/**
 * Disconnect from the Socket.io server (soft disconnect - keeps room state for reconnection)
 */
export function disconnectSocket(): void {
  pendingConnection = null;
  const s = socket();
  if (s) {
    s.removeAllListeners();
    s.disconnect();
    setSocket(null);
  }
  setIsConnected(false);
  setIsConnecting(false);
  setConnectionError(null);
  // DON'T clear room state - allow reconnection
}

/**
 * Fully disconnect and clear all room state (for explicit leave)
 */
export function disconnectAndClearState(): void {
  pendingConnection = null;
  const s = socket();
  if (s) {
    s.removeAllListeners();
    s.disconnect();
    setSocket(null);
  }
  setIsConnected(false);
  setIsConnecting(false);
  setConnectionError(null);
  setCurrentRoom(null);
  setCurrentPlaylist(null);
  setPublicRooms([]);
}

/**
 * Ensure socket is connected, connecting if necessary
 */
export async function ensureConnected(): Promise<void> {
  if (isConnected() && socket()) {
    return;
  }
  await connectSocket();
}

// ============ Room Discovery ============

/**
 * Get list of public rooms
 */
export async function listPublicRooms(): Promise<Room[]> {
  await ensureConnected();
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeoutNoData<{ success: boolean; rooms?: Room[]; error?: string }>(
    s, 'room:list'
  );

  if (response.success && response.rooms) {
    setPublicRooms(response.rooms);
    return response.rooms;
  } else {
    throw new Error(response.error || 'Failed to list rooms');
  }
}

/**
 * Get room details by code
 */
export async function getRoomByCode(code: string): Promise<{ room: Room; playlist: RoomPlaylist | null }> {
  await ensureConnected();
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; room?: Room; playlist?: RoomPlaylist; error?: string }>(
    s, 'room:get', { code }
  );

  if (response.success && response.room) {
    return { room: response.room, playlist: response.playlist || null };
  } else {
    throw new Error(response.error || 'Room not found');
  }
}

// ============ Room Management ============

export interface CreateRoomOptions {
  name?: string;
  playlistId: string;
  isPublic?: boolean;
  maxPlayers?: number;
}

/**
 * Create a new room
 */
export async function createRoom(options: CreateRoomOptions): Promise<Room> {
  await ensureConnected();
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; room?: Room; playlist?: RoomPlaylist; error?: string }>(
    s, 'room:create', options
  );

  if (response.success && response.room) {
    setCurrentRoom(response.room);
    if (response.playlist) {
      setCurrentPlaylist(response.playlist);
    }
    return response.room;
  } else {
    throw new Error(response.error || 'Failed to create room');
  }
}

/**
 * Join a room by code
 */
export async function joinRoom(code: string): Promise<Room> {
  await ensureConnected();
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; room?: Room; playlist?: RoomPlaylist; error?: string }>(
    s, 'room:join', { code }
  );

  if (response.success && response.room) {
    setCurrentRoom(response.room);
    if (response.playlist) {
      setCurrentPlaylist(response.playlist);
    }
    return response.room;
  } else {
    throw new Error(response.error || 'Failed to join room');
  }
}

/**
 * Leave current room (clears state)
 */
export async function leaveRoom(): Promise<void> {
  const s = socket();
  if (!s) {
    // No socket, just clear state
    setCurrentRoom(null);
    setCurrentPlaylist(null);
    return;
  }

  try {
    const response = await emitWithTimeout<{ success: boolean; error?: string }>(
      s, 'room:leave', {}
    );

    if (!response.success) {
      console.warn('Leave room failed:', response.error);
    }
  } catch (err) {
    console.warn('Leave room error:', err);
  }

  // Always clear state on leave
  setCurrentRoom(null);
  setCurrentPlaylist(null);
}

// ============ Ready State ============

/**
 * Set ready status
 */
export async function setReady(isReady: boolean): Promise<void> {
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; error?: string }>(
    s, 'room:ready', { isReady }
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to set ready');
  }
}

// ============ Game Flow ============

/**
 * Start the game (host only)
 */
export async function startGame(): Promise<void> {
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; error?: string }>(
    s, 'room:start', {}
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to start game');
  }
}

/**
 * Report clip finished
 */
export async function finishClip(status: 'completed' | 'failed', score: number = 0): Promise<void> {
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; error?: string }>(
    s, 'room:clip-finished', { status, score }
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to report clip finish');
  }
}

/**
 * Advance to next clip (host only)
 */
export async function nextClip(): Promise<void> {
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; error?: string }>(
    s, 'room:next-clip', {}
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to advance clip');
  }
}

/**
 * Pause the game (host only)
 */
export async function pauseGame(): Promise<void> {
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; error?: string }>(
    s, 'room:pause', {}
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to pause game');
  }
}

/**
 * Resume the game (host only)
 */
export async function resumeGame(): Promise<void> {
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; error?: string }>(
    s, 'room:resume', {}
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to resume game');
  }
}

/**
 * Skip to next clip immediately (host only)
 */
export async function skipClip(): Promise<void> {
  const s = socket();
  if (!s) throw new Error('Not connected');

  const response = await emitWithTimeout<{ success: boolean; error?: string }>(
    s, 'room:skip', {}
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to skip clip');
  }
}

// ============ Event Listeners ============

/**
 * Subscribe to room events
 */
export function onRoomEvent(callback: RoomEventCallback): () => void {
  eventListeners.add(callback);
  return () => eventListeners.delete(callback);
}

// ============ Reactive Getters ============

export function getIsConnected(): boolean {
  return isConnected();
}

export function getConnectionError(): string | null {
  return connectionError();
}

export function getCurrentRoom(): Room | null {
  return currentRoom();
}

export function getCurrentPlaylist(): RoomPlaylist | null {
  return currentPlaylist();
}

export function getPublicRooms(): Room[] {
  return publicRooms();
}

export function isHost(): boolean {
  const room = currentRoom();
  if (!room) return false;

  // Get current user ID from token
  const token = getToken();
  if (!token) return false;

  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return room.hostUserId === payload.userId;
  } catch {
    return false;
  }
}

export function getCurrentUserId(): string | null {
  const token = getToken();
  if (!token) return null;

  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.userId;
  } catch {
    return null;
  }
}

export function getCurrentMember(): RoomMember | null {
  const room = currentRoom();
  if (!room) return null;

  const userId = getCurrentUserId();
  if (!userId) return null;

  return room.members.find(m => m.userId === userId) || null;
}

export function areAllMembersReady(): boolean {
  const room = currentRoom();
  if (!room || room.members.length === 0) return false;
  return room.members.every(m => m.isReady);
}

export function areAllMembersFinished(): boolean {
  const room = currentRoom();
  if (!room || room.members.length === 0) return false;
  return room.members.every(m =>
    m.clipStatus === 'completed' ||
    m.clipStatus === 'failed' ||
    m.clipStatus === 'disconnected'
  );
}

export function getActiveMemberCount(): number {
  const room = currentRoom();
  if (!room) return 0;
  return room.members.filter(m => m.clipStatus !== 'disconnected').length;
}

export function getFinishedMemberCount(): number {
  const room = currentRoom();
  if (!room) return 0;
  return room.members.filter(m =>
    m.clipStatus === 'completed' ||
    m.clipStatus === 'failed'
  ).length;
}

export function isGamePaused(): boolean {
  const room = currentRoom();
  return room?.status === 'paused';
}

// ============ Reactive Signals for SolidJS ============

export {
  isConnected as isConnectedSignal,
  isConnecting as isConnectingSignal,
  connectionError as connectionErrorSignal,
  currentRoom as currentRoomSignal,
  currentPlaylist as currentPlaylistSignal,
  publicRooms as publicRoomsSignal,
};

// Also export setters for external state management if needed
export {
  setCurrentRoom,
  setCurrentPlaylist,
};
