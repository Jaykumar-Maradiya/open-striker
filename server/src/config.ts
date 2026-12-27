import dotenv from 'dotenv';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NetworkScope } from '@operation-strike/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function resolveAuthSecret(): string {
  const fromEnv = process.env.AUTH_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  try {
    const secretFile = path.resolve(__dirname, '../data/.auth-secret');
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, 'utf-8');
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const rawScope = (process.env.SERVER_SCOPE || 'online').toLowerCase();
const serverScope: NetworkScope = rawScope === 'local' ? 'local' : 'online';

export const CONFIG = {
  serverScope,
  port: Number(process.env.PORT || (serverScope === 'local' ? 3002 : 3001)),
  host: process.env.HOST || '0.0.0.0',
  clientOrigin: process.env.CLIENT_ORIGIN || '*',
  authSecret: resolveAuthSecret(),
  databaseUrl: serverScope === 'local' ? '' : process.env.DATABASE_URL || '',
  tickRateHz: 20,
  maxRooms: 32,
  maxPlayersPerRoom: 12,
  respawnDelayMs: 3500,
  reconnectGraceMs: 20000,
  defaultTimeLimitSeconds: 300,
  defaultScoreLimitTdm: 30,
  defaultScoreLimitFfa: 20
};
