import assert from 'node:assert/strict';
import test from 'node:test';
import { createMediaHandlers, isManagedBlobUrl, maxImageSize, permitMedia } from '../src/admin-media.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuoAAAAASUVORK5CYII=', 'base64');
const blobUrl = 'https://store.public.blob.vercel-storage.com/admin-images/01234567-89ab-cdef-0123-456789abcdef-z9g8h7j6.png';

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

test('media upload requires product-management permission', () => {
  let nextCalled = false;
  const res = response();
  permitMedia({ user: { permissions: ['products.view'] } }, res, () => { nextCalled = true; });
  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});

test('media upload validates image bytes and reports missing Blob credentials', async () => {
  let writes = 0;
  const handlers = createMediaHandlers({
    hasCredentials: () => false,
    putBlob: async () => { writes++; },
  });
  const res = response();
  await handlers.uploadMedia({ get: () => 'image/png', body: Buffer.alloc(32) }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(writes, 0);

  const missingCredentials = response();
  await handlers.uploadMedia({ get: () => 'image/png', body: png }, missingCredentials);
  assert.equal(missingCredentials.statusCode, 503);
  assert.equal(writes, 0);
  assert.equal(maxImageSize, 2 * 1024 * 1024);
});

test('media upload stores bytes as a public Blob and returns its URL', async () => {
  let stored;
  let audited;
  const handlers = createMediaHandlers({
    hasCredentials: () => true,
    putBlob: async (pathname, data, options) => {
      stored = { pathname, data, options };
      return { pathname, url: blobUrl };
    },
    writeAudit: async (_req, action) => { audited = action; },
  });
  const res = response();
  await handlers.uploadMedia({ get: () => 'image/png', body: png, user: { id: 'admin' } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.url, blobUrl);
  assert.deepEqual(stored.data, png);
  assert.equal(stored.options.access, 'public');
  assert.equal(audited, 'media.upload');
  assert.equal(isManagedBlobUrl(blobUrl), true);
  assert.equal(isManagedBlobUrl('https://other.example/admin-images/image.png'), false);
});

test('media URL validation accepts public Blob hosts independently of BLOB_STORE_ID', () => {
  const previousStoreId = process.env.BLOB_STORE_ID;
  process.env.BLOB_STORE_ID = 'store-configured-store';
  try {
    assert.equal(isManagedBlobUrl(
      'https://separate-host-id.public.blob.vercel-storage.com/admin-images/01234567-89ab-cdef-0123-456789abcdef-image.png',
    ), true);
  } finally {
    if (previousStoreId === undefined) delete process.env.BLOB_STORE_ID;
    else process.env.BLOB_STORE_ID = previousStoreId;
  }
});

test('media URL validation rejects external domains, queries and unexpected paths', () => {
  assert.equal(isManagedBlobUrl('https://example.com/admin-images/image.png'), false);
  assert.equal(isManagedBlobUrl('https://store.public.blob.vercel-storage.com/admin-images/image.png?download=1'), false);
  assert.equal(isManagedBlobUrl('https://store.public.blob.vercel-storage.com/not-admin-images/image.png'), false);
  assert.equal(isManagedBlobUrl('https://store.public.blob.vercel-storage.com/admin-images/image.gif'), false);
});

test('media upload reports Blob service failures without exposing the error', async () => {
  const logged = [];
  const handlers = createMediaHandlers({
    hasCredentials: () => true,
    putBlob: async () => { throw new Error('secret-sdk-details'); },
    logger: { error: value => logged.push(value) },
  });
  const res = response();
  await handlers.uploadMedia({ get: () => 'image/png', body: png, requestId: 'request-1' }, res);
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.message.includes('secret-sdk-details'), false);
  assert.equal(logged.length, 1);
  assert.equal(logged[0].event, 'media_upload_stage');
  assert.equal(logged[0].stage, 'blob_upload');
});

test('media upload rejects an invalid returned Blob URL', async () => {
  const logged = [];
  const handlers = createMediaHandlers({
    hasCredentials: () => true,
    putBlob: async () => ({ pathname: 'admin-images/invalid.png', url: 'https://other.example/invalid.png' }),
    logger: { error: value => logged.push(value) },
  });
  const res = response();
  await handlers.uploadMedia({ get: () => 'image/png', body: png, requestId: 'request-2' }, res);
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.message, 'Image storage returned an invalid public image URL.');
  assert.equal(logged[0].stage, 'returned_url_validation');
  assert.equal(logged[0].code, 'INVALID_BLOB_URL');
});

test('media upload succeeds when audit database logging fails', async () => {
  const logged = [];
  const handlers = createMediaHandlers({
    hasCredentials: () => true,
    putBlob: async () => ({ pathname: 'admin-images/audit-failure.png', url: blobUrl }),
    writeAudit: async () => { throw Object.assign(new Error('audit unavailable'), { code: 'AUDIT_DB_FAIL' }); },
    logger: { error: value => logged.push(value) },
  });
  const res = response();
  await handlers.uploadMedia({ get: () => 'image/png', body: png, requestId: 'request-3', user: { id: 'admin' } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.url, blobUrl);
  assert.equal(logged[0].stage, 'audit_database');
  assert.equal(logged[0].code, 'AUDIT_DB_FAIL');
});

test('media deletion refuses referenced images and only deletes managed Blob URLs', async () => {
  let deletions = 0;
  const deleted = [];
  const handlers = createMediaHandlers({
    hasCredentials: () => true,
    isReferenced: async url => url === blobUrl,
    deleteBlob: async url => { deletions++; deleted.push(url); },
    writeAudit: async () => {},
  });
  const res = response();
  await handlers.deleteMedia({ body: { url: blobUrl }, user: { id: 'admin' } }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(deletions, 0);

  const invalid = response();
  await handlers.deleteMedia({ body: { url: 'https://other.example/admin-images/image.png' } }, invalid);
  assert.equal(invalid.statusCode, 400);

  const orphan = 'https://store.public.blob.vercel-storage.com/admin-images/01234567-89ab-cdef-0123-456789abcdef-orphan-z9g8h7j6.png';
  const removed = response();
  await handlers.deleteMedia({ body: { url: orphan }, user: { id: 'admin' } }, removed);
  assert.equal(removed.statusCode, 200);
  assert.deepEqual(deleted, [orphan]);
});
