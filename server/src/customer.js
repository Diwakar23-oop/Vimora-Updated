import { Router } from 'express';
import { z } from 'zod';
import { audit, flash } from './auth.js';
import { db, orderJson } from './db.js';
import { lockOrder } from './order-stock.js';
import { publicPreferences } from './storefront.js';

export const fulfilmentStages = ['unfulfilled', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
export const appendOrderEvent = (tx, orderId, stage) => tx.orderEvent.create({ data: { orderId, stage } });
export const savedAddresses = userId => db.customerAddress.findMany({
  where: { userId }, omit: { userId: true, updatedAt: true }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: 30,
});
const addressInput = z.object({
  label: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254), phone: z.string().trim().regex(/^[0-9+()\- ]{10,20}$/)
    .refine(phone => /^\d{10,15}$/.test(phone.replace(/\D/g, ''))),
  address: z.string().trim().min(1).max(300), city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100), pincode: z.string().trim().regex(/^\d{6}$/),
});
const requestInput = z.object({ kind: z.enum(['return', 'cancellation']), reason: z.string().trim().min(5).max(1000) });
const selectOrder = {
  id: true, amount: true, currency: true, couponCode: true, discountPaise: true, status: true, paymentStatus: true, fulfilmentStatus: true, createdAt: true,
  trackingReference: true, courier: true, estimatedDelivery: true, stockReview: true,
  customer: { select: { name: true, address: true, city: true, state: true, pincode: true } },
  events: { select: { stage: true, createdAt: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 60 },
  requests: { select: { kind: true, reason: true, state: true, createdAt: true } },
  items: { select: { id: true, name: true, price: true, qty: true, size: true, product: { select: { slug: true, images: true, active: true, deletedAt: true } } } },
};
function protect(req, res, next) {
  if (req.user) return next();
  return res.redirect(303, '/account?next=' + encodeURIComponent(req.originalUrl));
}
function customerPage(req, component, props = {}) {
  return req.inertia(component, { ...props, storefrontPreferences: publicPreferences });
}
const errorPage = (req, status = 404) => req.inertia('Error', { status }, status);

export function customerPages() {
  const router = Router();
  router.get('/checkout', req => customerPage(req, 'Store', { screen: 'Checkout', ...(req.user && { addresses: () => savedAddresses(req.user.id) }) }));
  router.get('/checkout/confirmation/:id', async req => {
    const owner = req.user?.id;
    const guest = req.session.confirmedOrderId === req.params.id;
    if (!owner && !guest) return errorPage(req);
    const order = await db.order.findFirst({
      where: { id: req.params.id, paymentStatus: 'paid', OR: [
        ...(owner ? [{ customerId: owner }] : []), ...(guest ? [{ customerId: null }] : []),
      ] },
      select: { id: true, amount: true, currency: true, createdAt: true, stockReview: true, customerId: true },
    });
    if (!order) return errorPage(req);
    const { customerId, ...receipt } = order;
    return customerPage(req, 'OrderConfirmation', { receipt: { ...receipt, amount: Number(receipt.amount), hasAccount: Boolean(customerId) } });
  });

  router.use(['/account/orders', '/account/addresses', '/account/notifications'], protect);
  router.get('/account/orders', async req => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const stage = fulfilmentStages.includes(req.query.stage) ? req.query.stage : '';
    const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const rows = await db.order.findMany({
      where: { customerId: req.user.id, ...(stage && { fulfilmentStatus: stage }),
        ...(q && { OR: [{ id: { endsWith: escaped, mode: 'insensitive' } }, { items: { some: { name: { contains: escaped, mode: 'insensitive' } } } }] }) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 20, take: 21,
      select: { id: true, amount: true, currency: true, createdAt: true, paymentStatus: true, fulfilmentStatus: true,
        items: { select: { id: true, name: true, qty: true, size: true, product: { select: { images: true } } } } },
    });
    return customerPage(req, 'CustomerOrders', { orders: rows.slice(0, 20).map(orderJson), q, stage, page, hasMore: rows.length > 20 });
  });

  for (const [suffix, component] of [['', 'CustomerOrder'], ['/tracking', 'CustomerTracking'], ['/receipt', 'OrderReceipt']]) {
    router.get('/account/orders/:id' + suffix, async req => {
      const order = await db.order.findFirst({
        where: { id: req.params.id, customerId: req.user.id, ...(suffix === '/receipt' && { paymentStatus: 'paid' }) },
        select: selectOrder,
      });
      return order ? customerPage(req, component, { order: orderJson(order) }) : errorPage(req);
    });
  }

  router.post('/account/orders/:id/requests', async req => {
    const { kind, reason } = requestInput.parse(req.body);
    const path = '/account/orders/' + encodeURIComponent(req.params.id);
    const result = await db.$transaction(async tx => {
      const order = await lockOrder(tx, req.params.id);
      if (!order || order.customerId !== req.user.id) return 404;
      const eligible = order.paymentStatus === 'paid' && (kind === 'return' ? order.fulfilmentStatus === 'delivered' :
        ['unfulfilled', 'processing', 'packed'].includes(order.fulfilmentStatus));
      if (!eligible) return 409;
      const added = await tx.orderRequest.createMany({ data: { orderId: order.id, kind, reason }, skipDuplicates: true });
      if (!added.count) return 409;
      await appendOrderEvent(tx, order.id, kind + '_requested');
      await audit(tx, req.user.id, 'order.' + kind + '_requested', order.id);
      return 201;
    });
    if (result === 404) return errorPage(req);
    return result === 201 ? flash(req, path, 'Request sent for review.') :
      flash(req, path, null, { request: 'This order is ineligible or already has a request of this type.' });
  });

  router.get('/account/notifications', req => customerPage(req, 'CustomerNotifications', {
    notifications: () => db.orderEvent.findMany({
      where: { order: { customerId: req.user.id } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50,
      select: { id: true, stage: true, createdAt: true, orderId: true },
    }),
  }));

  router.get('/account/addresses', req => customerPage(req, 'CustomerAddresses', { addresses: () => savedAddresses(req.user.id) }));

  router.post('/account/addresses', async req => {
    const input = addressInput.safeParse(req.body);
    if (!input.success) return flash(req, '/account/addresses', null, { address: 'Enter a complete address, valid email, phone and six-digit PIN.' });
    const saved = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${req.user.id} FOR UPDATE`;
      if (await tx.customerAddress.count({ where: { userId: req.user.id } }) >= 30) return false;
      await tx.customerAddress.create({ data: { ...input.data, userId: req.user.id } });
      return true;
    });
    return saved ? flash(req, '/account/addresses', 'Address saved.') :
      flash(req, '/account/addresses', null, { address: 'You can save up to 30 addresses.' });
  });

  router.patch('/account/addresses/:id', async req => {
    const input = addressInput.safeParse(req.body);
    if (!input.success) return flash(req, '/account/addresses', null, { address: 'Enter a complete address, valid email, phone and six-digit PIN.' });
    const result = await db.customerAddress.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: input.data });
    return result.count ? flash(req, '/account/addresses', 'Address updated.') : errorPage(req);
  });

  router.delete('/account/addresses/:id', async req => {
    const result = await db.customerAddress.deleteMany({ where: { id: req.params.id, userId: req.user.id } });
    return result.count ? flash(req, '/account/addresses', 'Address removed.') : errorPage(req);
  });
  return router;
}
