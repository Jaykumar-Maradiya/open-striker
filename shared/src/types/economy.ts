import type { AttachmentSlot, WeaponId, WeaponSkinConfig, WeaponUpgradeState } from './weapon.js';
import type { GameMode, MapId } from './game.js';

export type CoinTransactionType =
  | 'welcome_bonus'
  | 'match_reward'
  | 'weapon_purchase'
  | 'weapon_upgrade'
  | 'attachment_purchase'
  | 'skin_purchase'
  | 'challenge_reward'
  | 'level_milestone'
  | 'character_purchase'
  | 'character_upgrade'
  | 'character_cosmetic_purchase'
  | 'character_challenge_reward';

export interface CoinTransaction {
  id: string;
  userId: string;
  amount: number; // positive = credit, negative = debit
  balanceAfter: number;
  type: CoinTransactionType;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface WeaponMasteryEntry {
  weaponId: WeaponId;
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  matchesPlayed: number;
  wins: number;
  xp: number;
  level: number;
}

export interface ChallengeDefinition {
  id: string;
  title: string;
  description: string;
  weaponId?: WeaponId;
  metric: 'kills' | 'headshots' | 'wins' | 'best_streak';
  target: number;
  rewardCoins: number;
  rewardXp: number;
  badgeLabel: string;
}

export interface ChallengeProgress {
  challengeId: string;
  progress: number;
  target: number;
  completed: boolean;
  claimed: boolean;
}

export interface SkillRatings {
  overall: number;
  aimAccuracy: number;
  headshotAccuracy: number;
  recoilControl: number;
  movementSkill: number;
  survivalSkill: number;
  objectivePerformance: number;
  teamSupport: number;
  weaponMastery: number;
}

export interface MatchRewardBreakdown {
  rewardId: string;
  matchId: string;
  playerId: string;
  username: string;
  kills: number;
  normalKills: number;
  headshots: number;
  assists: number;
  deaths: number;
  objectivesCaptured: number;
  objectivesDefended: number;
  isWinner: boolean;
  isMvp: boolean;
  // Coins
  baseKillCoins: number;
  headshotBonusCoins: number;
  assistCoins: number;
  objectiveCoins: number;
  victoryCoins: number;
  participationCoins: number;
  mvpMultiplier: number;
  mvpBonusCoins: number;
  totalCoins: number;
  // XP
  totalXp: number;
  weaponXpGained: Partial<Record<WeaponId, number>>;
  previousLevel: number;
  newLevel: number;
  leveledUp: boolean;
  milestoneUnlocks: string[];
  persistedOnline: boolean;
}

export interface MatchHistoryRecord {
  matchId: string;
  mode: GameMode;
  mapId: MapId;
  kills: number;
  deaths: number;
  headshots: number;
  assists: number;
  score: number;
  isWinner: boolean;
  isMvp: boolean;
  coinsEarned: number;
  xpEarned: number;
  playedAt: string;
}

export interface PlayerInventoryState {
  coins: number;
  totalCoinsEarned: number;
  totalCoinsSpent: number;
  ownedWeapons: WeaponId[];
  weaponUpgrades: Partial<Record<WeaponId, WeaponUpgradeState>>;
  unlockedAttachments: string[];
  unlockedSkins: string[];
  weaponMastery: Partial<Record<WeaponId, WeaponMasteryEntry>>;
  claimedChallenges: string[];
  // Character Shop, Upgrades, Cosmetics & Mastery
  ownedCharacters: string[];
  characterUpgrades: Partial<Record<string, import('./character.js').CharacterUpgradeState>>;
  unlockedCharacterCosmetics: string[];
  characterCosmeticLoadouts: Partial<
    Record<string, Partial<Record<import('./character.js').CharacterCosmeticSlot, string>>>
  >;
  characterMastery: Partial<Record<string, import('./character.js').CharacterMasteryEntry>>;
  claimedCharacterChallenges: string[];
  achievements: string[];
  recentTransactions: CoinTransaction[];
  matchHistory: MatchHistoryRecord[];
}

export interface EconomyCatalog {
  upgradeCosts: number[];
  maxUpgradeLevel: number;
  attachments: import('./weapon.js').AttachmentConfig[];
  skins: WeaponSkinConfig[];
  challenges: ChallengeDefinition[];
  milestones: Array<{ level: number; rewardCoins: number; unlockLabel: string }>;
}

export interface EffectiveWeaponStats {
  weaponId: WeaponId;
  upgradeLevel: number;
  equippedAttachments: Partial<Record<AttachmentSlot, string>>;
  damage: number;
  headshotMultiplier: number;
  fireRateRpm: number;
  magSize: number;
  reserveAmmo: number;
  reloadTimeMs: number;
  range: number;
  spreadHip: number;
  spreadAds: number;
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  moveSpeedMultiplier: number;
  suppressed: boolean;
}
