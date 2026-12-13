import { timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { processMailJobOnce } from './mail.js';

export async function pruneExpiredData() {
  const now = new Date();
  const [sessions, tokens, rateLimits, mailJobs] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.accountToken.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.rateLimitBucket.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.mailJob.deleteMany({
      where: { state: { in: ['delivered', 'failed', 'skipped'] }, updatedAt: { lt: new Date(now.getTime() - 30 * 86400000) } },
    }),
  ]);
  return { sessions: sessions.count, tokens: tokens.count, rateLimits: rateLimits.count, mailJobs: mailJobs.count };
}

export function registerScheduledTasks(app, config, tasks = {}) {
  const processMail = tasks.processMail || (() => processMailJobOnce(config));
  const pruneExpired = tasks.pruneExpired || pruneExpiredData;
  const authorize = (req, res, next) => {
    if (!config.CRON_SECRET) return res.sendStatus(503);
    const supplied = Buffer.from(req.get('Authorization') || '');
    const expected = Buffer.from(`Bearer ${config.CRON_SECRET}`);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return res.sendStatus(401);
    return next();
  };

  app.get('/api/internal/mail-worker', authorize, async (req, res) => {
    res.json({ processed: await processMail() });
  });
  app.get('/api/internal/maintenance', authorize, async (req, res) => {
    res.json({ cleaned: await pruneExpired() });
  });
}
