import { Router } from 'express';
import session from 'express-session';
import { persistentRateLimit } from './rate-limit.js';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from './db.js';
import { flash } from './inertia.js';
import { queueMail, tokenHash } from './mail.js';

export { flash } from './inertia.js';

export const permissions = [
  'dashboard.view', 'products.view', 'products.create', 'products.update', 'products.delete',
  'products.export', 'orders.view', 'orders.update', 'reports.export', 'system.manage',
];
const dummyHash = bcrypt.hashSync('invalid credential comparison', 12);
const email = z.string().trim().toLowerCase().email().max(254);
export const password = z.string().min(12).refine(value => Buffer.byteLength(value) <= 72, 'Password must fit within 72 bytes.');
export const personName = z.string().trim().min(1).max(120);
export const cookieName = 'vimora.sid';
const lifetime = 8 * 60 * 60 * 1000;
const rememberedLifetime = 30 * 24 * 60 * 60 * 1000;
export const customerRedirect = value => typeof value === 'string' && value.length <= 500 &&
  /^\/account\/(orders(?:\/[a-z0-9-]+(?:\/(?:tracking|receipt))?)?|addresses|notifications)(?:\?[^#\r\n]*)?$/i.test(value) ? value : '/account';

class PostgresStore extends session.Store {
  get(id, callback) {
    db.$queryRaw`
      SELECT s.data, u.id, u.email, u.name, u."verifiedAt", access.roles, access.permissions
      FROM "Session" s
      LEFT JOIN "User" u ON u.id = s."userId" AND u."deletedAt" IS NULL AND u."suspendedAt" IS NULL
        AND (u."verifiedAt" IS NOT NULL OR NOT EXISTS (SELECT 1 FROM "Settings" WHERE id = 1 AND "verificationRequired"))
      LEFT JOIN LATERAL (
        SELECT coalesce(array_agg(DISTINCT r.name) FILTER (WHERE r.id IS NOT NULL), ARRAY[]::text[]) AS roles,
          coalesce(array_agg(DISTINCT rp."permissionKey") FILTER (WHERE rp."permissionKey" IS NOT NULL), ARRAY[]::text[]) AS permissions
        FROM "UserRole" ur JOIN "Role" r ON r.id = ur."roleId"
        LEFT JOIN "RolePermission" rp ON rp."roleId" = r.id WHERE ur."userId" = u.id
      ) access ON u.id IS NOT NULL
      WHERE s.id = ${id} AND s."expiresAt" > (now() AT TIME ZONE 'UTC')
    `.then(([row]) => {
      if (!row) return callback(null, null);
      const { data, ...identity } = row;
      callback(null, { ...data, stored: true, authContext: identity.id ? identity : null });
    }, callback);
  }

  set(id, data, callback) {
    const expiresAt = new Date(data.expiresAt ?? Date.now() + lifetime);
    const { authContext: _authContext, ...sessionData } = data;
    const record = { data: JSON.parse(JSON.stringify(sessionData)), userId: data.userId || null, expiresAt };
    const pending = data.stored
      ? db.session.updateMany({ where: { id, expiresAt: { gt: new Date() } }, data: record })
      : db.session.upsert({ where: { id }, create: { id, ...record }, update: record });
    pending.then(() => callback?.(), callback);
  }

  destroy(id, callback) {
    db.session.deleteMany({ where: { id } }).then(() => callback?.(), callback);
  }
}

export function sessionLayer(config) {
  return session({
    name: cookieName,
    secret: config.SESSION_SECRET,
    store: new PostgresStore(),
    resave: false,
    saveUninitialized: false,
    cookie: { secure: config.production, httpOnly: true, sameSite: 'lax', maxAge: lifetime },
  });
}

export function audit(tx, actorId, action, target) {
  return tx.auditLog.create({ data: { actorId, action, target } });
}

export function settings() {
  return db.settings.findUnique({ where: { id: 1 } }).then(row => row || {
    registrationEnabled: true, verificationRequired: false,
  });
}

export function identify(req, res, next) {
  if (req.session.authContext) req.user = req.session.authContext;
  next();
}

export function permit(key) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Please sign in.' });
    if (!req.user.permissions.includes(key)) return res.status(403).json({ message: 'You do not have access to this action.' });
    next();
  };
}

