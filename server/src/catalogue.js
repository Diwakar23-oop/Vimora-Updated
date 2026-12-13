import { Prisma } from '@prisma/client';
import { db, productJson } from './db.js';

const modes = {
  featured: Prisma.sql`p.featured DESC, p."createdAt" DESC`,
  newest: Prisma.sql`p."createdAt" DESC`,
  'price-low': Prisma.sql`p.price ASC`,
  'price-high': Prisma.sql`p.price DESC`,
  bestsellers: Prisma.sql`sales DESC`,
  trending: Prisma.sql`recent DESC`,
};

export async function catalogue({ sort, category, subcategory, collectionSlug, search, slug, page = 1, limit = 24, ids, sold = false } = {}) {
  const conditions = [Prisma.sql`p.active AND p."deletedAt" IS NULL`];
  if (category && category !== 'ALL') conditions.push(Prisma.sql`UPPER(p.category) = ${category.toUpperCase()}`);
  if (subcategory) conditions.push(Prisma.sql`lower(p.subcategory) = lower(${subcategory})`);
  if (collectionSlug) conditions.push(Prisma.sql`EXISTS (
    SELECT 1 FROM "CollectionProduct" cp JOIN "StoreCollection" c ON c.id = cp."collectionId"
    WHERE cp."productId" = p.id AND c.slug = ${collectionSlug} AND c.active
  )`);
  if (slug) conditions.push(Prisma.sql`p.slug = ${slug}`);
  if (search) {
    const term = '%' + search.replace(/[\\%_]/g, '\\$&') + '%';
    conditions.push(Prisma.sql`lower(p.name || ' ' || p.slug || ' ' || coalesce(p.description, '') || ' ' ||
      coalesce(p.category, '') || ' ' || coalesce(p.subcategory, '') || ' ' || coalesce(p.sku, '')) LIKE lower(${term})`);
  }
  if (ids) {
    if (!ids.length) return { products: [], hasMore: false };
    conditions.push(Prisma.sql`p.id IN (${Prisma.join(ids)})`);
  }
  const ranked = sort === 'bestsellers' || sort === 'trending';
  const order = Object.hasOwn(modes, sort) ? modes[sort] : modes.featured;
  const salesJoin = Prisma.sql`LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(i.qty), 0)::int AS sales,
      COALESCE(SUM(i.qty) FILTER (WHERE o."createdAt" >= (now() AT TIME ZONE 'UTC') - interval '30 days'), 0)::int AS recent
    FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
    WHERE i."productId" = p.id AND o."paymentStatus" = 'paid'
  ) stats ON true`;
  const where = Prisma.join(conditions, ' AND ');
  const rows = ranked
    ? await db.$queryRaw`SELECT p.*, stats.sales, stats.recent FROM "Product" p ${salesJoin}
        WHERE ${where} ${sold ? (sort === 'trending' ? Prisma.sql`AND stats.recent > 0` : Prisma.sql`AND stats.sales > 0`) : Prisma.empty}
        ORDER BY ${order}, p.id LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`
    : await db.$queryRaw`SELECT p.*, stats.sales, stats.recent FROM (
        SELECT p.* FROM "Product" p WHERE ${where} ORDER BY ${order}, p.id
        LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}
      ) p ${salesJoin} ORDER BY ${order}, p.id`;
  return {
    products: rows.slice(0, limit).map(({ sales, recent, ...row }) => ({
      ...productJson(row), soldCount: sales, recentSoldCount: recent,
    })),
    hasMore: rows.length > limit,
  };
}

export async function findPublicProduct(slug) {
  const { products } = await catalogue({ slug, limit: 1 });
  return products[0] || null;
}
