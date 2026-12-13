import { Router } from 'express';
import { once } from 'node:events';
import { z } from 'zod';
import { audit } from './auth.js';
import { db, productWhere } from './db.js';

export const ownerTabs = ['categories', 'banners', 'collections', 'enquiries'];
const newsletterEmail = z.string().trim().email().max(254);
const slug = z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const webImage = z.string().max(2000).refine(value => {
  if (/^\/media\/[a-f0-9-]{36}$/i.test(value)) return true;
  return URL.canParse(value) && new URL(value).protocol === 'https:';
}, 'Use an HTTPS image URL or upload a store image.');
const localLink = z.string().max(350).refine(value => /^\/(?!\/)[^\\\s]*$/.test(value), 'Use a link within the store.');
const placement = {
  position: z.number().int().min(0).max(10000),
  active: z.boolean(),
};

const categoryInput = z.object({
  key: z.string().trim().min(1).max(64).toUpperCase().regex(/^[A-Z0-9]+(?:[ -][A-Z0-9]+)*$/).refine(value => value !== 'ALL'),
  label: z.string().trim().min(1).max(80),
  ...placement,
});
const bannerInput = z.object({
  title: z.string().trim().min(1).max(90),
  subtitle: z.string().trim().max(250).nullable(),
  image: webImage,
  mobileImage: webImage.nullable(),
  actionLabel: z.string().trim().min(1).max(40),
  actionPath: localLink,
  ...placement,
});
const collectionInput = z.object({
  title: z.string().trim().min(1).max(120),
  slug,
  description: z.string().trim().max(800).nullable(),
  image: webImage.nullable(),
  productIds: z.array(z.string().min(1).max(80)).max(100).transform(ids => [...new Set(ids)]),
  ...placement,
});
export const enquiryStatuses = ['new', 'in_progress', 'resolved', 'archived'];

function filterEnquiries(query) {
  const status = typeof query.enquiryStatus === 'string' && enquiryStatuses.includes(query.enquiryStatus) ? query.enquiryStatus : null;
  const search = typeof query.q === 'string' ? query.q.trim().slice(0, 100).replace(/[\\%_]/g, '\\$&') : '';
  return {
    ...(status ? { status } : { status: { not: 'archived' } }),
    ...(search ? { OR: ['name', 'email', 'subject'].map(key => ({ [key]: { contains: search, mode: 'insensitive' } })) } : {}),
  };
}

function superAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Please sign in.' });
  if (!req.user.roles.includes('Super Admin') || !req.user.permissions.includes('system.manage')) {
    return res.status(403).json({ message: 'Super Admin access is required.' });
  }
  next();
}

export async function readOwnerTab(tab, query, paging) {
  const ordered = [{ position: 'asc' }];
  if (tab === 'categories') {
    return db.storeCategory.findMany({ orderBy: [...ordered, { key: 'asc' }], ...paging });
  }
  if (tab === 'banners') return db.heroBanner.findMany({ orderBy: [...ordered, { id: 'asc' }], ...paging });
  if (tab === 'collections') return db.storeCollection.findMany({
    orderBy: [...ordered, { id: 'asc' }], ...paging,
    include: { products: { select: { product: { select: { id: true, name: true, slug: true } } }, orderBy: { productId: 'asc' } } },
  });

  return db.enquiry.findMany({
    where: filterEnquiries(query),
    select: { id: true, name: true, email: true, subject: true, status: true, readAt: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...paging,
  });
}

async function notifications() {
  const where = { status: { not: 'archived' } };
  const [unread, recent] = await Promise.all([
    db.enquiry.count({ where: { ...where, readAt: null } }),
    db.enquiry.findMany({ where, select: { id: true, name: true, subject: true, readAt: true }, orderBy: { createdAt: 'desc' }, take: 8 }),
  ]);
  return { unread, recent };
}

export const owner = Router();
owner.use(superAdmin);

owner.get('/customers/:id', async (req, res) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: req.params.id }, select: { id: true, name: true, email: true, createdAt: true, verifiedAt: true } });
  const [orderCount, paid, recentOrders] = await Promise.all([
    db.order.count({ where: { customerId: user.id } }),
    db.order.aggregate({ where: { customerId: user.id, paymentStatus: 'paid' }, _sum: { amount: true } }),
    db.order.findMany({ where: { customerId: user.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 8,
      select: { id: true, amount: true, paymentStatus: true, fulfilmentStatus: true, createdAt: true,
        customer: { select: { phone: true, city: true } } } }),
  ]);
  res.json({ user, orderCount, captured: Number(paid._sum.amount || 0), recentOrders });
});

owner.get('/notifications', async (req, res) => res.json(await notifications()));
owner.post('/notifications/read-all', async (req, res) => {
  await db.enquiry.updateMany({ where: { readAt: null, status: { not: 'archived' } }, data: { readAt: new Date() } });
  res.json(await notifications());
});

