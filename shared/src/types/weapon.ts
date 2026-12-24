export type WeaponId =
  | 'pistol'
  | 'revolver'
  | 'assault_rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper_rifle'
  | 'lmg'
  | 'advanced_rifle'
  | 'grenade_launcher'
  | 'rocket_launcher'
  | 'energy_rifle'
  | 'special_railgun';

export type WeaponCategory = 'primary' | 'secondary';

export type WeaponClass =
  | 'ar'
  | 'smg'
  | 'sniper'
  | 'shotgun'
  | 'lmg'
  | 'pistol'
  | 'revolver'
  | 'rocket_launcher'
  | 'grenade_launcher'
  | 'energy'
  | 'special';

export type FireMode = 'single' | 'burst' | 'auto';
export type BallisticMode = 'hitscan' | 'projectile';
export type AttachmentSlot = 'optic' | 'muzzle' | 'underbarrel' | 'magazine' | 'barrel';

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  shortName: string;
  category: WeaponCategory;
  weaponClass: WeaponClass;
  priceCoins: number;
  unlockLevel: number;
  // Damage stats
  damage: number;
  headshotMultiplier: number;
  bodyMultiplier: number;
  limbMultiplier: number;
  armorDamageMultiplier: number;
  falloffStart: number;
  falloffEnd: number;
  minDamageRatio: number;
  splashRadius: number;
  splashDamage: number;
  knockback: number;
  // Shooting stats
  fireRateRpm: number;
  automatic: boolean;
  fireMode: FireMode;
  burstCount: number;
  chargeTimeMs: number;
  overheatPerShot: number;
  coolRatePerSec: number;
  // Bullet stats
  ballisticMode: BallisticMode;
  bulletSpeed: number;
  bulletGravity: number;
  penetration: number;
  penetrationDamageLoss: number;
  range: number;
  pellets: number;
  // Magazine & ammo
  magSize: number;
  reserveAmmo: number;
  reloadTimeMs: number;
  emptyReloadTimeMs: number;
  // Recoil & accuracy
  spreadHip: number;
  spreadAds: number;
  spreadMove: number;
  spreadJump: number;
  spreadCrouch: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
  adsFov: number;
  adsSpeed: number;
  moveSpeedMultiplier: number;
  // Visuals
  color: string;
  accentColor: string;
  description: string;
}

export interface WeaponLoadout {
  primary: WeaponId;
  secondary: WeaponId;
  tacticalSlot: WeaponId;
}

export interface AttachmentConfig {
  id: string;
  name: string;
  slot: AttachmentSlot;
  priceCoins: number;
  unlockWeaponLevel: number;
  description: string;
  modifiers: {
    damagePct?: number;
    spreadPct?: number; // negative = better accuracy
    recoilPct?: number; // negative = less recoil
    reloadPct?: number; // negative = faster reload
    magSizeBonus?: number;
    rangePct?: number;
    adsFovDelta?: number;
    moveSpeedPct?: number;
    suppressed?: boolean;
  };
}

export interface WeaponSkinConfig {
  id: string;
  name: string;
  priceCoins: number;
  unlockLevel: number;
  primaryColor: string;
  accentColor: string;
  description: string;
}

export interface WeaponUpgradeState {
  level: number; // 1..5
  equippedAttachments: Partial<Record<AttachmentSlot, string>>;
  equippedSkinId: string;
}
