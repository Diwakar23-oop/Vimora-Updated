import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from './index.js';
import { builtAssets } from './assets.js';
import { configuration } from './config.js';
import { db } from './db.js';
import { startMailWorker } from './mail.js';
import { pruneExpiredData } from './maintenance.js';

async function developmentAssets(server) {
  const { createServer: createViteServer } = await import('vite');
  const client = new URL('../../client/', import.meta.url);
  const vite = await createViteServer({
    root: fileURLToPath(client),
    appType: 'custom',
    html: { cspNonce: '__VIMORA_VITE_NONCE__' },
    server: { middlewareMode: true, hmr: { server } },
  });
  return {
    vite,
    assetVersion: 'development',
    async template(req, res) {
      const html = await readFile(new URL('index.html', client), 'utf8');
      return (await vite.transformIndexHtml('/index.html', html, req.path))
        .replaceAll('__VIMORA_VITE_NONCE__', res.locals.viteNonce);
    },
  };
}

async function start() {
  const config = configuration();
  const server = createServer();
  const development = process.argv.includes('--dev');
  let assets;
  try {
    assets = development ? await developmentAssets(server) : await builtAssets();
    if (!development) assets.staticAssets = fileURLToPath(new URL('../../client/dist/assets', import.meta.url));
    await db.$connect();
    server.on('request', createApp(config, assets.template, assets));
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.PORT, resolve);
    });
  } catch (error) {
    await assets?.vite?.close();
    await db.$disconnect();
    throw error;
  }

  config.logger.info({ event: 'listening', port: config.PORT });
  const prune = () => pruneExpiredData().catch(() => config.logger.error({ event: 'expired_credentials_cleanup_failed' }));
  const stopMail = startMailWorker(config);
  const cleanup = setInterval(prune, 60 * 60 * 1000).unref();
  void prune();

  function shutdown() {
    const timeout = setTimeout(() => process.exit(1), 10000).unref();
    clearInterval(cleanup);
    const closed = new Promise(resolve => server.close(resolve));
    void Promise.all([closed, assets.vite?.close(), stopMail()]).finally(async () => {
      await db.$disconnect();
      clearTimeout(timeout);
    }).catch(() => { process.exitCode = 1; });
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

start().catch(error => {
  console.error('Vimora startup failed:', error.code || error.message);
  process.exitCode = 1;
});
