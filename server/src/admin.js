import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import writeExcelFile from 'write-excel-file/node';
import { z } from 'zod';
import { db, lockedProduct, orderDetails, orderJson, productJson, productWhere } from './db.js';
import { permit, audit } from './auth.js';
import { storeInsights } from './admin-insights.js';
import { allocateOrderStock, lockOrder } from './order-stock.js';
import { appendOrderEvent, fulfilmentStages } from './customer.js';

const cash = z.number().positive().max(10000000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001);
const productFields = z.object({
  name: z.string().trim().min(1).max(160),
  slug: z.string().trim().max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i).transform(value => value.toLowerCase()),
  sku: z.string().trim().regex(/^(?:[a-z0-9-]{2,64})?$/i).transform(value => value.toUpperCase() || null).optional(),
  description: z.string().trim().max(5000).optional(),
  price: cash,
  originalPrice: cash.nullable().optional(),
  category: z.string().trim().min(1).max(80).optional(),
  subcategory: z.string().trim().max(80).optional(),
  images: z.array(z.string().trim().max(2000).refine(value => /^https:\/\/[^\s]+$|^\/(?![/\\])[^\s\\]+$/i.test(value))).max(10).optional(),
  sizes: z.array(z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL'])).max(20).transform(values => [...new Set(values)]).optional(),
  stock: z.number().int().min(0).max(1000000).optional(),
  active: z.boolean().optional(),
  featured: z.boolean().optional(),
  status: z.enum(['active', 'draft']).optional(),
});
const orderBy = {
  newest: { createdAt: 'desc' }, oldest: { createdAt: 'asc' }, 'name-asc': { name: 'asc' },
  'price-asc': { price: 'asc' }, 'price-desc': { price: 'desc' },
  'stock-asc': { stock: 'asc' }, 'stock-desc': { stock: 'desc' },
};

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function inputFor(body, partial = false) {
  const { status, ...data } = (partial ? productFields.partial() : productFields).parse(body);
  if (status) data.active = status === 'active';
  if (!Object.keys(data).length) throw httpError(400, 'Provide at least one product field.');
  return data;
}

function checkPrice(data, current = {}) {
  const mrp = Object.hasOwn(data, 'originalPrice') ? data.originalPrice : current.originalPrice;
  if (mrp != null && Number(mrp) < Number(data.price ?? current.price)) {
    throw httpError(400, 'Original price cannot be lower than the selling price.');
  }
}

function movement(tx, product, previousStock, reason, email) {
  return tx.inventoryMovement.create({ data: {
    productId: product.id, change: product.stock - previousStock, previousStock,
    newStock: product.stock, reason, adminEmail: email,
  } });
}

async function insertProduct(tx, data, user, reason) {
  checkPrice(data);
  const product = await tx.product.create({ data: { images: [], sizes: [], ...data } });
  if (product.stock) await movement(tx, product, 0, reason, user.email);
  await audit(tx, user.id, 'product.create', product.id);
  return product;
}

function filters(query) {
  const q = String(query.q || '').trim().slice(0, 100);
  return {
    ...productWhere,
    ...(q ? { OR: ['name', 'slug', 'sku', 'category', 'subcategory'].map(field => ({
      [field]: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' },
    })) } : {}),
    ...(query.category ? { category: { equals: String(query.category).slice(0, 80), mode: 'insensitive' } } : {}),
    ...(['active', 'draft'].includes(query.status) ? { active: query.status === 'active' } : {}),
  };
}

