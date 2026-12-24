import type {
  ChallengeDefinition,
  EffectiveWeaponStats,
  MatchRewardBreakdown,
  SkillRatings,
  WeaponMasteryEntry
} from '../types/economy.js';
import type { UserStats } from '../types/profile.js';
import type {
  AttachmentConfig,
  AttachmentSlot,
  WeaponId,
  WeaponSkinConfig
} from '../types/weapon.js';
import { WEAPONS } from './weapons.js';

export const ECONOMY_CONFIG = {
  currencyName: 'Operation Coins',
  currencySymbol: 'OC',
  welcomeBonusCoins: 500,
  xp: {
    normalKill: 100,
    headshotKill: 150, // +50 over normal kill
    assist: 40,
    victory: 250,
    participation: 50,
    mvp: 300,
    objectiveCapture: 100,
    objectiveDefense: 75
  },
  coins: {
    normalKill: 10,
    headshotBonus: 5, // headshot kill = 10 base + 5 headshot bonus = 15 OC
    assist: 3,
    victory: 50,
    participation: 10,
    mvpKillMultiplier: 1.5, // 1.5x on eligible base kill earnings (rounded)
    objectiveCapture: 15,
    objectiveDefense: 10
  },
  maxUpgradeLevel: 5,
  // Index = target level (level 2 costs 200, level 3 costs 400, etc.)
  upgradeCosts: [0, 0, 200, 400, 700, 1000]
};

export const LEVEL_MILESTONES: Array<{
  level: number;
  rewardCoins: number;
  unlockLabel: string;
}> = [
  { level: 1, rewardCoins: 0, unlockLabel: 'Starter Sidearm & Tactical Rig' },
  { level: 3, rewardCoins: 150, unlockLabel: 'M32A1 Grenade Launcher Shop Access' },
  { level: 5, rewardCoins: 250, unlockLabel: 'SCAR-H Mk17 Advanced Rifle Unlocked' },
  { level: 8, rewardCoins: 350, unlockLabel: 'VX-9 Pulse Carbine Unlocked' },
  { level: 10, rewardCoins: 500, unlockLabel: 'XR-12 Gauss Railgun & Elite Gold Skin Unlocked' },
  { level: 15, rewardCoins: 650, unlockLabel: 'Spec-Ops Master Attachment Tier' },
  { level: 20, rewardCoins: 850, unlockLabel: 'Veteran Commander Cosmetic Badge' },
  { level: 30, rewardCoins: 1200, unlockLabel: 'Apex Operator Prestige Tier' }
];

/**
 * Progressive XP required to advance from `level` to `level + 1`.
 * Supports unlimited levels.
 */
export function xpRequiredForNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return Math.round(500 * Math.pow(safeLevel, 1.32));
}

export function computeProgressionFromTotalXp(totalXp: number): {
  level: number;
  currentXp: number;
  xpForNextLevel: number;
  rank: string;
} {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalXp));
  let needed = xpRequiredForNextLevel(level);

  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = xpRequiredForNextLevel(level);
  }

  const ranks = [
    'Recruit',
    'Private',
    'Corporal',
    'Sergeant',
    'Staff Sergeant',
    'Master Sergeant',
    'Lieutenant',
    'Captain',
    'Major',
    'Colonel',
    'Brigadier',
    'General'
  ];
  const rank = ranks[Math.min(ranks.length - 1, Math.floor((level - 1) / 3))];

  return {
    level,
    currentXp: remaining,
    xpForNextLevel: needed,
    rank
  };
}

export function computeWeaponLevelFromXp(xp: number): number {
  let lvl = 1;
  let rem = Math.max(0, Math.floor(xp));
  let req = 250;
  while (rem >= req) {
    rem -= req;
    lvl += 1;
    req = Math.round(250 * Math.pow(lvl, 1.25));
  }
  return lvl;
}