owner.get('/products', async (req, res) => {
  const q = z.string().trim().max(100).parse(req.query.q || '').replace(/[\\%_]/g, '\\$&');
  const rows = await db.product.findMany({
    where: { ...productWhere, OR: [{ name: { contains: q, mode: 'insensitive' } }, { slug: { contains: q, mode: 'insensitive' } }] },
    select: { id: true, name: true, slug: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 20,
  });
  res.json(rows);
});

owner.post('/categories', async (req, res) => {
  const data = categoryInput.parse(req.body);
  await db.$transaction([
    db.storeCategory.create({ data }), audit(db, req.user.id, 'category.create', data.key),
  ]);
  res.status(201).json({ ok: true });
});
owner.patch('/categories/:id', async (req, res) => {
  const { key: _key, ...data } = categoryInput.parse(req.body);
  await db.$transaction([
    db.storeCategory.update({ where: { key: req.params.id }, data }), audit(db, req.user.id, 'category.update', req.params.id),
  ]);
  res.json({ ok: true });
});
owner.delete('/categories/:id', async (req, res) => {
  const id = req.params.id;
  await db.$transaction(async tx => {
    const assigned = await tx.product.findFirst({ where: { category: { equals: id, mode: 'insensitive' } }, select: { id: true } });
    if (assigned) throw Object.assign(new Error('Reassign its products before deleting this category.'), { status: 409 });
    await tx.storeCategory.delete({ where: { key: id } });
    await audit(tx, req.user.id, 'category.delete', id);
  });
  res.json({ ok: true });
});

owner.post('/banners', async (req, res) => {
  const data = bannerInput.parse(req.body);
  await db.$transaction(async tx => {
    const row = await tx.heroBanner.create({ data });
    await audit(tx, req.user.id, 'banner.create', row.id);
  });
  res.status(201).json({ ok: true });
});
owner.patch('/banners/:id', async (req, res) => {
  const data = bannerInput.parse(req.body);
  await db.$transaction([
    db.heroBanner.update({ where: { id: req.params.id }, data }), audit(db, req.user.id, 'banner.update', req.params.id),
  ]);
  res.json({ ok: true });
});

owner.post('/collections', async (req, res) => {
  const { productIds, ...data } = collectionInput.parse(req.body);
  await db.$transaction(async tx => {
    const row = await tx.storeCollection.create({ data: { ...data, products: { create: productIds.map(productId => ({ productId })) } } });
    await audit(tx, req.user.id, 'collection.create', row.id);
  });
  res.status(201).json({ ok: true });
});
owner.patch('/collections/:id', async (req, res) => {
  const { productIds, ...data } = collectionInput.parse(req.body);
  const id = req.params.id;
  await db.$transaction(async tx => {
    await tx.storeCollection.update({ where: { id }, data });
    await tx.collectionProduct.deleteMany({ where: { collectionId: id } });
    if (productIds.length) await tx.collectionProduct.createMany({ data: productIds.map(productId => ({ productId, collectionId: id })) });
    await audit(tx, req.user.id, 'collection.update', id);
  });
  res.json({ ok: true });
});

for (const [path, model] of [['banners', 'heroBanner'], ['collections', 'storeCollection']]) {
  owner.delete('/' + path + '/:id', async (req, res) => {
    await db.$transaction([
      db[model].delete({ where: { id: req.params.id } }), audit(db, req.user.id, model + '.delete', req.params.id),
    ]);
    res.json({ ok: true });
  });
}

owner.get('/enquiries/export.csv', async (req, res) => {
  await audit(db, req.user.id, 'enquiry.export');
  const select = { id: true, name: true, email: true, subject: true, status: true, createdAt: true };
  const csv = value => {
    const text = String(value ?? '');
    return '"' + (/^[\s]*[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  const where = filterEnquiries(req.query);
  res.attachment('vimora-enquiries.csv').type('csv').write('id,name,email,subject,status,createdAt\r\n');
  let cursor;
  while (!res.destroyed) {
    const rows = await db.enquiry.findMany({ where, select, orderBy: { id: 'asc' }, take: 250, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    const output = rows.map(row => [row.id, row.name, row.email, row.subject, row.status, row.createdAt.toISOString()].map(csv).join(',')).join('\r\n');
    if (rows.length && !res.write(output + '\r\n') && !res.destroyed) {
      const signal = new AbortController();
      const abort = () => signal.abort();
      res.once('close', abort);
      try { await once(res, 'drain', { signal: signal.signal }); }
      catch (error) { if (!signal.signal.aborted) throw error; }
      finally { res.off('close', abort); }
    }
    if (rows.length < 250) break;
    cursor = rows.at(-1).id;
  }
  if (!res.destroyed) res.end();
});

owner.get('/enquiries/:id', async (req, res) => {
  res.json(await db.enquiry.findUniqueOrThrow({ where: { id: req.params.id } }));
});
owner.patch('/enquiries/:id', async (req, res) => {
  const data = z.object({ status: z.enum(enquiryStatuses).optional(), notes: z.string().trim().max(3000).nullable().optional() }).parse(req.body);
  const id = req.params.id;
  await db.$transaction([
    db.enquiry.updateMany({ where: { id, readAt: null }, data: { readAt: new Date() } }),
    db.enquiry.update({ where: { id }, data }),
    audit(db, req.user.id, Object.keys(data).length ? 'enquiry.update' : 'enquiry.read', id),
  ]);
  res.json({ ok: true });
});

export async function submitEnquiry(req, res) {
  const data = z.object({
    name: z.string().trim().min(1).max(120), email: newsletterEmail, subject: z.string().trim().min(3).max(140),
    message: z.string().trim().min(10).max(3000),
  }).parse(req.body);
  await db.enquiry.create({ data });
  res.status(201).json({ message: 'Your enquiry has been sent.' });
}
