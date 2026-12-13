import crypto from 'node:crypto';
import express from 'express';
import { db, lockedProduct, publicProductWhere } from './db.js';
import { allocateOrderStock, lockOrder } from './order-stock.js';
import Razorpay from 'razorpay';
import { appendOrderEvent } from './customer.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+()\-\s]{8,20}$/;
const PINCODE_PATTERN = /^\d{6}$/;

function isPlaceholder(value) {
  return /(?:replace[_ -]?me|placeholder|example|your[_ -]?.*(?:key|secret))/i.test(value || '');
}

export function getRazorpayConfigStatus() {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  const mode = (process.env.RAZORPAY_MODE || 'test').trim().toLowerCase();
  const expectedPrefix = mode === 'live' ? 'rzp_live_' : 'rzp_test_';
  return {
    mode,
    keyIdPresent: Boolean(keyId),
    keyIdMatchesMode: keyId.startsWith(expectedPrefix) && /^rzp_(?:test|live)_[A-Za-z0-9]+$/.test(keyId),
    keyIdIsPlaceholder: isPlaceholder(keyId),
    keySecretPresent: Boolean(keySecret),
    keySecretIsPlaceholder: isPlaceholder(keySecret)
  };
}

function createRazorpayClient() {
  const status = getRazorpayConfigStatus();
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;
  if (
    !['test', 'live'].includes(status.mode) ||
    !status.keyIdPresent || !status.keyIdMatchesMode || status.keyIdIsPlaceholder ||
    !status.keySecretPresent || status.keySecretIsPlaceholder
  ) {
    const error = new Error('Razorpay credentials are missing, contain example values, or do not match the configured mode.');
    error.code = 'RAZORPAY_CONFIG';
    throw error;
  }
  return new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET });
}

function logCheckoutError(event, error) {
  const rawCode = error?.error?.code || error?.code;
  const code = typeof rawCode === 'string' && /^[a-z0-9_]{1,80}$/i.test(rawCode) ? rawCode : null;
  console.error(JSON.stringify({ event, code, status: Number.isInteger(error?.statusCode) ? error.statusCode : null }));
}

function normalizeCustomer(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const customer = Object.fromEntries(
    ['name', 'email', 'phone', 'address', 'city', 'state', 'pincode']
      .map(field => [field, typeof value[field] === 'string' ? value[field].trim() : ''])
  );
  const digitCount = customer.phone.replace(/\D/g, '').length;
  if (
    !customer.name || customer.name.length > 120 ||
    !EMAIL_PATTERN.test(customer.email) || customer.email.length > 254 ||
    !PHONE_PATTERN.test(customer.phone) || digitCount < 10 || digitCount > 15 ||
    !customer.address || customer.address.length > 300 ||
    !customer.city || customer.city.length > 100 ||
    !customer.state || customer.state.length > 100 ||
    !PINCODE_PATTERN.test(customer.pincode)
  ) return null;
  return customer;
}

function digestCheckoutToken(token) {
  return crypto.createHash('sha256').update(token).digest();
}

function ownsCheckout(order, token) {
  if (
    typeof token !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(token) ||
    typeof order.checkoutTokenHash !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(order.checkoutTokenHash)
  ) return false;
  return crypto.timingSafeEqual(
    digestCheckoutToken(token),
    Buffer.from(order.checkoutTokenHash, 'hex')
  );
}

function validPaymentId(value) {
  return typeof value === 'string' && /^pay_[a-zA-Z0-9]+$/.test(value);
}

const checkoutError = (status, message) => Object.assign(new Error(message), { status });
const couponCode = value => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^[a-z0-9-]{3,24}$/i.test(value.trim())) throw checkoutError(400, 'Enter a valid coupon code.');
  return value.trim().toUpperCase();
};