export const ATTACHMENTS: AttachmentConfig[] = [
  {
    id: 'optic_red_dot',
    name: 'Reflex Red Dot',
    slot: 'optic',
    priceCoins: 150,
    unlockWeaponLevel: 1,
    description: 'Clean 1.3x reflex sight improving ADS accuracy.',
    modifiers: { spreadPct: -0.1, adsFovDelta: -4 }
  },
  {
    id: 'optic_holo',
    name: 'EOTech Holographic',
    slot: 'optic',
    priceCoins: 240,
    unlockWeaponLevel: 2,
    description: 'Wide-window tactical holographic optic for mid-range tracking.',
    modifiers: { spreadPct: -0.14, recoilPct: -0.05, adsFovDelta: -7 }
  },
  {
    id: 'optic_acog',
    name: 'ACOG 3.5x Scope',
    slot: 'optic',
    priceCoins: 380,
    unlockWeaponLevel: 3,
    description: 'Precision magnified optic extending effective engagement range.',
    modifiers: { spreadPct: -0.2, rangePct: 0.12, adsFovDelta: -14 }
  },
  {
    id: 'muzzle_suppressor',
    name: 'Tactical Suppressor',
    slot: 'muzzle',
    priceCoins: 250,
    unlockWeaponLevel: 1,
    description: 'Reduces muzzle signature and smooths horizontal recoil.',
    modifiers: { recoilPct: -0.08, rangePct: 0.05, suppressed: true }
  },
  {
    id: 'muzzle_compensator',
    name: 'Muzzle Compensator',
    slot: 'muzzle',
    priceCoins: 280,
    unlockWeaponLevel: 2,
    description: 'Vents propellant upward to sharply reduce vertical recoil climb.',
    modifiers: { recoilPct: -0.16, spreadPct: -0.05 }
  },
  {
    id: 'underbarrel_foregrip',
    name: 'Angled Foregrip',
    slot: 'underbarrel',
    priceCoins: 220,
    unlockWeaponLevel: 1,
    description: 'Improves weapon handling, recoil stability, and ADS control.',
    modifiers: { recoilPct: -0.12, spreadPct: -0.08 }
  },
  {
    id: 'underbarrel_laser',
    name: 'Tactical Laser Sight',
    slot: 'underbarrel',
    priceCoins: 260,
    unlockWeaponLevel: 2,
    description: 'Tightens hip-fire spread for rapid close-quarters engagements.',
    modifiers: { spreadPct: -0.16, moveSpeedPct: 0.02 }
  },
  {
    id: 'mag_extended',
    name: 'Extended Magazine',
    slot: 'magazine',
    priceCoins: 300,
    unlockWeaponLevel: 2,
    description: 'Increases magazine capacity by +25% for sustained firefights.',
    modifiers: { magSizeBonus: 0.25, reloadPct: 0.06 }
  },
  {
    id: 'mag_fast',
    name: 'Fast Mag Pull',
    slot: 'magazine',
    priceCoins: 280,
    unlockWeaponLevel: 2,
    description: 'Speeds up magazine swaps by 18%.',
    modifiers: { reloadPct: -0.18 }
  },
  {
    id: 'barrel_heavy',
    name: 'Match-Grade Barrel',
    slot: 'barrel',
    priceCoins: 420,
    unlockWeaponLevel: 3,
    description: 'Boosts muzzle velocity, range, and per-shot stopping power.',
    modifiers: { damagePct: 0.06, rangePct: 0.15, moveSpeedPct: -0.02 }
  }
];

export const ATTACHMENT_MAP: Record<string, AttachmentConfig> = Object.fromEntries(
  ATTACHMENTS.map((a) => [a.id, a])
);

export const WEAPON_SKINS: WeaponSkinConfig[] = [
  {
    id: 'default',
    name: 'Standard Issue',
    priceCoins: 0,
    unlockLevel: 1,
    primaryColor: '#2b2f2c',
    accentColor: '#6f7357',
    description: 'Factory matte tactical finish.'
  },
  {
    id: 'desert_sand',
    name: 'Desert Flat Dark Earth',
    priceCoins: 200,
    unlockLevel: 1,
    primaryColor: '#9c8660',
    accentColor: '#4f4331',
    description: 'Arid combat camouflage coating (cosmetic only).'
  },
  {
    id: 'woodland_ops',
    name: 'Woodland Ranger',
    priceCoins: 250,
    unlockLevel: 2,
    primaryColor: '#374a34',
    accentColor: '#6b7a4c',
    description: 'Forest warfare olive finish (cosmetic only).'
  },
  {
    id: 'arctic_ghost',
    name: 'Arctic Ghost',
    priceCoins: 350,
    unlockLevel: 4,
    primaryColor: '#b8c0c4',
    accentColor: '#3f4b54',
    description: 'Winter alpine stealth finish (cosmetic only).'
  },
  {
    id: 'tactical_gold',
    name: 'Commander Gold',
    priceCoins: 750,
    unlockLevel: 10,
    primaryColor: '#b89438',
    accentColor: '#222422',
    description: 'Prestigious anodized gold alloy finish (cosmetic only).'
  }
];

