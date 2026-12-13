import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp } from '../src/index.js';
import { configuration } from '../src/config.js';
import { db } from '../src/db.js';

export const config = {
  api: { bodyParser: false },
  maxDuration: 60,
};

let app;
let initialization;

async function loadApp() {
  if (app) return app;
  if (!initialization) {
    initialization = (async () => {
      const config = configuration();
      const staticDirectory = join(process.cwd(), 'frontend', 'dist');
      const template = await readFile(join(staticDirectory, 'index.html'), 'utf8');
      await db.$connect();
      app = createApp(config, template, { staticDirectory });
      return app;
    })().finally(() => { initialization = undefined; });
  }
  return initialization;
}

export default async function handler(req, res) {
  const application = await loadApp();
  application(req, res);
}
