import { createHash } from 'node:crypto';
import { put } from '@vercel/blob';
import { db } from '../src/db.js';
import { imageTypes, isManagedBlobUrl, matchesImage, maxImageSize } from '../src/admin-media.js';

const apply = process.argv.includes('--apply');
const dryRun = process.argv.includes('--dry-run') || !apply;
if (process.argv.includes('--apply') && process.argv.includes('--dry-run')) {
  throw new Error('Choose either --apply or --dry-run, not both.');
}

const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const localMediaPattern = /^\/media\/([a-f0-9-]{36})$/i;

function legacyMediaId(value) {
  if (typeof value !== 'string') return null;
  try {
    const appUrl = process.env.APP_URL;
    const parsed = new URL(value, appUrl || 'http://localhost');
    const id = parsed.pathname.match(localMediaPattern)?.[1];
    if (!id || (parsed.origin !== 'http://localhost' && (!appUrl || parsed.origin !== new URL(appUrl).origin))) return null;
    return id;
  } catch {
    return null;
  }
}

function collectReferences(products, banners, collections) {
  const refs = new Map();
  const add = (url, owner) => {
    const id = legacyMediaId(url);
    if (!id) return;
    if (!refs.has(id)) refs.set(id, []);
    refs.get(id).push({ ...owner, url });
  };
  for (const product of products) {
    for (const url of product.images) add(url, { type: 'product', record: product });
  }
  for (const banner of banners) {
    add(banner.image, { type: 'banner', record: banner, field: 'image' });
    add(banner.mobileImage, { type: 'banner', record: banner, field: 'mobileImage' });
  }
  for (const collection of collections) {
    add(collection.image, { type: 'collection', record: collection, field: 'image' });
  }
  return refs;
}

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

async function main() {
  const [products, banners, collections] = await Promise.all([
    db.product.findMany({ select: { id: true, images: true } }),
    db.heroBanner.findMany({ select: { id: true, image: true, mobileImage: true } }),
    db.storeCollection.findMany({ select: { id: true, image: true } }),
  ]);
  const references = collectReferences(products, banners, collections);
  if (references.size === 0) {
    console.log('No referenced legacy /media images found. No changes made.');
    return;
  }

  const records = await db.adminImage.findMany({ where: { id: { in: [...references.keys()] } } });
  const byId = new Map(records.map(row => [row.id, row]));
  const missing = [...references.keys()].filter(id => !byId.has(id));
  if (missing.length) {
    throw new Error(`Missing ${missing.length} legacy AdminImage record(s); refusing to update references.`);
  }
  for (const [id, row] of byId) {
    const content = Buffer.from(row.content);
    if (!imageTypes.includes(row.mime) || content.length > maxImageSize || !matchesImage(row.mime, content)) {
      throw new Error(`Legacy image ${id} is not a supported, valid image; no references were changed.`);
    }
  }

  console.log(`${dryRun ? 'Dry run:' : 'Preflight:'} ${references.size} image(s), ${[...references.values()].reduce((sum, owners) => sum + owners.length, 0)} reference(s).`);
  if (dryRun) {
    console.log('No data was changed. Run with --apply after configuring BLOB_READ_WRITE_TOKEN to migrate.');
    return;
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error('Set BLOB_READ_WRITE_TOKEN in the server environment before using --apply.');
  }

  const migrated = new Map();
  for (const [id, row] of byId) {
    const content = Buffer.from(row.content);
    const blob = await put(`admin-images/legacy-${id}.${extensions[row.mime]}`, content, {
      access: 'public',
      addRandomSuffix: true,
      contentType: row.mime,
      cacheControlMaxAge: 31536000,
    });
    if (!isManagedBlobUrl(blob.url)) throw new Error(`Blob returned an unexpected public URL for image ${id}.`);
    const response = await fetch(blob.url);
    if (!response.ok) throw new Error(`Could not verify uploaded image ${id} (HTTP ${response.status}).`);
    const copy = Buffer.from(await response.arrayBuffer());
    if (sha256(copy) !== sha256(content)) throw new Error(`Uploaded image ${id} failed byte verification.`);
    migrated.set(id, blob.url);
    console.log(`Verified ${id}.`);
  }

  await db.$transaction(async tx => {
    for (const product of products) {
      const images = product.images.map(url => {
        const id = legacyMediaId(url);
        return id ? migrated.get(id) : url;
      });
      if (images.some((url, index) => url !== product.images[index])) {
        const result = await tx.product.updateMany({ where: { id: product.id, images: { equals: product.images } }, data: { images } });
        if (result.count !== 1) throw new Error(`Product ${product.id} changed during migration; no references were updated.`);
      }
    }
    for (const banner of banners) {
      const imageId = legacyMediaId(banner.image);
      const mobileId = legacyMediaId(banner.mobileImage);
      if (!imageId && !mobileId) continue;
      const result = await tx.heroBanner.updateMany({
        where: { id: banner.id, image: banner.image, mobileImage: banner.mobileImage },
        data: {
          ...(imageId ? { image: migrated.get(imageId) } : {}),
          ...(mobileId ? { mobileImage: migrated.get(mobileId) } : {}),
        },
      });
      if (result.count !== 1) throw new Error(`Banner ${banner.id} changed during migration; no references were updated.`);
    }
    for (const collection of collections) {
      const imageId = legacyMediaId(collection.image);
      if (!imageId) continue;
      const result = await tx.storeCollection.updateMany({
        where: { id: collection.id, image: collection.image },
        data: { image: migrated.get(imageId) },
      });
      if (result.count !== 1) throw new Error(`Collection ${collection.id} changed during migration; no references were updated.`);
    }
  });

  const [updatedProducts, updatedBanners, updatedCollections] = await Promise.all([
    db.product.findMany({ select: { images: true } }),
    db.heroBanner.findMany({ select: { image: true, mobileImage: true } }),
    db.storeCollection.findMany({ select: { image: true } }),
  ]);
  const remaining = collectReferences(updatedProducts, updatedBanners, updatedCollections).size;
  if (remaining) throw new Error(`${remaining} legacy image reference(s) remain after migration; original AdminImage rows were retained.`);
  console.log(`Migrated and verified ${migrated.size} image(s). Original AdminImage rows were retained. No source images were deleted.`);
}

main()
  .catch(error => {
    console.error(`Media migration failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
