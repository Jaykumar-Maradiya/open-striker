import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  LocalHostInfo,
  NetworkScope,
  ServerToClientEvents
} from '@operation-strike/shared';
import { createApiRouter } from './auth/routes.js';
import { CONFIG } from './config.js';
import { DatabaseService } from './db/database.js';
import { createEconomyRouter } from './economy/routes.js';
import { getLanIpv4Addresses, LanBeaconBroadcaster } from './network/lanInfo.js';
import { setupSocketHandler } from './network/SocketHandler.js';

export interface StartServerOptions {
  scope?: NetworkScope;
  port?: number;
  host?: string;
}

export async function startOperationStrikeServer(options: StartServerOptions = {}) {
  const scope: NetworkScope = options.scope ?? CONFIG.serverScope;
  const port = options.port ?? CONFIG.port;
  const host = options.host ?? CONFIG.host;

  const app = express();
  app.use(cors({ origin: CONFIG.clientOrigin === '*' ? true : CONFIG.clientOrigin }));
  app.use(express.json({ limit: '128kb' }));

  const db = new DatabaseService();
  await db.init();

  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: CONFIG.clientOrigin === '*' ? true : CONFIG.clientOrigin,
      methods: ['GET', 'POST']
    },
    pingInterval: 10000,
    pingTimeout: 20000
  });

  const roomManager = setupSocketHandler(io, db, scope);

  app.use('/api', createApiRouter(db));
  app.use('/api/economy', createEconomyRouter(db));

  // Server identity endpoint (ensures online and local transports stay cleanly separated)
  app.get('/api/server/info', (_req, res) => {
    res.json({
      game: 'OPERATION STRIKE',
      scope,
      port,
      lanAddresses: scope === 'local' ? getLanIpv4Addresses() : [],
      timestamp: Date.now()
    });
  });

  // Local LAN host info & room discovery endpoint (works 100% offline over Wi-Fi / Hotspot)
  app.get('/api/local/info', (_req, res) => {
    const info: LocalHostInfo = {
      scope: 'local',
      port,
      addresses: getLanIpv4Addresses(),
      hostname: os.hostname(),
      rooms: roomManager.listPublicRooms(),
      timestamp: Date.now()
    };
    res.json(info);
  });

  // Serve built client in production / local LAN hosting if present
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  let beacon: LanBeaconBroadcaster | null = null;
  if (scope === 'local') {
    beacon = new LanBeaconBroadcaster(port, () => roomManager.listPublicRooms().length);
  }

  await new Promise<void>((resolve) => {
    httpServer.listen(port, host, () => {
      if (scope === 'local') {
        const ips = getLanIpv4Addresses();
        console.log('\n======================================================');
        console.log('  OPERATION STRIKE — LOCAL LAN / HOTSPOT HOST SERVER');
        console.log('======================================================');
        console.log(`  Bound Interface : ${host}:${port}`);
        console.log(`  Local Browser   : http://localhost:${port}`);
        if (ips.length > 0) {
          console.log('  Friends on same Wi-Fi / Hotspot connect to:');
          for (const ip of ips) {
            console.log(`    -> http://${ip}:${port}`);
          }
        } else {
          console.log('  (No external LAN IPv4 detected yet — connect to Wi-Fi or Hotspot)');
        }
        console.log('  Internet Required: NO (100% Local Network Gameplay)');
        console.log('======================================================\n');
        beacon?.start();
      } else {
        console.log(
          `[OPERATION STRIKE] ONLINE Server running on http://${host}:${port} (DB: ${db.getMode()})`
        );
      }
      resolve();
    });
  });

  const close = async () => {
    beacon?.stop();
    roomManager.destroyAll();
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  };

  return { app, httpServer, io, roomManager, close };
}

// Direct CLI entrypoint
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  startOperationStrikeServer()
    .then((srv) => {
      const shutdown = () => {
        console.log('[OPERATION STRIKE] Shutting down...');
        srv.close().then(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('[OPERATION STRIKE] Fatal server startup error:', err);
      process.exit(1);
    });
}
