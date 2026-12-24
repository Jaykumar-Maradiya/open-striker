import express, { type Request, type Response } from 'express';
import {
  ATTACHMENTS,
  CHARACTERS,
  CHARACTER_CHALLENGES,
  CHARACTER_COSMETICS,
  CHARACTER_MAX_UPGRADE_LEVEL,
  CHARACTER_UPGRADE_COSTS,
  ECONOMY_CONFIG,
  LEVEL_MILESTONES,
  WEAPON_CHALLENGES,
  WEAPON_LIST,
  WEAPON_SKINS,
  isValidCharacterId,
  isValidWeaponId,
  type ChallengeProgress,
  type CharacterChallengeProgress,
  type CharacterUpgradeCategory,
  type EconomyCatalog,
  type WeaponLoadout
} from '@operation-strike/shared';
import { verifyToken } from '../auth/token.js';
import { DatabaseService, toPublicProfile } from '../db/database.js';
import { RateLimiter } from '../game/RateLimiter.js';

function getAuthPayload(req: Request) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return verifyToken(header.slice(7).trim());
}

export function createEconomyRouter(db: DatabaseService): express.Router {
  const router = express.Router();
  const econLimiter = new RateLimiter();

  router.use((req, res, next) => {
    if (req.method === 'POST') {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      if (!econLimiter.allow(`econ:${ip}`, 60, 60_000)) {
        res.status(429).json({ error: 'Too many economy requests. Please slow down.' });
        return;
      }
    }
    next();
  });

  // Public catalog of weapons, attachments, skins, challenges, milestones & economy config
  router.get('/catalog', (_req: Request, res: Response) => {
    const catalog: EconomyCatalog = {
      upgradeCosts: ECONOMY_CONFIG.upgradeCosts,
      maxUpgradeLevel: ECONOMY_CONFIG.maxUpgradeLevel,
      attachments: ATTACHMENTS,
      skins: WEAPON_SKINS,
      challenges: WEAPON_CHALLENGES,
      milestones: LEVEL_MILESTONES
    };
    res.json({ ...catalog, weapons: WEAPON_LIST });
  });

  // Authenticated player's challenge progress list
  router.get('/challenges', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const user = await db.findById(auth.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const challenges: ChallengeProgress[] = WEAPON_CHALLENGES.map((ch) => {
      const progress = db.getChallengeProgressValue(user, ch.id);
      return {
        challengeId: ch.id,
        progress,
        target: ch.target,
        completed: progress >= ch.target,
        claimed: user.claimedChallenges.includes(ch.id)
      };
    });
    res.json({ challenges });
  });

  // Purchase a weapon with Operation Coins (server-validated)
  router.post('/weapons/purchase', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to purchase weapons.' });
      return;
    }
    const weaponId = req.body?.weaponId;
    if (!isValidWeaponId(weaponId)) {
      res.status(400).json({ error: 'Invalid weapon ID.' });
      return;
    }

    const result = await db.purchaseWeapon(auth.userId, weaponId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  // Upgrade an owned weapon (Levels 1 -> 5)
  router.post('/weapons/upgrade', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to upgrade weapons.' });
      return;
    }
    const weaponId = req.body?.weaponId;
    if (!isValidWeaponId(weaponId)) {
      res.status(400).json({ error: 'Invalid weapon ID.' });
      return;
    }

    const result = await db.upgradeWeapon(auth.userId, weaponId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  // Equip an owned weapon into primary, secondary, or tacticalSlot
  router.post('/weapons/equip', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to equip weapons.' });
      return;
    }
    const weaponId = req.body?.weaponId;
    const slot = req.body?.slot as keyof WeaponLoadout;
    if (!isValidWeaponId(weaponId)) {
      res.status(400).json({ error: 'Invalid weapon ID.' });
      return;
    }
    if (slot !== 'primary' && slot !== 'secondary' && slot !== 'tacticalSlot') {
      res.status(400).json({ error: 'Invalid loadout slot.' });
      return;
    }

    const user = await db.findById(auth.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (!user.ownedWeapons.includes(weaponId)) {
      res.status(403).json({ error: 'You must purchase this weapon before equipping it.' });
      return;
    }

    const nextLoadout: WeaponLoadout = {
      ...user.loadout,
      [slot]: weaponId
    };
    const updated = await db.updatePreferences(auth.userId, undefined, nextLoadout);
    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ profile: toPublicProfile(updated) });
  });

  // Unlock (if needed) and equip/unequip a gunsmith attachment
  router.post('/attachments/toggle', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to customize attachments.' });
      return;
    }
    const weaponId = req.body?.weaponId;
    const attachmentId = String(req.body?.attachmentId || '');
    const equip = req.body?.equip !== false;
    if (!isValidWeaponId(weaponId) || !attachmentId) {
      res.status(400).json({ error: 'Invalid weapon or attachment.' });
      return;
    }

    const result = await db.unlockAndEquipAttachment(auth.userId, weaponId, attachmentId, equip);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  // Unlock (if needed) and equip a cosmetic weapon skin
  router.post('/skins/equip', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to equip weapon skins.' });
      return;
    }
    const weaponId = req.body?.weaponId;
    const skinId = String(req.body?.skinId || '');
    if (!isValidWeaponId(weaponId) || !skinId) {
      res.status(400).json({ error: 'Invalid weapon or skin.' });
      return;
    }

    const result = await db.unlockAndEquipSkin(auth.userId, weaponId, skinId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  // Claim a completed weapon/combat challenge reward
  router.post('/challenges/claim', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to claim challenge rewards.' });
      return;
    }
    const challengeId = String(req.body?.challengeId || '');
    if (!challengeId) {
      res.status(400).json({ error: 'Missing challenge ID.' });
      return;
    }

    const result = await db.claimChallenge(auth.userId, challengeId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  // ==================== CHARACTER SHOP, UPGRADES, COSMETICS & MASTERY ====================

  router.get('/characters/catalog', (_req: Request, res: Response) => {
    res.json({
      characters: CHARACTERS,
      upgradeCosts: CHARACTER_UPGRADE_COSTS,
      maxUpgradeLevel: CHARACTER_MAX_UPGRADE_LEVEL,
      cosmetics: CHARACTER_COSMETICS,
      challenges: CHARACTER_CHALLENGES
    });
  });

  router.get('/characters/challenges', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const user = await db.findById(auth.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const challenges: CharacterChallengeProgress[] = CHARACTER_CHALLENGES.map((ch) => {
      const progress = db.getCharacterChallengeProgressValue(user, ch.id);
      return {
        challengeId: ch.id,
        progress,
        target: ch.target,
        completed: progress >= ch.target,
        claimed: user.claimedCharacterChallenges.includes(ch.id)
      };
    });
    res.json({ challenges });
  });

  router.post('/characters/purchase', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to purchase characters.' });
      return;
    }
    const characterId = req.body?.characterId;
    if (!isValidCharacterId(characterId)) {
      res.status(400).json({ error: 'Invalid character ID.' });
      return;
    }
    const result = await db.purchaseCharacter(auth.userId, characterId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  router.post('/characters/equip', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to equip characters.' });
      return;
    }
    const characterId = req.body?.characterId;
    if (!isValidCharacterId(characterId)) {
      res.status(400).json({ error: 'Invalid character ID.' });
      return;
    }
    const result = await db.equipCharacter(auth.userId, characterId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile });
  });

  router.post('/characters/upgrade', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to upgrade characters.' });
      return;
    }
    const characterId = req.body?.characterId;
    const category = req.body?.category as CharacterUpgradeCategory;
    if (!isValidCharacterId(characterId) || !category) {
      res.status(400).json({ error: 'Invalid character or upgrade category.' });
      return;
    }
    const result = await db.upgradeCharacterCategory(auth.userId, characterId, category);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  router.post('/characters/cosmetics/toggle', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to customize character cosmetics.' });
      return;
    }
    const characterId = req.body?.characterId;
    const cosmeticId = String(req.body?.cosmeticId || '');
    const equip = req.body?.equip !== false;
    if (!isValidCharacterId(characterId) || !cosmeticId) {
      res.status(400).json({ error: 'Invalid character or cosmetic item.' });
      return;
    }
    const result = await db.unlockAndEquipCharacterCosmetic(
      auth.userId,
      characterId,
      cosmeticId,
      equip
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  router.post('/characters/challenges/claim', async (req: Request, res: Response) => {
    const auth = getAuthPayload(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to claim character challenges.' });
      return;
    }
    const challengeId = String(req.body?.challengeId || '');
    if (!challengeId) {
      res.status(400).json({ error: 'Missing challenge ID.' });
      return;
    }
    const result = await db.claimCharacterChallenge(auth.userId, challengeId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile, transaction: result.transaction });
  });

  return router;
}
