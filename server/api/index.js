import express from 'express';
import { createApp } from '../src/index.js';
import { configuration } from '../src/config.js';
import { builtAssets } from '../src/assets.js';

export const config = {
  api: { bodyParser: false },
  maxDuration: 60,
};

let initialization;

async function loadApp() {
  initialization ??= (async () => {
    const assets = await builtAssets();
    return createApp(configuration(), assets.template, assets);
  })().catch(error => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

const endpoint = express();
endpoint.disable('x-powered-by');
endpoint.use(async (req, res) => {
  let application;
  try {
    application = await loadApp();
  } catch (error) {
    console.error('Vimora function initialization failed:', error.code || error.name);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ message: 'The application is temporarily unavailable.' }));
    return;
  }
  application(req, res);
});

export default endpoint;
