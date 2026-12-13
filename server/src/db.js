import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;
const schema = connectionString ? new URL(connectionString).searchParams.get('schema') : null;
const adapter = new PrismaPg({
  connectionString,
  connectionTimeoutMillis: 5000,
  // Prisma qualifies model queries and PostgreSQL resolves raw SQL through search_path.
  ...(schema ? { options: `-c search_path="${schema.replace(/["\\]/g, '\\$&').replace(/\s/g, '\\$&')}"` } : {}),
}, schema ? { schema } : undefined);
export const db = new PrismaClient({ adapter });
export const productWhere = { deletedAt: null };
export const publicProductWhere = { active: true, ...productWhere };

export function productJson(row) {
  return { ...row, _id: row.id, price: Number(row.price), originalPrice: row.originalPrice == null ? null : Number(row.originalPrice) };
}

export function orderJson({ checkoutTokenHash: _checkoutTokenHash, items, customer, ...row }) {
  return {
    ...row, _id: row.id, amount: Number(row.amount),
    items: items?.map(item => ({ ...item, price: Number(item.price) })),
    customer,
  };
}

export const orderDetails = { items: true, customer: true };

export async function lockedProduct(tx, id) {
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE`;
  return tx.product.findFirst({ where: { id, ...productWhere } });
}
