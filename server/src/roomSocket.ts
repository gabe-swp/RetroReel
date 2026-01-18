/**
 * Room Socket Handler - Real-time multiplayer room management
 *
 * Handles WebSocket events for:
 * - Room creation, joining, leaving
 * - Player ready states
 * - Clip sync (all players start/end clips together)
 * - Player status updates (completed, failed, disconnected)
 */

import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import {
  generateId,
  createRoom,
  getRoomById,
  getRoomByCode,
  getRoomWithMembers,
  getRoomWithMembersByCode,
  getPublicRoomsWithMembers,
  updateRoom,
  deleteRoom,
  addRoomMember,
  getRoomMember,
  getRoomMemberCount,
  getRoomMembersWithUsers,
  updateRoomMember,
  removeRoomMember,
  setAllMembersClipStatus,
  setAllMembersReady,
  areAllMembersFinishedClip,
  areAllMembersReady,
  roomWithMembersToApi,
  roomToApi,
  roomMemberToApi,
  getPlaylistById,
  playlistToApi,
  Room,
  RoomStatus,
  ClipMemberStatus,
} from './db';

const JWT_SECRET = process.env.JWT_SECRET || 'gametok-dev-secret-change-in-production';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  username?: string;
  currentRoomId?: string;
}

interface JWTPayload {
  userId: string;
  username: string;
  email: string;
  isAdmin: boolean;
}

// Track which sockets are in which rooms (for cleanup)
const socketRoomMap = new Map<string, string>(); // socketId -> roomId

