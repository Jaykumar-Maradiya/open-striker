export type CharacterRarity = 'default' | 'common' | 'rare' | 'epic' | 'legendary';

export type CharacterUpgradeCategory =
  | 'armor'
  | 'movement'
  | 'stamina'
  | 'recovery'
  | 'tacticalHandling'
  | 'specialAppearance';

export type CharacterCosmeticSlot =
  | 'helmet'
  | 'headgear'
  | 'vest'
  | 'uniform'
  | 'gloves'
  | 'boots'
  | 'backpack'
  | 'shoulder'
  | 'face'
  | 'skin'
  | 'emblem';

export interface CharacterColors {
  uniform: string;
  vest: string;
  helmet: string;
  accent: string;
  visor: string;
  skin: string;
  boots: string;
  gloves?: string;
}

export interface CharacterBaseAttributes {
  armor: number; // 0..100 display rating
  mobility: number;
  stamina: number;
  tacticalHandling: number;
  recovery: number;
}

export type CharacterHelmetStyle =
  | 'tactical'
  | 'boonie'
  | 'balaclava'
  | 'beret'
  | 'heavy'
  | 'cyber'
  | 'medic'
  | 'ghillie'
  | 'command';

export type CharacterVestStyle =
  | 'standard'
  | 'heavy_plate'
  | 'stealth_rig'
  | 'medic_rig'
  | 'demo_rig'
  | 'exo_frame';

export type CharacterBackpackStyle =
  | 'none'
  | 'assault'
  | 'radio'
  | 'medic'
  | 'ammo_drum'
  | 'exo_pack';

export interface CharacterConfig {
  id: string;
  title: string; // e.g. "Default Soldier", "Desert Ranger", "Cyber Soldier"
  name: string;
  callsign: string;
  role: string;
  unit: string;
  bio: string;
  rarity: CharacterRarity;
  priceCoins: number;
  defaultPrimary: 'assault_rifle' | 'sniper_rifle' | 'shotgun' | 'smg';
  colors: CharacterColors;
  helmetStyle: CharacterHelmetStyle;
  vestStyle: CharacterVestStyle;
  backpackStyle: CharacterBackpackStyle;
  hasBackpack: boolean;
  hasShoulderPad: boolean;
  hasFaceCovering?: boolean;
  hasGlowAccents?: boolean;
  baseAttributes: CharacterBaseAttributes;
  /**
   * Optional path to a Blender-exported GLB/GLTF model in client/public/models/characters/.
   * When present and reachable, CharacterFactory loads it with Mixamo-compatible AnimationMixer;
   * otherwise falls back seamlessly to the articulated 3D tactical soldier rig.
   */
  modelUrl?: string;
  mixamoClips?: {
    idle?: string;
    walk?: string;
    run?: string;
    crouch?: string;
    jump?: string;
    aim?: string;
  };
}

export interface CharacterUpgradeState {
  armor: number; // 1..5
  movement: number; // 1..5
  stamina: number; // 1..5
  recovery: number; // 1..5
  tacticalHandling: number; // 1..5
  specialAppearance: number; // 1..5 (cosmetic only)
}

export interface CharacterCosmeticItem {
  id: string;
  name: string;
  slot: CharacterCosmeticSlot;
  rarity: Exclude<CharacterRarity, 'default'>;
  priceCoins: number;
  unlockCharacterLevel?: number;
  description: string;
  colorHex: string;
  accentHex?: string;
  styleTag?: string;
}

export interface CharacterMasteryEntry {
  characterId: string;
  xp: number;
  level: number;
  matchesPlayed: number;
  kills: number;
  headshots: number;
  wins: number;
}

export interface CharacterChallengeDefinition {
  id: string;
  characterId?: string;
  title: string;
  description: string;
  metric: 'kills' | 'headshots' | 'wins' | 'matches';
  target: number;
  rewardCoins: number;
  rewardCharacterXp: number;
  badgeLabel: string;
}

export interface CharacterChallengeProgress {
  challengeId: string;
  progress: number;
  target: number;
  completed: boolean;
  claimed: boolean;
}

export interface EffectiveCharacterStats {
  characterId: string;
  overallUpgradeLevel: number; // average 1..5
  damageReduction: number; // capped max 0.08 (8%)
  moveSpeedMultiplier: number; // capped max 1.06
  staminaCapacityMultiplier: number; // capped max 1.25
  recoveryDelayMultiplier: number; // capped min 0.85
  handlingSpeedMultiplier: number; // capped max 1.15 (never boosts weapon damage)
  appearanceTier: number; // 1..5 cosmetic only
  standardized: boolean;
  attributes: CharacterBaseAttributes;
}
