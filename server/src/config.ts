import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NetworkScope } from '@operation-strike/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const rawScope = (process.env.SERVER_SCOPE || 'online').toLowerCase();
const serverScope: NetworkScope = rawScope === 'local' ? 'local' : 'online';

export const CONFIG = {
  serverScope,
  port: Number(process.env.PORT || (serverScope === 'local' ? 3002 : 3001)),
  host: process.env.HOST || '0.0.0.0',
  clientOrigin: process.env.CLIENT_ORIGIN || '*',
  authSecret: process.env.AUTH_SECRET || 'operation-strike-local-dev-secret-key',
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