function escapeCsv(value) {
  const text = Array.isArray(value) ? value.join('|') : String(value ?? '');
  return '"' + (/^[\s]*[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
}

export const admin = Router();

async function listProducts(query) {
  const page = Math.max(1, Math.min(10000, parseInt(query.page, 10) || 1));
  const pageSize = Math.max(1, Math.min(100, parseInt(query.pageSize, 10) || 20));
  const where = filters(query);
  const order = Object.hasOwn(orderBy, query.sort) ? orderBy[query.sort] : orderBy.newest;
  const [products, total] = await Promise.all([
    db.product.findMany({ where, orderBy: [order, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
    db.product.count({ where }),
  ]);
  return { products: products.map(productJson), total, page, pageSize };
}

admin.get('/products', permit('products.view'), async (req, res) => res.json(await listProducts(req.query)));

admin.get('/products/export', permit('products.export'), async (req, res) => {
  const fields = ['name', 'slug', 'sku', 'category', 'subcategory', 'price', 'originalPrice', 'stock', 'status', 'featured', 'sizes', 'images', 'description'];
  const where = filters(req.query);
  await audit(db, req.user.id, 'product.export');
  res.type('text/csv').attachment('vimora-products.csv').write(fields.join(',') + '\r\n');
  let cursor;
  do {
    const products = await db.product.findMany({ where, orderBy: { id: 'asc' }, take: 500, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    for (const row of products) {
      const product = { ...productJson(row), status: row.active ? 'active' : 'draft' };
      if (!res.write(fields.map(field => escapeCsv(product[field])).join(',') + '\r\n')) {
        await new Promise(resolve => {
          const resume = () => { res.off('drain', resume); res.off('close', resume); resolve(); };
          res.once('drain', resume);
          res.once('close', resume);
          if (res.destroyed) resume();
        });
      }
      if (res.destroyed) return;
    }
    cursor = products.length === 500 ? products.at(-1).id : null;
  } while (cursor);
  res.end();
});

admin.post('/products', permit('products.create'), async (req, res) => {
  const data = inputFor(req.body);
  const product = await db.$transaction(tx => insertProduct(tx, data, req.user, 'Initial product stock'));
  res.status(201).json(productJson(product));
});

admin.post('/products/import', permit('products.create'), async (req, res) => {
  const { products } = z.object({ products: z.array(productFields).min(1).max(100) }).parse(req.body);
  const rows = products.map(({ status, ...data }) => status ? { ...data, active: status === 'active' } : data);
  if (new Set(rows.map(row => row.slug)).size !== rows.length) throw httpError(400, 'Duplicate slugs in import file.');
  const created = await db.$transaction(async tx => {
    let count = 0;
    for (const row of rows.sort((a, b) => a.slug.localeCompare(b.slug))) {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${row.slug}))::text`;
      if (await tx.product.findUnique({ where: { slug: row.slug }, select: { id: true } })) continue;
      await insertProduct(tx, row, req.user, 'Initial stock from CSV import');
      count++;
    }
    return count;
  }, { timeout: 20000 });
  res.status(201).json({ created, skipped: rows.length - created });
});

admin.post('/products/bulk-status', permit('products.update'), async (req, res) => {
  const { ids, active } = z.object({ ids: z.array(z.string().min(1).max(80)).min(1).max(50), active: z.boolean() }).parse(req.body);
  const result = await db.$transaction(async tx => {
    const rows = await tx.product.findMany({ where: { id: { in: [...new Set(ids)] }, ...productWhere }, select: { id: true } });
    const updated = await tx.product.updateMany({ where: { id: { in: rows.map(row => row.id) }, ...productWhere }, data: { active } });
    await tx.auditLog.createMany({ data: rows.map(({ id }) => ({ actorId: req.user.id, action: active ? 'product.publish' : 'product.unpublish', target: id })) });
    return updated;
  });
  res.json({ updated: result.count });
});

admin.post('/products/:id/duplicate', permit('products.create'), async (req, res) => {
  const original = await db.product.findFirst({ where: { id: req.params.id, ...productWhere } });
  if (!original) throw httpError(404, 'Product not found.');
  const { name, slug, description, category, subcategory, price, originalPrice, images, sizes } = original;
  const copy = await db.$transaction(tx => insertProduct(tx, {
    name: name.slice(0, 151) + ' (copy)', slug: slug.slice(0, 165).replace(/-+$/, '') + '-' + randomUUID().slice(0, 8),
    description, category, subcategory, price, originalPrice, images, sizes, active: false,
  }, req.user, 'Product duplicated'));
  res.status(201).json(productJson(copy));
});

admin.get('/products/:id/inventory-history', permit('products.view'), async (req, res) => {
  const rows = await db.inventoryMovement.findMany({ where: { OR: [{ productId: req.params.id }, { legacyProductId: req.params.id }] }, orderBy: { createdAt: 'desc' }, take: 100 });
  res.json(rows.map(row => ({ ...row, _id: row.id })));
});

admin.patch('/products/:id', permit('products.update'), async (req, res) => {
  const data = inputFor(req.body, true);
  const product = await db.$transaction(async tx => {
    const previous = await lockedProduct(tx, req.params.id);
    if (!previous) throw httpError(404, 'Product not found.');
    checkPrice(data, previous);
    const updated = await tx.product.update({ where: { id: previous.id }, data });
    if (updated.stock !== previous.stock) await movement(tx, updated, previous.stock, 'Stock changed during product edit', req.user.email);
    await audit(tx, req.user.id, 'product.update', previous.id);
    return updated;
  });
  res.json(productJson(product));
});

admin.post('/products/:id/stock', permit('products.update'), async (req, res) => {
  const { change, reason } = z.object({
    change: z.number().int().min(-1000000).max(1000000).refine(value => value !== 0),
    reason: z.string().trim().min(1).max(240),
  }).parse(req.body);
  const product = await db.$transaction(async tx => {
    const previous = await lockedProduct(tx, req.params.id);
    if (!previous) throw httpError(404, 'Product not found.');
    const stock = previous.stock + change;
    if (stock < 0 || stock > 1000000) throw httpError(409, 'The adjustment exceeds stock limits.');
    const updated = await tx.product.update({ where: { id: previous.id }, data: { stock } });
    await movement(tx, updated, previous.stock, reason, req.user.email);
    await audit(tx, req.user.id, 'product.stock', previous.id);
    return updated;
  });
  res.json(productJson(product));
});

admin.delete('/products/:id', permit('products.delete'), async (req, res) => {
  await db.$transaction(async tx => {
    const product = await lockedProduct(tx, req.params.id);
    if (!product) throw httpError(404, 'Product not found.');
    if (await tx.orderItem.findFirst({ where: { productId: product.id }, select: { id: true } })) {
      throw httpError(409, 'An order references this product. Deactivate it to preserve order history.');
    }
    await tx.inventoryMovement.updateMany({
      where: { productId: product.id }, data: { productId: null, legacyProductId: product.id },
    });
    await tx.product.delete({ where: { id: product.id } });
    await audit(tx, req.user.id, 'product.delete', product.id);
  });
  res.json({ ok: true });
});

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
function filterDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return '';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : '';
}

function orderFilters(query) {
  return {
    q: typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '',
    payment: ['pending', 'paid', 'failed', 'cancelled'].includes(query.payment) ? query.payment : '',
    fulfilment: fulfilmentStages.includes(query.fulfilment) ? query.fulfilment : '',
    from: filterDate(query.from), to: filterDate(query.to),
  };
}

function orderWhere(filter) {
  const q = filter.q.replace(/[\\%_]/g, '\\$&');
  return {
    ...(filter.payment ? { paymentStatus: filter.payment } : {}),
    ...(filter.fulfilment ? { fulfilmentStatus: filter.fulfilment } : {}),
    ...(filter.from || filter.to ? { createdAt: {
      ...(filter.from ? { gte: new Date(filter.from + 'T00:00:00Z') } : {}),
      ...(filter.to ? { lt: new Date(Date.parse(filter.to + 'T00:00:00Z') + 86_400_000) } : {}),
    } } : {}),
    ...(q ? { OR: [
      { id: { endsWith: q, mode: 'insensitive' } },
      { customer: { is: { OR: ['name', 'email', 'phone'].map(field => ({ [field]: { contains: q, mode: 'insensitive' } })) } } },
    ] } : {}),
  };
}

async function listOrders(query, summary = false) {
  const before = typeof query.before === 'string' ? query.before.slice(0, 100) : null;
  const after = typeof query.cursor === 'string' ? query.cursor.slice(0, 100) : null;
  const filter = orderFilters(query);
  const where = orderWhere(filter);
  const direction = before ? 'asc' : 'desc';
  const cursor = before || after;
  const orders = await db.order.findMany({
    where,
    ...(summary ? { select: {
      id: true, amount: true, paymentStatus: true, fulfilmentStatus: true, status: true, createdAt: true, stockReview: true,
      customer: { select: { name: true, email: true } },
    } } : { include: orderDetails }),
    orderBy: [{ createdAt: direction }, { id: direction }], take: 51,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const rows = orders.slice(0, 50);
  if (before) rows.reverse();
  return {
    orders: rows.map(orderJson),
    nextCursor: rows.length && (before || orders.length > 50) ? rows.at(-1).id : null,
    previousCursor: rows.length && (after || (before && orders.length > 50)) ? rows[0].id : null,
  };
}

admin.get('/orders', permit('orders.view'), async (req, res) => res.json(await listOrders(req.query)));
admin.get('/orders/:id', permit('orders.view'), async (req, res) => {
  const order = await db.order.findUniqueOrThrow({ where: { id: req.params.id }, include: { ...orderDetails, events: { orderBy: { createdAt: 'asc' }, take: 60 }, requests: true } });
  res.json(orderJson(order));
});

admin.post('/orders/:id/allocate-stock', permit('orders.update'), async (req, res) => {
  const id = req.params.id;
  await db.$transaction(async tx => {
    const order = await lockOrder(tx, id);
    if (!order || order.paymentStatus !== 'paid') throw httpError(404, 'Captured order not found.');
    if (!order.stockReview) return;
    if (!await allocateOrderStock(tx, order, req.user.email, `Stock review for ${order.id}`)) {
      throw httpError(409, 'Some items still have insufficient stock. Adjust inventory before trying again.');
    }
    await tx.order.update({ where: { id }, data: { stockReview: false } });
    await audit(tx, req.user.id, 'order.stock_allocated', id);
  });
  res.json({ ok: true });
});

admin.patch('/orders/:id/fulfilment', permit('orders.update'), async (req, res) => {
  const { fulfilmentStatus, trackingReference, courier, estimatedDelivery } = z.object({
    fulfilmentStatus: z.enum(fulfilmentStages),
    courier: z.string().trim().max(100).nullable().optional(),
    estimatedDelivery: z.iso.date().nullable().optional(),
    trackingReference: z.string().trim().max(100).nullable(),
  }).parse(req.body);
  await db.$transaction(async tx => {
    const order = await lockOrder(tx, req.params.id);
    if (!order) throw httpError(404, 'Order not found.');
    if (order.paymentStatus !== 'paid' || order.stockReview) throw httpError(409, 'Allocate stock and confirm payment before updating fulfilment.');
    const change = fulfilmentStages.indexOf(fulfilmentStatus) - fulfilmentStages.indexOf(order.fulfilmentStatus);
    if (change < 0 || change > 1) throw httpError(409, 'Advance fulfilment one step at a time.');
    await tx.order.update({ where: { id: order.id }, data: { fulfilmentStatus, trackingReference, courier, estimatedDelivery: estimatedDelivery === undefined ? undefined : estimatedDelivery && new Date(estimatedDelivery + 'T00:00:00Z') } });
    if (change === 1) await appendOrderEvent(tx, order.id, fulfilmentStatus);
    await audit(tx, req.user.id, 'order.fulfilment', order.id);
  });
  res.json({ ok: true });
});

admin.patch('/orders/:id/requests/:kind', permit('orders.update'), async (req, res) => {
  const kind = z.enum(['return', 'cancellation']).parse(req.params.kind);
  const { state } = z.object({ state: z.enum(['approved', 'rejected']) }).parse(req.body);
  if (kind === 'cancellation' && state === 'approved') throw httpError(409, 'A paid cancellation requires a verified provider refund.');
  await db.$transaction(async tx => {
    const changed = await tx.orderRequest.updateMany({ where: { orderId: req.params.id, kind, state: 'pending' }, data: { state } });
    if (!changed.count) throw httpError(409, 'This request is no longer pending.');
    await appendOrderEvent(tx, req.params.id, kind + '_' + state);
    await audit(tx, req.user.id, 'order.' + kind + '_' + state, req.params.id);
  });
  res.json({ ok: true });
});

function series(unit, format, since) {
  return db.$queryRaw`SELECT to_char(date_trunc(${unit}, "createdAt"), ${format}) AS "_id",
    sum(amount) AS sales, count(*)::int AS orders FROM "Order"
    WHERE "paymentStatus" = 'paid' AND "createdAt" >= ${since}
    GROUP BY 1 ORDER BY 1`;
}

let dashboardCache;
let dashboardInFlight;
let dashboardRevision = 0;

export function invalidateDashboard() {
  dashboardRevision++;
  dashboardCache = null;
  dashboardInFlight = null;
}

async function loadDashboard() {
  const [row] = await db.$queryRaw`
    WITH product_stats AS (
      SELECT count(*)::int AS total, count(*) FILTER (WHERE active AND stock <= 5)::int AS low
      FROM "Product" WHERE "deletedAt" IS NULL
    ), order_stats AS (
      SELECT count(*)::int AS total, count(*) FILTER (WHERE "paymentStatus" = 'paid')::int AS paid,
        count(*) FILTER (WHERE "paymentStatus" = 'pending')::int AS pending,
        count(*) FILTER (WHERE "fulfilmentStatus" = 'delivered')::int AS delivered,
        count(*) FILTER (WHERE "paymentStatus" = 'cancelled')::int AS cancelled,
        coalesce(sum(amount) FILTER (WHERE "paymentStatus" = 'paid'), 0) AS revenue
      FROM "Order"
    ), paid_recent AS (
      SELECT "createdAt", amount FROM "Order"
      WHERE "paymentStatus" = 'paid' AND "createdAt" >= date_trunc('month', now() AT TIME ZONE 'UTC') - interval '11 months'
    ), trend AS (
      SELECT period, to_char(bucket, CASE period WHEN 'daily' THEN 'YYYY-MM-DD' WHEN 'weekly' THEN 'IYYY-"W"IW' ELSE 'YYYY-MM' END) AS "_id",
        sum(amount)::text AS sales, count(*)::int AS orders
      FROM paid_recent
      CROSS JOIN LATERAL (VALUES
        ('daily', date_trunc('day', "createdAt"), "createdAt" >= date_trunc('day', now() AT TIME ZONE 'UTC') - interval '6 days'),
        ('weekly', date_trunc('week', "createdAt"), "createdAt" >= date_trunc('day', now() AT TIME ZONE 'UTC') - interval '55 days'),
        ('monthly', date_trunc('month', "createdAt"), true)
      ) AS times(period, bucket, include)
      WHERE include GROUP BY period, bucket
    )
    SELECT jsonb_build_object(
      'totalProducts', product_stats.total, 'lowStockProducts', product_stats.low,
      'totalOrders', order_stats.total, 'totalSales', order_stats.paid, 'pendingOrders', order_stats.pending, 'totalRevenue', order_stats.revenue, 'deliveredOrders', order_stats.delivered, 'cancelledPayments', order_stats.cancelled,
      'openOrderRequests', (SELECT count(*)::int FROM "OrderRequest" WHERE state = 'pending'),
      'totalCustomers', (SELECT count(DISTINCT u.id)::int FROM "User" u JOIN "UserRole" ur ON ur."userId" = u.id JOIN "Role" r ON r.id = ur."roleId" WHERE u."deletedAt" IS NULL AND r.name = 'User')
    ) AS stats,
    (SELECT coalesce(jsonb_object_agg(period, series), '{}'::jsonb) FROM (
      SELECT period, jsonb_agg(jsonb_build_object('_id', "_id", 'sales', sales, 'orders', orders) ORDER BY "_id") AS series
      FROM trend GROUP BY period
    ) t) AS sales,
    (SELECT coalesce(jsonb_agg(to_jsonb(stock) ORDER BY stock.stock, stock.id), '[]'::jsonb) FROM (
      SELECT id, id AS "_id", name, slug, stock, category FROM "Product" WHERE "deletedAt" IS NULL AND active AND stock <= 5
      ORDER BY stock, id LIMIT 10
    ) stock) AS "lowStock",
    (SELECT coalesce(jsonb_agg(to_jsonb(sellers) ORDER BY sellers.quantity DESC, sellers.name), '[]'::jsonb) FROM (
      SELECT i."productId" AS "_id", p.name, sum(i.qty)::int AS quantity, sum(i.qty * i.price)::text AS revenue
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" JOIN "Product" p ON p.id = i."productId"
      WHERE o."paymentStatus" = 'paid' GROUP BY i."productId", p.name ORDER BY quantity DESC, p.name LIMIT 5
    ) sellers) AS "bestSelling",
    (SELECT coalesce(jsonb_agg(to_jsonb(orders) ORDER BY orders."createdAt" DESC, orders.id DESC), '[]'::jsonb) FROM (
      SELECT id, id AS "_id", amount, currency, status, "paymentStatus", "fulfilmentStatus", "createdAt"
      FROM "Order" ORDER BY "createdAt" DESC, id DESC LIMIT 6
    ) orders) AS "recentOrders"
    FROM product_stats CROSS JOIN order_stats
  `;
  return { ...row, sales: { daily: [], weekly: [], monthly: [], ...row.sales }, customerMetricsAvailable: true, fulfilmentMetricsAvailable: true };
}

function dashboardMetrics() {
  if (dashboardCache?.expiresAt > Date.now()) return Promise.resolve(dashboardCache.data);
  if (dashboardInFlight) return dashboardInFlight;
  const revision = dashboardRevision;
  const task = loadDashboard().then(data => {
    if (revision === dashboardRevision) dashboardCache = { data, expiresAt: Date.now() + 2_000 };
    return data;
  }).finally(() => {
    if (dashboardInFlight === task) dashboardInFlight = null;
  });
  dashboardInFlight = task;
  return task;
}

admin.get('/dashboard', permit('dashboard.view'), async (req, res) => res.json(await dashboardMetrics()));

const tabs = [
  { key: 'Overview', permission: 'dashboard.view' },
  { key: 'Products', permission: 'products.view' },
  { key: 'Orders', permission: 'orders.view' },
  { key: 'Analytics', permission: 'dashboard.view' },
];

export function renderAdmin(req) {
  if (!req.user) return req.inertia('Admin');
  const availableTabs = tabs.filter(({ permission }) => req.user.permissions.includes(permission));
  const tab = req.query.tab ? availableTabs.find(option => option.key === req.query.tab) : availableTabs[0];
  if (!tab) return req.inertia('Error', { status: 403 }, 403);
  const productFilters = {
    q: typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '',
    status: ['active', 'draft'].includes(req.query.status) ? req.query.status : 'all',
    sort: Object.hasOwn(orderBy, req.query.sort) ? req.query.sort : 'newest',
    category: typeof req.query.category === 'string' ? req.query.category.slice(0, 80) : '',
    pageSize: [10, 20, 50].includes(Number(req.query.pageSize)) ? Number(req.query.pageSize) : 10,
  };
  return req.inertia('Admin', {
    tab: tab.key, tabs: availableTabs.map(option => option.key), productFilters,
    orderFilters: tab.key === 'Orders' ? orderFilters(req.query) : null,
    insightDays: [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30,
    insights: tab.key === 'Analytics' ? () => storeInsights([7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30) : null,
    categoryOptions: tab.key === 'Products' ? () => db.storeCategory.findMany({ select: { key: true, label: true }, orderBy: { label: 'asc' }, take: 60 }) : null,
    listing: tab.key === 'Products' ? () => listProducts({ ...req.query, ...productFilters }) : null,
    orderList: tab.key === 'Orders' ? () => listOrders(req.query, true) : null,
    dashboard: ['Overview', 'Analytics'].includes(tab.key) ? dashboardMetrics : null,
  });
}

admin.get('/reports/sales.xlsx', permit('reports.export'), async (req, res) => {
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const sales = await series('month', 'YYYY-MM', since);
  const rows = [
    ['Month (UTC)', 'Captured orders', 'Collected INR'].map(value => ({ value, fontWeight: 'bold' })),
    ...sales.map(row => [{ value: row._id }, { value: row.orders }, { value: Number(row.sales), format: '#,##0.00' }]),
  ];
  const workbook = await writeExcelFile(rows).toBuffer();
  await audit(db, req.user.id, 'report.sales_export');
  res.attachment('vimora-paid-sales.xlsx').send(workbook);
});

admin.get('/reports/orders.xlsx', permit('orders.view'), permit('reports.export'), async (req, res) => {
  const orders = await db.order.findMany({
    where: orderWhere(orderFilters(req.query)), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5001,
    select: { id: true, createdAt: true, amount: true, paymentStatus: true, fulfilmentStatus: true, couponCode: true, discountPaise: true },
  });
  if (orders.length > 5000) return res.status(400).json({ message: 'Narrow the date range to export up to 5,000 orders.' });
  const rows = [
    ['Order', 'Placed (UTC)', 'Total (INR)', 'Payment', 'Fulfilment', 'Coupon', 'Discount (INR)'].map(value => ({ value, fontWeight: 'bold' })),
    ...orders.map(order => [order.id, order.createdAt.toISOString(), Number(order.amount), order.paymentStatus || '',
      order.fulfilmentStatus, order.couponCode || '', order.discountPaise / 100].map(value => ({ value }))),
  ];
  const workbook = await writeExcelFile(rows).toBuffer();
  await audit(db, req.user.id, 'report.orders_export');
  return res.attachment('vimora-orders.xlsx').send(workbook);
});
