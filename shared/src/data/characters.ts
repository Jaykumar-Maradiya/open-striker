import type {
  CharacterChallengeDefinition,
  CharacterConfig,
  CharacterCosmeticItem,
  CharacterCosmeticSlot,
  CharacterUpgradeCategory,
  CharacterUpgradeState,
  EffectiveCharacterStats
} from '../types/character.js';

export const CHARACTER_UPGRADE_COSTS: number[] = [0, 0, 200, 400, 700, 1000];
export const CHARACTER_MAX_UPGRADE_LEVEL = 5;

export const CHARACTER_MASTERY_XP_RULES = {
  matchParticipation: 50,
  normalKill: 20,
  headshot: 30,
  victory: 100,
  objectiveCapture: 40
} as const;

export const DEFAULT_CHARACTER_UPGRADES: CharacterUpgradeState = {
  armor: 1,
  movement: 1,
  stamina: 1,
  recovery: 1,
  tacticalHandling: 1,
  specialAppearance: 1
};

export const CHARACTERS: CharacterConfig[] = [
  {
    id: 'vanguard',
    title: 'Default Soldier',
    name: 'Sgt. Marcus Vance',
    callsign: 'VANGUARD',
    role: 'Assault Rifleman',
    unit: '1st Ranger Regiment',
    bio: 'Reliable frontline squad leader issued standard-grade infantry combat gear.',
    rarity: 'default',
    priceCoins: 0,
    defaultPrimary: 'assault_rifle',
    helmetStyle: 'tactical',
    vestStyle: 'standard',
    backpackStyle: 'assault',
    hasBackpack: true,
    hasShoulderPad: true,
    baseAttributes: { armor: 65, mobility: 68, stamina: 68, tacticalHandling: 68, recovery: 66 },
    colors: {
      uniform: '#48523d',
      vest: '#2b3026',
      helmet: '#3a4232',
      accent: '#b49b65',
      visor: '#1e2830',
      skin: '#c99778',
      boots: '#24221f',
      gloves: '#292b26'
    }
  },
  {
    id: 'nomad',
    title: 'Desert Ranger',
    name: 'Cpl. Tariq Al-Mansoor',
    callsign: 'NOMAD',
    role: 'Desert Camouflage Specialist',
    unit: 'Task Force Dune',
    bio: 'Arid warfare pathfinder outfitted with desert camo wrap, scarf and sand-sealed optics.',
    rarity: 'common',
    priceCoins: 300,
    defaultPrimary: 'assault_rifle',
    helmetStyle: 'tactical',
    vestStyle: 'standard',
    backpackStyle: 'radio',
    hasBackpack: true,
    hasShoulderPad: true,
    hasFaceCovering: true,
    baseAttributes: { armor: 64, mobility: 72, stamina: 72, tacticalHandling: 68, recovery: 66 },
    colors: {
      uniform: '#9c8a68',
      vest: '#5e523c',
      helmet: '#8c7b5c',
      accent: '#c7a455',
      visor: '#2b2419',
      skin: '#a97452',
      boots: '#4a3f2f',
      gloves: '#4a4030'
    }
  },
  {
    id: 'spectre',
    title: 'Shadow Operative',
    name: 'Maj. Kenji Takahashi',
    callsign: 'SPECTRE',
    role: 'Black-Ops Infiltrator',
    unit: 'Zero-Hour Unit',
    bio: 'Matte-black night-operations specialist with low-profile stealth rig and balaclava.',
    rarity: 'rare',
    priceCoins: 700,
    defaultPrimary: 'smg',
    helmetStyle: 'balaclava',
    vestStyle: 'stealth_rig',
    backpackStyle: 'none',
    hasBackpack: false,
    hasShoulderPad: false,
    hasFaceCovering: true,
    baseAttributes: { armor: 62, mobility: 76, stamina: 74, tacticalHandling: 74, recovery: 68 },
    colors: {
      uniform: '#1e2124',
      vest: '#121518',
      helmet: '#181b1e',
      accent: '#4d9483',
      visor: '#0e2b24',
      skin: '#cfa382',
      boots: '#101113',
      gloves: '#15171a'
    }
  },
  {
    id: 'jaeger',
    title: 'Arctic Warrior',
    name: 'Cpl. Lukas Weber',
    callsign: 'JAEGER',
    role: 'Winter Warfare Specialist',
    unit: 'Alpine Infantry Corps',
    bio: 'Snow-camouflage mountain trooper equipped with insulated arctic parka and alpine pack.',
    rarity: 'common',
    priceCoins: 300,
    defaultPrimary: 'sniper_rifle',
    helmetStyle: 'tactical',
    vestStyle: 'standard',
    backpackStyle: 'assault',
    hasBackpack: true,
    hasShoulderPad: true,
    hasFaceCovering: true,
    baseAttributes: { armor: 67, mobility: 67, stamina: 72, tacticalHandling: 68, recovery: 70 },
    colors: {
      uniform: '#ced4d8',
      vest: '#647078',
      helmet: '#dce2e6',
      accent: '#54829c',
      visor: '#1c2b36',
      skin: '#dbb496',
      boots: '#3d454a',
      gloves: '#4e585e'
    }
  },
  {
    id: 'viper',
    title: 'Jungle Commando',
    name: 'Cpl. Sofia Morales',
    callsign: 'VIPER',
    role: 'Jungle Recon Specialist',
    unit: '6th Amphibious Recon',
    bio: 'Dense-foliage tracker wearing boonie hat, woodland camo and lightweight ambush harness.',
    rarity: 'common',
    priceCoins: 300,
    defaultPrimary: 'smg',
    helmetStyle: 'boonie',
    vestStyle: 'stealth_rig',
    backpackStyle: 'assault',
    hasBackpack: true,
    hasShoulderPad: false,
    baseAttributes: { armor: 62, mobility: 74, stamina: 74, tacticalHandling: 70, recovery: 66 },
    colors: {
      uniform: '#2f4a2b',
      vest: '#1f331d',
      helmet: '#283f25',
      accent: '#7ea35a',
      visor: '#182416',
      skin: '#b88361',
      boots: '#1f261c',
      gloves: '#243020'
    }
  },
  {
    id: 'ronin',
    title: 'Urban Assault',
    name: 'Sgt. Mateo Silva',
    callsign: 'RONIN',
    role: 'Urban Combat Specialist',
    unit: 'Metro Tactical Response',
    bio: 'Street-fighting breacher geared in slate-gray concrete camo and reinforced knee/shoulder plates.',
    rarity: 'common',
    priceCoins: 300,
    defaultPrimary: 'assault_rifle',
    helmetStyle: 'tactical',
    vestStyle: 'standard',
    backpackStyle: 'none',
    hasBackpack: false,
    hasShoulderPad: true,
    baseAttributes: { armor: 68, mobility: 70, stamina: 68, tacticalHandling: 72, recovery: 66 },
    colors: {
      uniform: '#4b4f54',
      vest: '#2b2e33',
      helmet: '#3a3e42',
      accent: '#c47b47',
      visor: '#1b2026',
      skin: '#bd8a67',
      boots: '#1e2024',
      gloves: '#25282c'
    }
  },
  {
    id: 'titan',
    title: 'Heavy Gunner',
    name: 'SSgt. Victor Orlov',
    callsign: 'TITAN',
    role: 'Heavy Military Armor',
    unit: 'Ironclad Brigade',
    bio: 'Armored point-man equipped with heavy ballistic collar, full face shield and ammo drum pack.',
    rarity: 'rare',
    priceCoins: 700,
    defaultPrimary: 'shotgun',
    helmetStyle: 'heavy',
    vestStyle: 'heavy_plate',
    backpackStyle: 'ammo_drum',
    hasBackpack: true,
    hasShoulderPad: true,
    hasFaceCovering: true,
    baseAttributes: { armor: 78, mobility: 62, stamina: 66, tacticalHandling: 66, recovery: 68 },
    colors: {
      uniform: '#3a3b38',
      vest: '#1f211f',
      helmet: '#2e302c',
      accent: '#9c663d',
      visor: '#2e1d14',
      skin: '#cfa184',
      boots: '#1a1a1a',
      gloves: '#222422'
    }
  },
  {
    id: 'kestrel',
    title: 'Sniper Elite',
    name: 'Lt. Amara Okafor',
    callsign: 'KESTREL',
    role: 'Long-Range Marksman',
    unit: 'Airborne Overwatch',
    bio: 'Precision sniper wearing a ghillie camouflage hood, rangefinder visor and low-drag rig.',
    rarity: 'rare',
    priceCoins: 700,
    defaultPrimary: 'sniper_rifle',
    helmetStyle: 'ghillie',
    vestStyle: 'stealth_rig',
    backpackStyle: 'radio',
    hasBackpack: true,
    hasShoulderPad: false,
    hasFaceCovering: true,
    baseAttributes: { armor: 63, mobility: 71, stamina: 72, tacticalHandling: 76, recovery: 68 },
    colors: {
      uniform: '#5e5642',
      vest: '#3b352c',
      helmet: '#4c523b',
      accent: '#d1a85c',
      visor: '#1f2326',
      skin: '#6e4531',
      boots: '#2b251e',
      gloves: '#353028'
    }
  },
  {
    id: 'striker',
    title: 'Special Forces',
    name: 'Sgt. Devon Brooks',
    callsign: 'STRIKER',
    role: 'Tier-1 Special Operations',
    unit: 'Delta Strike Detachment',
    bio: 'Elite special operations assaulter with quad-NVG tactical helmet, comms pack and speed rig.',
    rarity: 'epic',
    priceCoins: 1200,
    defaultPrimary: 'smg',
    helmetStyle: 'tactical',
    vestStyle: 'heavy_plate',
    backpackStyle: 'radio',
    hasBackpack: true,
    hasShoulderPad: true,
    hasFaceCovering: true,
    baseAttributes: { armor: 72, mobility: 74, stamina: 74, tacticalHandling: 76, recovery: 70 },
    colors: {
      uniform: '#2b2e33',
      vest: '#1b1d21',
      helmet: '#24272c',
      accent: '#d9933b',
      visor: '#16282e',
      skin: '#7c533c',
      boots: '#16171a',
      gloves: '#1d1f24'
    }
  },
  {
    id: 'valkyrie',
    title: 'Navy SEAL',
    name: 'Capt. Freya Lindqvist',
    callsign: 'VALKYRIE',
    role: 'Naval Special Operations',
    unit: 'Maritime Strike Team 6',
    bio: 'Amphibious warfare specialist outfitted in dark-navy maritime assault armor and rebreather.',
    rarity: 'epic',
    priceCoins: 1200,
    defaultPrimary: 'shotgun',
    helmetStyle: 'heavy',
    vestStyle: 'stealth_rig',
    backpackStyle: 'assault',
    hasBackpack: true,
    hasShoulderPad: true,
    hasFaceCovering: true,
    baseAttributes: { armor: 72, mobility: 73, stamina: 76, tacticalHandling: 74, recovery: 72 },
    colors: {
      uniform: '#27384a',
      vest: '#18232e',
      helmet: '#1f2d3b',
      accent: '#78b8d9',
      visor: '#112638',
      skin: '#e0b99c',
      boots: '#151b21',
      gloves: '#1a232b'
    }
  },
  {
    id: 'ghost',
    title: 'Ghost Recon',
    name: 'Lt. Elena Kova',
    callsign: 'GHOST',
    role: 'Stealth Recon Operator',
    unit: 'Shadow Recon Unit',
    bio: 'Phantom recon specialist wearing a skull-motif balaclava, optical headset and ghillie mantle.',
    rarity: 'epic',
    priceCoins: 1200,
    defaultPrimary: 'sniper_rifle',
    helmetStyle: 'ghillie',
    vestStyle: 'stealth_rig',
    backpackStyle: 'radio',
    hasBackpack: true,
    hasShoulderPad: false,
    hasFaceCovering: true,
    baseAttributes: { armor: 66, mobility: 76, stamina: 74, tacticalHandling: 78, recovery: 70 },
    colors: {
      uniform: '#333b40',
      vest: '#1e2326',
      helmet: '#2a3236',
      accent: '#8cb3ba',
      visor: '#122229',
      skin: '#d8b094',
      boots: '#1a1c1e',
      gloves: '#202426'
    }
  },
  {
    id: 'medic',
    title: 'Combat Medic',
    name: 'Cpl. Hannah Reyes',
    callsign: 'DOC-9',
    role: 'Field Trauma Specialist',
    unit: '44th Medical Combat Wing',
    bio: 'Frontline lifesaver carrying a white-and-crimson trauma pack, medical helmet cross and triage pouches.',
    rarity: 'rare',
    priceCoins: 700,
    defaultPrimary: 'assault_rifle',
    helmetStyle: 'medic',
    vestStyle: 'medic_rig',
    backpackStyle: 'medic',
    hasBackpack: true,
    hasShoulderPad: true,
    baseAttributes: { armor: 67, mobility: 72, stamina: 73, tacticalHandling: 70, recovery: 78 },
    colors: {
      uniform: '#445452',
      vest: '#293332',
      helmet: '#dce0df',
      accent: '#d94136',
      visor: '#1a2626',
      skin: '#c48f6e',
      boots: '#232626',
      gloves: '#2e3838'
    }
  },
  {
    id: 'demolition',
    title: 'Demolition Expert',
    name: 'SSgt. Carlos Vega',
    callsign: 'BLAST',
    role: 'Ordnance & Explosives Specialist',
    unit: 'EOD Breaching Corps',
    bio: 'Explosives breacher clad in EOD blast armor, reinforced visor shield and hazard-striped breaching gear.',
    rarity: 'epic',
    priceCoins: 1200,
    defaultPrimary: 'shotgun',
    helmetStyle: 'heavy',
    vestStyle: 'demo_rig',
    backpackStyle: 'ammo_drum',
    hasBackpack: true,
    hasShoulderPad: true,
    hasFaceCovering: true,
    baseAttributes: { armor: 76, mobility: 65, stamina: 69, tacticalHandling: 72, recovery: 70 },
    colors: {
      uniform: '#4f4637',
      vest: '#2e2920',
      helmet: '#3d362b',
      accent: '#e0a526',
      visor: '#2b1e10',
      skin: '#b07b58',
      boots: '#211e19',
      gloves: '#2e2922'
    }
  },
  {
    id: 'cyber_soldier',
    title: 'Cyber Soldier',
    name: 'Unit NEXUS-7',
    callsign: 'NEXUS-7',
    role: 'Next-Gen Exoskeleton Trooper',
    unit: 'DARPA Vanguard Division',
    bio: 'Futuristic military armor featuring carbon-composite exo-plating, illuminated HUD visor and power pack.',
    rarity: 'legendary',
    priceCoins: 2000,
    defaultPrimary: 'assault_rifle',
    helmetStyle: 'cyber',
    vestStyle: 'exo_frame',
    backpackStyle: 'exo_pack',
    hasBackpack: true,
    hasShoulderPad: true,
    hasFaceCovering: true,
    hasGlowAccents: true,
    baseAttributes: { armor: 74, mobility: 75, stamina: 75, tacticalHandling: 76, recovery: 73 },
    colors: {
      uniform: '#222833',
      vest: '#151921',
      helmet: '#1c222e',
      accent: '#38bdf8',
      visor: '#0ea5e9',
      skin: '#8b95a5',
      boots: '#131720',
      gloves: '#181e29'
    }
  },
  {
    id: 'bulldog',
    title: 'Legendary Commander',
    name: 'Gen. Arthur Callahan',
    callsign: 'BULLDOG',
    role: 'Supreme Field Commander',
    unit: 'Allied Strike Command',
    bio: 'Decorated veteran commander outfitted in crimson command beret, gold-trimmed battle armor and tactical cape.',
    rarity: 'legendary',
    priceCoins: 2000,
    defaultPrimary: 'assault_rifle',
    helmetStyle: 'command',
    vestStyle: 'heavy_plate',
    backpackStyle: 'radio',
    hasBackpack: true,
    hasShoulderPad: true,
    hasGlowAccents: true,
    baseAttributes: { armor: 74, mobility: 72, stamina: 74, tacticalHandling: 77, recovery: 74 },
    colors: {
      uniform: '#2c302b',
      vest: '#1e211d',
      helmet: '#7a1f1f',
      accent: '#e6b84c',
      visor: '#241e14',
      skin: '#d4a386',
      boots: '#1c1a17',
      gloves: '#24211c'
    }
  }
];

