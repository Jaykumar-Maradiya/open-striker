import crypto from 'node:crypto';
import {
  CHARACTERS,
  MAPS,
  WEAPONS,
  calculateMatchReward,
  computeEffectiveCharacterStats,
  computeEffectiveWeaponStats,
  distanceVec3,
  isValidCharacterId,
  isValidMapId,
  isValidWeaponId,
  normalizeVec3,
  raycastMap,
  raycastPlayerHitbox,
  resolveMapCollisions,
  getMapSupportY,
  type AnimationState,
  type CharacterCosmeticSlot,
  type CharacterUpgradeState,
  type DamageTakenPayload,
  type HitConfirmPayload,
  type KillFeedEntry,
  type MapConfig,
  type MatchPhase,
  type MatchRewardBreakdown,
  type MatchSummary,
  type PlayerInputPayload,
  type PlayerNetworkState,
  type RoomConfig,
  type RoomStateSnapshot,
  type RoomSummary,
  type ScoreboardEntry,
  type ShootPayload,
  type ShotBroadcast,
  type Team,
  type Vec3,
  type WeaponId,
  type WeaponUpgradeState
} from '@operation-strike/shared';
import { CONFIG } from '../config.js';
import { sanitizeName } from './RateLimiter.js';

interface WeaponMatchStat {
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
}

export interface AuthoritativeMatchUserRecord {
  characterId: string;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  bestStreak: number;
  win: boolean;
  weaponStats: Partial<Record<WeaponId, WeaponMatchStat>>;
  reward: MatchRewardBreakdown;
}

interface InternalPlayer extends PlayerNetworkState {
  socketId: string | null;
  userId: string | null;
  lastShotAt: number;
  lastMeleeAt: number;
  lastGrenadeAt: number;
  reloadEndsAt: number;
  lastInputAt: number;
  moveBudget: number;
  positionHistory: Array<{ time: number; pos: Vec3; crouching: boolean; prone: boolean }>;
  disconnectedAt: number | null;
  headshots: number;
  assists: number;
  shotsFired: number;
  shotsHit: number;
  currentStreak: number;
  bestStreak: number;
  recentDamagers: Map<string, number>;
  weaponUpgrades: Partial<Record<WeaponId, WeaponUpgradeState>>;
  ownedWeapons: WeaponId[] | null;
  ownedCharacters: string[] | null;
  characterUpgradesMap: Partial<Record<string, CharacterUpgradeState>>;
  characterCosmeticsMap: Partial<Record<string, Partial<Record<CharacterCosmeticSlot, string>>>>;
  startingTotalXp: number;
  weaponMatchStats: Partial<Record<WeaponId, WeaponMatchStat>>;
  weaponAmmo: Record<WeaponId, { mag: number; reserve: number }>;
  // Bot AI state
  botWaypointIndex: number;
  botStrafeDir: number;
  botNextDecisionAt: number;
}

export interface RoomCallbacks {
  onState: (roomId: string, snapshot: RoomStateSnapshot) => void;
  onShot: (roomId: string, shot: ShotBroadcast) => void;
  onHitConfirm: (socketId: string, hit: HitConfirmPayload) => void;
  onDamageTaken: (socketId: string, dmg: DamageTakenPayload) => void;
  onKill: (roomId: string, entry: KillFeedEntry) => void;
  onNotice: (roomId: string, message: string) => void;
  onKick: (socketId: string, reason: string) => void;
  onRoomClosed: (roomId: string, reason: string) => void;
  onMatchEnd: (
    roomId: string,
    summary: MatchSummary,
    playerUserStats: Map<string, AuthoritativeMatchUserRecord>
  ) => void;
}

const BOT_NAMES = [
  'BOT-Alpha1',
  'BOT-Ghost4',
  'BOT-Viper2',
  'BOT-Titan7',
  'BOT-Nomad9',
  'BOT-Spectre3',
  'BOT-Kestrel6',
  'BOT-Ronin5'
];

function createFreshWeaponAmmo(
  upgrades?: Partial<Record<WeaponId, WeaponUpgradeState>>
): Record<WeaponId, { mag: number; reserve: number }> {
  const ammo = {} as Record<WeaponId, { mag: number; reserve: number }>;
  for (const id of Object.keys(WEAPONS) as WeaponId[]) {
    const base = WEAPONS[id];
    const upg = upgrades?.[id];
    const eff = computeEffectiveWeaponStats(id, upg?.level, upg?.equippedAttachments);
    ammo[id] = { mag: eff.magSize, reserve: base.reserveAmmo };
  }
  return ammo;
}

export class GameRoom {
  readonly id: string;
  readonly inviteCode: string;
  readonly config: RoomConfig;
  map: MapConfig;
  private players = new Map<string, InternalPlayer>(); // keyed by playerId (socketId or botId)
  private phase: MatchPhase;
  private hostId = '';
  private hostName = 'Server';
  private alphaScore = 0;
  private bravoScore = 0;
  private matchStartTime = Date.now();
  private timeRemaining: number;
  private tickHandle: NodeJS.Timeout | null = null;
  private callbacks: RoomCallbacks;
  private restartTimeout: NodeJS.Timeout | null = null;
  private domZones: Array<{ label: string; pos: Vec3; owner: Team | 'neutral' }> = [];
  private domTickAccum = 0;

  constructor(
    id: string,
    inviteCode: string,
    config: RoomConfig,
    callbacks: RoomCallbacks,
    startInLobby = false
  ) {
    this.id = id;
    this.inviteCode = inviteCode;
    this.config = { ...config };
    this.map = MAPS[config.mapId];
    this.phase = startInLobby ? 'waiting' : 'active';
    this.timeRemaining = config.timeLimitSeconds;
    this.callbacks = callbacks;

    if (!startInLobby && config.fillWithBots) {
      this.ensureBots();
    }
    this.startLoop();
  }

  private startLoop(): void {
    const intervalMs = Math.round(1000 / CONFIG.tickRateHz);
    this.tickHandle = setInterval(() => this.tick(intervalMs / 1000), intervalMs);
  }

