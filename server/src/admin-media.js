import { db } from './db.js';

export const maxImageSize = 2 * 1024 * 1024;
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];

function matchesImage(type, data) {
  if (type === 'image/png') return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (type === 'image/jpeg') return data[0] === 255 && data[1] === 216 && data[2] === 255;
  return data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
}

export function permitMedia(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Please sign in.' });
  if (!req.user.permissions.some(key => ['system.manage', 'products.create', 'products.update'].includes(key))) {
    return res.status(403).json({ message: 'You do not have permission to upload images.' });
  }
  next();
}

export async function uploadMedia(req, res) {
  const mime = req.get('Content-Type')?.split(';')[0];
  if (!imageTypes.includes(mime) || !Buffer.isBuffer(req.body) || req.body.length < 16 || req.body.length > maxImageSize || !matchesImage(mime, req.body)) {
    return res.status(400).json({ message: 'Choose a PNG, JPEG or WEBP image under 2 MB.' });
  }
  const record = await db.$transaction(async tx => {
    const image = await tx.adminImage.create({ data: { mime, content: req.body }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: req.user.id, action: 'media.upload', target: image.id } });
    return image;
  });
  res.status(201).json({ url: '/media/' + record.id });
}

export async function serveMedia(req, res) {
  if (!/^[a-f0-9-]{36}$/i.test(req.params.id)) return res.sendStatus(404);
  const row = await db.adminImage.findUnique({ where: { id: req.params.id }, select: { mime: true, content: true } });
  if (!row) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type(row.mime).send(Buffer.from(row.content));
}
