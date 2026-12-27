import type {
  GameMode,
  KillFeedEntry,
  MapId,
  MatchPhase,
  MatchSummary,
  ScoreboardEntry,
  Team,
  Vec3
} from './game.js';
import type { CharacterCosmeticSlot } from './character.js';
import type { WeaponId } from './weapon.js';

export type NetworkScope = 'online' | 'local';

export type AnimationState =
  | 'idle'
  | 'walk'
  | 'sprint'
  | 'crouch'
  | 'prone'
  | 'jump'
  | 'dead'
  | 'victory';

export interface PlayerNetworkState {
  id: string;
  sessionId: string;
  name: string;
  team: Team;
  characterId: string;
  characterCosmetics?: Partial<Record<CharacterCosmeticSlot, string>>;
  characterAppearanceTier?: number;
  position: Vec3;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  weaponId: WeaponId;
  ammo: number;
  reserveAmmo: number;
  reloading: boolean;
  aiming: boolean;
  crouching: boolean;
  animState: AnimationState;
  kills: number;
  deaths: number;
  score: number;
  isBot: boolean;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  respawnAt: number;
}

export interface RoomConfig {
  name: string;
  mode: GameMode;
  mapId: MapId;
  maxPlayers: number;
  scoreLimit: number;
  timeLimitSeconds: number;
  fillWithBots: boolean;
  friendlyFire: boolean;
  isPrivate: boolean;
  scope: NetworkScope;
}

export interface RoomSummary {
  id: string;
  inviteCode: string;
  name: string;
  mode: GameMode;
  mapId: MapId;
  playerCount: number;
  botCount: number;
  maxPlayers: number;
  phase: MatchPhase;
  timeRemaining: number;
  isPrivate: boolean;
  friendlyFire: boolean;
  scope: NetworkScope;
  hostId: string;
  hostName: string;
}

export interface RoomStateSnapshot {
  roomId: string;
  inviteCode: string;
  name: string;
  mode: GameMode;
  mapId: MapId;
  phase: MatchPhase;
  timeRemaining: number;
  timeLimitSeconds: number;
  scoreLimit: number;
  maxPlayers: number;
  friendlyFire: boolean;
  isPrivate: boolean;
  fillWithBots: boolean;
  scope: NetworkScope;
  hostId: string;
  hostName: string;
  alphaScore: number;
  bravoScore: number;
  players: PlayerNetworkState[];
  serverTime: number;
}

export interface LocalHostInfo {
  scope: 'local';
  port: number;
  addresses: string[];
  hostname: string;
  rooms: RoomSummary[];
  timestamp: number;
}

export interface PlayerInputPayload {
  seq: number;
  position: Vec3;
  yaw: number;
  pitch: number;
  crouching: boolean;
  aiming: boolean;
  animState: AnimationState;
  weaponId: WeaponId;
}

export interface ShootPayload {
  origin: Vec3;
  direction: Vec3;
  weaponId: WeaponId;
  aiming: boolean;
  clientTime: number;
}

export interface ShotBroadcast {
  shooterId: string;
  weaponId: WeaponId;
  origin: Vec3;
  hitPoint: Vec3;
  hitPlayerId: string | null;
  headshot: boolean;
  damage: number;
}

export interface HitConfirmPayload {
  targetId: string;
  damage: number;
  headshot: boolean;
  killed: boolean;
  targetHealth: number;
}

export interface DamageTakenPayload {
  attackerId: string;
  attackerPosition: Vec3;
  damage: number;
  health: number;
  weaponId: WeaponId;
}

export interface JoinRoomPayload {
  roomId: string;
  inviteCode?: string;
  playerName: string;
  characterId: string;
  weaponId: WeaponId;
  sessionId?: string;
  token?: string;
}

export interface JoinByCodePayload {
  inviteCode: string;
  playerName: string;
  characterId: string;
  weaponId: WeaponId;
  sessionId?: string;
  token?: string;
}

export interface CreateRoomPayload {
  config: Partial<RoomConfig>;
  playerName: string;
  characterId: string;
  weaponId: WeaponId;
  sessionId?: string;
  startInLobby?: boolean;
  token?: string;
}

export interface QuickMatchPayload {
  mode: GameMode;
  mapId?: MapId;
  playerName: string;
  characterId: string;
  weaponId: WeaponId;
  sessionId?: string;
  token?: string;
}

export interface ReconnectPayload {
  roomId: string;
  sessionId: string;
  authToken?: string;
}

export interface RoomJoinedPayload {
  roomId: string;
  playerId: string;
  sessionId: string;
  snapshot: RoomStateSnapshot;
}

export interface ServerToClientEvents {
  'rooms:list': (rooms: RoomSummary[]) => void;
  'room:joined': (payload: RoomJoinedPayload) => void;
  'room:error': (message: string) => void;
  'room:kicked': (reason: string) => void;
  'room:closed': (reason: string) => void;
  'lobby:notice': (message: string) => void;
  'game:state': (snapshot: RoomStateSnapshot) => void;
  'game:shot': (shot: ShotBroadcast) => void;
  'game:hitConfirm': (hit: HitConfirmPayload) => void;
  'game:damageTaken': (dmg: DamageTakenPayload) => void;
  'game:kill': (entry: KillFeedEntry) => void;
  'game:matchEnd': (summary: MatchSummary) => void;
  'game:scoreboard': (entries: ScoreboardEntry[]) => void;
  'game:tacticalPing': (payload: {
    senderId: string;
    senderName: string;
    team: Team;
    position: Vec3;
    label: string;
  }) => void;
  'game:pong': (clientTime: number) => void;
}

export interface ClientToServerEvents {
  'rooms:fetch': () => void;
  'room:create': (payload: CreateRoomPayload) => void;
  'room:join': (payload: JoinRoomPayload) => void;
  'room:joinByCode': (payload: JoinByCodePayload) => void;
  'room:quickMatch': (payload: QuickMatchPayload) => void;
  'room:reconnect': (payload: ReconnectPayload) => void;
  'room:leave': () => void;
  'lobby:setReady': (ready: boolean) => void;
  'lobby:setTeam': (team: Team) => void;
  'lobby:updateConfig': (partial: Partial<RoomConfig>) => void;
  'lobby:kickPlayer': (targetPlayerId: string) => void;
  'lobby:startMatch': () => void;
  'lobby:endMatch': () => void;
  'player:input': (payload: PlayerInputPayload) => void;
  'player:shoot': (payload: ShootPayload) => void;
  'player:melee': (payload: { origin: Vec3; direction: Vec3 }) => void;
  'player:grenade': (payload: { origin: Vec3; direction: Vec3 }) => void;
  'player:reload': () => void;
  'player:switchWeapon': (weaponId: WeaponId) => void;
  'player:selectCharacter': (characterId: string) => void;
  'player:tacticalPing': (payload: { position: Vec3; label: string }) => void;
  'game:ping': (clientTime: number) => void;
}