export function setupRoomSocket(io: Server): void {
  // Authentication middleware
  io.use((socket: AuthenticatedSocket, next) => {
    const token = socket.handshake.auth?.token;

    if (!token) {
      return next(new Error('Authentication required'));
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET) as JWTPayload;
      socket.userId = decoded.userId;
      socket.username = decoded.username;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: AuthenticatedSocket) => {
    console.log(`Socket connected: ${socket.id} (user: ${socket.username})`);

    // ============ Room Discovery ============

    // Get list of public rooms
    socket.on('room:list', (callback) => {
      console.log(`[Room] room:list requested by ${socket.username}`);
      try {
        const rooms = getPublicRoomsWithMembers();
        console.log(`[Room] room:list returning ${rooms.length} rooms`);
        callback({ success: true, rooms: rooms.map(roomWithMembersToApi) });
      } catch (error) {
        console.error('[Room] Error listing rooms:', error);
        callback({ success: false, error: 'Failed to list rooms' });
      }
    });

    // Get room by code (for join preview)
    socket.on('room:get', ({ code }, callback) => {
      console.log(`[Room] room:get requested by ${socket.username} for code: ${code}`);
      try {
        const room = getRoomWithMembersByCode(code);
        if (!room) {
          console.log(`[Room] room:get: Room not found for code ${code}`);
          callback({ success: false, error: 'Room not found' });
          return;
        }

        // Get playlist info
        const playlist = getPlaylistById(room.playlist_id);
        console.log(`[Room] room:get: Found room ${room.code}, playlist: ${playlist?.name || 'none'}`);

        callback({
          success: true,
          room: roomWithMembersToApi(room),
          playlist: playlist ? playlistToApi(playlist) : null,
        });
      } catch (error) {
        console.error('[Room] Error getting room:', error);
        callback({ success: false, error: 'Failed to get room' });
      }
    });

    // ============ Room Management ============

    // Create a new room
    socket.on('room:create', ({ name, playlistId, isPublic, maxPlayers }, callback) => {
      console.log(`[Room] room:create requested by ${socket.username}, playlist: ${playlistId}`);
      try {
        if (!socket.userId) {
          console.log('[Room] room:create: Not authenticated');
          callback({ success: false, error: 'Not authenticated' });
          return;
        }

        // Verify playlist exists
        const playlist = getPlaylistById(playlistId);
        if (!playlist) {
          console.log(`[Room] room:create: Playlist not found: ${playlistId}`);
          callback({ success: false, error: 'Playlist not found' });
          return;
        }

        const roomId = generateId('room');
        const room = createRoom({
          id: roomId,
          name: name || `${socket.username}'s Room`,
          host_user_id: socket.userId,
          playlist_id: playlistId,
          current_clip_index: 0,
          status: 'lobby',
          is_public: isPublic !== false ? 1 : 0,
          max_players: maxPlayers || 8,
        });

        // Add host as first member
        addRoomMember({
          room_id: roomId,
          user_id: socket.userId,
          is_ready: 0,
          clip_status: 'waiting',
          score: 0,
        });

        // Join the socket.io room
        socket.join(roomId);
        socket.currentRoomId = roomId;
        socketRoomMap.set(socket.id, roomId);

        console.log(`[Room] Room created: ${room.code} by ${socket.username} (id: ${roomId})`);

        const roomWithMembers = getRoomWithMembers(roomId);
        callback({
          success: true,
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : roomToApi(room),
          playlist: playlistToApi(playlist),
        });
      } catch (error) {
        console.error('[Room] Error creating room:', error);
        callback({ success: false, error: 'Failed to create room' });
      }
    });

    // Join a room by code
    socket.on('room:join', ({ code }, callback) => {
      console.log(`[Room] room:join requested by ${socket.username} for code: ${code}`);
      try {
        if (!socket.userId) {
          console.log('[Room] room:join: Not authenticated');
          callback({ success: false, error: 'Not authenticated' });
          return;
        }

        const room = getRoomByCode(code);
        if (!room) {
          console.log(`[Room] room:join: Room not found for code ${code}`);
          callback({ success: false, error: 'Room not found' });
          return;
        }

        // Check if room is full
        const memberCount = getRoomMemberCount(room.id);
        console.log(`[Room] room:join: Room ${code} has ${memberCount}/${room.max_players} members`);
        if (memberCount >= room.max_players) {
          callback({ success: false, error: 'Room is full' });
          return;
        }

        // Check if already a member (rejoin scenario)
        const existingMember = getRoomMember(room.id, socket.userId);

        if (existingMember) {
          console.log(`[Room] room:join: User ${socket.username} is rejoining room ${code}`);
          // Rejoin - always allowed for existing members
          // If they were disconnected during play, restore to playing
          // If in lobby, reset to waiting
          const newStatus = room.status === 'lobby' ? 'waiting' :
            (existingMember.clip_status === 'disconnected' ? 'playing' : existingMember.clip_status);
          updateRoomMember(room.id, socket.userId, { clip_status: newStatus });
        } else {
          // New member - check if room is joinable
          if (room.status !== 'lobby') {
            console.log(`[Room] room:join: Room ${code} is not in lobby status (${room.status})`);
            callback({ success: false, error: 'Room is not accepting new players' });
            return;
          }

          console.log(`[Room] room:join: Adding new member ${socket.username} to room ${code}`);
          // Add as new member
          addRoomMember({
            room_id: room.id,
            user_id: socket.userId,
            is_ready: 0,
            clip_status: 'waiting',
            score: 0,
          });
        }

        // Leave any existing room first
        if (socket.currentRoomId && socket.currentRoomId !== room.id) {
          console.log(`[Room] room:join: Leaving previous room ${socket.currentRoomId}`);
          leaveRoom(socket);
        }

        // Join the socket.io room
        socket.join(room.id);
        socket.currentRoomId = room.id;
        socketRoomMap.set(socket.id, room.id);

        const roomWithMembers = getRoomWithMembers(room.id);
        const playlist = getPlaylistById(room.playlist_id);

        console.log(`[Room] ${socket.username} joined room ${room.code} successfully`);

        // Notify other room members
        socket.to(room.id).emit('room:member-joined', {
          userId: socket.userId,
          username: socket.username,
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
        });

        callback({
          success: true,
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : roomToApi(room),
          playlist: playlist ? playlistToApi(playlist) : null,
        });
      } catch (error) {
        console.error('[Room] Error joining room:', error);
        callback({ success: false, error: 'Failed to join room' });
      }
    });

    // Leave current room
    socket.on('room:leave', (_data, callback) => {
      console.log(`[Room] room:leave requested by ${socket.username}`);
      try {
        leaveRoom(socket);
        callback({ success: true });
      } catch (error) {
        console.error('Error leaving room:', error);
        callback({ success: false, error: 'Failed to leave room' });
      }
    });

    // ============ Ready State ============

    // Toggle ready status
    socket.on('room:ready', ({ isReady }, callback) => {
      try {
        if (!socket.userId || !socket.currentRoomId) {
          callback({ success: false, error: 'Not in a room' });
          return;
        }

        const roomId = socket.currentRoomId;
        const room = getRoomById(roomId);

        if (!room || room.status !== 'lobby') {
          callback({ success: false, error: 'Cannot change ready state now' });
          return;
        }

        updateRoomMember(roomId, socket.userId, { is_ready: isReady ? 1 : 0 });

        const roomWithMembers = getRoomWithMembers(roomId);

        // Broadcast to all room members
        io.to(roomId).emit('room:member-ready', {
          userId: socket.userId,
          isReady,
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
        });

        // Check if all members are ready - auto-start if host is ready
        if (isReady && areAllMembersReady(roomId)) {
          io.to(roomId).emit('room:all-ready', {
            room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
          });
        }

        callback({ success: true });
      } catch (error) {
        console.error('Error setting ready:', error);
        callback({ success: false, error: 'Failed to set ready state' });
      }
    });

    // ============ Game Flow ============

    // Host starts the game (moves from lobby to playing)
    socket.on('room:start', (_data, callback) => {
      console.log(`[Room] room:start requested by ${socket.username}`);
      try {
        if (!socket.userId || !socket.currentRoomId) {
          callback({ success: false, error: 'Not in a room' });
          return;
        }

        const roomId = socket.currentRoomId;
        const room = getRoomById(roomId);

        if (!room) {
          callback({ success: false, error: 'Room not found' });
          return;
        }

        // Only host can start
        if (room.host_user_id !== socket.userId) {
          callback({ success: false, error: 'Only host can start the game' });
          return;
        }

        if (room.status !== 'lobby') {
          callback({ success: false, error: 'Game already started' });
          return;
        }

        // Check all members are ready
        if (!areAllMembersReady(roomId)) {
          callback({ success: false, error: 'Not all players are ready' });
          return;
        }

        // Start the game
        updateRoom(roomId, { status: 'playing', current_clip_index: 0 });
        setAllMembersClipStatus(roomId, 'playing');

        const roomWithMembers = getRoomWithMembers(roomId);

        console.log(`Room ${room.code} started by ${socket.username}`);

        // Broadcast game start
        io.to(roomId).emit('room:game-started', {
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
          clipIndex: 0,
        });

        callback({ success: true });
      } catch (error) {
        console.error('Error starting game:', error);
        callback({ success: false, error: 'Failed to start game' });
      }
    });

    // Player finished their clip (completed or failed)
    socket.on('room:clip-finished', ({ status, score }, callback) => {
      try {
        if (!socket.userId || !socket.currentRoomId) {
          callback({ success: false, error: 'Not in a room' });
          return;
        }

        const roomId = socket.currentRoomId;
        const room = getRoomById(roomId);

        if (!room || room.status !== 'playing') {
          callback({ success: false, error: 'Game not in progress' });
          return;
        }

        const clipStatus: ClipMemberStatus = status === 'completed' ? 'completed' : 'failed';
        const member = getRoomMember(roomId, socket.userId);
        const newScore = (member?.score || 0) + (score || 0);

        updateRoomMember(roomId, socket.userId, {
          clip_status: clipStatus,
          score: newScore,
        });

        const roomWithMembers = getRoomWithMembers(roomId);

        // Broadcast to all room members
        io.to(roomId).emit('room:member-finished', {
          userId: socket.userId,
          username: socket.username,
          status: clipStatus,
          score: newScore,
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
        });

        // Check if all members are done
        if (areAllMembersFinishedClip(roomId)) {
          const playlist = getPlaylistById(room.playlist_id);
          const clipIds = playlist ? JSON.parse(playlist.clip_ids || '[]') : [];
          const nextIndex = room.current_clip_index + 1;

          if (nextIndex >= clipIds.length) {
            // Playlist complete
            updateRoom(roomId, { status: 'finished' });
            io.to(roomId).emit('room:game-finished', {
              room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
            });
            console.log(`Room ${room.code} finished`);
          } else {
            // Move to waiting state briefly, then next clip
            updateRoom(roomId, { status: 'waiting' });

            io.to(roomId).emit('room:all-finished', {
              room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
              nextClipIndex: nextIndex,
            });
          }
        }

        callback({ success: true });
      } catch (error) {
        console.error('Error finishing clip:', error);
        callback({ success: false, error: 'Failed to finish clip' });
      }
    });

    // Host advances to next clip (after all-finished)
    socket.on('room:next-clip', (_data, callback) => {
      console.log(`[Room] room:next-clip requested by ${socket.username}`);
      try {
        if (!socket.userId || !socket.currentRoomId) {
          callback({ success: false, error: 'Not in a room' });
          return;
        }

        const roomId = socket.currentRoomId;
        const room = getRoomById(roomId);

        if (!room) {
          callback({ success: false, error: 'Room not found' });
          return;
        }

        // Only host can advance
        if (room.host_user_id !== socket.userId) {
          callback({ success: false, error: 'Only host can advance to next clip' });
          return;
        }

        if (room.status !== 'waiting') {
          callback({ success: false, error: 'Not ready to advance' });
          return;
        }

        const nextIndex = room.current_clip_index + 1;

        // Reset all members and advance
        updateRoom(roomId, { status: 'playing', current_clip_index: nextIndex });
        setAllMembersClipStatus(roomId, 'playing');

        const roomWithMembers = getRoomWithMembers(roomId);

        io.to(roomId).emit('room:clip-started', {
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
          clipIndex: nextIndex,
        });

        callback({ success: true });
      } catch (error) {
        console.error('Error advancing clip:', error);
        callback({ success: false, error: 'Failed to advance clip' });
      }
    });

    // ============ Host Controls ============

    // Host pauses the game for everyone
    socket.on('room:pause', (_data, callback) => {
      console.log(`[Room] room:pause requested by ${socket.username}`);
      try {
        if (!socket.userId || !socket.currentRoomId) {
          callback({ success: false, error: 'Not in a room' });
          return;
        }

        const roomId = socket.currentRoomId;
        const room = getRoomById(roomId);

        if (!room) {
          callback({ success: false, error: 'Room not found' });
          return;
        }

        // Only host can pause
        if (room.host_user_id !== socket.userId) {
          callback({ success: false, error: 'Only host can pause the game' });
          return;
        }

        if (room.status !== 'playing') {
          callback({ success: false, error: 'Game is not in progress' });
          return;
        }

        // Update room status to paused
        updateRoom(roomId, { status: 'paused' });

        const roomWithMembers = getRoomWithMembers(roomId);

        console.log(`Room ${room.code} paused by ${socket.username}`);

        // Broadcast pause to all room members
        io.to(roomId).emit('room:paused', {
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
          pausedBy: socket.username,
        });

        callback({ success: true });
      } catch (error) {
        console.error('Error pausing game:', error);
        callback({ success: false, error: 'Failed to pause game' });
      }
    });

    // Host resumes the game
    socket.on('room:resume', (_data, callback) => {
      console.log(`[Room] room:resume requested by ${socket.username}`);
      try {
        if (!socket.userId || !socket.currentRoomId) {
          callback({ success: false, error: 'Not in a room' });
          return;
        }

        const roomId = socket.currentRoomId;
        const room = getRoomById(roomId);

        if (!room) {
          callback({ success: false, error: 'Room not found' });
          return;
        }

        // Only host can resume
        if (room.host_user_id !== socket.userId) {
          callback({ success: false, error: 'Only host can resume the game' });
          return;
        }

        if (room.status !== 'paused') {
          callback({ success: false, error: 'Game is not paused' });
          return;
        }

        // Resume to playing status
        updateRoom(roomId, { status: 'playing' });

        const roomWithMembers = getRoomWithMembers(roomId);

        console.log(`Room ${room.code} resumed by ${socket.username}`);

        // Broadcast resume to all room members
        io.to(roomId).emit('room:resumed', {
          room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
          resumedBy: socket.username,
        });

        callback({ success: true });
      } catch (error) {
        console.error('Error resuming game:', error);
        callback({ success: false, error: 'Failed to resume game' });
      }
    });

    // Host skips to next clip immediately (even if not all finished)
    socket.on('room:skip', (_data, callback) => {
      console.log(`[Room] room:skip requested by ${socket.username}`);
      try {
        if (!socket.userId || !socket.currentRoomId) {
          callback({ success: false, error: 'Not in a room' });
          return;
        }

        const roomId = socket.currentRoomId;
        const room = getRoomById(roomId);

        if (!room) {
          callback({ success: false, error: 'Room not found' });
          return;
        }

        // Only host can skip
        if (room.host_user_id !== socket.userId) {
          callback({ success: false, error: 'Only host can skip to next clip' });
          return;
        }

        // Can skip during playing, paused, or waiting
        if (room.status !== 'playing' && room.status !== 'paused' && room.status !== 'waiting') {
          callback({ success: false, error: 'Cannot skip in current state' });
          return;
        }

        const playlist = getPlaylistById(room.playlist_id);
        const clipIds = playlist ? JSON.parse(playlist.clip_ids || '[]') : [];
        const nextIndex = room.current_clip_index + 1;

        if (nextIndex >= clipIds.length) {
          // No more clips - finish the game
          updateRoom(roomId, { status: 'finished' });
          io.to(roomId).emit('room:game-finished', {
            room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
          });
          console.log(`Room ${room.code} finished (host skipped on last clip)`);
        } else {
          // Move to next clip
          updateRoom(roomId, { status: 'playing', current_clip_index: nextIndex });
          setAllMembersClipStatus(roomId, 'playing');

          const roomWithMembers = getRoomWithMembers(roomId);

          console.log(`Room ${room.code} skipped to clip ${nextIndex + 1} by ${socket.username}`);

          io.to(roomId).emit('room:clip-started', {
            room: roomWithMembers ? roomWithMembersToApi(roomWithMembers) : null,
            clipIndex: nextIndex,
            skippedBy: socket.username,
          });
        }

        callback({ success: true });
      } catch (error) {
        console.error('Error skipping clip:', error);
        callback({ success: false, error: 'Failed to skip clip' });
      }
    });

    // ============ Cleanup ============

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id} (user: ${socket.username})`);
      handleDisconnect(socket, io);
    });
  });
}

function leaveRoom(socket: AuthenticatedSocket): void {
  if (!socket.userId || !socket.currentRoomId) return;

  const roomId = socket.currentRoomId;
  const room = getRoomById(roomId);

  if (!room) {
    socket.currentRoomId = undefined;
    socketRoomMap.delete(socket.id);
    return;
  }

  const isHostLeaving = room.host_user_id === socket.userId;

  // Handle based on room status
  if (room.status === 'lobby') {
    if (isHostLeaving) {
      // Host leaves during lobby - close the room
      socket.to(roomId).emit('room:closed', { reason: 'Host left' });
      deleteRoom(roomId);
      console.log(`Room ${room.code} deleted (host left during lobby)`);
    } else {
      // Regular member leaves lobby - remove them
      removeRoomMember(roomId, socket.userId);
      socket.to(roomId).emit('room:member-left', {
        userId: socket.userId,
        username: socket.username,
        room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
      });
      console.log(`${socket.username} left room ${room.code}`);

      // Clean up empty room
      if (getRoomMemberCount(roomId) === 0) {
        deleteRoom(roomId);
        console.log(`Room ${room.code} deleted (empty)`);
      }
    }
  } else if (room.status === 'playing' || room.status === 'paused' || room.status === 'waiting') {
    // During gameplay - mark as disconnected instead of removing
    // This allows rejoin and preserves score
    updateRoomMember(roomId, socket.userId, { clip_status: 'disconnected' });

    socket.to(roomId).emit('room:member-disconnected', {
      userId: socket.userId,
      username: socket.username,
      room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
    });

    console.log(`${socket.username} left room ${room.code} (marked disconnected, game in progress)`);

    // If host leaves during game, transfer to next member
    if (isHostLeaving) {
      const remainingMembers = getRoomMembersWithUsers(roomId)
        .filter(m => m.user_id !== socket.userId && m.clip_status !== 'disconnected');

      if (remainingMembers.length > 0) {
        // Transfer host to first active member
        updateRoom(roomId, { host_user_id: remainingMembers[0].user_id } as Partial<Room>);
        socket.to(roomId).emit('room:host-changed', {
          newHostId: remainingMembers[0].user_id,
          newHostUsername: remainingMembers[0].username,
          room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
        });
        console.log(`Host transferred to ${remainingMembers[0].username} in room ${room.code}`);
      }
    }

    // Check if all remaining active members are done
    if (areAllMembersFinishedClip(roomId)) {
      // Trigger clip advancement logic (similar to room:clip-finished handler)
      const playlist = getPlaylistById(room.playlist_id);
      const clipIds = playlist ? JSON.parse(playlist.clip_ids || '[]') : [];
      const nextIndex = room.current_clip_index + 1;

      if (nextIndex >= clipIds.length) {
        updateRoom(roomId, { status: 'finished' });
        socket.to(roomId).emit('room:game-finished', {
          room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
        });
      } else {
        updateRoom(roomId, { status: 'waiting' });
        socket.to(roomId).emit('room:all-finished', {
          room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
          nextClipIndex: nextIndex,
        });
      }
    }
  } else {
    // Room is finished - just remove member
    removeRoomMember(roomId, socket.userId);
    if (getRoomMemberCount(roomId) === 0) {
      deleteRoom(roomId);
      console.log(`Room ${room.code} deleted (empty after finish)`);
    }
  }

  socket.leave(roomId);
  socket.currentRoomId = undefined;
  socketRoomMap.delete(socket.id);
}

function handleDisconnect(socket: AuthenticatedSocket, io: Server): void {
  if (!socket.userId || !socket.currentRoomId) return;

  const roomId = socket.currentRoomId;
  const room = getRoomById(roomId);

  if (!room) {
    socketRoomMap.delete(socket.id);
    return;
  }

  // If game is in progress, mark as disconnected (allow rejoin)
  if (room.status === 'playing' || room.status === 'paused' || room.status === 'waiting') {
    updateRoomMember(roomId, socket.userId, { clip_status: 'disconnected' });

    socket.to(roomId).emit('room:member-disconnected', {
      userId: socket.userId,
      username: socket.username,
      room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
    });

    // Check if all active members are done (disconnected counts as finished)
    if (areAllMembersFinishedClip(roomId)) {
      const playlist = getPlaylistById(room.playlist_id);
      const clipIds = playlist ? JSON.parse(playlist.clip_ids || '[]') : [];
      const nextIndex = room.current_clip_index + 1;

      if (nextIndex >= clipIds.length) {
        updateRoom(roomId, { status: 'finished' });
        io.to(roomId).emit('room:game-finished', {
          room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
        });
      } else {
        updateRoom(roomId, { status: 'waiting' });
        io.to(roomId).emit('room:all-finished', {
          room: getRoomWithMembers(roomId) ? roomWithMembersToApi(getRoomWithMembers(roomId)!) : null,
          nextClipIndex: nextIndex,
        });
      }
    }

    console.log(`${socket.username} disconnected from room ${room.code} (game in progress)`);
  } else {
    // In lobby - just remove
    leaveRoom(socket);
  }

  socketRoomMap.delete(socket.id);
}
