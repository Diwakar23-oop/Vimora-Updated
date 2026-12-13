import { createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { db } from './db.js';

export function persistentRateLimit(scope, options) {
  const keyFor = key => scope + ':' + createHash('sha256').update(key).digest('hex');
  const store = {
    prefix: scope + ':',
    localKeys: false,
    async increment(key) {
      const expiresAt = new Date(Date.now() + options.windowMs);
      const [result] = await db.$queryRaw`
        INSERT INTO "RateLimitBucket" (key, hits, "expiresAt") VALUES (${keyFor(key)}, 1, ${expiresAt})
        ON CONFLICT (key) DO UPDATE SET
          hits = CASE WHEN "RateLimitBucket"."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN 1 ELSE "RateLimitBucket".hits + 1 END,
          "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN EXCLUDED."expiresAt" ELSE "RateLimitBucket"."expiresAt" END
        RETURNING hits, "expiresAt"
      `;
      return { totalHits: result.hits, resetTime: result.expiresAt };
    },
    async decrement(key) {
      await db.rateLimitBucket.updateMany({ where: { key: keyFor(key), hits: { gt: 0 } }, data: { hits: { decrement: 1 } } });
    },
    async resetKey(key) {
      await db.rateLimitBucket.deleteMany({ where: { key: keyFor(key) } });
    },
  };
  return rateLimit({ standardHeaders: 'draft-8', legacyHeaders: false, store, ...options });
}
