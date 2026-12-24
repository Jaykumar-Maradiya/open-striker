import type { PlayerInventoryState, SkillRatings } from './economy.js';
import type { GraphicsQuality } from './game.js';
import type { SyncedUserSettings } from './settings.js';
import type { WeaponLoadout } from './weapon.js';

export interface UserStats {
  kills: number;
  deaths: number;
  assists: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  mvpAwards: number;
  score: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  bestKillStreak: number;
}

export interface UserProfile {
  id: string;
  username: string;
  rank: string;
  level: number;
  xp: number; // total XP
  currentXp: number;
  xpForNextLevel: number;
  selectedCharacterId: string;
  loadout: WeaponLoadout;
  stats: UserStats;
  skills: SkillRatings;
  inventory: PlayerInventoryState;
  savedSettings?: SyncedUserSettings;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  level: number;
  kills: number;
  deaths: number;
  wins: number;
  mvpAwards: number;
  score: number;
  kdRatio: number;
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  mouseSensitivity: number;
  touchSensitivity: number;
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  fov: number;
  invertY: boolean;
  mobileControls: 'auto' | 'on' | 'off';
  showFps: boolean;
}
