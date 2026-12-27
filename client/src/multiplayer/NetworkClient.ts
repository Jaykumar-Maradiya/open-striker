import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  CreateRoomPayload,
  DamageTakenPayload,
  HitConfirmPayload,
  JoinByCodePayload,
  JoinRoomPayload,
  KillFeedEntry,
  MatchSummary,
  NetworkScope,
  PlayerInputPayload,
  QuickMatchPayload,
  RoomConfig,
  RoomJoinedPayload,
  RoomStateSnapshot,
  RoomSummary,
  ScoreboardEntry,
  ServerToClientEvents,
  ShootPayload,
  ShotBroadcast,
  Team,
  Vec3,
  WeaponId
} from '@operation-strike/shared';

export interface NetworkCallbacks {
  onConnect?: (scope: NetworkScope, url: string) => void;
  onDisconnect?: (scope: NetworkScope) => void;
  onConnectError?: (scope: NetworkScope, message: string) => void;
  onRoomsList?: (rooms: RoomSummary[], scope: NetworkScope) => void;
  onRoomJoined?: (payload: RoomJoinedPayload, scope: NetworkScope) => void;
  onRoomError?: (msg: string) => void;
  onRoomKicked?: (reason: string) => void;
  onRoomClosed?: (reason: string) => void;
  onLobbyNotice?: (message: string) => void;
  onGameState?: (snapshot: RoomStateSnapshot) => void;
  onShot?: (shot: ShotBroadcast) => void;
  onHitConfirm?: (hit: HitConfirmPayload) => void;
  onDamageTaken?: (dmg: DamageTakenPayload) => void;
  onKill?: (entry: KillFeedEntry) => void;
  onMatchEnd?: (summary: MatchSummary) => void;
  onScoreboard?: (entries: ScoreboardEntry[]) => void;
  onTacticalPing?: (payload: {
    senderId: string;
    senderName: string;
    team: Team;
    position: Vec3;
    label: string;
  }) => void;
}

