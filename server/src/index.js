import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { persistentRateLimit } from './rate-limit.js';
import { z, ZodError } from 'zod';
import { configuration } from './config.js';
import { startMailWorker } from './mail.js';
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

export function createApp(config, template, integrations = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  app.use(helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'same-origin' },
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
        frameSrc: ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        connectSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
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
  const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  app.use('/assets', express.static(dist + 'assets', { immutable: true, maxAge: '1y', fallthrough: false }));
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
  app.post('/api/webhooks/razorpay', express.raw({ type: 'application/json', limit: '256kb' }), razorpayWebhook);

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
  app.use(sessionLayer(config));
  registerDiscovery(app, config.APP_URL);
  app.use((req, res, next) => {
    if (/^\/(admin|system|account|bag|checkout|wishlist)(?:\/|$)/i.test(req.path)) {
      res.set('X-Robots-Tag', 'noindex, follow');
    }
    next();
  });
  app.use(inertia(template, config.APP_URL));
  app.use(identify);

  const limiter = (scope, limit) => persistentRateLimit(scope, {
    windowMs: 60000, limit, message: { message: 'Too many requests. Try again in a minute.' },
  });
  const media = createMediaHandlers(integrations.blobStorage);
  app.get('/api/products', async (req, res) => {
    const ids = typeof req.query.ids === 'string' ? req.query.ids.split(',').filter(id => /^[a-z0-9-]{1,100}$/i.test(id)).slice(0, 100) : undefined;
    res.json((await catalogue({ ids, limit: ids ? 100 : 24 })).products);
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
  app.get('/media/:id', serveMedia);
  app.post('/api/admin/media', permitMedia, limiter('media-upload', 10), express.raw({ type: imageTypes, limit: maxImageSize }), media.uploadMedia);
  app.delete('/api/admin/media', permitMediaDelete, limiter('media-delete', 20), media.deleteMedia);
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const config = configuration();
    const templateUrl = new URL('../../client/dist/index.html', import.meta.url);
    const loadTemplate = () => readFile(templateUrl, 'utf8');
    const template = config.production ? await loadTemplate() : loadTemplate;
    await db.$connect();
    const prune = async () => {
      const now = new Date();
      try {
        await Promise.all([
          db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
          db.accountToken.deleteMany({ where: { expiresAt: { lte: now } } }),
          db.rateLimitBucket.deleteMany({ where: { expiresAt: { lte: now } } }),
          db.mailJob.deleteMany({ where: { state: { in: ['delivered', 'failed', 'skipped'] }, updatedAt: { lt: new Date(now.getTime() - 30 * 86400000) } } }),
        ]);
      } catch {
        config.logger.error({ event: 'expired_credentials_cleanup_failed' });
      }
    };
    const stopMail = startMailWorker(config);
    const cleanup = setInterval(prune, 60 * 60 * 1000).unref();
    void prune();
    const server = createApp(config, template).listen(config.PORT, () => config.logger.info({ event: 'listening', port: config.PORT }));
    async function shutdown() {
      const timeout = setTimeout(() => process.exit(1), 10000).unref();
      clearInterval(cleanup);
      server.close(async () => {
        await stopMail();
        await db.$disconnect();
        clearTimeout(timeout);
      });
    }
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  } catch (error) {
    console.error('Vimora startup failed:', error.code || error.name);
    await db.$disconnect();
    process.exitCode = 1;
  }
}