  destroy(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }
  }

  getPhase(): MatchPhase {
    return this.phase;
  }

  getHostId(): string {
    return this.hostId;
  }

  getHumanCount(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (!p.isBot && p.connected) count++;
    }
    return count;
  }

  getTotalHumanSlots(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (!p.isBot) count++;
    }
    return count;
  }

  getBotCount(): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (p.isBot) count++;
    }
    return count;
  }

  getSummary(): RoomSummary {
    return {
      id: this.id,
      inviteCode: this.inviteCode,
      name: this.config.name,
      mode: this.config.mode,
      mapId: this.config.mapId,
      playerCount: this.getHumanCount(),
      botCount: this.getBotCount(),
      maxPlayers: this.config.maxPlayers,
      phase: this.phase,
      timeRemaining: Math.max(0, Math.ceil(this.timeRemaining)),
      isPrivate: this.config.isPrivate,
      friendlyFire: this.config.friendlyFire,
      scope: this.config.scope,
      hostId: this.hostId,
      hostName: this.hostName
    };
  }

  addHumanPlayer(params: {
    socketId: string;
    sessionId: string;
    userId: string | null;
    name: string;
    characterId: string;
    weaponId: WeaponId;
    ownedWeapons?: WeaponId[] | null;
    weaponUpgrades?: Partial<Record<WeaponId, WeaponUpgradeState>>;
    ownedCharacters?: string[] | null;
    characterUpgrades?: Partial<Record<string, CharacterUpgradeState>>;
    characterCosmetics?: Partial<Record<string, Partial<Record<CharacterCosmeticSlot, string>>>>;
    startingTotalXp?: number;
  }): { player: PlayerNetworkState | null; replacedSocketId?: string } {
    // Prevent duplicate sessions: if sessionId already exists in this room, rebind it
    for (const [existingId, existing] of this.players.entries()) {
      if (!existing.isBot && existing.sessionId === params.sessionId) {
        const oldSocketId = existing.socketId;
        this.players.delete(existingId);
        existing.id = params.socketId;
        existing.socketId = params.socketId;
        existing.connected = true;
        existing.disconnectedAt = null;
        if (this.hostId === existingId) {
          this.hostId = params.socketId;
        }
        this.players.set(params.socketId, existing);
        return {
          player: this.toNetworkState(existing),
          replacedSocketId: oldSocketId && oldSocketId !== params.socketId ? oldSocketId : undefined
        };
      }
    }

    if (this.getTotalHumanSlots() >= this.config.maxPlayers) {
      return { player: null };
    }

    // Remove a bot if room is full with bots
    if (this.players.size >= this.config.maxPlayers) {
      for (const [pid, p] of this.players.entries()) {
        if (p.isBot) {
          this.players.delete(pid);
          break;
        }
      }
    }

    const isFirstHuman = this.getTotalHumanSlots() === 0 && !this.hostId;
    const team = this.assignTeam();
    const spawn = this.pickSpawnPoint(team);
    const ownedChars = params.ownedCharacters ?? null;
    let charId = isValidCharacterId(params.characterId) ? params.characterId : 'vanguard';
    if (ownedChars && !ownedChars.includes(charId)) {
      charId = ownedChars[0] ?? 'vanguard';
    }
    const charUpgradesMap = params.characterUpgrades ?? {};
    const charCosmeticsMap = params.characterCosmetics ?? {};
    const owned = params.ownedWeapons ?? null;
    let weaponId: WeaponId = isValidWeaponId(params.weaponId) ? params.weaponId : 'pistol';
    if (owned && !owned.includes(weaponId)) {
      weaponId = owned[0] ?? 'pistol';
    }
    const weaponUpgrades = params.weaponUpgrades ?? {};
    const weaponAmmo = createFreshWeaponAmmo(weaponUpgrades);

    const player: InternalPlayer = {
      id: params.socketId,
      sessionId: params.sessionId,
      socketId: params.socketId,
      userId: params.userId,
      name: params.name,
      team,
      characterId: charId,
      characterCosmetics: charCosmeticsMap[charId] || {},
      characterAppearanceTier: charUpgradesMap[charId]?.specialAppearance ?? 1,
      position: { ...spawn },
      yaw: team === 'alpha' ? -Math.PI / 2 : Math.PI / 2,
      pitch: 0,
      health: 100,
      maxHealth: 100,
      alive: true,
      weaponId,
      ammo: weaponAmmo[weaponId].mag,
      reserveAmmo: weaponAmmo[weaponId].reserve,
      reloading: false,
      aiming: false,
      crouching: false,
      animState: 'idle',
      kills: 0,
      deaths: 0,
      score: 0,
      isBot: false,
      isHost: isFirstHuman,
      ready: isFirstHuman, // host defaults ready
      connected: true,
      respawnAt: 0,
      lastShotAt: 0,
      lastMeleeAt: 0,
      lastGrenadeAt: 0,
      reloadEndsAt: 0,
      lastInputAt: Date.now(),
      moveBudget: 3.0,
      positionHistory: [],
      disconnectedAt: null,
      headshots: 0,
      assists: 0,
      shotsFired: 0,
      shotsHit: 0,
      currentStreak: 0,
      bestStreak: 0,
      recentDamagers: new Map(),
      weaponUpgrades,
      ownedWeapons: owned,
      ownedCharacters: ownedChars,
      characterUpgradesMap: charUpgradesMap,
      characterCosmeticsMap: charCosmeticsMap,
      startingTotalXp: params.startingTotalXp ?? 0,
      weaponMatchStats: {},
      weaponAmmo,
      botWaypointIndex: 0,
      botStrafeDir: 1,
      botNextDecisionAt: 0
    };

    if (isFirstHuman) {
      this.hostId = player.id;
      this.hostName = player.name;
    }

    this.players.set(player.id, player);
    if (this.phase === 'active' && this.config.fillWithBots) {
      this.ensureBots();
    }
    this.broadcastStateImmediate();
    return { player: this.toNetworkState(player) };
  }

  reconnectPlayer(
    newSocketId: string,
    sessionId: string,
    verifiedUserId?: string | null
  ): PlayerNetworkState | null {
    for (const [oldId, p] of this.players.entries()) {
      if (!p.isBot && p.sessionId === sessionId) {
        if (p.userId && verifiedUserId !== p.userId) {
          return null;
        }
        this.players.delete(oldId);
        p.id = newSocketId;
        p.socketId = newSocketId;
        p.connected = true;
        p.disconnectedAt = null;
        if (this.hostId === oldId) {
          this.hostId = newSocketId;
        }
        this.players.set(newSocketId, p);
        this.callbacks.onNotice(this.id, `${p.name} reconnected.`);
        this.broadcastStateImmediate();
        return this.toNetworkState(p);
      }
    }
    return null;
  }

  markDisconnected(playerId: string): { shouldCloseRoom: boolean } {
    const p = this.players.get(playerId);
    if (!p) return { shouldCloseRoom: false };

    p.connected = false;
    p.socketId = null;
    p.disconnectedAt = Date.now();
    this.callbacks.onNotice(this.id, `${p.name} disconnected (waiting for reconnect)...`);
    this.broadcastStateImmediate();
    return { shouldCloseRoom: false };
  }

  removePlayer(playerId: string, gracefulLeave = true): { shouldCloseRoom: boolean } {
    const removed = this.players.get(playerId);
    if (!removed) return { shouldCloseRoom: false };
    this.players.delete(playerId);

    if (removed.isHost || this.hostId === playerId) {
      // In local mode, if the host leaves/disconnects, close the room cleanly
      if (this.config.scope === 'local') {
        this.callbacks.onRoomClosed(this.id, 'The local host ended the session.');
        return { shouldCloseRoom: true };
      }

      // In online mode, migrate host to next connected human if any
      let nextHost: InternalPlayer | null = null;
      for (const candidate of this.players.values()) {
        if (!candidate.isBot && candidate.connected) {
          nextHost = candidate;
          break;
        }
      }

      if (nextHost) {
        nextHost.isHost = true;
        nextHost.ready = true;
        this.hostId = nextHost.id;
        this.hostName = nextHost.name;
        this.callbacks.onNotice(this.id, `${nextHost.name} is now the room host.`);
      } else {
        this.hostId = '';
        this.hostName = 'Server';
        if (this.config.isPrivate) {
          this.callbacks.onRoomClosed(this.id, 'Host left the private room.');
          return { shouldCloseRoom: true };
        }
      }
    } else if (gracefulLeave) {
      this.callbacks.onNotice(this.id, `${removed.name} left the room.`);
    }

    this.broadcastStateImmediate();
    return { shouldCloseRoom: false };
  }

  // ==================== LOBBY & HOST CONTROLS ====================

  setPlayerReady(playerId: string, ready: boolean): void {
    const p = this.players.get(playerId);
    if (!p || p.isBot || this.phase !== 'waiting') return;
    p.ready = Boolean(ready);
    this.broadcastStateImmediate();
  }

  setPlayerTeam(playerId: string, team: Team): string | null {
    const p = this.players.get(playerId);
    if (!p || p.isBot || this.phase !== 'waiting') return null;
    if (this.config.mode === 'ffa') {
      p.team = 'none';
    } else if (team === 'alpha' || team === 'bravo') {
      if (p.team === team) return null;
      let targetCount = 0;
      let otherCount = 0;
      for (const other of this.players.values()) {
        if (other.isBot || other.id === playerId) continue;
        if (other.team === team) targetCount += 1;
        else if (other.team !== 'none') otherCount += 1;
      }
      const maxPerTeam = Math.ceil(this.config.maxPlayers / 2);
      if (targetCount >= maxPerTeam || targetCount > otherCount + 1) {
        return 'Target team is full or would unbalance the lobby.';
      }
      p.team = team;
    }
    this.broadcastStateImmediate();
    return null;
  }

  updateConfig(requesterId: string, partial: Partial<RoomConfig>): string | null {
    if (requesterId !== this.hostId) {
      return 'Only the room host can change match settings.';
    }
    if (this.phase === 'active') {
      return 'End the active match before changing room settings.';
    }

    if (typeof partial.name === 'string') {
      this.config.name = sanitizeName(partial.name, this.config.name);
    }
    if (partial.mapId && isValidMapId(partial.mapId)) {
      this.config.mapId = partial.mapId;
      this.map = MAPS[partial.mapId];
    }
    if (partial.mode === 'tdm' || partial.mode === 'ffa' || partial.mode === 'domination') {
      this.config.mode = partial.mode;
      // Rebalance teams for new mode
      let idx = 0;
      for (const p of this.players.values()) {
        if (partial.mode === 'ffa') {
          p.team = 'none';
        } else if (p.team === 'none') {
          p.team = idx % 2 === 0 ? 'alpha' : 'bravo';
          idx++;
        }
      }
    }
    if (typeof partial.maxPlayers === 'number') {
      this.config.maxPlayers = Math.max(
        Math.max(2, this.getTotalHumanSlots()),
        Math.min(CONFIG.maxPlayersPerRoom, Math.floor(partial.maxPlayers))
      );
    }
    if (typeof partial.timeLimitSeconds === 'number') {
      this.config.timeLimitSeconds = Math.max(60, Math.min(900, Math.floor(partial.timeLimitSeconds)));
      this.timeRemaining = this.config.timeLimitSeconds;
    }
    if (typeof partial.scoreLimit === 'number') {
      this.config.scoreLimit = Math.max(5, Math.min(100, Math.floor(partial.scoreLimit)));
    }
    if (typeof partial.friendlyFire === 'boolean') {
      this.config.friendlyFire = partial.friendlyFire;
    }
    if (typeof partial.isPrivate === 'boolean') {
      this.config.isPrivate = partial.isPrivate;
    }
    if (typeof partial.fillWithBots === 'boolean') {
      this.config.fillWithBots = partial.fillWithBots;
    }

    this.broadcastStateImmediate();
    return null;
  }

  kickPlayer(requesterId: string, targetPlayerId: string): string | null {
    if (requesterId !== this.hostId) {
      return 'Only the room host can kick players.';
    }
    if (targetPlayerId === requesterId) {
      return 'Host cannot kick themselves.';
    }
    const target = this.players.get(targetPlayerId);
    if (!target) return 'Player not found.';

    this.players.delete(targetPlayerId);
    if (target.socketId) {
      this.callbacks.onKick(target.socketId, 'You were removed by the room host.');
    }
    this.callbacks.onNotice(this.id, `${target.name} was kicked by the host.`);
    this.broadcastStateImmediate();
    return null;
  }

  startMatch(requesterId: string): string | null {
    if (requesterId !== this.hostId) {
      return 'Only the room host can start the match.';
    }
    if (this.phase === 'active') {
      return 'Match is already in progress.';
    }

    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }

    // Clear old bots before starting fresh
    for (const [id, p] of this.players.entries()) {
      if (p.isBot) this.players.delete(id);
    }

    this.phase = 'active';
    this.alphaScore = 0;
    this.bravoScore = 0;
    this.timeRemaining = this.config.timeLimitSeconds;
    this.matchStartTime = Date.now();
    this.domTickAccum = 0;
    const spA = this.map.spawns.alpha[0] ?? { x: -20, y: 0, z: 0 };
    const spB = this.map.spawns.bravo[0] ?? { x: 20, y: 0, z: 0 };
    this.domZones = [
      { label: 'A', pos: { x: spA.x * 0.45, y: 0, z: spA.z * 0.45 }, owner: 'neutral' },
      { label: 'B', pos: { x: 0, y: 0, z: 0 }, owner: 'neutral' },
      { label: 'C', pos: { x: spB.x * 0.45, y: 0, z: spB.z * 0.45 }, owner: 'neutral' }
    ];

    for (const p of this.players.values()) {
      p.kills = 0;
      p.deaths = 0;
      p.score = 0;
      p.headshots = 0;
      p.assists = 0;
      p.shotsFired = 0;
      p.shotsHit = 0;
      p.currentStreak = 0;
      p.bestStreak = 0;
      p.recentDamagers.clear();
      p.weaponMatchStats = {};
      if (this.config.mode === 'ffa') p.team = 'none';
      else if (p.team === 'none') p.team = this.assignTeam();
      this.respawnPlayer(p);
    }

    if (this.config.fillWithBots) {
      this.ensureBots();
    }

    this.broadcastStateImmediate();
    return null;
  }

  endMatchByHost(requesterId: string): string | null {
    if (requesterId !== this.hostId) {
      return 'Only the room host can end the match.';
    }
    if (this.phase !== 'active') return 'No active match to end.';
    this.endMatch(true);
    return null;
  }

  private ensureBots(): void {
    const targetTotal = Math.min(this.config.maxPlayers, 6);
    let idx = 0;
    while (this.players.size < targetTotal && idx < BOT_NAMES.length) {
      const botId = `bot-${this.id}-${idx}-${crypto.randomBytes(2).toString('hex')}`;
      const team = this.assignTeam();
      const spawn = this.pickSpawnPoint(team);
      const char = CHARACTERS[(idx + 2) % CHARACTERS.length];
      const weapons: WeaponId[] = ['assault_rifle', 'smg', 'shotgun', 'sniper_rifle'];
      const weaponId = weapons[idx % weapons.length];
      const weaponAmmo = createFreshWeaponAmmo();

      const bot: InternalPlayer = {
        id: botId,
        sessionId: botId,
        socketId: null,
        userId: null,
        name: BOT_NAMES[idx % BOT_NAMES.length],
        team,
        characterId: char.id,
        position: { ...spawn },
        yaw: Math.random() * Math.PI * 2,
        pitch: 0,
        health: 100,
        maxHealth: 100,
        alive: true,
        weaponId,
        ammo: weaponAmmo[weaponId].mag,
        reserveAmmo: weaponAmmo[weaponId].reserve,
        reloading: false,
        aiming: false,
        crouching: false,
        animState: 'walk',
        kills: 0,
        deaths: 0,
        score: 0,
        isBot: true,
        isHost: false,
        ready: true,
        connected: true,
        respawnAt: 0,
        lastShotAt: 0,
        lastMeleeAt: 0,
        lastGrenadeAt: 0,
        reloadEndsAt: 0,
        lastInputAt: Date.now(),
        moveBudget: 3.0,
        positionHistory: [],
        disconnectedAt: null,
        headshots: 0,
        assists: 0,
        shotsFired: 0,
        shotsHit: 0,
        currentStreak: 0,
        bestStreak: 0,
        recentDamagers: new Map(),
        weaponUpgrades: {},
        ownedWeapons: null,
        ownedCharacters: null,
        characterUpgradesMap: {},
        characterCosmeticsMap: {},
        startingTotalXp: 0,
        weaponMatchStats: {},
        weaponAmmo,
        botWaypointIndex: Math.floor(Math.random() * this.map.waypoints.length),
        botStrafeDir: Math.random() > 0.5 ? 1 : -1,
        botNextDecisionAt: Date.now() + 1000
      };
      this.players.set(botId, bot);
      idx++;
    }
  }

  private assignTeam(): Team {
    if (this.config.mode === 'ffa') return 'none';
    let alpha = 0;
    let bravo = 0;
    for (const p of this.players.values()) {
      if (p.team === 'alpha') alpha++;
      else if (p.team === 'bravo') bravo++;
    }
    return alpha <= bravo ? 'alpha' : 'bravo';
  }

  private pickSpawnPoint(team: Team): Vec3 {
    const list =
      team === 'alpha'
        ? this.map.spawns.alpha
        : team === 'bravo'
          ? this.map.spawns.bravo
          : this.map.spawns.ffa;

    let bestSpawn = list[0];
    let bestMinDist = -1;
    for (const sp of list) {
      let minDist = Infinity;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        if (team !== 'none' && p.team === team) continue;
        const d = distanceVec3(sp, p.position);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestSpawn = sp;
      }
    }

    return {
      x: bestSpawn.x + (Math.random() - 0.5) * 1.5,
      y: 0,
      z: bestSpawn.z + (Math.random() - 0.5) * 1.5
    };
  }

  handleInput(playerId: string, payload: PlayerInputPayload): void {
    const player = this.players.get(playerId);
    if (!player || !player.alive || !player.connected || this.phase !== 'active') return;

    const now = Date.now();
    const dt = Math.max(0.005, Math.min(0.25, (now - player.lastInputAt) / 1000));
    player.lastInputAt = now;
    player.moveBudget = Math.min(3.0, player.moveBudget + 13.5 * dt);

    const maxSpeed = 14.5;
    const dx = payload.position.x - player.position.x;
    const dz = payload.position.z - player.position.z;
    const horizDist = Math.hypot(dx, dz);
    const maxStep = Math.min(maxSpeed * dt + 0.18, Math.max(0.05, player.moveBudget));

    let nextX = payload.position.x;
    let nextZ = payload.position.z;
    if (horizDist > maxStep && horizDist > 0.001) {
      const scale = maxStep / horizDist;
      nextX = player.position.x + dx * scale;
      nextZ = player.position.z + dz * scale;
      player.moveBudget = Math.max(0, player.moveBudget - maxStep);
    } else {
      player.moveBudget = Math.max(0, player.moveBudget - horizDist);
    }

    const maxClimbPerTick = 12 * dt + 0.25;
    const clampedY = Math.max(0, Math.min(3.5, payload.position.y));
    const nextY =
      clampedY - player.position.y > maxClimbPerTick
        ? player.position.y + maxClimbPerTick
        : clampedY;
    const resolved = resolveMapCollisions({ x: nextX, y: nextY, z: nextZ }, this.map, 0.42);
    const supportY = getMapSupportY(resolved, this.map, 0.42, 0.45);
    // Enforce vertical gravity/ceiling parity: prevent hovering above walkable support + max jump apex (2.25m)
    const maxAllowedY = Math.min(6.0, supportY + 2.25);
    if (resolved.y > maxAllowedY) {
      resolved.y = Math.max(supportY, player.position.y - 12 * dt);
    } else if (resolved.y < supportY) {
      resolved.y = supportY;
    }
    player.position = resolved;

    if (Number.isFinite(payload.yaw)) player.yaw = payload.yaw;
    if (Number.isFinite(payload.pitch)) {
      player.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, payload.pitch));
    }
    player.crouching = Boolean(payload.crouching);
    player.aiming = Boolean(payload.aiming);

    const validAnims: AnimationState[] = ['idle', 'walk', 'sprint', 'crouch', 'prone', 'jump'];
    if (validAnims.includes(payload.animState)) {
      player.animState = payload.animState;
    }

    if (isValidWeaponId(payload.weaponId) && payload.weaponId !== player.weaponId) {
      this.switchWeapon(playerId, payload.weaponId);
    }
  }

  switchWeapon(playerId: string, weaponId: WeaponId): void {
    const player = this.players.get(playerId);
    if (!player || !isValidWeaponId(weaponId)) return;
    if (player.ownedWeapons && !player.ownedWeapons.includes(weaponId)) return;
    player.weaponId = weaponId;
    player.reloading = false;
    player.reloadEndsAt = 0;
    const wState = player.weaponAmmo[weaponId];
    player.ammo = wState.mag;
    player.reserveAmmo = wState.reserve;
  }

  selectCharacter(playerId: string, characterId: string): void {
    const player = this.players.get(playerId);
    if (!player || !isValidCharacterId(characterId)) return;
    if (player.ownedCharacters && !player.ownedCharacters.includes(characterId)) return;
    player.characterId = characterId;
    player.characterCosmetics = player.characterCosmeticsMap[characterId] || {};
    player.characterAppearanceTier = player.characterUpgradesMap[characterId]?.specialAppearance ?? 1;
    if (this.phase === 'waiting') {
      this.broadcastStateImmediate();
    }
  }

  startReload(playerId: string): void {
    const player = this.players.get(playerId);
    if (!player || !player.alive || player.reloading || this.phase !== 'active') return;
    const upg = player.weaponUpgrades[player.weaponId];
    const effective = computeEffectiveWeaponStats(
      player.weaponId,
      upg?.level,
      upg?.equippedAttachments
    );
    const wState = player.weaponAmmo[player.weaponId];
    if (wState.mag >= effective.magSize || wState.reserve <= 0) return;

    player.reloading = true;
    player.reloadEndsAt = Date.now() + effective.reloadTimeMs;
  }

  handleShoot(playerId: string, payload: ShootPayload): void {
    const shooter = this.players.get(playerId);
    if (!shooter || !shooter.alive || !shooter.connected || this.phase !== 'active') return;

    const now = Date.now();
    if (shooter.reloading) return;

    const weapon = WEAPONS[shooter.weaponId];
    const upg = shooter.weaponUpgrades[shooter.weaponId];
    const effective = computeEffectiveWeaponStats(shooter.weaponId, upg?.level, upg?.equippedAttachments);
    const minIntervalMs = (60 / effective.fireRateRpm) * 1000 * 0.85;
    if (now - shooter.lastShotAt < minIntervalMs) return;

    const wState = shooter.weaponAmmo[shooter.weaponId];
    if (wState.mag <= 0) {
      this.startReload(playerId);
      return;
    }

    shooter.lastShotAt = now;
    wState.mag -= 1;
    shooter.ammo = wState.mag;

    const eyeHeight = shooter.animState === 'prone' ? 0.55 : shooter.crouching ? 1.15 : 1.62;
    const expectedOrigin: Vec3 = {
      x: shooter.position.x,
      y: shooter.position.y + eyeHeight,
      z: shooter.position.z
    };
    const originDelta = distanceVec3(payload.origin, expectedOrigin);
    let origin = expectedOrigin;
    if (originDelta <= 0.65) {
      if (originDelta > 0.02) {
        const checkDir = normalizeVec3({
          x: payload.origin.x - expectedOrigin.x,
          y: payload.origin.y - expectedOrigin.y,
          z: payload.origin.z - expectedOrigin.z
        });
        const wallBetween = raycastMap(expectedOrigin, checkDir, this.map, originDelta);
        if (!wallBetween) {
          origin = payload.origin;
        }
      } else {
        origin = payload.origin;
      }
    }

    const baseDir = normalizeVec3(payload.direction);
    const spread = payload.aiming ? effective.spreadAds : effective.spreadHip;

    const rewindTime =
      typeof payload.clientTime === 'number' && Number.isFinite(payload.clientTime)
        ? Math.max(now - 350, Math.min(now, payload.clientTime))
        : now;
    this.processAuthoritativeShot(shooter, origin, baseDir, weapon.id, spread, rewindTime);

    if (wState.mag === 0 && wState.reserve > 0) {
      this.startReload(playerId);
    }
  }

  handleMelee(playerId: string, payload: { origin: Vec3; direction: Vec3 }): void {
    if (this.phase !== 'active') return;
    const attacker = this.players.get(playerId);
    if (!attacker || !attacker.alive || !attacker.connected) return;

    const now = Date.now();
    if (now - attacker.lastMeleeAt < 650) return;
    attacker.lastMeleeAt = now;

    const origin: Vec3 = {
      x: attacker.position.x,
      y: attacker.position.y + (attacker.crouching ? 1.1 : 1.55),
      z: attacker.position.z
    };
    const dir = normalizeVec3(payload.direction);
    let hitId: string | null = null;
    let totalDamage = 0;

    for (const candidate of this.players.values()) {
      if (candidate.id === attacker.id || !candidate.alive || !candidate.connected) continue;
      const sameTeam = this.config.mode !== 'ffa' && candidate.team === attacker.team;
      if (sameTeam && !this.config.friendlyFire) continue;
      const dx = candidate.position.x - origin.x;
      const dy = candidate.position.y + 1.0 - origin.y;
      const dz = candidate.position.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= 2.6 && dist > 0.01) {
        const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
        if (dot > 0.45) {
          hitId = candidate.id;
          totalDamage += 75;
          this.applyAuthoritativeDamage(attacker, candidate, 75, false, 'pistol');
        }
      }
    }

    this.callbacks.onShot(this.id, {
      shooterId: attacker.id,
      weaponId: 'pistol',
      origin,
      hitPoint: {
        x: origin.x + dir.x * 1.8,
        y: origin.y + dir.y * 1.8,
        z: origin.z + dir.z * 1.8
      },
      hitPlayerId: hitId,
      headshot: false,
      damage: totalDamage
    });
  }

  handleGrenade(playerId: string, payload: { origin: Vec3; direction: Vec3 }): void {
    if (this.phase !== 'active') return;
    const attacker = this.players.get(playerId);
    if (!attacker || !attacker.alive || !attacker.connected) return;

    const now = Date.now();
    if (now - attacker.lastGrenadeAt < 3800) return;
    attacker.lastGrenadeAt = now;

    const origin: Vec3 = {
      x: attacker.position.x,
      y: attacker.position.y + (attacker.crouching ? 1.1 : 1.55),
      z: attacker.position.z
    };
    const dir = normalizeVec3(payload.direction);
    const wall = raycastMap(origin, dir, this.map, 20);
    const dist = wall ? Math.max(2, wall.distance - 0.35) : 16;
    const blastOrigin: Vec3 = {
      x: origin.x + dir.x * dist,
      y: Math.max(0.35, origin.y + dir.y * dist - 0.3),
      z: origin.z + dir.z * dist
    };

    let primaryHitId: string | null = null;
    let totalDamage = 0;

    for (const candidate of this.players.values()) {
      if (!candidate.alive || !candidate.connected) continue;
      if (candidate.id !== attacker.id) {
        const sameTeam = this.config.mode !== 'ffa' && candidate.team === attacker.team;
        if (sameTeam && !this.config.friendlyFire) continue;
      }
      const center: Vec3 = {
        x: candidate.position.x,
        y: candidate.position.y + 0.9,
        z: candidate.position.z
      };
      const d = distanceVec3(blastOrigin, center);
      if (d <= 4.8 && d > 0.01) {
        const dirToVictim = normalizeVec3({
          x: center.x - blastOrigin.x,
          y: center.y - blastOrigin.y,
          z: center.z - blastOrigin.z
        });
        const los = raycastMap(blastOrigin, dirToVictim, this.map, d);
        if (!los || los.distance >= d - 0.35) {
          const dmg = Math.max(20, Math.round((1 - d / 4.8) * 110));
          totalDamage += dmg;
          if (!primaryHitId) primaryHitId = candidate.id;
          this.applyAuthoritativeDamage(attacker, candidate, dmg, false, 'grenade_launcher');
        }
      }
    }

    this.callbacks.onShot(this.id, {
      shooterId: attacker.id,
      weaponId: 'grenade_launcher',
      origin,
      hitPoint: blastOrigin,
      hitPlayerId: primaryHitId,
      headshot: false,
      damage: totalDamage
    });
  }

  private getWeaponMatchStat(player: InternalPlayer, weaponId: WeaponId): WeaponMatchStat {
    let st = player.weaponMatchStats[weaponId];
    if (!st) {
      st = { kills: 0, headshots: 0, shotsFired: 0, shotsHit: 0 };
      player.weaponMatchStats[weaponId] = st;
    }
    return st;
  }

  private getRewoundPose(
    p: InternalPlayer,
    targetTime: number
  ): { pos: Vec3; crouching: boolean; prone: boolean } {
    const hist = p.positionHistory;
    if (hist.length === 0 || targetTime >= hist[hist.length - 1].time) {
      return { pos: p.position, crouching: p.crouching, prone: p.animState === 'prone' };
    }
    if (targetTime <= hist[0].time) {
      return { pos: hist[0].pos, crouching: hist[0].crouching, prone: hist[0].prone };
    }
    for (let i = hist.length - 1; i > 0; i--) {
      const b = hist[i];
      const a = hist[i - 1];
      if (targetTime >= a.time && targetTime <= b.time) {
        const span = Math.max(1, b.time - a.time);
        const t = (targetTime - a.time) / span;
        return {
          pos: {
            x: a.pos.x + (b.pos.x - a.pos.x) * t,
            y: a.pos.y + (b.pos.y - a.pos.y) * t,
            z: a.pos.z + (b.pos.z - a.pos.z) * t
          },
          crouching: t < 0.5 ? a.crouching : b.crouching,
          prone: t < 0.5 ? a.prone : b.prone
        };
      }
    }
    return { pos: p.position, crouching: p.crouching, prone: p.animState === 'prone' };
  }

  private processAuthoritativeShot(
    shooter: InternalPlayer,
    origin: Vec3,
    baseDir: Vec3,
    weaponId: WeaponId,
    spread: number,
    rewindTime = Date.now()
  ): void {
    const weapon = WEAPONS[weaponId];
    const upg = shooter.weaponUpgrades[weaponId];
    const effective = computeEffectiveWeaponStats(weaponId, upg?.level, upg?.equippedAttachments);
    const pellets = weapon.pellets;

    shooter.shotsFired += 1;
    this.getWeaponMatchStat(shooter, weaponId).shotsFired += 1;

    const victimDamage = new Map<string, { damage: number; headshot: boolean; hitPoint: Vec3 }>();
    let broadcastHitPoint: Vec3 = {
      x: origin.x + baseDir.x * effective.range,
      y: origin.y + baseDir.y * effective.range,
      z: origin.z + baseDir.z * effective.range
    };
    let primaryHitPlayerId: string | null = null;
    let primaryHeadshot = false;

    for (let i = 0; i < pellets; i++) {
      const dir =
        pellets > 1 || spread > 0
          ? normalizeVec3({
              x: baseDir.x + (Math.random() - 0.5) * spread * 2,
              y: baseDir.y + (Math.random() - 0.5) * spread * 2,
              z: baseDir.z + (Math.random() - 0.5) * spread * 2
            })
          : baseDir;

      const wallHit = raycastMap(origin, dir, this.map, effective.range);
      const maxHitDist = wallHit ? wallHit.distance : effective.range;

      let closestTarget: InternalPlayer | null = null;
      let closestDist = maxHitDist;
      let closestPoint = wallHit
        ? wallHit.point
        : {
            x: origin.x + dir.x * effective.range,
            y: origin.y + dir.y * effective.range,
            z: origin.z + dir.z * effective.range
          };
      let closestHeadshot = false;

      for (const candidate of this.players.values()) {
        if (candidate.id === shooter.id || !candidate.alive || !candidate.connected) continue;
        // Respect friendlyFire setting in team modes
        const sameTeam = this.config.mode !== 'ffa' && candidate.team === shooter.team;
        if (sameTeam && !this.config.friendlyFire) continue;

        const pose = this.getRewoundPose(candidate, rewindTime);
        const hit = raycastPlayerHitbox(
          origin,
          dir,
          pose.pos,
          pose.crouching,
          closestDist,
          pose.prone
        );
        if (hit && hit.distance < closestDist) {
          closestDist = hit.distance;
          closestTarget = candidate;
          closestPoint = hit.point;
          closestHeadshot = hit.headshot;
        }
      }

      if (i === 0) {
        broadcastHitPoint = closestPoint;
      }

      if (closestTarget) {
        const dmg = Math.round(
          effective.damage * (closestHeadshot ? effective.headshotMultiplier : 1)
        );
        const existing = victimDamage.get(closestTarget.id);
        if (existing) {
          existing.damage += dmg;
          existing.headshot = existing.headshot || closestHeadshot;
        } else {
          victimDamage.set(closestTarget.id, {
            damage: dmg,
            headshot: closestHeadshot,
            hitPoint: closestPoint
          });
        }
        primaryHitPlayerId = closestTarget.id;
        primaryHeadshot = primaryHeadshot || closestHeadshot;
        broadcastHitPoint = closestPoint;
      }
    }

    // Explosive splash damage for grenade/rocket launchers (blocked by solid walls)
    if (weapon.splashRadius > 0) {
      // Offset blast slightly back along incoming ray so impact on a wall face doesn't start inside the AABB
      const blastOrigin: Vec3 = {
        x: broadcastHitPoint.x - baseDir.x * 0.12,
        y: Math.max(0.15, broadcastHitPoint.y - baseDir.y * 0.12),
        z: broadcastHitPoint.z - baseDir.z * 0.12
      };
      for (const candidate of this.players.values()) {
        if (candidate.id === shooter.id || !candidate.alive || !candidate.connected) continue;
        const sameTeam = this.config.mode !== 'ffa' && candidate.team === shooter.team;
        if (sameTeam && !this.config.friendlyFire) continue;
        const center: Vec3 = {
          x: candidate.position.x,
          y: candidate.position.y + 1.0,
          z: candidate.position.z
        };
        const dist = distanceVec3(blastOrigin, center);
        if (dist <= weapon.splashRadius && !victimDamage.has(candidate.id)) {
          const dirToVictim = normalizeVec3({
            x: center.x - blastOrigin.x,
            y: center.y - blastOrigin.y,
            z: center.z - blastOrigin.z
          });
          const blocked = dist > 0.25 ? raycastMap(blastOrigin, dirToVictim, this.map, dist - 0.15) : null;
          if (blocked) continue;
          const falloff = Math.max(0.25, 1 - dist / weapon.splashRadius);
          const splashDmg = Math.round(effective.damage * 0.78 * falloff);
          victimDamage.set(candidate.id, {
            damage: splashDmg,
            headshot: false,
            hitPoint: center
          });
          if (!primaryHitPlayerId) primaryHitPlayerId = candidate.id;
        }
      }
    }

    if (victimDamage.size > 0) {
      shooter.shotsHit += 1;
      this.getWeaponMatchStat(shooter, weaponId).shotsHit += 1;
    }

    let totalDamageDealt = 0;
    for (const [victimId, info] of victimDamage.entries()) {
      const victim = this.players.get(victimId);
      if (!victim || !victim.alive) continue;
      totalDamageDealt += info.damage;
      this.applyAuthoritativeDamage(shooter, victim, info.damage, info.headshot, weaponId);
    }

    this.callbacks.onShot(this.id, {
      shooterId: shooter.id,
      weaponId,
      origin,
      hitPoint: broadcastHitPoint,
      hitPlayerId: primaryHitPlayerId,
      headshot: primaryHeadshot,
      damage: totalDamageDealt
    });
  }

  private applyAuthoritativeDamage(
    attacker: InternalPlayer,
    victim: InternalPlayer,
    damage: number,
    headshot: boolean,
    weaponId: WeaponId
  ): void {
    const now = Date.now();
    // Apply strictly capped character armor reduction (max 8%)
    const victimCharStats = computeEffectiveCharacterStats(
      victim.characterId,
      victim.characterUpgradesMap[victim.characterId],
      false
    );
    const finalDamage = Math.max(1, Math.round(damage * (1 - victimCharStats.damageReduction)));
    victim.health = Math.max(0, victim.health - finalDamage);
    victim.recentDamagers.set(attacker.id, now);
    const killed = victim.health <= 0;

    if (victim.socketId) {
      this.callbacks.onDamageTaken(victim.socketId, {
        attackerId: attacker.id,
        attackerPosition: { ...attacker.position },
        damage: finalDamage,
        health: victim.health,
        weaponId
      });
    }

    if (attacker.socketId) {
      this.callbacks.onHitConfirm(attacker.socketId, {
        targetId: victim.id,
        damage: finalDamage,
        headshot,
        killed,
        targetHealth: victim.health
      });
    }

    if (killed) {
      victim.alive = false;
      victim.animState = 'dead';
      victim.deaths += 1;
      victim.currentStreak = 0;
      victim.respawnAt = now + CONFIG.respawnDelayMs;

      const isTeamKill = this.config.mode !== 'ffa' && attacker.team === victim.team;
      if (isTeamKill) {
        attacker.score = Math.max(0, attacker.score - 50);
      } else {
        attacker.kills += 1;
        attacker.currentStreak += 1;
        if (attacker.currentStreak > attacker.bestStreak) {
          attacker.bestStreak = attacker.currentStreak;
        }
        attacker.score += headshot ? 125 : 100;
        const wStat = this.getWeaponMatchStat(attacker, weaponId);
        wStat.kills += 1;
        if (headshot) {
          attacker.headshots += 1;
          wStat.headshots += 1;
        }
        if (this.config.mode !== 'ffa') {
          if (attacker.team === 'alpha') this.alphaScore += 1;
          else if (attacker.team === 'bravo') this.bravoScore += 1;
        }

        // Award assists to other players who damaged the victim within 8 seconds
        for (const [assisterId, dmgTime] of victim.recentDamagers.entries()) {
          if (assisterId === attacker.id || now - dmgTime > 8000) continue;
          const assister = this.players.get(assisterId);
          if (!assister) continue;
          if (this.config.mode !== 'ffa' && assister.team === victim.team) continue;
          assister.assists += 1;
          assister.score += 35;
        }
      }
      victim.recentDamagers.clear();

      const killEntry: KillFeedEntry = {
        id: crypto.randomUUID(),
        killerId: attacker.id,
        killerName: attacker.name,
        killerTeam: attacker.team,
        victimId: victim.id,
        victimName: victim.name,
        victimTeam: victim.team,
        weaponId,
        headshot,
        timestamp: now
      };
      this.callbacks.onKill(this.id, killEntry);
      this.checkWinCondition();
    }
  }

  private checkWinCondition(): void {
    if (this.phase !== 'active') return;
    if (this.config.mode !== 'ffa') {
      if (this.alphaScore >= this.config.scoreLimit || this.bravoScore >= this.config.scoreLimit) {
        this.endMatch(false);
      }
    } else {
      for (const p of this.players.values()) {
        if (p.kills >= this.config.scoreLimit) {
          this.endMatch(false);
          return;
        }
      }
    }
  }

  private endMatch(returnToLobby: boolean): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';

    const matchId = crypto.randomUUID();
    const scoreboard = this.getScoreboard();
    let winnerTeam: Team | null = null;
    let winnerPlayerId: string | null = null;
    let winnerName = 'Draw';

    if (this.config.mode !== 'ffa') {
      if (this.alphaScore > this.bravoScore) {
        winnerTeam = 'alpha';
        winnerName = 'ALPHA SQUAD';
      } else if (this.bravoScore > this.alphaScore) {
        winnerTeam = 'bravo';
        winnerName = 'BRAVO SQUAD';
      } else {
        winnerName = 'TACTICAL DRAW';
      }
    } else if (scoreboard.length > 0) {
      winnerPlayerId = scoreboard[0].id;
      winnerName = scoreboard[0].name;
    }

    // Determine single authoritative MVP (highest score -> kills -> headshots -> fewest deaths)
    const mvpEntry = scoreboard.length > 0 ? scoreboard[0] : null;
    const mvpPlayerId = mvpEntry ? mvpEntry.id : null;
    const mvpName = mvpEntry ? mvpEntry.name : '';

    const rewards: MatchRewardBreakdown[] = [];
    const userStats = new Map<string, AuthoritativeMatchUserRecord>();

    for (const p of this.players.values()) {
      const isWinner =
        this.config.mode !== 'ffa'
          ? p.team === winnerTeam
          : p.id === winnerPlayerId;
      const isMvp = p.id === mvpPlayerId;
      const persistedOnline = Boolean(this.config.scope === 'online' && p.userId);

      const reward = calculateMatchReward({
        matchId,
        rewardId: `${matchId}:${p.id}`,
        playerId: p.id,
        username: p.name,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        assists: p.assists,
        isWinner,
        isMvp,
        previousTotalXp: p.startingTotalXp,
        persistedOnline
      });

      rewards.push(reward);

      if (p.userId) {
        userStats.set(p.userId, {
          characterId: p.characterId,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          score: p.score,
          headshots: p.headshots,
          shotsFired: p.shotsFired,
          shotsHit: p.shotsHit,
          bestStreak: p.bestStreak,
          win: isWinner,
          weaponStats: { ...p.weaponMatchStats },
          reward
        });
      }
    }

    const summary: MatchSummary = {
      matchId,
      roomId: this.id,
      mode: this.config.mode,
      mapId: this.config.mapId,
      winnerTeam,
      winnerPlayerId,
      winnerName,
      mvpPlayerId,
      mvpName,
      alphaScore: this.alphaScore,
      bravoScore: this.bravoScore,
      scoreboard,
      rewards,
      durationSeconds: Math.round((Date.now() - this.matchStartTime) / 1000)
    };

    this.callbacks.onMatchEnd(this.id, summary, userStats);

    // Return private/local rooms back to lobby; public rooms auto-restart
    const goLobby = returnToLobby || this.config.isPrivate || this.config.scope === 'local';
    this.restartTimeout = setTimeout(() => {
      if (goLobby) {
        this.phase = 'waiting';
        this.alphaScore = 0;
        this.bravoScore = 0;
        this.timeRemaining = this.config.timeLimitSeconds;
        for (const [id, p] of this.players.entries()) {
          if (p.isBot) this.players.delete(id);
          else p.ready = p.isHost;
        }
        this.broadcastStateImmediate();
      } else {
        this.resetMatch();
      }
    }, 8000);
  }

  private resetMatch(): void {
    this.phase = 'active';
    this.alphaScore = 0;
    this.bravoScore = 0;
    this.timeRemaining = this.config.timeLimitSeconds;
    this.matchStartTime = Date.now();
    this.domTickAccum = 0;
    const spA = this.map.spawns.alpha[0] ?? { x: -20, y: 0, z: 0 };
    const spB = this.map.spawns.bravo[0] ?? { x: 20, y: 0, z: 0 };
    this.domZones = [
      { label: 'A', pos: { x: spA.x * 0.45, y: 0, z: spA.z * 0.45 }, owner: 'neutral' },
      { label: 'B', pos: { x: 0, y: 0, z: 0 }, owner: 'neutral' },
      { label: 'C', pos: { x: spB.x * 0.45, y: 0, z: spB.z * 0.45 }, owner: 'neutral' }
    ];

    for (const p of this.players.values()) {
      p.kills = 0;
      p.deaths = 0;
      p.score = 0;
      p.headshots = 0;
      p.assists = 0;
      p.shotsFired = 0;
      p.shotsHit = 0;
      p.currentStreak = 0;
      p.bestStreak = 0;
      p.recentDamagers.clear();
      p.weaponMatchStats = {};
      this.respawnPlayer(p);
    }
  }

  private respawnPlayer(player: InternalPlayer): void {
    const spawn = this.pickSpawnPoint(player.team);
    player.position = { ...spawn };
    player.health = player.maxHealth;
    player.alive = true;
    player.animState = 'idle';
    player.reloading = false;
    player.reloadEndsAt = 0;
    player.respawnAt = 0;
    player.recentDamagers.clear();
    player.weaponAmmo = createFreshWeaponAmmo(player.weaponUpgrades);
    const wState = player.weaponAmmo[player.weaponId];
    player.ammo = wState.mag;
    player.reserveAmmo = wState.reserve;
  }

  private broadcastStateImmediate(): void {
    this.callbacks.onState(this.id, this.getSnapshot());
  }

  private tick(dt: number): void {
    const now = Date.now();
    let hasHumans = false;
    let hasDisconnected = false;
    for (const p of this.players.values()) {
      if (!p.isBot) {
        hasHumans = true;
        if (!p.connected && p.disconnectedAt) {
          hasDisconnected = true;
        }
      }
    }

    // Evict disconnected players after reconnect grace window
    if (hasDisconnected) {
      for (const [id, p] of this.players.entries()) {
        if (!p.isBot && !p.connected && p.disconnectedAt && now - p.disconnectedAt > CONFIG.reconnectGraceMs) {
          this.removePlayer(id, false);
        }
      }
    }

    // Skip idle 20 Hz state broadcasts when waiting in lobby with no active match
    if (this.phase !== 'active' || !hasHumans) return;

    if (this.phase === 'active') {
      this.timeRemaining -= dt;
      if (this.timeRemaining <= 0) {
        this.timeRemaining = 0;
        this.endMatch(false);
      }

      for (const p of this.players.values()) {
        if (p.alive && p.reloading && now >= p.reloadEndsAt) {
          const upg = p.weaponUpgrades[p.weaponId];
          const effective = computeEffectiveWeaponStats(
            p.weaponId,
            upg?.level,
            upg?.equippedAttachments
          );
          const wState = p.weaponAmmo[p.weaponId];
          const needed = effective.magSize - wState.mag;
          const loaded = Math.min(needed, wState.reserve);
          wState.mag += loaded;
          wState.reserve -= loaded;
          p.ammo = wState.mag;
          p.reserveAmmo = wState.reserve;
          p.reloading = false;
        }

        if (!p.alive && p.respawnAt > 0 && now >= p.respawnAt) {
          this.respawnPlayer(p);
        }

        if (p.isBot && p.alive) {
          this.updateBot(p, dt, now);
        }

        if (p.alive) {
          p.positionHistory.push({
            time: now,
            pos: { ...p.position },
            crouching: p.crouching,
            prone: p.animState === 'prone'
          });
          while (p.positionHistory.length > 12 || (p.positionHistory.length > 1 && now - p.positionHistory[0].time > 500)) {
            p.positionHistory.shift();
          }
        } else if (p.positionHistory.length > 0) {
          p.positionHistory.length = 0;
        }
      }

      // Domination objective capture & zone scoring
      if (this.config.mode === 'domination') {
        this.domTickAccum += dt;
        if (this.domTickAccum >= 1.25) {
          this.domTickAccum = 0;
          for (const z of this.domZones) {
            let alphaIn = 0;
            let bravoIn = 0;
            for (const p of this.players.values()) {
              if (!p.alive || !p.connected) continue;
              if (distanceVec3(p.position, z.pos) <= 4.5) {
                if (p.team === 'alpha') alphaIn++;
                else if (p.team === 'bravo') bravoIn++;
              }
            }
            if (alphaIn > 0 && bravoIn === 0 && z.owner !== 'alpha') {
              z.owner = 'alpha';
              this.callbacks.onNotice(this.id, `Alpha Team captured Zone ${z.label}!`);
            } else if (bravoIn > 0 && alphaIn === 0 && z.owner !== 'bravo') {
              z.owner = 'bravo';
              this.callbacks.onNotice(this.id, `Bravo Team captured Zone ${z.label}!`);
            }
            if (z.owner === 'alpha') this.alphaScore += 1;
            else if (z.owner === 'bravo') this.bravoScore += 1;
          }
          if (
            this.alphaScore >= this.config.scoreLimit ||
            this.bravoScore >= this.config.scoreLimit
          ) {
            this.endMatch(false);
          }
        }
      }

      this.callbacks.onState(this.id, this.getSnapshot());
    }
  }

  private updateBot(bot: InternalPlayer, dt: number, now: number): void {
    let target: InternalPlayer | null = null;
    let targetDist = 48;
    const eye: Vec3 = { x: bot.position.x, y: bot.position.y + 1.55, z: bot.position.z };

    for (const other of this.players.values()) {
      if (other.id === bot.id || !other.alive || !other.connected) continue;
      if (this.config.mode !== 'ffa' && other.team === bot.team) continue;

      const d = distanceVec3(bot.position, other.position);
      if (d < targetDist) {
        const dir = normalizeVec3({
          x: other.position.x - eye.x,
          y: other.position.y + 1.3 - eye.y,
          z: other.position.z - eye.z
        });
        const wall = raycastMap(eye, dir, this.map, d);
        if (!wall || wall.distance > d - 0.6) {
          target = other;
          targetDist = d;
        }
      }
    }

    const moveSpeed = 4.6;
    if (target) {
      const dx = target.position.x - bot.position.x;
      const dz = target.position.z - bot.position.z;
      const dy = target.position.y + 1.3 - eye.y;
      bot.yaw = Math.atan2(-dx, -dz);
      bot.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      bot.aiming = true;

      if (now >= bot.botNextDecisionAt) {
        bot.botStrafeDir = Math.random() > 0.5 ? 1 : -1;
        bot.botNextDecisionAt = now + 1100 + Math.random() * 1200;
      }

      const strafeAngle = bot.yaw + (Math.PI / 2) * bot.botStrafeDir;
      const desiredX = bot.position.x - Math.sin(strafeAngle) * moveSpeed * 0.55 * dt;
      const desiredZ = bot.position.z - Math.cos(strafeAngle) * moveSpeed * 0.55 * dt;
      bot.position = resolveMapCollisions({ x: desiredX, y: 0, z: desiredZ }, this.map, 0.42);
      bot.animState = 'walk';

      const weapon = WEAPONS[bot.weaponId];
      const botFireCooldown = Math.max(260, (60 / weapon.fireRateRpm) * 1000 * 2.1);
      if (!bot.reloading && now - bot.lastShotAt >= botFireCooldown) {
        const wState = bot.weaponAmmo[bot.weaponId];
        if (wState.mag <= 0) {
          this.startReload(bot.id);
        } else {
          bot.lastShotAt = now;
          wState.mag -= 1;
          bot.ammo = wState.mag;
          const aimDir = normalizeVec3({
            x: target.position.x - eye.x,
            y: target.position.y + 1.25 - eye.y,
            z: target.position.z - eye.z
          });
          this.processAuthoritativeShot(bot, eye, aimDir, bot.weaponId, 0.065);
        }
      }
    } else {
      bot.aiming = false;
      const wp = this.map.waypoints[bot.botWaypointIndex % this.map.waypoints.length];
      const dx = wp.x - bot.position.x;
      const dz = wp.z - bot.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 2.0) {
        bot.botWaypointIndex = Math.floor(Math.random() * this.map.waypoints.length);
      } else {
        bot.yaw = Math.atan2(-dx, -dz);
        bot.pitch = 0;
        const stepX = bot.position.x + (dx / dist) * moveSpeed * dt;
        const stepZ = bot.position.z + (dz / dist) * moveSpeed * dt;
        const nextPos = resolveMapCollisions({ x: stepX, y: 0, z: stepZ }, this.map, 0.42);
        if (distanceVec3(nextPos, bot.position) < 0.02) {
          bot.botWaypointIndex = (bot.botWaypointIndex + 1) % this.map.waypoints.length;
        }
        bot.position = nextPos;
        bot.animState = 'sprint';
      }
    }
  }

  getScoreboard(): ScoreboardEntry[] {
    return Array.from(this.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        team: p.team,
        characterId: p.characterId,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        headshots: p.headshots,
        score: p.score,
        alive: p.alive,
        isBot: p.isBot,
        ping: p.isBot ? 0 : 24
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.kills - a.kills ||
          b.headshots - a.headshots ||
          a.deaths - b.deaths
      );
  }

  getSnapshot(): RoomStateSnapshot {
    return {
      roomId: this.id,
      inviteCode: this.inviteCode,
      name: this.config.name,
      mode: this.config.mode,
      mapId: this.config.mapId,
      phase: this.phase,
      timeRemaining: Math.max(0, Math.ceil(this.timeRemaining)),
      timeLimitSeconds: this.config.timeLimitSeconds,
      scoreLimit: this.config.scoreLimit,
      maxPlayers: this.config.maxPlayers,
      friendlyFire: this.config.friendlyFire,
      isPrivate: this.config.isPrivate,
      fillWithBots: this.config.fillWithBots,
      scope: this.config.scope,
      hostId: this.hostId,
      hostName: this.hostName,
      alphaScore: this.alphaScore,
      bravoScore: this.bravoScore,
      players: Array.from(this.players.values()).map((p) => this.toNetworkState(p)),
      serverTime: Date.now()
    };
  }

  private toNetworkState(p: InternalPlayer): PlayerNetworkState {
    const q = (v: number) => Math.round(v * 1000) / 1000;
    return {
      id: p.id,
      sessionId: p.sessionId,
      name: p.name,
      team: p.team,
      characterId: p.characterId,
      characterCosmetics: p.characterCosmetics,
      characterAppearanceTier: p.characterAppearanceTier,
      position: { x: q(p.position.x), y: q(p.position.y), z: q(p.position.z) },
      yaw: q(p.yaw),
      pitch: q(p.pitch),
      health: p.health,
      maxHealth: p.maxHealth,
      alive: p.alive,
      weaponId: p.weaponId,
      ammo: p.ammo,
      reserveAmmo: p.reserveAmmo,
      reloading: p.reloading,
      aiming: p.aiming,
      crouching: p.crouching,
      animState: p.animState,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      isBot: p.isBot,
      isHost: p.isHost,
      ready: p.ready,
      connected: p.connected,
      respawnAt: p.respawnAt
    };
  }
}
