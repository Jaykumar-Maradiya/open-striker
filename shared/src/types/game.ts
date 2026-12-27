import type { MatchRewardBreakdown } from './economy.js';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GameMode = 'tdm' | 'ffa' | 'domination' | 'practice';

export type MapId =
  | 'military_base'
  | 'desert_battlefield'
  | 'forest_outpost'
  | 'urban_combat';

export type Team = 'alpha' | 'bravo' | 'none';

export type CameraMode = 'fps' | 'tps';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type MatchPhase = 'waiting' | 'active' | 'ended';

export interface KillFeedEntry {
  id: string;
  killerId: string;
  killerName: string;
  killerTeam: Team;
  victimId: string;
  victimName: string;
  victimTeam: Team;
  weaponId: string;
  headshot: boolean;
  timestamp: number;
}

export interface ScoreboardEntry {
  id: string;
  name: string;
  team: Team;
  characterId: string;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  score: number;
  alive: boolean;
  isBot: boolean;
  ping: number;
}

export interface MatchSummary {
  matchId: string;
  roomId: string;
  mode: GameMode;
  mapId: MapId;
  winnerTeam: Team | null;
  winnerPlayerId: string | null;
  winnerName: string;
  mvpPlayerId: string | null;
  mvpName: string;
  alphaScore: number;
  bravoScore: number;
  scoreboard: ScoreboardEntry[];
  rewards: MatchRewardBreakdown[];
  durationSeconds: number;
}
