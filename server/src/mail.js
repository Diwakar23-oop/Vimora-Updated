import { createHash, randomBytes, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { db } from './db.js';

export const tokenHash = value => createHash('sha256').update(value).digest('hex');

export async function queueMail(email, purpose) {
  const now = new Date();
  const recent = new Date(now.getTime() - 60000);
  const inserted = await db.$executeRaw`
    INSERT INTO "MailJob" (id, "userId", purpose, "createdAt", "updatedAt", "availableAt")
    SELECT ${randomUUID()}, u.id, ${purpose}, ${now}, ${now}, ${now}
    FROM "User" u WHERE u.email = ${email}
      AND u."deletedAt" IS NULL AND u."suspendedAt" IS NULL
      AND (${purpose} <> 'verify' OR u."verifiedAt" IS NULL)
      AND NOT EXISTS (SELECT 1 FROM "MailJob" j WHERE j."userId" = u.id AND j.purpose = ${purpose} AND j."createdAt" >= ${recent})
    ON CONFLICT DO NOTHING
  `;
  return inserted > 0;
}

const maxAttempts = 4;

async function claimJob() {
  const now = new Date();
  const lease = new Date(now.getTime() + 120000);
  await db.mailJob.updateMany({
    where: { state: 'processing', leaseUntil: { lte: now }, attempts: { gte: maxAttempts } },
    data: { state: 'failed', leaseUntil: null },
  });
  const [job] = await db.$queryRaw`
    UPDATE "MailJob" SET state = 'processing', attempts = attempts + 1, "leaseUntil" = ${lease}, "updatedAt" = ${now}
    WHERE id = (
      SELECT id FROM "MailJob" WHERE attempts < ${maxAttempts}
        AND ((state = 'queued' AND "availableAt" <= ${now}) OR (state = 'processing' AND "leaseUntil" <= ${now}))
      ORDER BY "availableAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING id, "userId", "orderId", purpose, attempts
  `;
  return job;
}

async function deliver(config, transport, job) {
  const now = Date.now();
  const claimed = { id: job.id, attempts: job.attempts, state: 'processing' };
  try {
    if (job.purpose === 'order_confirmation') {
      const order = await db.order.findUnique({ where: { id: job.orderId },
        select: { id: true, amount: true, currency: true, paymentStatus: true, customerId: true, stockReview: true,
          customer: { select: { email: true } } },
      });
      if (order?.paymentStatus === 'paid' && order.customer?.email) {
        const reference = '#' + order.id.slice(-8).toUpperCase();
        const total = Number(order.amount).toLocaleString('en-IN', { style: 'currency', currency: order.currency });
        const link = order.customerId ? new URL('/account/orders/' + encodeURIComponent(order.id), config.APP_URL).href : '';
        await transport.sendMail({
          from: config.MAIL_FROM, to: order.customer.email,
          subject: 'VIMORA payment received for order ' + reference,
          text: ['We received your payment for VIMORA order ' + reference + '.', 'Total paid: ' + total,
            order.stockReview ? 'Your order is awaiting stock review.' : 'Your order is confirmed.', link].filter(Boolean).join('\n\n'),
        });
        await db.mailJob.updateMany({ where: claimed, data: { state: 'delivered', leaseUntil: null } });
      } else {
        await db.mailJob.updateMany({ where: claimed, data: { state: 'skipped', leaseUntil: null } });
      }
      return;
    }
    const token = randomBytes(32).toString('hex');
    const hash = tokenHash(token);
    const email = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${job.userId} FOR UPDATE`;
      const user = await tx.user.findUnique({
        where: { id: job.userId },
        select: { email: true, verifiedAt: true, suspendedAt: true, deletedAt: true },
      });
      if (!user || user.suspendedAt || user.deletedAt || (job.purpose === 'verify' && user.verifiedAt)) {
        await tx.mailJob.updateMany({ where: claimed, data: { state: 'skipped', leaseUntil: null } });
        return null;
      }
      await tx.accountToken.create({ data: {
        hash, userId: job.userId, purpose: job.purpose,
        expiresAt: new Date(now + (job.purpose === 'verify' ? 86400000 : 1800000)),
      } });
      return user.email;
    });
    if (!email) return;
    const url = new URL(job.purpose === 'verify' ? '/account/verify' : '/account/reset', config.APP_URL);
    url.searchParams.set('token', token);
    await transport.sendMail({
      from: config.MAIL_FROM, to: email,
      subject: job.purpose === 'verify' ? 'Verify your VIMORA email' : 'Reset your VIMORA password',
      text: `Open this link to continue with your VIMORA account.\n\n${url}\n\nIf you did not request this, you can ignore this message.`,
    });
    await db.mailJob.updateMany({ where: claimed, data: { state: 'delivered', leaseUntil: null } });
  } catch {
    config.logger.error({ event: 'account_mail_failed', jobId: job.id, attempt: job.attempts });
    await db.mailJob.updateMany({ where: claimed, data: {
      state: job.attempts >= maxAttempts ? 'failed' : 'queued',
      leaseUntil: null, availableAt: new Date(now + 30000 * 2 ** (job.attempts - 1)),
    } });
  }
}

function createTransport(config) {
  const url = new URL(config.SMTP_URL);
  const secure = url.protocol === 'smtps:';
  return nodemailer.createTransport({
    host: url.hostname, port: Number(url.port || (secure ? 465 : 587)), secure,
    requireTLS: config.production && !secure,
    ...(url.username ? { auth: { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) } } : {}),
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
  });
}

async function processOne(config, transport) {
  const job = await claimJob();
  if (!job) return false;
  await deliver(config, transport, job);
  return true;
}

export async function processMailJobOnce(config) {
  if (!config.SMTP_URL) return false;
  const transport = createTransport(config);
  try {
    return await processOne(config, transport);
  } finally {
    transport.close();
  }
}

export function startMailWorker(config) {
  if (!config.SMTP_URL) return async () => {};
  const transport = createTransport(config);
  let running;
  function tick() {
    if (running) return;
    running = processOne(config, transport)
      .catch(() => config.logger.error({ event: 'mail_worker_failed' }))
      .finally(() => { running = null; });
  }
  const timer = setInterval(tick, 1000).unref();
  tick();
  return async () => {
    clearInterval(timer);
    await running;
    transport.close();
  };
}
