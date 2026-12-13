import './env.js';
import pino from 'pino';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(?:ql)?:\/\//),
  SESSION_SECRET: z.string().min(32),
  CRON_SECRET: z.string().min(32).optional(),
  APP_URL: z.string().url().default('http://localhost:5000'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  SMTP_URL: z.string().url().optional(),
  MAIL_FROM: z.string().min(3).optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export function configuration(env = process.env) {
  const vercel = env.VERCEL === '1';
  const result = schema.safeParse({
    ...env,
    CRON_SECRET: env.CRON_SECRET || undefined,
    TRUST_PROXY_HOPS: env.TRUST_PROXY_HOPS ?? (vercel ? 1 : 0),
    NODE_ENV: vercel ? 'production' : env.NODE_ENV,
  });
  if (!result.success) throw new Error('Invalid configuration keys: ' + result.error.issues.map(issue => issue.path.join('.')).join(', '));
  const options = result.data;
  const url = new URL(options.APP_URL);
  const production = options.NODE_ENV === 'production';
  if (production && !options.CRON_SECRET) throw new Error('CRON_SECRET is required in production.');
  if (!['http:', 'https:'].includes(url.protocol) || (production && url.protocol !== 'https:') || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('APP_URL must be the public origin. Production requires HTTPS.');
  }
  if (options.SMTP_URL && (!options.MAIL_FROM || !/^smtps?:\/\//i.test(options.SMTP_URL))) {
    throw new Error('SMTP requires a MAIL_FROM address and an SMTP or SMTPS URL.');
  }
  return { ...options, APP_URL: url.origin, production, logger: pino({ level: env.LOG_LEVEL || 'info' }) };
}