export const SKIN_MAP: Record<string, WeaponSkinConfig> = Object.fromEntries(
  WEAPON_SKINS.map((s) => [s.id, s])
);

export const WEAPON_CHALLENGES: ChallengeDefinition[] = [
  {
    id: 'ch_ar_50_kills',
    title: 'Rifleman Mastery',
    description: 'Score 50 eliminations with the M4A1 Tactical Assault Rifle.',
    weaponId: 'assault_rifle',
    metric: 'kills',
    target: 50,
    rewardCoins: 300,
    rewardXp: 500,
    badgeLabel: 'AR VETERAN'
  },
  {
    id: 'ch_sniper_20_hs',
    title: 'Deadeye Recon',
    description: 'Land 20 headshot kills with the M24 Recon Sniper Rifle.',
    weaponId: 'sniper_rifle',
    metric: 'headshots',
    target: 20,
    rewardCoins: 450,
    rewardXp: 700,
    badgeLabel: 'DEADEYE'
  },
  {
    id: 'ch_smg_100_kills',
    title: 'CQB Specialist',
    description: 'Score 100 eliminations with the MP7A2 Spec-Ops SMG.',
    weaponId: 'smg',
    metric: 'kills',
    target: 100,
    rewardCoins: 500,
    rewardXp: 800,
    badgeLabel: 'CQB ELITE'
  },
  {
    id: 'ch_shotgun_10_wins',
    title: 'Breacher Victor',
    description: 'Win 10 matches using the M870 Breacher Shotgun.',
    weaponId: 'shotgun',
    metric: 'wins',
    target: 10,
    rewardCoins: 450,
    rewardXp: 650,
    badgeLabel: 'BREACHER'
  },
  {
    id: 'ch_streak_25',
    title: 'Unstoppable Force',
    description: 'Achieve a 25-kill streak without dying.',
    metric: 'best_streak',
    target: 25,
    rewardCoins: 1000,
    rewardXp: 1500,
    badgeLabel: 'APEX LEGEND'
  },
  {
    id: 'ch_first_10_kills',
    title: 'First Deployment',
    description: 'Score 10 total eliminations with any weapon.',
    metric: 'kills',
    target: 10,
    rewardCoins: 150,
    rewardXp: 250,
    badgeLabel: 'COMBAT READY'
  }
];

/**
 * Computes real gameplay weapon stats from base config + upgrade level (1..5) + equipped attachments.
 * Used identically on server (authoritative damage/ammo/reload) and client (shooting/recoil/UI comparison).
 */
