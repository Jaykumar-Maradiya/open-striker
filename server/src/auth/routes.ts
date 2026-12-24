import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { isValidCharacterId, isValidWeaponId } from '@operation-strike/shared';
import { DatabaseService, toPublicProfile } from '../db/database.js';
import { RateLimiter } from '../game/RateLimiter.js';
import { hashPassword, verifyPassword } from './password.js';
import { signToken, verifyToken } from './token.js';

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

export function createApiRouter(db: DatabaseService): express.Router {
  const router = express.Router();
  const authLimiter = new RateLimiter();
  const getClientIp = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown';

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      game: 'OPERATION STRIKE',
      database: db.getMode(),
      timestamp: Date.now()
    });
  });

  router.post('/auth/register', async (req: Request, res: Response) => {
    if (!authLimiter.allow(`reg:${getClientIp(req)}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many registration attempts. Please try again shortly.' });
      return;
    }
    try {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');

      if (!/^[a-zA-Z0-9_-]{3,20}$/.test(username)) {
        res.status(400).json({ error: 'Username must be 3-20 characters (letters, numbers, _ or -).' });
        return;
      }
      if (password.length < 6 || password.length > 72) {
        res.status(400).json({ error: 'Password must be 6-72 characters.' });
        return;
      }

      const existing = await db.findByUsername(username);
      if (existing) {
        res.status(409).json({ error: 'Username is already taken.' });
        return;
      }

      const id = crypto.randomUUID();
      const passwordHash = hashPassword(password);
      const user = await db.createUser(id, username, passwordHash);
      const token = signToken(user.id, user.username);
      res.status(201).json({ token, profile: toPublicProfile(user) });
    } catch (err) {
      console.error('[API] Register error:', err);
      res.status(500).json({ error: 'Registration failed.' });
    }
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    if (!authLimiter.allow(`login:${getClientIp(req)}`, 25, 60_000)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      return;
    }
    try {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');

      const user = await db.findByUsername(username);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const token = signToken(user.id, user.username);
      res.json({ token, profile: toPublicProfile(user) });
    } catch (err) {
      console.error('[API] Login error:', err);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  router.get('/profile', async (req: Request, res: Response) => {
    const token = getBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const user = await db.findById(payload.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({ profile: toPublicProfile(user) });
  });

  router.put('/profile/preferences', async (req: Request, res: Response) => {
    const token = getBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const selectedCharacterId = isValidCharacterId(req.body?.selectedCharacterId)
      ? req.body.selectedCharacterId
      : undefined;

    let loadout = undefined;
    if (req.body?.loadout) {
      const l = req.body.loadout;
      if (isValidWeaponId(l.primary) && isValidWeaponId(l.secondary) && isValidWeaponId(l.tacticalSlot)) {
        loadout = {
          primary: l.primary,
          secondary: l.secondary,
          tacticalSlot: l.tacticalSlot
        };
      }
    }

    let savedSettings = undefined;
    if (req.body?.savedSettings && typeof req.body.savedSettings === 'object') {
      const serialized = JSON.stringify(req.body.savedSettings);
      if (serialized.length <= 16_384) {
        savedSettings = req.body.savedSettings;
      }
    }

    const updated = await db.updatePreferences(
      payload.userId,
      selectedCharacterId,
      loadout,
      savedSettings
    );
    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({ profile: toPublicProfile(updated) });
  });

  router.get('/leaderboard', async (_req: Request, res: Response) => {
    try {
      const entries = await db.getLeaderboard(20);
      res.json({ leaderboard: entries });
    } catch (err) {
      console.error('[API] Leaderboard error:', err);
      res.status(500).json({ error: 'Failed to load leaderboard.' });
    }
  });

  return router;
}
