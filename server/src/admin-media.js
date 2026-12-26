import { randomUUID } from 'node:crypto';
import { del, put } from '@vercel/blob';
import { db } from './db.js';

export const maxImageSize = 2 * 1024 * 1024;
export const imageTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };

export function matchesImage(type, data) {
  if (type === 'image/png') return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (type === 'image/jpeg' || type === 'image/jpg') return data[0] === 255 && data[1] === 216 && data[2] === 255;
  return data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
}

function blobCredentialsConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function logMediaStage(logger, req, stage, error, code) {
  logger?.error({
    event: 'media_upload_stage',
    requestId: req?.requestId,
    stage,
    name: error?.name,
    code: code || error?.code,
  });
}

export function isManagedBlobUrl(value) {
  try {
    const url = new URL(value);
    const configuredStore = process.env.BLOB_STORE_ID?.trim();
    let storeId;
    if (configuredStore) {
      try {
        const configuredUrl = new URL(configuredStore);
        storeId = configuredUrl.hostname.split('.')[0];
      } catch {
        storeId = configuredStore.includes('.public.blob.vercel-storage.com')
          ? configuredStore.split('.')[0]
          : configuredStore.replace(/^store_/, '');
      }
    }
    const configuredCandidates = new Set();
    if (storeId) {
      configuredCandidates.add(storeId);
      configuredCandidates.add(`store_${storeId}`);
    }
    if (configuredStore && /^store_[a-z0-9-]+$/i.test(configuredStore)) {
      configuredCandidates.add(configuredStore);
    }
    const hostnameStoreId = url.hostname.replace(/\.public\.blob\.vercel-storage\.com$/i, '');
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.search && !url.hash &&
      /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(url.hostname) &&
      (!storeId || configuredCandidates.has(hostnameStoreId) || hostnameStoreId === storeId) &&
      /^\/admin-images\/[a-z0-9-]+\.(?:png|jpe?g|webp)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

async function mediaIsReferenced(url) {
  const [product, banner, collection] = await Promise.all([
    db.product.findFirst({ where: { images: { has: url } }, select: { id: true } }),
    db.heroBanner.findFirst({ where: { OR: [{ image: url }, { mobileImage: url }] }, select: { id: true } }),
    db.storeCollection.findFirst({ where: { image: url }, select: { id: true } }),
  ]);
  return Boolean(product || banner || collection);
}

export function permitMedia(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Please sign in.' });
  if (!req.user.permissions.some(key => ['system.manage', 'products.create', 'products.update'].includes(key))) {
    return res.status(403).json({ message: 'You do not have permission to upload images.' });
  }
  next();
}

export function permitMediaDelete(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Please sign in.' });
  if (!req.user.permissions.some(key => ['system.manage', 'products.update', 'products.delete'].includes(key))) {
    return res.status(403).json({ message: 'You do not have permission to delete images.' });
  }
  next();
}

export function createMediaHandlers({
  putBlob = put,
  deleteBlob = del,
  hasCredentials = blobCredentialsConfigured,
  logger,
  isReferenced = mediaIsReferenced,
  writeAudit = (req, action, target) => db.auditLog.create({
    data: { actorId: req.user.id, action, target },
  }),
} = {}) {
  async function uploadMedia(req, res) {
    const mime = req.get('Content-Type')?.split(';')[0];
    if (!imageTypes.includes(mime) || !Buffer.isBuffer(req.body) || req.body.length < 16 ||
      req.body.length > maxImageSize || !matchesImage(mime, req.body)) {
      logMediaStage(logger, req, 'request_validation', { name: 'InvalidImageRequest' }, 'INVALID_IMAGE');
      return res.status(400).json({ message: 'Choose a PNG, JPEG or WEBP image under 2 MB.' });
    }
    if (!hasCredentials()) {
      logMediaStage(logger, req, 'credentials', { name: 'MissingBlobConfiguration' }, 'BLOB_NOT_CONFIGURED');
      return res.status(503).json({ message: 'Image storage is not configured. Set BLOB_READ_WRITE_TOKEN on the server.' });
    }
    const pathname = `admin-images/${randomUUID()}.${extensions[mime]}`;
    let blob;
    try {
      blob = await putBlob(pathname, req.body, {
        access: 'public',
        addRandomSuffix: true,
        contentType: mime,
        cacheControlMaxAge: 31536000,
        token: process.env.BLOB_READ_WRITE_TOKEN,
      });
    } catch (error) {
      logMediaStage(logger, req, 'blob_upload', error);
      return res.status(502).json({ message: 'Image upload failed because the image storage service could not complete the request.' });
    }
    if (!blob || typeof blob.url !== 'string' || !isManagedBlobUrl(blob.url)) {
      logMediaStage(logger, req, 'returned_url_validation', { name: 'InvalidBlobUrl' }, 'INVALID_BLOB_URL');
      return res.status(502).json({ message: 'Image storage returned an invalid public image URL.' });
    }
    try {
      await writeAudit(req, 'media.upload', blob.pathname || pathname);
    } catch (error) {
      logMediaStage(logger, req, 'audit_database', error);
    }
    res.status(201).json({ url: blob.url });
  }

  async function deleteMedia(req, res) {
    const url = req.body?.url;
    if (typeof url !== 'string' || url.length > 2000 || !isManagedBlobUrl(url)) {
      return res.status(400).json({ message: 'Choose an image stored by this application.' });
    }
    if (!hasCredentials()) {
      return res.status(503).json({ message: 'Image storage is not configured. Set BLOB_READ_WRITE_TOKEN on the server.' });
    }
    if (await isReferenced(url)) {
      return res.status(409).json({ message: 'This image is still used by store content.' });
    }
    try {
      await deleteBlob(url);
    } catch (error) {
      logMediaStage(logger, req, 'blob_delete', error);
      return res.status(502).json({ message: 'Image storage could not remove the image.' });
    }
    try {
      await writeAudit(req, 'media.delete', new URL(url).pathname.slice(1));
    } catch (error) {
      logMediaStage(logger, req, 'audit_database', error);
    }
    res.json({ ok: true });
  }

  return { uploadMedia, deleteMedia };
}

export async function serveMedia(req, res) {
  if (!/^[a-f0-9-]{36}$/i.test(req.params.id)) return res.sendStatus(404);
  const row = await db.adminImage.findUnique({ where: { id: req.params.id }, select: { mime: true, content: true } });
  if (!row) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type(row.mime).send(Buffer.from(row.content));
}