async function validateCart(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) throw checkoutError(400, 'Choose 1 to 20 cart items.');
  const seenItems = new Set();
  const verifiedItems = [];
  let totalPaise = 0;

  const requested = items.map(item => item?.productId).filter(id => typeof id === 'string' && id.length <= 100);
  const rows = await db.product.findMany({ where: {
    ...publicProductWhere, OR: [{ id: { in: requested } }, { slug: { in: requested } }],
  } });
  const byId = new Map(rows.map(row => [row.id, row]));
  const bySlug = new Map(rows.map(row => [row.slug, row]));
  const quantities = new Map();
  for (const item of items) {
    if (
      !item || typeof item !== 'object' ||
      typeof item.productId !== 'string' || item.productId.length > 100 ||
      typeof item.size !== 'string' || !item.size.trim() || item.size.length > 30 ||
      !Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > 10
    ) {
      throw checkoutError(400, 'The cart contains an invalid product or quantity.');
    }

    const product = byId.get(item.productId) || bySlug.get(item.productId);
    if (
      !product || !product.active ||
      !Array.isArray(product.sizes) || !product.sizes.includes(item.size) ||
      !Number.isSafeInteger(product.stock) || product.stock < item.qty ||
      !Number.isFinite(Number(product.price)) || product.price <= 0
    ) {
      throw checkoutError(400, `Unavailable product, size, or stock: ${item.productId}`);
    }

    const itemKey = `${product.id}:${item.size}`;
    if (seenItems.has(itemKey)) {
      throw checkoutError(400, 'The cart contains a duplicate product and size.');
    }
    seenItems.add(itemKey);
    const quantity = (quantities.get(product.id) || 0) + item.qty;
    if (quantity > product.stock) throw checkoutError(400, 'The combined quantity exceeds available stock.');
    quantities.set(product.id, quantity);

    const unitPricePaise = Math.round(product.price * 100);
    const lineTotalPaise = unitPricePaise * item.qty;
    if (!Number.isSafeInteger(lineTotalPaise) || !Number.isSafeInteger(totalPaise + lineTotalPaise)) {
      throw checkoutError(400, 'The cart total is outside the supported payment range.');
    }
    totalPaise += lineTotalPaise;
    verifiedItems.push({
      productId: String(product.id),
      name: product.name,
      price: unitPricePaise / 100,
      size: item.size,
      qty: item.qty
    });
  }

  return { verifiedItems, quantities, byId, subtotalPaise: totalPaise };
}

async function priceCoupon(source, code, subtotalPaise) {
  if (!code) return 0;
  const coupon = await source.coupon.findUnique({ where: { code } });
  if (!coupon?.active || (coupon.expiresAt && coupon.expiresAt <= new Date())) throw checkoutError(400, 'This coupon is invalid or expired.');
  if (subtotalPaise < coupon.minSubtotalPaise) throw checkoutError(400, 'Your bag does not meet the coupon minimum.');
  return Number(BigInt(subtotalPaise) * BigInt(coupon.percent) / 100n);
}

