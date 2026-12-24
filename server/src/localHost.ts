import { startOperationStrikeServer } from './index.js';

const port = Number(process.env.LOCAL_PORT || process.env.PORT || 3002);

startOperationStrikeServer({
  scope: 'local',
  port,
  host: '0.0.0.0'
})
  .then((srv) => {
    const shutdown = () => {
      console.log('[OPERATION STRIKE LOCAL HOST] Shutting down...');
      srv.close().then(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('[OPERATION STRIKE LOCAL HOST] Failed to start:', err);
    process.exit(1);
  });
