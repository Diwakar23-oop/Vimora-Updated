import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from './db.js';
import { renderAdmin } from './admin.js';
import { ownerTabs, readOwnerTab } from './owner.js';
import { publicPreferences } from './storefront.js';
import { queueMail } from './mail.js';
import { audit, customerRedirect, flash, invalid, password, personName, permissions, settings } from './auth.js';

const publicUser = {
  id: true, email: true, name: true, verifiedAt: true, suspendedAt: true, deletedAt: true, createdAt: true,
  roles: { select: { roleId: true, role: { select: { name: true } } } },
};
const activeSessionFields = { id: true, publicId: true, createdAt: true, expiresAt: true };
const pageNumber = value => Math.max(1, Math.min(10000, parseInt(value, 10) || 1));
const size = 25;
const paging = page => ({ skip: (page - 1) * size, take: size + 1 });

export function accountPages() {
  const router = Router();
  router.get('/account', (req) => req.inertia(req.user ? (req.user.permissions.length ? 'AdminAccount' : 'Account') : 'AccountAccess', {
    mode: 'login', options: settings, next: customerRedirect(req.query.next),
    ...(!req.user?.permissions.length ? { storefrontPreferences: publicPreferences } : {}),
    ...(req.user ? {
      orders: () => db.order.findMany({
        where: { customerId: req.user.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...paging(pageNumber(req.query.page)),
        select: { id: true, amount: true, status: true, paymentStatus: true, fulfilmentStatus: true, trackingReference: true, createdAt: true, items: { select: { name: true, size: true, qty: true } } },
      }),
      page: pageNumber(req.query.page),
      sessions: () => db.session.findMany({
        where: { userId: req.user.id, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' }, select: activeSessionFields, take: 100,
      }).then(rows => rows.map(({ id, publicId, ...row }) => ({ ...row, id: publicId, current: id === req.sessionID }))),
    } : {}),
  }));
  router.get('/account/:mode', (req, res, next) => {
    if (!['register', 'forgot', 'verify', 'reset'].includes(req.params.mode)) return next();
    const raw = req.query.token;
    const token = typeof raw === 'string' && /^[a-f0-9]{64}$/.test(raw) ? raw : '';
    return req.inertia('AccountAccess', { mode: req.params.mode, options: settings, token, storefrontPreferences: publicPreferences });
  });

  router.get('/admin', renderAdmin);
  return router;
}

const email = z.string().trim().toLowerCase().email().max(254);
const roleKeys = z.array(z.string().uuid()).max(30);
const managedPermissions = permissions.filter(key => key !== 'system.manage');

export function systemPages(config) {
  const router = Router();
  router.use('/system', (req, res, next) => {
    if (!req.user) return res.redirect(303, '/account');
    if (!req.user.roles.includes('Super Admin') || !req.user.permissions.includes('system.manage')) {
      return req.inertia('Error', { status: 403 }, 403);
    }
    next();
  });

  const couponInput = z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,24}$/),
    percent: z.coerce.number().int().min(1).max(90),
    minSubtotalPaise: z.coerce.number().int().min(0).max(1000000000),
    active: z.boolean(),
    expiresAt: z.union([z.literal(''), z.iso.date()]),
  });
  router.post('/system/coupons', async req => {
    const input = couponInput.safeParse(req.body);
    const path = '/system?tab=coupons';
    if (!input.success) return flash(req, path, null, { coupon: 'Enter a valid coupon code, percentage, minimum and expiry.' });
    const { expiresAt, ...fields } = input.data;
    const row = { ...fields, expiresAt: expiresAt ? new Date(expiresAt + 'T18:30:00.000Z') : null };
    await db.$transaction(async tx => {
      await tx.coupon.upsert({ where: { code: row.code }, create: row, update: row });
      await audit(tx, req.user.id, 'coupon.saved', row.code);
    });
    return flash(req, path, 'Coupon saved.');
  });

  router.post('/system/reviews/:id', async req => {
    const state = z.enum(['published', 'rejected']).parse(req.body?.state);
    const changed = await db.$transaction(async tx => {
      const result = await tx.productReview.updateMany({ where: { id: req.params.id, NOT: { state } }, data: { state } });
      if (result.count) await audit(tx, req.user.id, 'review.' + state, req.params.id);
      return result.count;
    });
    return flash(req, '/system?tab=reviews', changed ? 'Review updated.' : null, changed ? {} : { review: 'Review is already in that state or unavailable.' });
  });

  router.get('/system', (req) => {
    const tab = ['users', 'roles', 'settings', 'activity', 'sessions', 'jobs', 'coupons', 'reviews', ...ownerTabs].includes(req.query.tab) ? req.query.tab : 'overview';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const status = ['active', 'suspended', 'deleted'].includes(req.query.status) ? req.query.status : '';
    const sort = req.query.sort === 'name' ? 'name' : 'recent';
    const page = pageNumber(req.query.page);
    const where = {
      ...(q ? { OR: ['name', 'email'].map(key => ({ [key]: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } })) } : {}),
      ...(status === 'active' ? { deletedAt: null, suspendedAt: null }
        : status === 'suspended' ? { deletedAt: null, suspendedAt: { not: null } }
          : status === 'deleted' ? { deletedAt: { not: null } } : {}),
    };
    const props = { tab, q, status, sort, page, pageSize: size };
    if (tab === 'overview') props.overview = async () => {
      const [total, active, suspended, sessions, errors, queuedMail, failedMail] = await Promise.all([
        db.user.count({ where: { deletedAt: null } }),
        db.user.count({ where: { deletedAt: null, suspendedAt: null } }),
        db.user.count({ where: { deletedAt: null, suspendedAt: { not: null } } }),
        db.session.count({ where: { userId: { not: null }, expiresAt: { gt: new Date() } } }),
        db.auditLog.count({ where: { action: 'request.error', createdAt: { gte: new Date(Date.now() - 86400000) } } }),
        db.mailJob.count({ where: { state: { in: ['queued', 'processing'] } } }),
        db.mailJob.count({ where: { state: 'failed', updatedAt: { gte: new Date(Date.now() - 86400000) } } }),
      ]);
      return { total, active, suspended, sessions, errors, queuedMail, failedMail, database: 'Available', uptimeSeconds: Math.floor(process.uptime()) };
    };
    if (tab === 'users') props.users = () => db.user.findMany({
      where, select: publicUser, orderBy: [sort === 'name' ? { name: 'asc' } : { createdAt: 'desc' }, { id: 'asc' }], ...paging(page),
    });
    if (tab === 'roles' || tab === 'users') props.roles = () => db.role.findMany({
      ...(tab === 'roles' ? paging(page) : { take: 100 }), include: { permissions: true }, orderBy: { name: 'asc' },
    });
    if (ownerTabs.includes(tab)) {
      props.ownerItems = () => readOwnerTab(tab, req.query, paging(page));
      props.enquiryStatus = typeof req.query.enquiryStatus === 'string' ? req.query.enquiryStatus : '';
      props.selected = typeof req.query.selected === 'string' ? req.query.selected.slice(0, 80) : '';
    }
    if (tab === 'reviews') props.reviews = () => db.productReview.findMany({
      ...(q && { where: { product: { name: { contains: q, mode: 'insensitive' } } } }),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...paging(page),
      select: { id: true, rating: true, body: true, state: true, createdAt: true, product: { select: { name: true, slug: true } } },
    });
    if (tab === 'coupons') props.coupons = () => db.coupon.findMany({
      where: q ? { code: { contains: q.toUpperCase().replace(/[^A-Z0-9-]/g, '') } } : {},
      orderBy: { code: 'asc' }, ...paging(page),
    });
    if (tab === 'roles') props.permissions = managedPermissions;
    if (tab === 'settings') props.options = settings;
    if (tab === 'activity') props.activity = () => db.auditLog.findMany({
      ...(q ? { where: { action: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } } } : {}),
      include: { actor: { select: { email: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...paging(page),
    });
    if (tab === 'sessions') props.sessions = () => db.session.findMany({
      where: { userId: { not: null }, expiresAt: { gt: new Date() } },
      select: { ...activeSessionFields, user: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...paging(page),
    }).then(rows => rows.map(({ id, publicId, ...row }) => ({ ...row, id: publicId, current: id === req.sessionID })));
    if (tab === 'jobs') props.jobs = () => db.mailJob.findMany({
      select: { id: true, orderId: true, purpose: true, state: true, attempts: true, createdAt: true, updatedAt: true, user: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...paging(page),
    });
    return req.inertia('System', props);
  });

  router.get('/system/users.csv', async (req, res) => {
    await audit(db, req.user.id, 'user.export');
    const cell = value => '"' + (/^[\s]*[=+\-@\t\r]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
    res.type('text/csv').attachment('vimora-users.csv').write('id,name,email,status,createdAt\r\n');
    let cursor;
    while (!res.destroyed) {
      const rows = await db.user.findMany({ select: publicUser, orderBy: { id: 'asc' }, take: 500, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
      for (const row of rows) {
        if (!res.write([row.id, row.name, row.email, row.deletedAt ? 'deleted' : row.suspendedAt ? 'suspended' : 'active', row.createdAt.toISOString()].map(cell).join(',') + '\r\n')) {
          await new Promise(resolve => {
            const resume = () => { res.off('drain', resume); res.off('close', resume); resolve(); };
            res.once('drain', resume);
            res.once('close', resume);
            if (res.destroyed) resume();
          });
        }
        if (res.destroyed) return;
      }
      if (rows.length < 500) break;
      cursor = rows.at(-1).id;
    }
    res.end();
  });

  async function permittedRoles(tx, ids) {
    const roles = await tx.role.findMany({ where: { id: { in: [...new Set(ids)] }, name: { not: 'Super Admin' } } });
    return roles.length === new Set(ids).size;
  }

  router.post('/system/users', async (req) => {
    const path = '/system?tab=users';
    const input = z.object({ email, name: personName, password, roles: roleKeys }).safeParse(req.body);
    if (!input.success) return invalid(req, path, input.error);
    const { password: supplied, roles, ...profile } = input.data;
    const passwordHash = await bcrypt.hash(supplied, 12);
    let user;
    try {
      user = await db.$transaction(async tx => {
        if (!await permittedRoles(tx, roles)) return null;
        const created = await tx.user.create({ data: { ...profile, passwordHash, roles: { create: [...new Set(roles)].map(roleId => ({ roleId })) } } });
        await audit(tx, req.user.id, 'user.create', created.id);
        return created;
      });
    } catch (error) {
      if (error.code === 'P2002') return flash(req, path, null, { email: 'That email is already in use.' });
      throw error;
    }
    return user ? flash(req, path, 'User created.') : flash(req, path, null, { form: 'Choose valid roles.' });
  });

  router.post('/system/users/:id', async (req) => {
    const path = '/system?tab=users';
    const input = z.object({
      name: personName.optional(), email: email.optional(), roles: roleKeys.optional(),
      action: z.enum(['edit', 'suspend', 'restore', 'delete', 'verify-email']),
    }).safeParse(req.body);
    if (!input.success) return invalid(req, path, input.error);
    const { action, roles, ...profile } = input.data;
    let user;
    try {
      user = await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${req.params.id} FOR UPDATE`;
        const current = await tx.user.findUnique({ where: { id: req.params.id }, select: publicUser });
        if (!current || current.roles.some(({ role }) => role.name === 'Super Admin')) return null;
        if (action === 'verify-email') return current.deletedAt || current.suspendedAt || current.verifiedAt ? null : current;
        if (roles && !await permittedRoles(tx, roles)) return null;
        const changedEmail = action === 'edit' && profile.email && profile.email !== current.email;
        const data = {
          edit: { ...profile, ...(changedEmail ? { verifiedAt: null } : {}) },
          suspend: { suspendedAt: new Date() },
          restore: { suspendedAt: null, deletedAt: null },
          delete: { deletedAt: new Date(), suspendedAt: new Date() },
        }[action];
        const updated = await tx.user.update({ where: { id: current.id }, data });
        if (action === 'edit' && roles) {
          await tx.userRole.deleteMany({ where: { userId: current.id } });
          if (roles.length) await tx.userRole.createMany({ data: [...new Set(roles)].map(roleId => ({ roleId, userId: current.id })) });
        }
        if (changedEmail || action === 'delete' || action === 'suspend') {
          await tx.session.deleteMany({ where: { userId: current.id } });
          await tx.accountToken.deleteMany({ where: { userId: current.id } });
        }
        await audit(tx, req.user.id, 'user.' + action, current.id);
        return updated;
      });
    } catch (error) {
      if (error.code === 'P2002') return flash(req, path, null, { email: 'That email is already in use.' });
      throw error;
    }
    if (!user) return flash(req, path, null, { form: 'This user or role assignment cannot be changed.' });
    if (action === 'verify-email') {
      if (!config.SMTP_URL) return flash(req, path, null, { form: 'Configure SMTP to send verification email.' });
      const queued = await queueMail(user.email, 'verify');
      if (queued) await audit(db, req.user.id, 'user.verification_queued', user.id);
      return flash(req, path, queued ? 'Verification email queued.' : 'A verification email is already queued or was requested recently.');

    }
    return flash(req, path, 'User updated.');
  });

  router.post(['/system/roles', '/system/roles/:id'], async (req) => {
    const path = '/system?tab=roles';
    const deleting = req.body?.action === 'delete' && req.params.id;
    const input = z.object({
      name: z.string().trim().min(2).max(60),
      permissions: z.array(z.enum(managedPermissions)).max(managedPermissions.length),
    }).safeParse(req.body);
    if (!deleting && !input.success) return invalid(req, path, input.error);
    try {
      const changed = await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(464685)::text`;
        const role = req.params.id ? await tx.role.findUnique({ where: { id: req.params.id } }) : null;
        if (req.params.id && !role) return false;
        if (role?.name === 'Super Admin' || (deleting && role.system)) return false;
        if (deleting) {
          await tx.role.delete({ where: { id: role.id } });
          await audit(tx, req.user.id, 'role.delete', role.id);
          return true;
        }
        const { name, permissions: keys } = input.data;
        if (!role?.system && await tx.role.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(role ? { NOT: { id: role.id } } : {}) } })) return false;
        const saved = role
          ? await tx.role.update({ where: { id: role.id }, data: { name: role.system ? role.name : name } })
          : await tx.role.create({ data: { name } });
        await tx.rolePermission.deleteMany({ where: { roleId: saved.id } });
        if (keys.length) await tx.rolePermission.createMany({ data: [...new Set(keys)].map(permissionKey => ({ roleId: saved.id, permissionKey })) });
        await audit(tx, req.user.id, role ? 'role.edit' : 'role.create', saved.id);
        return true;
      });
      return changed ? flash(req, path, 'Roles updated.') : flash(req, path, null, { form: 'This role cannot be changed or its name is already in use.' });
    } catch (error) {
      if (error.code === 'P2002') return flash(req, path, null, { form: 'That role name is already in use.' });
      throw error;
    }
  });

  router.post('/system/settings', async (req) => {
    const path = '/system?tab=settings';
    const input = z.object({
      registrationEnabled: z.boolean(), verificationRequired: z.boolean(),
      announcement: z.string().trim().max(180).nullable().optional(),
      supportEmail: z.string().trim().email().max(254).nullable().optional(),
    }).safeParse(req.body);
    if (!input.success) return invalid(req, path, input.error);
    if (input.data.verificationRequired && !config.SMTP_URL) return flash(req, path, null, { form: 'Configure SMTP before requiring verification.' });
    await db.$transaction([
      db.settings.upsert({ where: { id: 1 }, create: { id: 1, ...input.data }, update: input.data }),
      audit(db, req.user.id, 'settings.update'),
    ]);
    return flash(req, path, 'Settings saved.');
  });

  router.post('/system/sessions/revoke', async (req) => {
    const id = z.string().min(1).max(100).parse(req.body?.id);
    const path = '/system?tab=sessions';
    const own = await db.session.findUnique({ where: { id: req.sessionID }, select: { publicId: true } });
    if (id === own?.publicId) return flash(req, path, null, { form: 'Use Sign out to end your session.' });
    await db.$transaction([
      db.session.deleteMany({ where: { publicId: id, userId: { not: null } } }),
      audit(db, req.user.id, 'session.revoke'),
    ]);
    return flash(req, path, 'Session revoked.');
  });

  return router;
}
