import { z } from 'zod';
import { db } from './db.js';

const trafficInput = z.object({
  id: z.string().uuid(),
  visitor: z.string().uuid(),
  screen: z.enum(['home', 'catalogue', 'product']),
  productId: z.string().min(1).max(100).optional(),
}).refine(value => (value.screen === 'product') === Boolean(value.productId));

export async function recordStoreView(req, res) {
  const { id, visitor, screen, productId } = trafficInput.parse(req.body);
  if (productId) {
    const exists = await db.product.findFirst({ where: { id: productId, active: true, deletedAt: null }, select: { id: true } });
    if (!exists) return res.sendStatus(204);
  }
  await db.storeView.createMany({ data: [{ id, visitor, screen, productId }], skipDuplicates: true });
  res.sendStatus(204);
}

export async function storeInsights(days) {
  const [result] = await db.$queryRaw`
    WITH bounds AS (
      SELECT date_trunc('day', now() AT TIME ZONE 'UTC') - (${days}::int - 1) * interval '1 day' AS since,
        date_trunc('day', now() AT TIME ZONE 'UTC') AS today
    ), view_days AS (
      SELECT date_trunc('day', "createdAt") AS day,
        count(DISTINCT visitor)::int AS visitors,
        count(*)::int AS views, count(*) FILTER (WHERE screen = 'product')::int AS "productViews"
      FROM "StoreView", bounds WHERE "createdAt" >= bounds.since GROUP BY 1
    ), enquiry_days AS (
      SELECT date_trunc('day', "createdAt") AS day, count(*)::int AS enquiries
      FROM "Enquiry", bounds WHERE "createdAt" >= bounds.since GROUP BY 1
    ), order_days AS (
      SELECT date_trunc('day', "createdAt") AS day, count(*)::int AS orders,
        count(*) FILTER (WHERE "paymentStatus" = 'paid')::int AS paid,
        count(*) FILTER (WHERE "fulfilmentStatus" = 'delivered')::int AS delivered
      FROM "Order", bounds WHERE "createdAt" >= bounds.since GROUP BY 1
    )
    SELECT coalesce((SELECT jsonb_agg(jsonb_build_object(
      'period', to_char(calendar.day, 'DD Mon'),
      'visitors', coalesce(v.visitors, 0), 'views', coalesce(v.views, 0),
      'productViews', coalesce(v."productViews", 0), 'enquiries', coalesce(e.enquiries, 0),
      'orders', coalesce(o.orders, 0), 'paid', coalesce(o.paid, 0), 'delivered', coalesce(o.delivered, 0)
    ) ORDER BY calendar.day)
    FROM bounds, LATERAL generate_series(bounds.since, bounds.today, interval '1 day') AS calendar(day)
    LEFT JOIN view_days v ON calendar.day = v.day
    LEFT JOIN enquiry_days e ON calendar.day = e.day
    LEFT JOIN order_days o ON calendar.day = o.day), '[]'::jsonb) AS daily,
    (SELECT count(DISTINCT visitor)::int FROM "StoreView", bounds WHERE "createdAt" >= bounds.since) AS visitors,
    (SELECT coalesce(jsonb_agg(to_jsonb(ranked) ORDER BY ranked.views DESC, ranked.name), '[]'::jsonb) FROM (
      SELECT p.id, p.name, count(*)::int AS views FROM "StoreView" v JOIN "Product" p ON p.id = v."productId"
      WHERE v."createdAt" >= (SELECT since FROM bounds)
      GROUP BY p.id ORDER BY views DESC, p.name LIMIT 8
    ) ranked) AS "popularProducts"
  `;
  return result;
}