function getOrCreateSessionId(): string {
  const key = 'opstrike_session_id_v1';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const id = `sess-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return `sess-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export class NetworkClient {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private lastAuthToken: string | undefined;
  private callbacks: NetworkCallbacks;
  connected = false;
  scope: NetworkScope = 'online';
  serverUrl = '';
  pingMs = 0;
  readonly sessionId: string;
  private activeRoomId: string | null = null;
  private pingInterval: number | null = null;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
    this.sessionId = getOrCreateSessionId();
  }

  getDefaultOnlineUrl(): string {
    return (import.meta.env.VITE_SERVER_URL as string | undefined) || window.location.origin;
  }

  /**
   * Connects to either the Online server or an explicit Local LAN host server.
   * Online and Local transports are strictly separated.
   */
  connect(scope: NetworkScope = 'online', customUrl?: string): Promise<boolean> {
    const targetUrl = (customUrl || this.getDefaultOnlineUrl()).replace(/\/+$/, '');

    // Reuse existing connection if already connected to exact same scope & URL
    if (this.socket && this.connected && this.scope === scope && this.serverUrl === targetUrl) {
      return Promise.resolve(true);
    }

    this.disconnectSocket();
    this.scope = scope;
    this.serverUrl = targetUrl;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const sock: Socket<ServerToClientEvents, ClientToServerEvents> = io(targetUrl, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: scope === 'local' ? 6 : 10,
        reconnectionDelay: 1000,
        timeout: 4500
      });
      this.socket = sock;

      sock.on('connect', () => {
        this.connected = true;
        this.callbacks.onConnect?.(this.scope, this.serverUrl);
        // Attempt seamless room reconnect if we dropped mid-match/lobby
        if (this.activeRoomId) {
          sock.emit('room:reconnect', {
            roomId: this.activeRoomId,
            sessionId: this.sessionId,
            authToken: this.lastAuthToken
          });
        } else {
          sock.emit('rooms:fetch');
        }
        if (!settled) {
          settled = true;
          resolve(true);
        }
      });

      sock.on('connect_error', (err) => {
        this.connected = false;
        this.callbacks.onConnectError?.(this.scope, err.message || 'Connection failed');
        if (!settled) {
          settled = true;
          resolve(false);
        }
      });

      sock.on('disconnect', () => {
        this.connected = false;
        this.callbacks.onDisconnect?.(this.scope);
      });

      sock.on('rooms:list', (rooms) => this.callbacks.onRoomsList?.(rooms, this.scope));
      sock.on('room:joined', (payload) => {
        this.activeRoomId = payload.roomId;
        this.callbacks.onRoomJoined?.(payload, this.scope);
      });
      sock.on('room:error', (msg) => this.callbacks.onRoomError?.(msg));
      sock.on('room:kicked', (reason) => {
        this.activeRoomId = null;
        this.callbacks.onRoomKicked?.(reason);
      });
      sock.on('room:closed', (reason) => {
        this.activeRoomId = null;
        this.callbacks.onRoomClosed?.(reason);
      });
      sock.on('lobby:notice', (message) => this.callbacks.onLobbyNotice?.(message));
      sock.on('game:state', (snap) => this.callbacks.onGameState?.(snap));
      sock.on('game:shot', (shot) => this.callbacks.onShot?.(shot));
      sock.on('game:hitConfirm', (hit) => this.callbacks.onHitConfirm?.(hit));
      sock.on('game:damageTaken', (dmg) => this.callbacks.onDamageTaken?.(dmg));
      sock.on('game:kill', (entry) => this.callbacks.onKill?.(entry));
      sock.on('game:matchEnd', (summary) => this.callbacks.onMatchEnd?.(summary));
      sock.on('game:scoreboard', (entries) => this.callbacks.onScoreboard?.(entries));
      sock.on('game:tacticalPing', (ping) => this.callbacks.onTacticalPing?.(ping));
      sock.on('game:pong', (clientTime) => {
        this.pingMs = Math.max(1, Math.round(performance.now() - clientTime));
      });

      this.pingInterval = window.setInterval(() => {
        if (this.connected && this.socket) {
          this.socket.emit('game:ping', performance.now());
        }
      }, 2500);
    });
  }

  private disconnectSocket(): void {
    if (this.pingInterval !== null) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.activeRoomId = null;
    this.connected = false;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
  }

  fetchRooms(): void {
    this.socket?.emit('rooms:fetch');
  }

  createRoom(payload: CreateRoomPayload): void {
    if (payload.token) this.lastAuthToken = payload.token;
    this.socket?.emit('room:create', { ...payload, sessionId: this.sessionId });
  }

  joinRoom(payload: JoinRoomPayload): void {
    if (payload.token) this.lastAuthToken = payload.token;
    this.socket?.emit('room:join', { ...payload, sessionId: this.sessionId });
  }

  joinByCode(payload: JoinByCodePayload): void {
    this.socket?.emit('room:joinByCode', { ...payload, sessionId: this.sessionId });
  }

  quickMatch(payload: QuickMatchPayload): void {
    this.socket?.emit('room:quickMatch', { ...payload, sessionId: this.sessionId });
  }

  leaveRoom(): void {
    this.activeRoomId = null;
    this.socket?.emit('room:leave');
  }

  // Lobby & Host Controls
  setReady(ready: boolean): void {
    this.socket?.emit('lobby:setReady', ready);
  }

  setTeam(team: Team): void {
    this.socket?.emit('lobby:setTeam', team);
  }

  updateRoomConfig(partial: Partial<RoomConfig>): void {
    this.socket?.emit('lobby:updateConfig', partial);
  }

  kickPlayer(targetPlayerId: string): void {
    this.socket?.emit('lobby:kickPlayer', targetPlayerId);
  }

  startMatch(): void {
    this.socket?.emit('lobby:startMatch');
  }

  endMatch(): void {
    this.socket?.emit('lobby:endMatch');
  }

  // Gameplay Events
  sendInput(payload: PlayerInputPayload): void {
    this.socket?.emit('player:input', payload);
  }

  sendShoot(payload: ShootPayload): void {
    this.socket?.emit('player:shoot', payload);
  }

  sendMelee(payload: { origin: Vec3; direction: Vec3 }): void {
    this.socket?.emit('player:melee', payload);
  }

  sendGrenade(payload: { origin: Vec3; direction: Vec3 }): void {
    this.socket?.emit('player:grenade', payload);
  }

  sendReload(): void {
    this.socket?.emit('player:reload');
  }

  sendSwitchWeapon(weaponId: WeaponId): void {
    this.socket?.emit('player:switchWeapon', weaponId);
  }

  sendSelectCharacter(characterId: string): void {
    this.socket?.emit('player:selectCharacter', characterId);
  }

  sendTacticalPing(payload: { position: Vec3; label: string }): void {
    this.socket?.emit('player:tacticalPing', payload);
  }

  dispose(): void {
    this.disconnectSocket();
  }
}
