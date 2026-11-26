import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import Razorpay from 'razorpay';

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

function redactCredential(value) {
  let text = String(value || '');
  for (const credential of [process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET]) {
    if (credential) text = text.split(credential).join('[REDACTED]');
  }
  return text.slice(0, 300);
}

function razorpayErrorDetails(error) {
  const apiError = error?.error || error?.response?.data?.error;
  const details = {};
  for (const field of ['code', 'description', 'source', 'step', 'reason']) {
    if (typeof apiError?.[field] === 'string') details[field] = redactCredential(apiError[field]);
  }
  const statusCode = Number.isInteger(error?.statusCode)
    ? error.statusCode
    : Number.isInteger(error?.response?.status) ? error.response.status : undefined;
  const message = details.description ||
    (typeof error?.message === 'string' && error.message) ||
    (typeof error === 'string' && error) ||
    'Unknown Razorpay API error';
  return { message: redactCredential(message), statusCode, details };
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

export function createCheckoutRouter({ Product, Order }) {
  const router = express.Router();

  router.post('/create-order', async (req, res) => {
    let savedOrder;
    let razorpayRequestFailed = false;
    try {
      const { items, customer: customerInput } = req.body || {};
      const customer = normalizeCustomer(customerInput);
      if (!Array.isArray(items) || items.length === 0 || items.length > 20 || !customer) {
        return res.status(400).json({ message: 'Enter valid delivery details and choose 1–20 cart items.' });
      }

      const client = createRazorpayClient();
      const seenItems = new Set();
      const verifiedItems = [];
      let totalPaise = 0;

      for (const item of items) {
        if (
          !item || typeof item !== 'object' ||
          typeof item.productId !== 'string' || item.productId.length > 100 ||
          typeof item.size !== 'string' || !item.size.trim() || item.size.length > 30 ||
          !Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > 10
        ) {
          return res.status(400).json({ message: 'The cart contains an invalid product or quantity.' });
        }

        const product = mongoose.isValidObjectId(item.productId)
          ? await Product.findById(item.productId)
          : await Product.findOne({ slug: item.productId });
        if (
          !product || !product.active ||
          !Array.isArray(product.sizes) || !product.sizes.includes(item.size) ||
          !Number.isSafeInteger(product.stock) || product.stock < item.qty ||
          !Number.isFinite(product.price) || product.price <= 0
        ) {
          return res.status(400).json({ message: `Unavailable product, size, or stock: ${item.productId}` });
        }

        const itemKey = `${product._id}:${item.size}`;
        if (seenItems.has(itemKey)) {
          return res.status(400).json({ message: 'The cart contains a duplicate product and size.' });
        }
        seenItems.add(itemKey);

        const unitPricePaise = Math.round(product.price * 100);
        const lineTotalPaise = unitPricePaise * item.qty;
        if (!Number.isSafeInteger(lineTotalPaise) || !Number.isSafeInteger(totalPaise + lineTotalPaise)) {
          return res.status(400).json({ message: 'The cart total is outside the supported payment range.' });
        }
        totalPaise += lineTotalPaise;
        verifiedItems.push({
          productId: String(product._id),
          name: product.name,
          price: unitPricePaise / 100,
          size: item.size,
          qty: item.qty
        });
      }

      const receipt = `Vimora_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const checkoutToken = crypto.randomBytes(32).toString('hex');
      savedOrder = await Order.create({
        items: verifiedItems,
        customer,
        customerId: null,
        amount: totalPaise / 100,
        currency: 'INR',
        status: 'pending',
        paymentStatus: 'pending',
        receipt,
        checkoutTokenHash: digestCheckoutToken(checkoutToken).toString('hex')
      });

      let paymentOrder;
      try {
        paymentOrder = await client.orders.create({
          amount: totalPaise,
          currency: 'INR',
          receipt,
          notes: { localOrderId: String(savedOrder._id) }
        });
      } catch (error) {
        razorpayRequestFailed = true;
        throw error;
      }
      savedOrder.razorpayOrderId = paymentOrder.id;
      await savedOrder.save();

      return res.status(201).json({
        orderId: paymentOrder.id,
        localOrderId: String(savedOrder._id),
        checkoutToken,
        amount: paymentOrder.amount,
        amountRupees: savedOrder.amount,
        currency: paymentOrder.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        items: verifiedItems
      });
    } catch (error) {
      if (savedOrder?._id) {
        await Order.updateOne(
          { _id: savedOrder._id, paymentStatus: 'pending' },
          { $set: { paymentStatus: 'failed' } }
        ).catch(updateError => console.error('Could not mark the incomplete checkout as failed:', {
          message: redactCredential(updateError?.message || String(updateError))
        }));
      }
      const gatewayError = razorpayErrorDetails(error);
      console.error('Could not create Razorpay checkout order:', {
        message: gatewayError.message,
        statusCode: gatewayError.statusCode ?? null,
        details: gatewayError.details
      });
      const notConfigured = error.code === 'RAZORPAY_CONFIG';
      return res.status(notConfigured ? 503 : razorpayRequestFailed ? 502 : 500).json({
        message: notConfigured
          ? 'Razorpay credentials are missing, contain sample values, or do not match the configured mode. Check server/.env.'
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
        !mongoose.isValidObjectId(localOrderId) ||
        typeof submittedOrderId !== 'string' ||
        !validPaymentId(paymentId) ||
        typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)
      ) {
        return res.status(400).json({ message: 'Invalid payment verification details.' });
      }

      const order = await Order.findById(localOrderId);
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
        client = createRazorpayClient();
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

      if (order.paymentStatus === 'paid') {
        if (order.paymentId === paymentId) {
          return res.json({ ok: true, orderId: String(order._id), status: order.status, paymentStatus: 'paid' });
        }
        return res.status(409).json({ message: 'This order has already been paid with a different payment.' });
      }

      const paidOrder = await Order.findOneAndUpdate(
        { _id: order._id, razorpayOrderId: order.razorpayOrderId, paymentStatus: { $ne: 'paid' } },
        { $set: { status: 'paid', paymentStatus: 'paid', paymentId } },
        { new: true }
      );
      if (!paidOrder) {
        const latestOrder = await Order.findById(order._id);
        if (latestOrder?.paymentStatus === 'paid' && latestOrder.paymentId === paymentId) {
          return res.json({ ok: true, orderId: String(latestOrder._id), status: latestOrder.status, paymentStatus: 'paid' });
        }
        return res.status(409).json({ message: 'This order has already been processed.' });
      }

      const stockUpdates = await Promise.all(paidOrder.items.map(item => Product.updateOne(
        { _id: item.productId, stock: { $gte: item.qty } },
        { $inc: { stock: -item.qty } }
      )));
      if (stockUpdates.some(result => result.matchedCount !== 1)) {
        console.error(`Paid order ${paidOrder._id} contains a product that is no longer available.`);
      }
      return res.json({
        ok: true,
        orderId: String(paidOrder._id),
        status: paidOrder.status,
        paymentStatus: paidOrder.paymentStatus
      });
    } catch (error) {
      console.error('Could not verify Razorpay payment:', error.message);
      return res.status(500).json({ message: 'Could not verify the payment. Contact support before retrying.' });
    }
  });

  router.post('/payment-status', async (req, res) => {
    try {
      const { localOrderId, checkoutToken, paymentStatus } = req.body || {};
      if (
        !mongoose.isValidObjectId(localOrderId) ||
        !['failed', 'cancelled'].includes(paymentStatus)
      ) {
        return res.status(400).json({ message: 'Invalid checkout status update.' });
      }

      const order = await Order.findById(localOrderId);
      if (!order || !ownsCheckout(order, checkoutToken)) {
        return res.status(404).json({ message: 'The checkout order could not be verified.' });
      }
      if (order.paymentStatus === 'pending') {
        await Order.updateOne(
          { _id: order._id, paymentStatus: 'pending' },
          { $set: { paymentStatus } }
        );
      }
      return res.json({ ok: true });
    } catch (error) {
      console.error('Could not update checkout payment status:', error.message);
      return res.status(500).json({ message: 'Could not update the payment status.' });
    }
  });

  return router;
}
