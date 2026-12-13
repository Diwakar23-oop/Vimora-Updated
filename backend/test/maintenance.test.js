import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import { registerScheduledTasks } from '../src/maintenance.js';

test('scheduled jobs require the bearer secret and dispatch bounded work', async t => {
  const app = express();
  const calls = [];
  registerScheduledTasks(app, { CRON_SECRET: 'c'.repeat(32) }, {
    processMail: async () => { calls.push('mail'); return true; },
    pruneExpired: async () => { calls.push('cleanup'); return { sessions: 2 }; },
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;

  assert.equal((await fetch(origin + '/api/internal/mail-worker')).status, 401);
  assert.equal((await fetch(origin + '/api/internal/maintenance', {
    headers: { Authorization: 'Bearer ' + 'x'.repeat(32) },
  })).status, 401);
  assert.deepEqual(calls, []);

  const mail = await fetch(origin + '/api/internal/mail-worker', {
    headers: { Authorization: 'Bearer ' + 'c'.repeat(32) },
  });
  assert.deepEqual(await mail.json(), { processed: true });
  const cleanup = await fetch(origin + '/api/internal/maintenance', {
    headers: { Authorization: 'Bearer ' + 'c'.repeat(32) },
  });
  assert.deepEqual(await cleanup.json(), { cleaned: { sessions: 2 } });
  assert.deepEqual(calls, ['mail', 'cleanup']);
});

test('scheduled jobs stay unavailable when no cron secret is configured', async t => {
  const app = express();
  registerScheduledTasks(app, {}, {
    processMail: async () => assert.fail('mail processor must not run'),
    pruneExpired: async () => assert.fail('cleanup must not run'),
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/internal/mail-worker`, {
    headers: { Authorization: 'Bearer ' + 'c'.repeat(32) },
  });
  assert.equal(response.status, 503);
});