export const CHARACTER_MAP: Record<string, CharacterConfig> = Object.fromEntries(
  CHARACTERS.map((c) => [c.id, c])
);

export function getCharacterById(id: string): CharacterConfig {
  return CHARACTER_MAP[id] ?? CHARACTERS[0];
}

export function isValidCharacterId(id: unknown): id is string {
  return typeof id === 'string' && id in CHARACTER_MAP;
}

export function computeCharacterLevelFromXp(xp: number): {
  level: number;
  currentXp: number;
  xpForNextLevel: number;
} {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  let needed = 250;
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = Math.round(250 + (level - 1) * 120);
  }
  return { level, currentXp: remaining, xpForNextLevel: needed };
}

/**
 * Balanced, strictly capped character stats.
 * - Armor damage reduction max 8% (never bulletproof!)
 * - Movement speed bonus max +6%
 * - Stamina capacity max +25%
 * - Handling responsiveness max +15% (NEVER boosts weapon damage)
 * - Special Appearance is 100% cosmetic (0 combat advantage)
 * - In standardized/ranked mode, gameplay modifiers normalize to 1.0 while cosmetics stay visible.
 */
export function computeEffectiveCharacterStats(
  characterId: string,
  upgrades?: Partial<CharacterUpgradeState>,
  standardizedRanked = false
): EffectiveCharacterStats {
  const cfg = getCharacterById(characterId);
  const u: CharacterUpgradeState = {
    armor: Math.max(1, Math.min(CHARACTER_MAX_UPGRADE_LEVEL, Math.floor(upgrades?.armor ?? 1))),
    movement: Math.max(1, Math.min(CHARACTER_MAX_UPGRADE_LEVEL, Math.floor(upgrades?.movement ?? 1))),
    stamina: Math.max(1, Math.min(CHARACTER_MAX_UPGRADE_LEVEL, Math.floor(upgrades?.stamina ?? 1))),
    recovery: Math.max(1, Math.min(CHARACTER_MAX_UPGRADE_LEVEL, Math.floor(upgrades?.recovery ?? 1))),
    tacticalHandling: Math.max(
      1,
      Math.min(CHARACTER_MAX_UPGRADE_LEVEL, Math.floor(upgrades?.tacticalHandling ?? 1))
    ),
    specialAppearance: Math.max(
      1,
      Math.min(CHARACTER_MAX_UPGRADE_LEVEL, Math.floor(upgrades?.specialAppearance ?? 1))
    )
  };

  const avg = Number(
    (
      (u.armor + u.movement + u.stamina + u.recovery + u.tacticalHandling + u.specialAppearance) /
      6
    ).toFixed(1)
  );

  if (standardizedRanked) {
    return {
      characterId: cfg.id,
      overallUpgradeLevel: avg,
      damageReduction: 0,
      moveSpeedMultiplier: 1.0,
      staminaCapacityMultiplier: 1.0,
      recoveryDelayMultiplier: 1.0,
      handlingSpeedMultiplier: 1.0,
      appearanceTier: u.specialAppearance,
      standardized: true,
      attributes: { ...cfg.baseAttributes }
    };
  }

  // Strictly capped incremental bonuses (4 steps from L1 -> L5)
  const armorSteps = u.armor - 1; // 0..4 -> max 8% damage reduction
  const moveSteps = u.movement - 1; // 0..4 -> max +6% move speed
  const stamSteps = u.stamina - 1; // 0..4 -> max +24% sprint duration
  const recSteps = u.recovery - 1; // 0..4 -> max -15% recovery delay
  const handSteps = u.tacticalHandling - 1; // 0..4 -> max +14% handling responsiveness

  return {
    characterId: cfg.id,
    overallUpgradeLevel: avg,
    damageReduction: Number(Math.min(0.08, armorSteps * 0.02).toFixed(3)),
    moveSpeedMultiplier: Number(Math.min(1.06, 1 + moveSteps * 0.015).toFixed(3)),
    staminaCapacityMultiplier: Number(Math.min(1.25, 1 + stamSteps * 0.06).toFixed(3)),
    recoveryDelayMultiplier: Number(Math.max(0.85, 1 - recSteps * 0.0375).toFixed(3)),
    handlingSpeedMultiplier: Number(Math.min(1.15, 1 + handSteps * 0.035).toFixed(3)),
    appearanceTier: u.specialAppearance,
    standardized: false,
    attributes: {
      armor: Math.min(95, cfg.baseAttributes.armor + armorSteps * 4),
      mobility: Math.min(95, cfg.baseAttributes.mobility + moveSteps * 4),
      stamina: Math.min(95, cfg.baseAttributes.stamina + stamSteps * 4),
      tacticalHandling: Math.min(95, cfg.baseAttributes.tacticalHandling + handSteps * 4),
      recovery: Math.min(95, cfg.baseAttributes.recovery + recSteps * 4)
    }
  };
}

