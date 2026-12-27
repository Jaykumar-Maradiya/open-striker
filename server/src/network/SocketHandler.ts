import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  isValidCharacterId,
  isValidWeaponId,
  type ClientToServerEvents,
  type NetworkScope,
  type ServerToClientEvents
} from '@operation-strike/shared';
import { verifyToken } from '../auth/token.js';
import type { DatabaseService } from '../db/database.js';
import type { GameRoom } from '../game/GameRoom.js';
import { isFiniteVec3, RateLimiter, sanitizeName } from '../game/RateLimiter.js';
import { RoomManager } from '../game/RoomManager.js';

export type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;
export type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function setupSocketHandler(
  io: TypedIO,
  db: DatabaseService,
  scope: NetworkScope
): RoomManager {
  const rateLimiter = new RateLimiter();

  const roomManager = new RoomManager(
    {
      onState: (roomId, snapshot) => {
        io.to(roomId).emit('game:state', snapshot);
      },
      onShot: (roomId, shot) => {
        io.to(roomId).emit('game:shot', shot);
      },
      onHitConfirm: (socketId, hit) => {
        io.to(socketId).emit('game:hitConfirm', hit);
      },
      onDamageTaken: (socketId, dmg) => {
        io.to(socketId).emit('game:damageTaken', dmg);
      },
      onKill: (roomId, entry) => {
        io.to(roomId).emit('game:kill', entry);
      },
      onNotice: (roomId, message) => {
        io.to(roomId).emit('lobby:notice', message);
      },
      onKick: (socketId, reason) => {
        const targetSock = io.sockets.sockets.get(socketId);
        if (targetSock) {
          const prev = roomManager.getRoomForSocket(socketId);
          if (prev) targetSock.leave(prev.id);
          roomManager.unbindSocket(socketId);
          targetSock.emit('room:kicked', reason);
        }
      },
      onRoomClosed: (roomId, reason) => {
        io.to(roomId).emit('room:closed', reason);
        io.in(roomId).socketsLeave(roomId);
      },
      onMatchEnd: (roomId, summary, userStats) => {
        io.to(roomId).emit('game:matchEnd', summary);
        // Only online authoritative matches persist coins/XP/mastery to online accounts
        if (scope === 'online') {
          for (const [userId, rec] of userStats.entries()) {
            db.recordAuthoritativeMatchReward({
              userId,
              characterId: rec.characterId,
              mode: summary.mode,
              mapId: summary.mapId,
              score: rec.score,
              shotsFired: rec.shotsFired,
              shotsHit: rec.shotsHit,
              bestStreak: rec.bestStreak,
              weaponStats: rec.weaponStats,
              reward: rec.reward
            }).catch((err) => console.error('[DB] Failed to save authoritative match reward:', err));
          }
        }
      }
    },
    scope
  );

  const joinRoomInstance = async (
    socket: TypedSocket,
    room: GameRoom,
    params: {
      playerName: string;
      characterId: string;
      weaponId: string;
      sessionId?: string;
      token?: string;
      inviteCode?: string;
      bypassPrivateCheck?: boolean;
    }
  ) => {
    // Enforce private room access control
    if (room.config.isPrivate && !params.bypassPrivateCheck) {
      const provided = (params.inviteCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!provided || provided !== room.inviteCode) {
        socket.emit('room:error', 'This is a private room. A valid invitation code is required.');
        return;
      }
    }

    const prev = roomManager.leaveRoom(socket.id);
    if (prev.roomId) {
      socket.leave(prev.roomId);
    }

    const auth = params.token ? verifyToken(params.token) : null;
    const dbUser = auth && scope === 'online' ? await db.findById(auth.userId) : null;
    const finalName = auth
      ? auth.username
      : sanitizeName(params.playerName, `Op-${socket.id.slice(0, 4)}`);
    const finalChar = isValidCharacterId(params.characterId) ? params.characterId : 'vanguard';
    const finalWeapon = isValidWeaponId(params.weaponId) ? params.weaponId : 'pistol';
    const sessionId =
      typeof params.sessionId === 'string' && params.sessionId.length >= 6
        ? params.sessionId.slice(0, 64)
        : crypto.randomUUID();

    const { player, replacedSocketId } = room.addHumanPlayer({
      socketId: socket.id,
      sessionId,
      userId: auth ? auth.userId : null,
      name: finalName,
      characterId: finalChar,
      weaponId: finalWeapon,
      ownedWeapons: dbUser ? dbUser.ownedWeapons : null,
      weaponUpgrades: dbUser ? dbUser.weaponUpgrades : undefined,
      ownedCharacters: dbUser ? dbUser.ownedCharacters : null,
      characterUpgrades: dbUser ? dbUser.characterUpgrades : undefined,
      characterCosmetics: dbUser ? dbUser.characterCosmeticLoadouts : undefined,
      startingTotalXp: dbUser ? dbUser.xp : 0
    });

    if (!player) {
      socket.emit('room:error', 'Room is full.');
      return;
    }

    if (replacedSocketId) {
      const oldSock = io.sockets.sockets.get(replacedSocketId);
      if (oldSock) {
        oldSock.leave(room.id);
        oldSock.emit('room:kicked', 'Session moved to another connection.');
      }
      roomManager.unbindSocket(replacedSocketId);
    }

    roomManager.assignSocketToRoom(socket.id, room.id);
    socket.join(room.id);
    socket.emit('room:joined', {
      roomId: room.id,
      playerId: socket.id,
      sessionId,
      snapshot: room.getSnapshot()
    });
    io.emit('rooms:list', roomManager.listPublicRooms());
  };

  io.on('connection', (socket) => {
    socket.emit('rooms:list', roomManager.listPublicRooms());

    socket.on('rooms:fetch', () => {
      if (!rateLimiter.allow(`${socket.id}:rooms`, 15, 5000)) return;
      socket.emit('rooms:list', roomManager.listPublicRooms());
    });

    socket.on('room:create', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:create`, 6, 10000)) {
        socket.emit('room:error', 'Too many room creation requests.');
        return;
      }
      const startInLobby = payload.startInLobby !== false;
      const room = roomManager.createRoom(payload.config || {}, startInLobby);
      if (!room) {
        socket.emit('room:error', 'Maximum room limit reached.');
        return;
      }
      joinRoomInstance(socket, room, {
        playerName: payload.playerName,
        characterId: payload.characterId,
        weaponId: payload.weaponId,
        sessionId: payload.sessionId,
        token: payload.token,
        bypassPrivateCheck: true
      });
    });

    socket.on('room:join', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:join`, 12, 5000)) return;
      const room = roomManager.getRoom(payload.roomId);
      if (!room) {
        socket.emit('room:error', 'Room not found or no longer active.');
        return;
      }
      joinRoomInstance(socket, room, {
        playerName: payload.playerName,
        characterId: payload.characterId,
        weaponId: payload.weaponId,
        sessionId: payload.sessionId,
        token: payload.token,
        inviteCode: payload.inviteCode
      });
    });

    socket.on('room:joinByCode', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:code`, 12, 5000)) {
        socket.emit('room:error', 'Too many join attempts. Please wait a moment.');
        return;
      }
      if (!payload || typeof payload.inviteCode !== 'string' || !payload.inviteCode.trim()) {
        socket.emit('room:error', 'Please enter a valid invitation code.');
        return;
      }
      const room = roomManager.getRoomByInviteCode(payload.inviteCode);
      if (!room) {
        socket.emit('room:error', 'Invalid or expired invitation code.');
        return;
      }
      joinRoomInstance(socket, room, {
        playerName: payload.playerName,
        characterId: payload.characterId,
        weaponId: payload.weaponId,
        sessionId: payload.sessionId,
        token: payload.token,
        inviteCode: payload.inviteCode,
        bypassPrivateCheck: true
      });
    });

    socket.on('room:quickMatch', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:qm`, 8, 5000)) return;
      const room = roomManager.findOrCreateQuickMatch(payload.mode, payload.mapId);
      if (!room) {
        socket.emit('room:error', 'Unable to find or create match.');
        return;
      }
      joinRoomInstance(socket, room, {
        playerName: payload.playerName,
        characterId: payload.characterId,
        weaponId: payload.weaponId,
        sessionId: payload.sessionId,
        token: payload.token,
        bypassPrivateCheck: true
      });
    });

    socket.on('room:reconnect', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:reconnect`, 5, 10_000)) {
        socket.emit('room:error', 'Too many reconnect attempts.');
        return;
      }
      if (!payload?.roomId || !payload?.sessionId) {
        socket.emit('room:error', 'Invalid reconnect session.');
        return;
      }
      const room = roomManager.getRoom(payload.roomId);
      if (!room) {
        socket.emit('room:error', 'Previous room is no longer available.');
        return;
      }
      const verified = payload.authToken ? verifyToken(payload.authToken) : null;
      const restored = room.reconnectPlayer(socket.id, payload.sessionId, verified?.userId ?? null);
      if (!restored) {
        socket.emit('room:error', 'Session expired. Please rejoin the room.');
        return;
      }
      roomManager.assignSocketToRoom(socket.id, room.id);
      socket.join(room.id);
      socket.emit('room:joined', {
        roomId: room.id,
        playerId: socket.id,
        sessionId: payload.sessionId,
        snapshot: room.getSnapshot()
      });
    });

    socket.on('room:leave', () => {
      const { roomId } = roomManager.leaveRoom(socket.id);
      if (roomId) {
        socket.leave(roomId);
        io.emit('rooms:list', roomManager.listPublicRooms());
      }
    });

    // ==================== LOBBY CONTROLS ====================

    socket.on('lobby:setReady', (ready) => {
      if (!rateLimiter.allow(`${socket.id}:ready`, 15, 3000)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.setPlayerReady(socket.id, Boolean(ready));
    });

    socket.on('lobby:setTeam', (team) => {
      if (!rateLimiter.allow(`${socket.id}:team`, 12, 3000)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      const err = room.setPlayerTeam(socket.id, team);
      if (err) socket.emit('room:error', err);
    });

    socket.on('lobby:updateConfig', (partial) => {
      if (!rateLimiter.allow(`${socket.id}:cfg`, 20, 3000)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      const err = room.updateConfig(socket.id, partial || {});
      if (err) {
        socket.emit('room:error', err);
      } else {
        io.emit('rooms:list', roomManager.listPublicRooms());
      }
    });

    socket.on('lobby:kickPlayer', (targetPlayerId) => {
      if (!rateLimiter.allow(`${socket.id}:kick`, 10, 5000)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      const err = room.kickPlayer(socket.id, targetPlayerId);
      if (err) socket.emit('room:error', err);
    });

    socket.on('lobby:startMatch', () => {
      if (!rateLimiter.allow(`${socket.id}:start`, 5, 5000)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      const err = room.startMatch(socket.id);
      if (err) {
        socket.emit('room:error', err);
      } else {
        io.emit('rooms:list', roomManager.listPublicRooms());
      }
    });

    socket.on('lobby:endMatch', () => {
      if (!rateLimiter.allow(`${socket.id}:end`, 5, 5000)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      const err = room.endMatchByHost(socket.id);
      if (err) socket.emit('room:error', err);
    });

    // ==================== GAMEPLAY INPUTS ====================

    socket.on('player:input', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:input`, 65, 1000)) return;
      if (!payload || !isFiniteVec3(payload.position)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.handleInput(socket.id, payload);
    });

    socket.on('player:shoot', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:shoot`, 25, 1000)) return;
      if (!payload || !isFiniteVec3(payload.origin) || !isFiniteVec3(payload.direction)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.handleShoot(socket.id, payload);
    });

    socket.on('player:melee', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:melee`, 4, 1000)) return;
      if (!payload || !isFiniteVec3(payload.origin) || !isFiniteVec3(payload.direction)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.handleMelee(socket.id, payload);
    });

    socket.on('player:grenade', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:grenade`, 2, 1000)) return;
      if (!payload || !isFiniteVec3(payload.origin) || !isFiniteVec3(payload.direction)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.handleGrenade(socket.id, payload);
    });

    socket.on('player:reload', () => {
      if (!rateLimiter.allow(`${socket.id}:reload`, 5, 1000)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.startReload(socket.id);
    });

    socket.on('player:switchWeapon', (weaponId) => {
      if (!rateLimiter.allow(`${socket.id}:weapon`, 10, 1000)) return;
      if (!isValidWeaponId(weaponId)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.switchWeapon(socket.id, weaponId);
    });

    socket.on('player:selectCharacter', (characterId) => {
      if (!rateLimiter.allow(`${socket.id}:char`, 10, 2000)) return;
      if (!isValidCharacterId(characterId)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      room.selectCharacter(socket.id, characterId);
    });

    socket.on('player:tacticalPing', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:pingmark`, 4, 2000)) return;
      if (!payload || !isFiniteVec3(payload.position)) return;
      const room = roomManager.getRoomForSocket(socket.id);
      if (!room) return;
      const snap = room.getSnapshot();
      const sender = snap.players.find((p) => p.id === socket.id);
      if (!sender) return;
      io.to(room.id).emit('game:tacticalPing', {
        senderId: sender.id,
        senderName: sender.name,
        team: sender.team,
        position: payload.position,
        label: String(payload.label || 'PING').slice(0, 12)
      });
    });

    socket.on('game:ping', (clientTime) => {
      socket.emit('game:pong', clientTime);
    });

    socket.on('disconnect', () => {
      rateLimiter.clearPrefix(`${socket.id}:`);
      const { roomId } = roomManager.handleDisconnect(socket.id);
      if (roomId) {
        io.emit('rooms:list', roomManager.listPublicRooms());
      }
    });
  });

  return roomManager;
}
