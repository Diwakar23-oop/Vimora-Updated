import { lockedProduct, orderDetails } from './db.js';

export async function lockOrder(tx, id) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
  return tx.order.findUnique({ where: { id }, include: orderDetails });
}

export async function allocateOrderStock(tx, order, adminEmail, reason) {
  const quantities = new Map();
  for (const item of order.items) {
    if (!item.productId) return false;
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.qty);
  }
  const updates = [];
  for (const [id, qty] of [...quantities].sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1)) {
    const product = await lockedProduct(tx, id);
    if (!product || product.stock < qty) return false;
    updates.push({ id, qty, before: product.stock });
  }
  for (const { id, qty, before } of updates) {
    await tx.product.update({ where: { id }, data: { stock: { decrement: qty } } });
    await tx.inventoryMovement.create({ data: {
      productId: id, change: -qty, previousStock: before, newStock: before - qty, adminEmail, reason,
    } });
  }
  return true;
}
