import crypto from 'node:crypto';
import {
  isValidMapId,
  type GameMode,
  type MapId,
  type NetworkScope,
  type RoomConfig,
  type RoomSummary
} from '@operation-strike/shared';
import { CONFIG } from '../config.js';
import { GameRoom, type RoomCallbacks } from './GameRoom.js';
import { sanitizeName } from './RateLimiter.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private rooms = new Map<string, GameRoom>();
  private inviteIndex = new Map<string, string>(); // normalized inviteCode -> roomId
  private socketToRoom = new Map<string, string>();
  private callbacks: RoomCallbacks;
  readonly scope: NetworkScope;

  constructor(callbacks: RoomCallbacks, scope: NetworkScope = CONFIG.serverScope) {
    this.callbacks = callbacks;
    this.scope = scope;
    // Only seed public quickplay rooms on online server (local server starts clean for host)
    if (this.scope === 'online') {
      this.seedDefaultRooms();
    }
  }

  private generateInviteCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.inviteIndex.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private seedDefaultRooms(): void {
    this.createRoom(
      {
        name: 'Alpha Strike - FOB Ironridge',
        mode: 'tdm',
        mapId: 'military_base',
        maxPlayers: 10,
        scoreLimit: CONFIG.defaultScoreLimitTdm,
        timeLimitSeconds: CONFIG.defaultTimeLimitSeconds,
        fillWithBots: true,
        friendlyFire: false,
        isPrivate: false,
        scope: 'online'
      },
      false
    );

    this.createRoom(
      {
        name: 'Desert Storm - Kharak Dunes',
        mode: 'ffa',
        mapId: 'desert_battlefield',
        maxPlayers: 8,
        scoreLimit: CONFIG.defaultScoreLimitFfa,
        timeLimitSeconds: CONFIG.defaultTimeLimitSeconds,
        fillWithBots: true,
        friendlyFire: false,
        isPrivate: false,
        scope: 'online'
      },
      false
    );
  }

  /**
   * Lists rooms visible for browsing. Private rooms are hidden so unauthorized users
   * cannot discover or join them without the invitation code.
   */
  listPublicRooms(): RoomSummary[] {
    return Array.from(this.rooms.values())
      .filter((r) => !r.config.isPrivate)
      .map((r) => r.getSummary());
  }

  listAllRooms(): RoomSummary[] {
    return Array.from(this.rooms.values()).map((r) => r.getSummary());
  }

  getRoom(roomId: string): GameRoom | undefined {
    return this.rooms.get(roomId);
  }

  getRoomByInviteCode(rawCode: string): GameRoom | undefined {
    const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const roomId = this.inviteIndex.get(normalized);
    return roomId ? this.rooms.get(roomId) : undefined;
  }

  getRoomForSocket(socketId: string): GameRoom | undefined {
    const roomId = this.socketToRoom.get(socketId);
    return roomId ? this.rooms.get(roomId) : undefined;
  }

  createRoom(rawConfig: Partial<RoomConfig>, startInLobby = true): GameRoom | null {
    if (this.rooms.size >= CONFIG.maxRooms) return null;

    const mode: GameMode =
      rawConfig.mode === 'ffa' || rawConfig.mode === 'domination' ? rawConfig.mode : 'tdm';
    const mapId: MapId = isValidMapId(rawConfig.mapId) ? rawConfig.mapId : 'military_base';
    const maxPlayers = Math.max(
      2,
      Math.min(CONFIG.maxPlayersPerRoom, Number(rawConfig.maxPlayers) || 10)
    );
    const scoreLimit = Math.max(
      5,
      Math.min(
        100,
        Number(rawConfig.scoreLimit) ||
          (mode === 'ffa'
            ? CONFIG.defaultScoreLimitFfa
            : mode === 'domination'
              ? 100
              : CONFIG.defaultScoreLimitTdm)
      )
    );
    const timeLimitSeconds = Math.max(
      60,
      Math.min(900, Number(rawConfig.timeLimitSeconds) || CONFIG.defaultTimeLimitSeconds)
    );

    const config: RoomConfig = {
      name: sanitizeName(
        rawConfig.name,
        this.scope === 'local' ? 'Local LAN Match' : 'Tactical Room'
      ),
      mode,
      mapId,
      maxPlayers,
      scoreLimit,
      timeLimitSeconds,
      fillWithBots: rawConfig.fillWithBots !== false,
      friendlyFire: Boolean(rawConfig.friendlyFire),
      isPrivate: this.scope === 'local' ? Boolean(rawConfig.isPrivate) : Boolean(rawConfig.isPrivate),
      scope: this.scope
    };

    const id = crypto.randomBytes(4).toString('hex');
    const inviteCode = this.generateInviteCode();
    const room = new GameRoom(id, inviteCode, config, this.callbacks, startInLobby);
    this.rooms.set(id, room);
    this.inviteIndex.set(inviteCode, id);
    return room;
  }

  findOrCreateQuickMatch(mode: GameMode, mapId?: MapId): GameRoom | null {
    for (const room of this.rooms.values()) {
      if (room.config.isPrivate) continue;
      if (room.config.mode !== mode) continue;
      if (mapId && room.config.mapId !== mapId) continue;
      if (room.getHumanCount() < room.config.maxPlayers) {
        return room;
      }
    }

    const fallbackMap: MapId = mapId && isValidMapId(mapId) ? mapId : 'military_base';
    return this.createRoom(
      {
        name: `Quick Match - ${mode.toUpperCase()}`,
        mode,
        mapId: fallbackMap,
        maxPlayers: 10,
        scoreLimit: mode === 'ffa' ? CONFIG.defaultScoreLimitFfa : CONFIG.defaultScoreLimitTdm,
        timeLimitSeconds: CONFIG.defaultTimeLimitSeconds,
        fillWithBots: true,
        friendlyFire: false,
        isPrivate: false,
        scope: this.scope
      },
      false
    );
  }

  assignSocketToRoom(socketId: string, roomId: string): void {
    this.socketToRoom.set(socketId, roomId);
  }

  unbindSocket(socketId: string): void {
    this.socketToRoom.delete(socketId);
  }

  handleDisconnect(socketId: string): { roomId: string | null; closed: boolean } {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return { roomId: null, closed: false };
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(roomId);
    if (!room) return { roomId, closed: false };

    // Mark player disconnected with reconnect grace period
    room.markDisconnected(socketId);
    return { roomId, closed: false };
  }

  leaveRoom(socketId: string): { roomId: string | null; closed: boolean } {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return { roomId: null, closed: false };
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(roomId);
    if (!room) return { roomId, closed: false };

    const { shouldCloseRoom } = room.removePlayer(socketId, true);
    const isEmptyCustom =
      room.getTotalHumanSlots() === 0 &&
      (this.scope === 'local' || room.config.isPrivate || this.rooms.size > 2);

    if (shouldCloseRoom || isEmptyCustom) {
      this.destroyRoom(roomId);
      return { roomId, closed: true };
    }
    return { roomId, closed: false };
  }

  destroyRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.destroy();
    this.rooms.delete(roomId);
    this.inviteIndex.delete(room.inviteCode);
    for (const [sock, rId] of this.socketToRoom.entries()) {
      if (rId === roomId) this.socketToRoom.delete(sock);
    }
  }

  destroyAll(): void {
    for (const room of this.rooms.values()) {
      room.destroy();
    }
    this.rooms.clear();
    this.inviteIndex.clear();
    this.socketToRoom.clear();
  }
}
