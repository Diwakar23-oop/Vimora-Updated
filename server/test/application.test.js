import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import bcrypt from 'bcryptjs';

const databaseUrl = process.env.VIMORA_TEST_DATABASE_URL;

test('PostgreSQL-backed application and permission boundaries', { skip: !databaseUrl }, async t => {
  process.env.DATABASE_URL = databaseUrl;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'fixture-webhook-key';
  const { db } = await import('../src/db.js');
  const { createApp } = await import('../src/index.js');
  const { permissions } = await import('../src/auth.js');
  const suffix = randomUUID();
  const pass = 'fixture-password-for-account';
  const passwordHash = await bcrypt.hash(pass, 4);
  const adminRole = await db.role.create({ data: { name: 'test-admin-' + suffix } });
  await db.permission.createMany({ data: permissions.map(key => ({ key })), skipDuplicates: true });
  await db.rolePermission.createMany({ data: permissions.filter(key => key !== 'system.manage').map(permissionKey => ({ roleId: adminRole.id, permissionKey })) });
  const admin = await db.user.create({ data: {
    email: `admin-${suffix}@example.test`, name: 'Fixture admin', passwordHash, verifiedAt: new Date(),
    roles: { create: { roleId: adminRole.id } },
  } });
  const readRole = await db.role.create({ data: { name: 'test-viewer-' + suffix, permissions: { create: { permissionKey: 'products.view' } } } });
  const viewer = await db.user.create({ data: {
    email: `viewer-${suffix}@example.test`, name: 'Fixture viewer', passwordHash, verifiedAt: new Date(),
    roles: { create: { roleId: readRole.id } },
  } });

  let gatewayCreates = 0;
  const paymentClient = () => ({ orders: { create: async ({ amount, currency }) => {
    gatewayCreates++;
    return { id: 'order_' + suffix.replaceAll('-', '') + 'retry', amount, currency };
  } } });
  const server = createApp({
    production: false, TRUST_PROXY_HOPS: 1, APP_URL: 'http://localhost:5000',
    SESSION_SECRET: 'session-secret-for-integration-fixture',
    logger: { error() {}, info() {} },
  }, '<html><div id="app"></div></html>', {
    paymentClient,
    blobStorage: {
      hasCredentials: () => true,
      putBlob: async pathname => ({ pathname, url: 'https://store.public.blob.vercel-storage.com/admin-images/test.png' }),
    },
  }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await db.$disconnect();
  });
  await once(server, 'listening');
  const origin = 'http://localhost:5000';
  const base = `http://127.0.0.1:${server.address().port}`;
  const forwardedFor = '10.' + [0, 2, 4].map(offset => parseInt(suffix.slice(offset, offset + 2), 16)).join('.');
  const request = (path, { cookie, body, method, headers } = {}) => fetch(base + path, {
    method: method || (body ? 'POST' : 'GET'), redirect: 'manual',
    headers: { Origin: origin, 'X-Forwarded-For': forwardedFor, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const cookieOf = response => response.headers.getSetCookie()[0]?.split(';')[0];
  const inertia = { 'X-Inertia': 'true' };

  const anonymous = await request('/api/admin/products');
  assert.equal(anonymous.status, 401);
  assert.equal((await request('/health/ready')).status, 200);
  assert.equal((await request('/api/newsletter', { body: { email: viewer.email, consent: true }, headers: { Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await request('/api/newsletter', { body: { email: viewer.email, consent: true } })).status, 200);
  assert.equal((await db.newsletterSubscriber.count({ where: { email: viewer.email } })), 1);

  const adminLogin = await request('/account/admin/login', { body: { email: admin.email, password: pass }, headers: inertia });
  const adminCookie = cookieOf(adminLogin);
  assert.equal(adminLogin.status, 303);
  assert.match(adminLogin.headers.get('set-cookie'), /HttpOnly.*SameSite=Lax/);
  const viewerLogin = await request('/account/login', { body: { email: viewer.email, password: pass }, headers: inertia });
  const viewerCookie = cookieOf(viewerLogin);
  assert.ok(viewerCookie);
  assert.equal((await request('/system', { cookie: adminCookie, headers: inertia })).status, 403);

  const fields = { name: 'Test Training Tee', slug: 'test-tee-' + suffix, price: 99.95, originalPrice: 120, category: 'MEN', subcategory: 'Training', sizes: ['S'], stock: 10 };
  assert.equal((await request('/api/admin/products', { cookie: viewerCookie, body: fields })).status, 403);
  const created = await request('/api/admin/products', { cookie: adminCookie, body: fields });
  assert.equal(created.status, 201);
  const product = await created.json();
  assert.equal(product.stock, 10);
  const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuoAAAAASUVORK5CYII=', 'base64');
  const upload = (cookie, body) => fetch(base + '/api/admin/media', { method: 'POST', body,
    headers: { Origin: origin, 'X-Forwarded-For': forwardedFor, Cookie: cookie, 'Content-Type': 'image/png' } });
  assert.equal((await upload(viewerCookie, pixels)).status, 403);
  assert.equal((await upload(adminCookie, Buffer.alloc(32))).status, 400);
  const uploaded = await upload(adminCookie, pixels);
  assert.equal(uploaded.status, 201);
  assert.equal((await uploaded.json()).url, 'https://store.public.blob.vercel-storage.com/admin-images/test.png');
  const event = { id: randomUUID(), visitor: randomUUID(), screen: 'product', productId: product.id };
  assert.equal((await request('/api/store/view', { body: event })).status, 204);
  assert.equal((await request('/api/store/view', { body: event })).status, 204);
  assert.equal(await db.storeView.count({ where: { id: event.id } }), 1);
  const insightPage = await (await request('/admin?tab=Analytics&days=7', { cookie: adminCookie, headers: inertia })).json();
  assert.equal(insightPage.props.insights.daily.length, 7);
  assert.ok(insightPage.props.insights.visitors >= 1);
  assert.equal((await request('/api/admin/products/' + product.id, { method: 'PATCH', cookie: adminCookie, body: { price: 130 } })).status, 400);
  const stockChanges = await Promise.all([-6, -6].map(change => request(`/api/admin/products/${product.id}/stock`, { cookie: adminCookie, body: { change, reason: 'Concurrent test' } })));
  assert.deepEqual(stockChanges.map(res => res.status).sort(), [200, 409]);
  const stockHistory = await (await request(`/api/admin/products/${product.id}/inventory-history`, { cookie: viewerCookie })).json();
  assert.deepEqual(stockHistory.map(row => row.newStock), [4, 10]);
  const productPage = await (await request(`/products/${fields.slug}`, { headers: inertia })).json();
  assert.equal(productPage.props.product.id, product.id);
  const searchPage = await (await request(`/shop?category=MEN&q=${fields.slug}`, { headers: inertia })).json();
  assert.equal(searchPage.props.collection.products[0].id, product.id);
  const subcategory = await (await request('/shop?category=MEN&subcategory=Training&q=' + fields.slug, { headers: inertia })).json();
  assert.ok(subcategory.props.subcategories.includes('Training'));
  assert.equal(subcategory.props.collection.products[0].id, product.id);
  const empty = await (await request('/shop?q=no-match-' + suffix, { headers: inertia })).json();
  assert.deepEqual(empty.props.collection.products, []);
  const exported = await request('/api/admin/products/export?q=' + fields.slug, { cookie: adminCookie });
  assert.match(await exported.text(), new RegExp(fields.slug));

  const copy = await (await request('/api/admin/products', { cookie: adminCookie, body: { ...fields, slug: fields.slug + '-copy' } })).json();
  assert.equal((await request(`/api/admin/products/${copy.id}`, { method: 'DELETE', cookie: adminCookie })).status, 200);
  assert.equal((await db.inventoryMovement.count({ where: { legacyProductId: copy.id } })), 1);
  assert.equal((await request('/api/admin/products', { cookie: adminCookie, body: { ...fields, slug: fields.slug + '-copy' } })).status, 201);
  const imported = await request('/api/admin/products/import', { cookie: adminCookie, body: { products: [fields, { ...fields, slug: fields.slug + '-import' }] } });
  assert.deepEqual(await imported.json(), { created: 1, skipped: 1 });
  const report = await request('/api/admin/reports/sales.xlsx', { cookie: adminCookie });
  assert.equal(report.status, 200);
  assert.equal(Buffer.from(await report.arrayBuffer()).subarray(0, 2).toString(), 'PK');

  const gatewayOrderId = 'order_' + suffix.replaceAll('-', '');
  const gatewayPaymentId = 'pay_' + suffix.replaceAll('-', '');
  const order = await db.order.create({ data: {
    customerId: viewer.id, amount: fields.price, razorpayOrderId: gatewayOrderId, paymentStatus: 'pending',
    items: { create: { productId: product.id, name: fields.name, price: fields.price, size: 'S', qty: 1 } },
  } });
  const otherOrders = await (await request('/account', { cookie: adminCookie, headers: inertia })).json();
  assert.ok(!otherOrders.props.orders.some(row => row.id === order.id));
  const ownedOrders = await (await request('/account', { cookie: viewerCookie, headers: inertia })).json();
  assert.ok(ownedOrders.props.orders.some(row => row.id === order.id));
  assert.equal((await request('/api/admin/products/' + product.id, { method: 'DELETE', cookie: adminCookie })).status, 409);

  const payment = { event: 'payment.captured', payload: { payment: { entity: {
    id: gatewayPaymentId, order_id: gatewayOrderId, currency: 'INR', amount: 9995, status: 'captured',
  } } } };
  const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(JSON.stringify(payment)).digest('hex');
  const webhook = headers => request('/api/webhooks/razorpay', { body: payment, headers });
  assert.equal((await webhook({ 'X-Razorpay-Signature': '0'.repeat(64) })).status, 401);
  const captured = await Promise.all([1, 2].map(() => webhook({ 'X-Razorpay-Signature': signature })));
  assert.deepEqual(captured.map(res => res.status), [204, 204]);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock, 3);
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'paid');
  const shortage = await db.order.create({ data: {
    razorpayOrderId: gatewayOrderId + '2', amount: fields.price, paymentStatus: 'pending',
    items: { create: { productId: product.id, name: fields.name, price: fields.price, size: 'S', qty: 5 } },
  } });
  payment.payload.payment.entity.id += '2';
  payment.payload.payment.entity.order_id += '2';
  const shortageSignature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(JSON.stringify(payment)).digest('hex');
  assert.equal((await webhook({ 'X-Razorpay-Signature': shortageSignature })).status, 204);
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: shortage.id } })).stockReview, true);
  assert.equal((await request(`/api/admin/orders/${shortage.id}/allocate-stock`, { method: 'POST', cookie: adminCookie })).status, 409);
  await request(`/api/admin/products/${product.id}/stock`, { cookie: adminCookie, body: { change: 3, reason: 'Test restock' } });
  const allocations = await Promise.all([1, 2].map(() => request(`/api/admin/orders/${shortage.id}/allocate-stock`, { method: 'POST', cookie: adminCookie })));
  assert.deepEqual(allocations.map(res => res.status), [200, 200]);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock, 1);
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: shortage.id } })).stockReview, false);

  const detailPath = '/account/orders/' + order.id;
  assert.equal((await request(detailPath)).headers.get('location'), '/account?next=' + encodeURIComponent(detailPath));
  assert.equal((await request(detailPath, { cookie: adminCookie, headers: inertia })).status, 404);
  assert.equal((await request(detailPath + '/receipt', { cookie: viewerCookie, headers: inertia })).status, 200);
  const savedAddress = {
    label: 'Home', name: 'Fixture viewer', email: viewer.email, phone: '9876543210',
    address: '10 Fixture Street', city: 'Pune', state: 'Maharashtra', pincode: '411001',
  };
  assert.equal((await request('/account/addresses', { cookie: viewerCookie, body: savedAddress, headers: inertia })).status, 303);
  const { addresses, errors: addressErrors } = (await (await request('/account/addresses', { cookie: viewerCookie, headers: inertia })).json()).props;
  assert.deepEqual(addressErrors, {});
  assert.equal(addresses[0].label, 'Home');
  const checkout = await (await request('/checkout', { cookie: viewerCookie, headers: inertia })).json();
  assert.equal(checkout.props.addresses[0].id, addresses[0].id);
  assert.equal((await request('/account/addresses/' + addresses[0].id, { method: 'DELETE', cookie: adminCookie, headers: inertia })).status, 404);
  const customer = { ...savedAddress };
  delete customer.label;
  const coupon = 'TEST-' + suffix.slice(0, 8).toUpperCase();
  await db.coupon.createMany({ data: [{ code: coupon, percent: 10 }, { code: coupon + '-OLD', percent: 10, expiresAt: new Date(0) }] });
  const checkoutRequest = { coupon, items: [{ productId: product.id, size: 'S', qty: 1 }], customer, attemptToken: randomBytes(32).toString('hex') };
  const quote = await request('/api/checkout/quote', { body: checkoutRequest });
  assert.deepEqual(await quote.json(), { code: coupon, subtotalPaise: 9995, discountPaise: 999, totalPaise: 8996 });
  assert.equal((await request('/api/checkout/quote', { body: { ...checkoutRequest, coupon: coupon + '-OLD' } })).status, 400);
  assert.equal((await request('/system/coupons', { cookie: viewerCookie, headers: inertia, body: { code: coupon } })).status, 403);
  const create = () => request('/api/checkout/create-order', { cookie: viewerCookie, body: checkoutRequest });
  const attempts = await Promise.all([create(), create()]);
  assert.equal(attempts.filter(result => result.status === 201).length, 1);
  assert.equal(gatewayCreates, 1);
  const createdCheckout = await attempts.find(result => result.status === 201).json();
  const retry = await create();
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).localOrderId, createdCheckout.localOrderId);
  assert.equal(gatewayCreates, 1);
  assert.equal(createdCheckout.amount, 8996);
  payment.payload.payment.entity.amount = createdCheckout.amount;
  payment.payload.payment.entity.order_id = createdCheckout.orderId;
  payment.payload.payment.entity.id = gatewayPaymentId + 'retry';
  const retrySignature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(JSON.stringify(payment)).digest('hex');
  const deliveries = await Promise.all([1, 2].map(() => webhook({ 'X-Razorpay-Signature': retrySignature })));
  assert.deepEqual(deliveries.map(result => result.status), [204, 204]);
  assert.equal(await db.mailJob.count({ where: { orderId: createdCheckout.localOrderId } }), 1);
  assert.equal((await request('/checkout/confirmation/' + createdCheckout.localOrderId, { cookie: viewerCookie, headers: inertia })).status, 200);
  assert.equal((await request('/checkout/confirmation/' + createdCheckout.localOrderId, { cookie: adminCookie, headers: inertia })).status, 404);
  const fulfil = fulfilmentStatus => request('/api/admin/orders/' + order.id + '/fulfilment', {
    method: 'PATCH', cookie: adminCookie, body: { fulfilmentStatus, trackingReference: 'TEST123', courier: 'Fixture courier', estimatedDelivery: '2026-12-20' },
  });
  assert.equal((await fulfil('shipped')).status, 409);
  for (const stage of ['processing', 'packed', 'shipped', 'out_for_delivery', 'delivered']) assert.equal((await fulfil(stage)).status, 200);
  const tracking = await (await request(detailPath + '/tracking', { cookie: viewerCookie, headers: inertia })).json();
  assert.equal(tracking.props.order.courier, 'Fixture courier');
  assert.deepEqual(tracking.props.order.events.map(event => event.stage), ['confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered']);
  assert.equal((await request(detailPath + '/requests', { cookie: viewerCookie, headers: inertia, body: { kind: 'return', reason: 'Item does not fit.' } })).status, 303);
  const review = { method: 'PATCH', cookie: adminCookie, body: { state: 'approved' } };
  assert.equal((await request('/api/admin/orders/' + order.id + '/requests/return', review)).status, 200);
  assert.equal((await request('/api/admin/orders/' + order.id + '/requests/return', review)).status, 409);
  assert.equal((await (await request(detailPath, { cookie: viewerCookie, headers: inertia })).json()).props.order.requests[0].state, 'approved');

  const orderReport = await request('/api/admin/reports/orders.xlsx?q=' + order.id, { cookie: adminCookie });
  assert.equal(orderReport.status, 200);
  assert.equal(Buffer.from(await orderReport.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  assert.equal((await request('/api/admin/reports/orders.xlsx', { cookie: viewerCookie })).status, 403);

  const dashboardResponse = await request('/api/admin/dashboard', { cookie: adminCookie });
  assert.equal(dashboardResponse.status, 200);
  assert.ok((await dashboardResponse.json()).stats.totalSales >= 1);
  const orderList = await (await request('/api/admin/orders', { cookie: adminCookie })).json();
  assert.ok(orderList.orders.some(row => row.id === order.id));
  assert.ok(orderList.orders.every(row => !Object.hasOwn(row, 'checkoutTokenHash')));
  const filteredOrders = await (await request('/api/admin/orders?payment=paid&q=' + order.id.slice(-8), { cookie: adminCookie })).json();
  assert.deepEqual(filteredOrders.orders.map(row => row.id), [order.id]);

  for (let index = 1; index < 8; index++) {
    assert.equal((await request('/api/newsletter', { body: { email: viewer.email, consent: true } })).status, 200);
  }
  assert.equal((await request('/api/newsletter', { body: { email: viewer.email, consent: true } })).status, 429);
  const listingPage = await (await request('/admin?tab=Products', { cookie: viewerCookie, headers: inertia })).json();
  assert.equal(listingPage.props.tab, 'Products');
  assert.equal(listingPage.props.dashboard, null);
  assert.equal((await request('/admin?tab=Orders', { cookie: viewerCookie, headers: inertia })).status, 403);
  await db.rolePermission.deleteMany({ where: { roleId: readRole.id } });
  assert.equal((await request('/api/admin/products', { cookie: viewerCookie })).status, 403);
  await db.user.update({ where: { id: viewer.id }, data: { suspendedAt: new Date() } });
  assert.equal((await (await request('/account', { cookie: viewerCookie, headers: inertia })).json()).props.auth, null);
  assert.equal((await request('/account/logout', { cookie: adminCookie, body: {}, headers: inertia })).status, 303);
  assert.equal((await request('/api/admin/products', { cookie: adminCookie })).status, 401);
});