export function authLimit() {
  return persistentRateLimit('authentication', { windowMs: 15 * 60 * 1000, limit: 20,
    handler(req, res) {
      if (req.get('X-Inertia') === 'true') return req.inertia('Error', { status: 429 }, 429);
      res.status(429).json({ message: 'Too many attempts. Try again in 15 minutes.' });
    },
  });
}

function sessionOperation(req, action) {
  return new Promise((resolve, reject) => req.session[action](error => error ? reject(error) : resolve()));
}

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);

export function accountActions(config) {
  const router = Router();
  const limited = authLimit();
  const isInertia = req => req.get('X-Inertia') === 'true';

  router.post(['/login', '/admin/login'], limited, async (req, res) => {
    const admin = req.path === '/admin/login';
    const destination = admin ? '/admin' : customerRedirect(req.body?.next);
    const path = admin || destination === '/account' ? destination : '/account?next=' + encodeURIComponent(destination);
    const input = z.object({
      email,
      password: z.string().min(1).max(128),
      remember: z.union([z.boolean(), z.enum(['true', 'false'])]).optional().transform(value => value === true || value === 'true'),
    }).safeParse(req.body);
    const user = input.success ? await db.user.findUnique({ where: { email: input.data.email }, include: {
      roles: { include: { role: { include: { permissions: true } } } },
    } }) : null;
    const supplied = input.success && Buffer.byteLength(input.data.password) <= 72 ? input.data.password : '';
    const valid = await bcrypt.compare(supplied, user?.passwordHash || dummyHash);
    const options = await settings();
    const hasAdminAccess = user?.roles.some(({ role }) => role.permissions.length);
    if (!supplied || !valid || !user || user.deletedAt || user.suspendedAt || (admin && !hasAdminAccess)) {
      await audit(db, user?.id, 'login.failed');
      const message = 'Invalid email or password.';
      return isInertia(req) ? flash(req, path, null, { email: message }) : res.status(401).json({ message });
    }
    if (options.verificationRequired && !user.verifiedAt) {
      const message = 'Verify your email to sign in.';
      return isInertia(req) ? flash(req, path, null, { email: message }) : res.status(403).json({ message });
    }
    await sessionOperation(req, 'regenerate');
    req.session.userId = user.id;
    const ttl = !admin && !hasAdminAccess && input.data.remember ? rememberedLifetime : lifetime;
    req.session.cookie.maxAge = ttl;
    req.session.expiresAt = Date.now() + ttl;
    await sessionOperation(req, 'save');
    req.session.stored = true;
    await audit(db, user.id, 'login.succeeded');
    return isInertia(req) ? res.redirect(303, destination) : res.json({ ok: true });
  });

  router.post('/logout', async (req, res) => {
    if (req.user) await audit(db, req.user.id, 'logout');
    await sessionOperation(req, 'destroy');
    res.clearCookie(cookieName, { secure: config.production, httpOnly: true, sameSite: 'lax' });
    if (isInertia(req)) {
      res.cookie('vimora.clear-history', '1', { secure: config.production, httpOnly: true, sameSite: 'lax', maxAge: 30000 });
      return res.redirect(303, '/account');
    }
    res.json({ ok: true });
  });

  router.post('/register', limited, async (req) => {
    const options = await settings();
    if (!options.registrationEnabled) return flash(req, '/account/register', null, { form: 'Registration is closed.' });
    const input = z.object({ name: personName, email, password }).safeParse(req.body);
    if (!input.success) return invalid(req, '/account/register', input.error);
    const { password: suppliedPassword, ...profile } = input.data;
    const passwordHash = await bcrypt.hash(suppliedPassword, 12);
    let user;
    try {
      user = await db.$transaction(async tx => {
        const created = await tx.user.create({ data: {
          ...profile, passwordHash, roles: { create: { role: { connect: { name: 'User' } } } },
        } });
        await audit(tx, created.id, 'account.registered');
        return created;
      });
    } catch (error) {
      if (error.code !== 'P2002') throw error;
    }
    if (user && config.SMTP_URL) await queueMail(user.email, 'verify');
    return flash(req, '/account', options.verificationRequired
      ? 'Check your inbox for a verification link if registration succeeded.'
      : 'You can sign in if registration succeeded.');
  });

  router.post(['/forgot', '/resend-verification'], limited, async (req) => {
    const input = email.safeParse(req.body?.email);
    if (!input.success) return flash(req, '/account/forgot', null, { email: 'Enter a valid email.' });
    const purpose = req.path === '/forgot' ? 'reset' : 'verify';
    if (config.SMTP_URL) await queueMail(input.data, purpose);
    return flash(req, '/account/forgot', 'If the account is eligible, an email will arrive shortly.');
  });

  router.post(['/verify', '/reset'], limited, async (req) => {
    const purpose = req.path === '/verify' ? 'verify' : 'reset';
    const input = z.object({ token: tokenSchema, ...(purpose === 'reset' ? { password } : {}) }).safeParse(req.body);
    const path = '/account' + req.path;
    if (!input.success) return invalid(req, path + (tokenSchema.safeParse(req.body?.token).success ? `?token=${req.body.token}` : ''), input.error);
    const hash = tokenHash(input.data.token);
    const passwordHash = purpose === 'reset' ? await bcrypt.hash(input.data.password, 12) : null;
    const success = await db.$transaction(async tx => {
      const token = await tx.accountToken.findUnique({ where: { hash } });
      if (!token || token.purpose !== purpose || token.expiresAt <= new Date()) return false;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${token.userId} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: token.userId }, select: { deletedAt: true, suspendedAt: true } });
      if (!user || user.deletedAt || user.suspendedAt) return false;
      const claimed = await tx.accountToken.deleteMany({ where: { hash, expiresAt: { gt: new Date() } } });
      if (!claimed.count) return false;
      await tx.accountToken.deleteMany({ where: { userId: token.userId, purpose } });
      await tx.user.update({ where: { id: token.userId }, data: passwordHash ? { passwordHash } : { verifiedAt: new Date() } });
      if (passwordHash) await tx.session.deleteMany({ where: { userId: token.userId } });
      await audit(tx, token.userId, 'account.' + purpose);
      return true;
    });
    return flash(req, '/account', success ? (passwordHash ? 'Password reset. Sign in with your new password.' : 'Email verified.') : null,
      success ? {} : { form: 'This link is invalid or expired.' });
  });

  router.post('/profile', async (req, res) => {
    if (!req.user) return res.redirect(303, '/account');
    const input = personName.safeParse(req.body?.name);
    if (!input.success) return flash(req, '/account', null, { name: 'Enter a name of up to 120 characters.' });
    await db.$transaction([
      db.user.update({ where: { id: req.user.id }, data: { name: input.data } }),
      audit(db, req.user.id, 'account.profile'),
    ]);
    return flash(req, '/account', 'Profile saved.');
  });

  router.post('/password', limited, async (req, res) => {
    if (!req.user) return res.redirect(303, '/account');
    const input = z.object({ currentPassword: z.string().max(72), password }).safeParse(req.body);
    if (!input.success) return invalid(req, '/account', input.error);
    const user = await db.user.findUniqueOrThrow({ where: { id: req.user.id } });
    if (!await bcrypt.compare(input.data.currentPassword, user.passwordHash)) return flash(req, '/account', null, { currentPassword: 'Check your current password.' });
    const passwordHash = await bcrypt.hash(input.data.password, 12);
    const updated = await db.$transaction(async tx => {
      const changed = await tx.user.updateMany({ where: { id: user.id, passwordHash: user.passwordHash }, data: { passwordHash } });
      if (!changed.count) return false;
      await tx.session.deleteMany({ where: { userId: user.id, id: { not: req.sessionID } } });
      await tx.accountToken.deleteMany({ where: { userId: user.id, purpose: 'reset' } });
      await audit(tx, user.id, 'account.password');
      return true;
    });
    return flash(req, '/account', updated ? 'Password updated. Other sessions were signed out.' : null, updated ? {} : { currentPassword: 'Your password changed. Try again.' });
  });

  router.post('/sessions/revoke', async (req, res) => {
    if (!req.user) return res.redirect(303, '/account');
    const sessionId = z.string().min(1).max(100).parse(req.body?.id);
    const own = await db.session.findUnique({ where: { id: req.sessionID }, select: { publicId: true } });
    if (sessionId === own?.publicId) return flash(req, '/account', null, { form: 'Use Sign out to end your current session.' });
    await db.$transaction([
      db.session.deleteMany({ where: { publicId: sessionId, userId: req.user.id } }),
      audit(db, req.user.id, 'account.session_revoked'),
    ]);
    return flash(req, '/account', 'Session revoked.');
  });

  return router;
}

export function invalid(req, path, error) {
  const errors = Object.fromEntries(error.issues.map(issue => [issue.path[0] || 'form', issue.message]));
  return flash(req, path, null, errors);
}
