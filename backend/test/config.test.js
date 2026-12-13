import assert from 'node:assert/strict';
import test from 'node:test';
import { configuration } from '../src/config.js';

const production = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/store',
  SESSION_SECRET: 's'.repeat(32),
  APP_URL: 'https://store.example',
  NODE_ENV: 'production',
};

test('production configuration requires a cron secret', () => {
  assert.throws(() => configuration(production), /CRON_SECRET is required in production/);
  assert.equal(configuration({ ...production, CRON_SECRET: 'c'.repeat(32) }).production, true);
});
