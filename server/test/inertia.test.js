import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { deferred, inertia } from '../src/inertia.js';

test('Express returns the Inertia document, filters props and reports asset changes', async t => {
  const app = express();
  app.use((req, res, next) => {
    req.session = { flash: { message: 'Saved', errors: { email: 'Check the address' } } };
    next();
  });
  app.use(inertia('<html><div id="app"></div></html>'));
  let deferredReads = 0;
  let regularReads = 0;
  app.get('/test', req => req.inertia('Store', {
    value: '</div><script>alert(1)</script>',
    regular: () => ++regularReads,
    extra: deferred(() => ++deferredReads),
  }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/test?x=1`;
  const browser = await fetch(url);
  const html = await browser.text();
  assert.match(browser.headers.get('vary'), /X-Inertia/i);
  assert.match(browser.headers.get('cache-control'), /no-store/);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.deepEqual(JSON.parse(html.match(/data-page='([^']+)'/)[1]).deferredProps, { default: ['extra'] });
  assert.equal(deferredReads, 0);

  const initial = await fetch(url, { headers: { 'X-Inertia': 'true' } });
  assert.equal(initial.headers.get('x-inertia'), 'true');
  const initialPage = await initial.json();
  assert.equal(initialPage.url, '/test?x=1');
  assert.equal(initialPage.props.flash, 'Saved');

  const partial = await fetch(url, { headers: {
    'X-Inertia': 'true', 'X-Inertia-Version': initialPage.version,
    'X-Inertia-Partial-Component': 'Store', 'X-Inertia-Partial-Data': 'extra,regular', 'X-Inertia-Partial-Except': 'regular',
  } });
  const page = await partial.json();
  assert.equal(page.props.extra, 1);
  assert.equal(page.props.regular, undefined);
  assert.deepEqual(page.props.errors, { email: 'Check the address' });
  assert.equal(regularReads, 2);

  const stale = await fetch(url, { headers: { 'X-Inertia': 'true', 'X-Inertia-Version': 'stale' }, redirect: 'manual' });
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get('x-inertia-location'), '/test?x=1');
  assert.equal(regularReads, 2);

  const namedErrors = await fetch(url, { headers: {
    'X-Inertia': 'true', 'X-Inertia-Error-Bag': 'profile',
    'X-Inertia-Partial-Component': 'Store', 'X-Inertia-Partial-Data': 'extra',
  } });
  assert.deepEqual((await namedErrors.json()).props.errors, { profile: { email: 'Check the address' } });
});

test('prefetch leaves flash data available to a navigation', async t => {
  const app = express();
  const session = { flash: { message: 'Saved' } };
  app.use((req, res, next) => { req.session = session; next(); });
  app.use(inertia('<div id="app"></div>'));
  app.get('/admin', req => req.inertia('Admin'));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/admin`;
  const prefetched = await fetch(url, { headers: { 'X-Inertia': 'true', Purpose: 'prefetch' } });
  assert.equal((await prefetched.json()).props.flash, null);
  const visited = await fetch(url, { headers: { 'X-Inertia': 'true' } });
  assert.equal((await visited.json()).props.flash, 'Saved');
  assert.equal(session.flash, undefined);
});