export function createCheckoutRouter({ paymentClient = createRazorpayClient } = {}) {
  const router = express.Router();

  router.post('/quote', async (req, res) => {
    try {
      const { subtotalPaise } = await validateCart(req.body?.items);
      const code = couponCode(req.body?.coupon);
      const discountPaise = await priceCoupon(db, code, subtotalPaise);
      return res.json({ code, subtotalPaise, discountPaise, totalPaise: subtotalPaise - discountPaise });
    } catch (error) {
      if (error.status === 400) return res.status(400).json({ message: error.message });
      throw error;
    }
  });

  router.post('/create-order', async (req, res) => {
    let savedOrder;
    let razorpayRequestFailed = false;
    try {
      const { items, customer: customerInput, attemptToken } = req.body || {};
      if (attemptToken !== undefined && (typeof attemptToken !== 'string' || !/^[a-f0-9]{64}$/.test(attemptToken))) {
        return res.status(400).json({ message: 'Invalid checkout attempt.' });
      }
      const customer = normalizeCustomer(customerInput);
      if (!Array.isArray(items) || items.length === 0 || items.length > 20 || !customer) {
        return res.status(400).json({ message: 'Enter valid delivery details and choose 1–20 cart items.' });
      }

      const checkoutToken = attemptToken || crypto.randomBytes(32).toString('hex');
      const checkoutTokenHash = digestCheckoutToken(checkoutToken).toString('hex');
      const client = paymentClient();
      const { verifiedItems, quantities, byId, subtotalPaise } = await validateCart(items);
      const code = couponCode(req.body?.coupon);
      const receipt = `Vimora_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const existing = attemptToken && await db.order.findUnique({
        where: { checkoutTokenHash }, include: { items: true, customer: true },
      });
      if (existing) {
        const sameCustomer = existing.customerId === (req.user?.id ?? null) &&
          Object.keys(customer).every(key => existing.customer?.[key] === customer[key]);
        const sameItems = verifiedItems.length === existing.items.length && verifiedItems.every(item =>
          existing.items.some(previous => previous.productId === item.productId && previous.size === item.size && previous.qty === item.qty));
        if (!sameCustomer || !sameItems || code !== existing.couponCode || existing.paymentStatus !== 'pending' || !existing.razorpayOrderId) {
          return res.status(409).json({ message: 'This checkout attempt is already in use or finished.' });
        }
        return res.json({
          orderId: existing.razorpayOrderId, localOrderId: existing.id, checkoutToken,
          amount: Math.round(Number(existing.amount) * 100), amountRupees: Number(existing.amount),
          currency: existing.currency, discountPaise: existing.discountPaise, keyId: process.env.RAZORPAY_KEY_ID,
          items: existing.items.map(({ productId, name, price, size, qty }) => ({ productId, name, price: Number(price), size, qty })),
        });
      }
      savedOrder = await db.$transaction(async tx => {
        for (const id of [...quantities.keys()].sort()) {
          const product = await lockedProduct(tx, id);
          if (!product?.active || product.stock < quantities.get(id) || product.price.toString() !== byId.get(id).price.toString()
            || verifiedItems.some(item => item.productId === id && !product.sizes.includes(item.size))) {
            throw Object.assign(new Error('A product changed during checkout. Refresh your bag and retry.'), { status: 409 });
          }
        }
        if (code) await tx.$queryRaw`SELECT code FROM "Coupon" WHERE code = ${code} FOR UPDATE`;
        const discountPaise = await priceCoupon(tx, code, subtotalPaise);
        return tx.order.create({ data: {
        items: { create: verifiedItems },
        events: { create: { stage: 'placed' } },
        customer: { create: customer },
        customerId: req.user?.id,
        amount: (subtotalPaise - discountPaise) / 100,
        couponCode: code, discountPaise,
        currency: 'INR',
        status: 'pending',
        paymentStatus: 'pending',
        receipt,
        checkoutTokenHash
        } });
      });

      let paymentOrder;
      try {
        paymentOrder = await client.orders.create({
          amount: Math.round(Number(savedOrder.amount) * 100),
          currency: 'INR',
          receipt,
          notes: { localOrderId: String(savedOrder.id) }
        });
      } catch (error) {
        razorpayRequestFailed = true;
        throw error;
      }
      await db.order.update({ where: { id: savedOrder.id }, data: { razorpayOrderId: paymentOrder.id } });

      return res.status(201).json({
        orderId: paymentOrder.id,
        localOrderId: String(savedOrder.id),
        checkoutToken,
        amount: paymentOrder.amount,
        amountRupees: Number(savedOrder.amount),
        discountPaise: savedOrder.discountPaise,
        currency: paymentOrder.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        items: verifiedItems
      });
    } catch (error) {
      if (savedOrder?.id) {
        await db.$transaction(async tx => {
          const changed = await tx.order.updateMany({ where: { id: savedOrder.id, paymentStatus: 'pending' }, data: { paymentStatus: 'failed' } });
          if (changed.count) await appendOrderEvent(tx, savedOrder.id, 'payment_failed');
        }).catch(updateError => logCheckoutError('checkout_update_failed', updateError));
      }
      if (error.code === 'P2002') return res.status(409).json({ message: 'Checkout is already being prepared. Retry in a moment.' });
      if (error.status === 409 || error.status === 400) return res.status(error.status).json({ message: error.message });
      logCheckoutError('checkout_create_failed', error);
      const notConfigured = error.code === 'RAZORPAY_CONFIG';
      return res.status(notConfigured ? 503 : razorpayRequestFailed ? 502 : 500).json({
        message: notConfigured
          ? 'Razorpay credentials are missing, contain sample values, or do not match the configured mode. Check the server environment.'
          : 'Unable to create your payment order. Please try again.'
      });
    }
  });

  router.post('/verify-payment', async (req, res) => {
    try {
      const {
        razorpay_order_id: submittedOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        localOrderId,
        checkoutToken
      } = req.body || {};

      if (
        (typeof localOrderId !== 'string' || localOrderId.length > 100) ||
        typeof submittedOrderId !== 'string' ||
        !validPaymentId(paymentId) ||
        typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)
      ) {
        return res.status(400).json({ message: 'Invalid payment verification details.' });
      }

      const order = await db.order.findUnique({ where: { id: localOrderId } });
      if (!order || !ownsCheckout(order, checkoutToken) || order.razorpayOrderId !== submittedOrderId) {
        return res.status(404).json({ message: 'The checkout order could not be verified.' });
      }
      if (!process.env.RAZORPAY_KEY_SECRET) {
        return res.status(503).json({ message: 'Payment verification is not configured on the server.' });
      }

      const expectedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(`${order.razorpayOrderId}|${paymentId}`)
        .digest();
      const suppliedSignature = Buffer.from(signature, 'hex');
      if (!crypto.timingSafeEqual(expectedSignature, suppliedSignature)) {
        return res.status(400).json({ message: 'Payment signature verification failed.' });
      }

      let client;
      try {
        client = paymentClient();
      } catch (error) {
        if (error.code === 'RAZORPAY_CONFIG') {
          return res.status(503).json({ message: 'Payment verification is not configured for the current Razorpay mode.' });
        }
        throw error;
      }
      const payment = await client.payments.fetch(paymentId);
      const expectedPaise = Math.round(order.amount * 100);
      if (
        payment.order_id !== order.razorpayOrderId ||
        payment.amount !== expectedPaise ||
        payment.currency !== 'INR' ||
        payment.status !== 'captured'
      ) {
        return res.status(409).json({ message: 'Razorpay has not confirmed a captured payment for this order.' });
      }

      const paidOrder = await confirmCapturedOrder(order, paymentId);
      if (!paidOrder) return res.status(409).json({ message: 'This order was already paid with a different payment.' });
      if (!paidOrder.customerId) req.session.confirmedOrderId = paidOrder.id;
      return res.json({
        ok: true,
        orderId: String(paidOrder.id),
        status: paidOrder.status,
        paymentStatus: paidOrder.paymentStatus,
        stockReview: paidOrder.stockReview
      });
    } catch (error) {
      logCheckoutError('checkout_verify_failed', error);
      return res.status(500).json({ message: 'Could not verify the payment. Contact support before retrying.' });
    }
  });

  router.post('/payment-status', async (req, res) => {
    try {
      const { localOrderId, checkoutToken, paymentStatus } = req.body || {};
      if (
        (typeof localOrderId !== 'string' || localOrderId.length > 100) ||
        !['failed', 'cancelled'].includes(paymentStatus)
      ) {
        return res.status(400).json({ message: 'Invalid checkout status update.' });
      }

      const order = await db.order.findUnique({ where: { id: localOrderId } });
      if (!order || !ownsCheckout(order, checkoutToken)) {
        return res.status(404).json({ message: 'The checkout order could not be verified.' });
      }
      await db.$transaction(async tx => {
        const changed = await tx.order.updateMany({ where: { id: order.id, paymentStatus: 'pending' }, data: { paymentStatus } });
        if (changed.count) await appendOrderEvent(tx, order.id, 'payment_' + paymentStatus);
      });
      return res.json({ ok: true });
    } catch (error) {
      logCheckoutError('checkout_status_failed', error);
      return res.status(500).json({ message: 'Could not update the payment status.' });
    }
  });

  return router;
}

async function confirmCapturedOrder(order, paymentId) {
  return db.$transaction(async tx => {
    const latest = await lockOrder(tx, order.id);
    if (!latest) return null;
    if (latest.paymentStatus === 'paid') return latest.paymentId === paymentId ? latest : null;
    const allocated = await allocateOrderStock(tx, latest, 'system', `Captured payment for ${order.id}`);
    const stockReview = !allocated;
    await appendOrderEvent(tx, order.id, 'confirmed');
    if (latest.customer?.email) await tx.mailJob.create({ data: { orderId: order.id, purpose: 'order_confirmation' } });
    return tx.order.update({ where: { id: order.id }, data: { status: 'paid', paymentStatus: 'paid', paymentId, stockReview } });
  });
}

export async function razorpayWebhook(req, res) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.sendStatus(503);
  const signature = req.get('X-Razorpay-Signature');
  if (!/^[a-f0-9]{64}$/i.test(signature || '') || !Buffer.isBuffer(req.body)) return res.sendStatus(400);
  const expected = crypto.createHmac('sha256', secret).update(req.body).digest();
  if (!crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return res.sendStatus(401);
  let event;
  try { event = JSON.parse(req.body); } catch { return res.sendStatus(400); }
  if (event.event !== 'payment.captured') return res.sendStatus(204);
  const payment = event.payload?.payment?.entity;
  if (!validPaymentId(payment?.id) || typeof payment.order_id !== 'string' || payment.status !== 'captured') return res.sendStatus(400);
  const order = await db.order.findUnique({ where: { razorpayOrderId: payment.order_id } });
  if (!order) return res.sendStatus(404);
  if (payment.currency !== order.currency || payment.amount !== Math.round(Number(order.amount) * 100)) return res.sendStatus(409);
  if (!await confirmCapturedOrder(order, payment.id)) return res.sendStatus(409);
  return res.sendStatus(204);
}