export function computeEffectiveWeaponStats(
  weaponId: WeaponId,
  upgradeLevel = 1,
  equippedAttachments: Partial<Record<AttachmentSlot, string>> = {}
): EffectiveWeaponStats {
  const base = WEAPONS[weaponId];
  const lvl = Math.max(1, Math.min(ECONOMY_CONFIG.maxUpgradeLevel, Math.floor(upgradeLevel)));
  const steps = lvl - 1; // 0..4

  // Balanced, meaningful upgrade scaling (max +12% dmg, -16% spread, -18% recoil, -16% reload, +16% range)
  let dmgMult = 1 + steps * 0.03;
  let spreadMult = 1 - steps * 0.04;
  let recoilMult = 1 - steps * 0.045;
  let reloadMult = 1 - steps * 0.04;
  let rangeMult = 1 + steps * 0.04;
  let magBonusPct = steps >= 4 ? 0.12 : 0;
  let moveMult = 1 + steps * 0.01;
  let adsFovDelta = 0;
  let suppressed = false;

  for (const attId of Object.values(equippedAttachments)) {
    if (!attId) continue;
    const att = ATTACHMENT_MAP[attId];
    if (!att) continue;
    const m = att.modifiers;
    if (m.damagePct) dmgMult += m.damagePct;
    if (m.spreadPct) spreadMult += m.spreadPct;
    if (m.recoilPct) recoilMult += m.recoilPct;
    if (m.reloadPct) reloadMult += m.reloadPct;
    if (m.rangePct) rangeMult += m.rangePct;
    if (m.magSizeBonus) magBonusPct += m.magSizeBonus;
    if (m.moveSpeedPct) moveMult += m.moveSpeedPct;
    if (m.adsFovDelta) adsFovDelta += m.adsFovDelta;
    if (m.suppressed) suppressed = true;
  }

  // Clamp modifiers to keep game competitive & balanced
  dmgMult = Math.max(0.85, Math.min(1.22, dmgMult));
  spreadMult = Math.max(0.55, Math.min(1.2, spreadMult));
  recoilMult = Math.max(0.55, Math.min(1.2, recoilMult));
  reloadMult = Math.max(0.65, Math.min(1.2, reloadMult));
  rangeMult = Math.max(0.85, Math.min(1.35, rangeMult));

  return {
    weaponId,
    upgradeLevel: lvl,
    equippedAttachments,
    damage: Math.round(base.damage * dmgMult),
    headshotMultiplier: base.headshotMultiplier,
    fireRateRpm: base.fireRateRpm,
    magSize: Math.max(1, Math.round(base.magSize * (1 + magBonusPct))),
    reserveAmmo: base.reserveAmmo,
    reloadTimeMs: Math.max(700, Math.round(base.reloadTimeMs * reloadMult)),
    range: Math.round(base.range * rangeMult),
    spreadHip: Number((base.spreadHip * spreadMult).toFixed(4)),
    spreadAds: Number((base.spreadAds * spreadMult).toFixed(4)),
    recoilPitch: Number((base.recoilPitch * recoilMult).toFixed(4)),
    recoilYaw: Number((base.recoilYaw * recoilMult).toFixed(4)),
    adsFov: Math.max(18, Math.min(72, base.adsFov + adsFovDelta)),
    moveSpeedMultiplier: Number((base.moveSpeedMultiplier * moveMult).toFixed(3)),
    suppressed
  };
}

/**
 * Exact authoritative Match Reward & MVP calculation:
 * - Normal kill = 10 OC (every kill counts 10 OC base; headshot adds +5 OC bonus)
 * - MVP multiplies eligible base kill earnings by 1.5x (rounded to whole number), applied once per match!
 */