export const CHARACTER_UPGRADE_LABELS: Record<
  CharacterUpgradeCategory,
  { name: string; benefit: string }
> = {
  armor: { name: 'Ballistic Armor', benefit: '+2% damage reduction per level (Max 8%)' },
  movement: { name: 'Combat Mobility', benefit: '+1.5% movement responsiveness per level (Max +6%)' },
  stamina: { name: 'Sprint Stamina', benefit: '+6% sprint capacity per level (Max +24%)' },
  recovery: { name: 'Field Recovery', benefit: '-3.75% health recovery delay per level (Max -15%)' },
  tacticalHandling: {
    name: 'Tactical Handling',
    benefit: '+3.5% weapon switch & ADS transition speed (No damage bonus)'
  },
  specialAppearance: {
    name: 'Special Appearance',
    benefit: 'Unlocks cosmetic armor trim, patches & visual tier details (Visual only)'
  }
};

export const CHARACTER_COSMETICS: CharacterCosmeticItem[] = [
  {
    id: 'helm_ops_tan',
    name: 'Ops-Core Desert Helmet',
    slot: 'helmet',
    rarity: 'common',
    priceCoins: 150,
    description: 'Sand-tan ballistic helmet with rail mounts.',
    colorHex: '#9e8c68',
    styleTag: 'tactical'
  },
  {
    id: 'helm_nvg_carbon',
    name: 'Quad-NVG Carbon Helmet',
    slot: 'helmet',
    rarity: 'epic',
    priceCoins: 450,
    description: 'Matte carbon helmet with quad night-vision optics.',
    colorHex: '#1c2026',
    accentHex: '#38bdf8',
    styleTag: 'cyber'
  },
  {
    id: 'hg_headset_pro',
    name: 'ComTac Tactical Headset',
    slot: 'headgear',
    rarity: 'common',
    priceCoins: 120,
    description: 'Active noise-canceling squad communications headset.',
    colorHex: '#2f332c',
    accentHex: '#c99b44'
  },
  {
    id: 'hg_visor_amber',
    name: 'Amber Ballistic Goggles',
    slot: 'headgear',
    rarity: 'rare',
    priceCoins: 240,
    description: 'High-contrast amber tactical visor lenses.',
    colorHex: '#d98a26'
  },
  {
    id: 'vest_plate_black',
    name: 'Obsidian Plate Carrier',
    slot: 'vest',
    rarity: 'rare',
    priceCoins: 280,
    description: 'Stealth black ceramic plate carrier with MOLLE webbing.',
    colorHex: '#15171a',
    accentHex: '#4f5963'
  },
  {
    id: 'vest_gold_command',
    name: 'Commander Gold Vest',
    slot: 'vest',
    rarity: 'legendary',
    priceCoins: 650,
    unlockCharacterLevel: 3,
    description: 'Anodized gold-trimmed command armor vest.',
    colorHex: '#22241f',
    accentHex: '#e6b84c'
  },
  {
    id: 'uni_multicam_arid',
    name: 'Arid MultiCam Uniform',
    slot: 'uniform',
    rarity: 'common',
    priceCoins: 180,
    description: 'Desert-adapted combat fatigues.',
    colorHex: '#8f7d5b'
  },
  {
    id: 'uni_midnight_ops',
    name: 'Midnight Ops Uniform',
    slot: 'uniform',
    rarity: 'epic',
    priceCoins: 420,
    description: 'Ultra-matte stealth combat uniform.',
    colorHex: '#181c24'
  },
  {
    id: 'gloves_kevlar_tan',
    name: 'Kevlar Knuckle Gloves',
    slot: 'gloves',
    rarity: 'common',
    priceCoins: 100,
    description: 'Reinforced desert tactical gloves.',
    colorHex: '#7d6b4e'
  },
  {
    id: 'boots_jungle_pro',
    name: 'All-Terrain Combat Boots',
    slot: 'boots',
    rarity: 'common',
    priceCoins: 100,
    description: 'High-traction reinforced combat boots.',
    colorHex: '#332c22'
  },
  {
    id: 'pack_comms_ant',
    name: 'Long-Range Comms Pack',
    slot: 'backpack',
    rarity: 'rare',
    priceCoins: 260,
    description: 'Tactical radio pack with whip antenna.',
    colorHex: '#2c332b',
    accentHex: '#c9a455',
    styleTag: 'radio'
  },
  {
    id: 'pack_exo_thruster',
    name: 'Exo Power Module',
    slot: 'backpack',
    rarity: 'legendary',
    priceCoins: 600,
    description: 'Futuristic illuminated exo-core backpack (cosmetic).',
    colorHex: '#18202c',
    accentHex: '#38bdf8',
    styleTag: 'exo_pack'
  },
  {
    id: 'sh_pauldron_steel',
    name: 'Reinforced Pauldrons',
    slot: 'shoulder',
    rarity: 'rare',
    priceCoins: 220,
    description: 'Heavy angled shoulder armor guards.',
    colorHex: '#3c424a',
    accentHex: '#d9933b'
  },
  {
    id: 'face_skull_mask',
    name: 'Phantom Balaclava',
    slot: 'face',
    rarity: 'epic',
    priceCoins: 350,
    description: 'Intimidating stealth lower-face tactical mask.',
    colorHex: '#1a1c1e',
    accentHex: '#dce2e6'
  },
  {
    id: 'skin_arctic_camo',
    name: 'Frostbite Camo Finish',
    slot: 'skin',
    rarity: 'rare',
    priceCoins: 320,
    description: 'Full-body winter tactical camo coating.',
    colorHex: '#cfd7dc',
    accentHex: '#4f7c96'
  },
  {
    id: 'emb_apex_chevron',
    name: 'Apex Strike Emblem Patch',
    slot: 'emblem',
    rarity: 'epic',
    priceCoins: 200,
    description: 'Gold-embroidered elite squad shoulder insignia.',
    colorHex: '#e6b84c'
  }
];

