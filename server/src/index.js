import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { persistentRateLimit } from './rate-limit.js';
import { z, ZodError } from 'zod';
import { db } from './db.js';
import { accountActions, audit, identify, sessionLayer } from './auth.js';
import { inertia } from './inertia.js';
import { registerDiscovery } from './discovery.js';
import { storefront } from './storefront.js';
import { admin, invalidateDashboard } from './admin.js';
import { owner, submitEnquiry } from './owner.js';
import { recordStoreView } from './admin-insights.js';
import { createMediaHandlers, imageTypes, maxImageSize, permitMedia, permitMediaDelete, serveMedia } from './admin-media.js';
import { customerPages } from './customer.js';
import { accountPages, systemPages } from './system.js';
import { catalogue } from './catalogue.js';
import { createCheckoutRouter, razorpayWebhook } from './checkout.js';
import { registerScheduledTasks } from './maintenance.js';

export function createApp(config, template, integrations = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  const vite = integrations.vite;
  const viteNonce = (_req, res) => "'nonce-" + res.locals.viteNonce + "'";
  if (vite) {
    app.use((_req, res, next) => {
      res.locals.viteNonce = randomUUID();
      next();
    });
  }
  app.use(helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'same-origin' },
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", 'https://checkout.razorpay.com', ...(vite ? [viteNonce] : [])],
        frameSrc: ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        connectSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com', ...(vite ? ['ws:', 'wss:'] : [])],
        upgradeInsecureRequests: config.production ? [] : null,
      },
    },
  }));
  app.use(compression());
  app.use((req, res, next) => {
    if (['POST', 'PATCH', 'DELETE'].includes(req.method) && /^\/(?:api\/(?:admin|checkout|webhooks)|account|system)(?:\/|$)/.test(req.path)) {
      res.once('finish', () => { if (res.statusCode >= 200 && res.statusCode < 400) invalidateDashboard(); });
    }
    next();
  });
  if (vite) {
    app.use(vite.middlewares);
  } else if (integrations.staticAssets) {
    app.use('/assets', express.static(integrations.staticAssets, { immutable: true, maxAge: '1y', fallthrough: false }));
  }
  app.use((req, res, next) => {
    const start = performance.now();
    const id = randomUUID();
    res.set('X-Request-Id', id);
    req.requestId = id;
    res.on('finish', () => config.logger.info({
      requestId: id, method: req.method, route: String(req.route?.path || 'unmatched'),
      status: res.statusCode, durationMs: Math.round(performance.now() - start),
    }));
    next();
  });

  app.get('/health/live', (req, res) => res.json({ ok: true }));
  app.get(['/health/ready', '/api/health'], async (req, res) => {
    try {
      await db.$queryRaw`SELECT 1 FROM "MailJob" LIMIT 1`;
      res.json({ ok: true, database: 'available' });
    } catch {
      res.status(503).json({ ok: false, database: 'unavailable' });
    }
  });
  registerScheduledTasks(app, config, {
    processMail: integrations.processMail,
    pruneExpired: integrations.pruneExpired,
  });
  app.post('/api/webhooks/razorpay', express.raw({ type: 'application/json', limit: '256kb' }), razorpayWebhook);
  registerDiscovery(app, config.APP_URL);
  app.get('/media/:id', serveMedia);
  app.get('/api/products', async (req, res) => {
    const ids = typeof req.query.ids === 'string' ? req.query.ids.split(',').filter(id => /^[a-z0-9-]{1,100}$/i.test(id)).slice(0, 100) : undefined;
    res.set('Cache-Control', 'no-store').json((await catalogue({ ids, limit: ids ? 100 : 24 })).products);
  });

  app.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('Origin');
      if (origin !== config.APP_URL && (origin || req.get('Sec-Fetch-Site') !== 'same-origin')) {
        return res.status(403).json({ message: 'Request origin could not be verified.' });
      }
    }
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(sessionLayer(config));
  app.use((req, res, next) => {
    if (/^\/(admin|system|account|bag|checkout|wishlist)(?:\/|$)/i.test(req.path)) {
      res.set('X-Robots-Tag', 'noindex, follow');
    }
    next();
  });
  app.use(inertia(template, config.APP_URL, integrations.assetVersion));
  app.use(identify);

  const limiter = (scope, limit) => persistentRateLimit(scope, {
    windowMs: 60000, limit, message: { message: 'Too many requests. Try again in a minute.' },
  });
  const media = createMediaHandlers({
    ...integrations.blobStorage,
    logger: config.logger,
  });
  app.post('/api/newsletter', limiter('newsletter', 8), async (req, res) => {
    const { email } = z.object({
      email: z.string().trim().toLowerCase().max(254).email(), consent: z.literal(true),
    }).parse(req.body);
    await db.newsletterSubscriber.upsert({ where: { email }, create: { email }, update: {} });
    res.json({ ok: true, message: 'Your email is subscribed to Vimora updates.' });
  });
  const actions = accountActions(config);
  app.use('/account', actions);
  app.post('/api/admin/login', (req, res) => res.redirect(307, '/account/admin/login'));
  app.use('/api/checkout', limiter('checkout', 30), createCheckoutRouter(integrations));
  app.post('/api/admin/media', permitMedia, limiter('media-upload', 10), express.raw({ type: imageTypes, limit: maxImageSize }), media.uploadMedia);
  app.delete('/api/admin/media', permitMediaDelete, limiter('media-delete', 20), media.deleteMedia);
  app.use('/api/admin/media', (error, req, res, next) => {
    if (res.headersSent) return next(error);
    config.logger.error({
      event: 'media_upload_stage',
      requestId: req.requestId,
      stage: 'request_middleware',
      name: error?.name,
      code: error?.code || error?.type,
    });
    if (error?.type === 'entity.too.large') {
      return res.status(413).json({ message: 'Choose a PNG, JPEG or WEBP image under 2 MB.' });
    }
    return res.status(error?.status >= 400 && error?.status < 600 ? error.status : 500).json({
      message: error?.status >= 400 && error?.status < 500
        ? (error.message || 'The image upload request could not be completed.')
        : 'The image upload could not be completed.',
    });
  });
  app.post('/api/store/view', limiter('store-view', 90), recordStoreView);
  app.post('/api/enquiries', limiter('enquiry', 5), submitEnquiry);
  app.use('/api/admin/owner', owner);
  app.use('/api/admin', admin);
  app.use(customerPages());
  app.use(accountPages());
  app.use(systemPages(config));
  app.use(storefront);
  app.use((req, res) => req.path.startsWith('/api/')
    ? res.status(404).json({ message: 'Endpoint not found.' })
    : req.inertia('Error', { status: 404 }, 404));

  app.use(async (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof ZodError ? 400 : error.code === 'P2002' ? 409 : error.code === 'P2025' ? 404
      : Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    if (status >= 500) {
      config.logger.error({ event: 'request_failed', requestId: req.requestId, name: error.name, code: error.code });
      await audit(db, req.user?.id, 'request.error', req.requestId).catch(() => {});
    }
    const message = error instanceof ZodError ? error.issues.map(({ path, message: detail }) => `${path.join('.')}: ${detail}`).join('; ')
      : error.code === 'P2002' ? 'A record with these unique details already exists.'
      : status >= 500 ? 'The request could not be completed.' : error.type ? 'Invalid request body.' : error.message;
    if (req.path.startsWith('/api/') || !req.inertia) return res.status(status).json({ message });
    return req.inertia('Error', { status }, status).catch(next);
  });
  return app;
}