export function calculateMatchReward(input: {
  rewardId: string;
  matchId: string;
  playerId: string;
  username: string;
  kills: number;
  headshots: number;
  assists: number;
  deaths: number;
  objectivesCaptured?: number;
  objectivesDefended?: number;
  isWinner: boolean;
  isMvp: boolean;
  weaponXpGained?: Partial<Record<WeaponId, number>>;
  previousTotalXp: number;
  persistedOnline: boolean;
}): MatchRewardBreakdown {
  const c = ECONOMY_CONFIG.coins;
  const x = ECONOMY_CONFIG.xp;

  const kills = Math.max(0, Math.floor(input.kills));
  const headshots = Math.max(0, Math.min(kills, Math.floor(input.headshots)));
  const normalKills = kills - headshots;
  const assists = Math.max(0, Math.floor(input.assists));
  const objCap = Math.max(0, Math.floor(input.objectivesCaptured || 0));
  const objDef = Math.max(0, Math.floor(input.objectivesDefended || 0));

  const baseKillCoins = kills * c.normalKill;
  const headshotBonusCoins = headshots * c.headshotBonus;
  const assistCoins = assists * c.assist;
  const objectiveCoins = objCap * c.objectiveCapture + objDef * c.objectiveDefense;
  const victoryCoins = input.isWinner ? c.victory : 0;
  const participationCoins = c.participation;

  const mvpMultiplier = input.isMvp ? c.mvpKillMultiplier : 1.0;
  const multipliedKillCoins = Math.round(baseKillCoins * mvpMultiplier);
  const mvpBonusCoins = Math.max(0, multipliedKillCoins - baseKillCoins);

  const totalCoins = Math.round(
    baseKillCoins +
      mvpBonusCoins +
      headshotBonusCoins +
      assistCoins +
      objectiveCoins +
      victoryCoins +
      participationCoins
  );

  const totalXp =
    normalKills * x.normalKill +
    headshots * x.headshotKill +
    assists * x.assist +
    objCap * x.objectiveCapture +
    objDef * x.objectiveDefense +
    (input.isWinner ? x.victory : 0) +
    x.participation +
    (input.isMvp ? x.mvp : 0);

  const before = computeProgressionFromTotalXp(input.previousTotalXp);
  const after = computeProgressionFromTotalXp(input.previousTotalXp + totalXp);

  const milestoneUnlocks: string[] = [];
  if (after.level > before.level) {
    for (const m of LEVEL_MILESTONES) {
      if (m.level > before.level && m.level <= after.level) {
        milestoneUnlocks.push(`Level ${m.level}: ${m.unlockLabel}`);
      }
    }
  }

  return {
    rewardId: input.rewardId,
    matchId: input.matchId,
    playerId: input.playerId,
    username: input.username,
    kills,
    normalKills,
    headshots,
    assists,
    deaths: input.deaths,
    objectivesCaptured: objCap,
    objectivesDefended: objDef,
    isWinner: input.isWinner,
    isMvp: input.isMvp,
    baseKillCoins,
    headshotBonusCoins,
    assistCoins,
    objectiveCoins,
    victoryCoins,
    participationCoins,
    mvpMultiplier,
    mvpBonusCoins,
    totalCoins,
    totalXp,
    weaponXpGained: input.weaponXpGained || {},
    previousLevel: before.level,
    newLevel: after.level,
    leveledUp: after.level > before.level,
    milestoneUnlocks,
    persistedOnline: input.persistedOnline
  };
}

/**
 * Computes skill ratings (0..100) strictly from actual gameplay performance stats.
 */
export function computeSkillRatings(
  stats: UserStats,
  mastery: Partial<Record<WeaponId, WeaponMasteryEntry>>
): SkillRatings {
  const matches = Math.max(1, stats.matchesPlayed);
  const shotsFired = Math.max(1, stats.shotsFired);
  const accuracyRatio = Math.min(1, stats.shotsHit / shotsFired);
  const hsRatio = stats.kills > 0 ? Math.min(1, stats.headshots / stats.kills) : 0;
  const kd = stats.deaths === 0 ? stats.kills : stats.kills / stats.deaths;
  const winRate = stats.matchesPlayed > 0 ? stats.wins / matches : 0;
  const avgKills = stats.kills / matches;
  const avgAssists = stats.assists / matches;

  const aimAccuracy = Math.round(Math.min(100, accuracyRatio * 140));
  const headshotAccuracy = Math.round(Math.min(100, hsRatio * 165));
  const recoilControl = Math.round(Math.min(100, accuracyRatio * 115 + Math.min(25, avgKills * 2)));
  const movementSkill = Math.round(Math.min(100, Math.min(60, kd * 22) + Math.min(40, avgKills * 3)));
  const survivalSkill = Math.round(Math.min(100, kd * 28 + Math.min(25, stats.bestKillStreak * 2)));
  const objectivePerformance = Math.round(Math.min(100, winRate * 80 + (stats.mvpAwards / matches) * 40));
  const teamSupport = Math.round(Math.min(100, avgAssists * 18 + winRate * 45));

  const masteryEntries = Object.values(mastery).filter(Boolean) as WeaponMasteryEntry[];
  const avgWeaponLvl =
    masteryEntries.length > 0
      ? masteryEntries.reduce((sum, m) => sum + m.level, 0) / masteryEntries.length
      : 1;
  const weaponMastery = Math.round(Math.min(100, avgWeaponLvl * 14));

  const overall = Math.round(
    (aimAccuracy +
      headshotAccuracy +
      recoilControl +
      movementSkill +
      survivalSkill +
      objectivePerformance +
      teamSupport +
      weaponMastery) /
      8
  );

  return {
    overall,
    aimAccuracy,
    headshotAccuracy,
    recoilControl,
    movementSkill,
    survivalSkill,
    objectivePerformance,
    teamSupport,
    weaponMastery
  };
}