export const CHARACTER_COSMETIC_MAP: Record<string, CharacterCosmeticItem> = Object.fromEntries(
  CHARACTER_COSMETICS.map((c) => [c.id, c])
);

export const CHARACTER_COSMETIC_SLOTS: CharacterCosmeticSlot[] = [
  'helmet',
  'headgear',
  'vest',
  'uniform',
  'gloves',
  'boots',
  'backpack',
  'shoulder',
  'face',
  'skin',
  'emblem'
];

export const CHARACTER_CHALLENGES: CharacterChallengeDefinition[] = [
  {
    id: 'cch_first_deploy',
    title: 'Active Duty Operator',
    description: 'Complete 3 matches with any owned character.',
    metric: 'matches',
    target: 3,
    rewardCoins: 200,
    rewardCharacterXp: 150,
    badgeLabel: 'ACTIVE DUTY'
  },
  {
    id: 'cch_vanguard_15',
    characterId: 'vanguard',
    title: 'Vanguard Frontliner',
    description: 'Eliminate 15 enemies playing as Default Soldier (VANGUARD).',
    metric: 'kills',
    target: 15,
    rewardCoins: 300,
    rewardCharacterXp: 250,
    badgeLabel: 'VANGUARD ACE'
  },
  {
    id: 'cch_headhunter_10',
    title: 'Precision Operator',
    description: 'Score 10 headshot kills with any character.',
    metric: 'headshots',
    target: 10,
    rewardCoins: 350,
    rewardCharacterXp: 300,
    badgeLabel: 'SHARPSHOOTER'
  },
  {
    id: 'cch_victor_5',
    title: 'Squad Commander',
    description: 'Win 5 multiplayer matches with any character.',
    metric: 'wins',
    target: 5,
    rewardCoins: 450,
    rewardCharacterXp: 400,
    badgeLabel: 'SQUAD VICTOR'
  }
];
