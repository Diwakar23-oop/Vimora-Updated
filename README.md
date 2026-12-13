# Vimora

Vimora is a premium activewear storefront with catalogue and stock management, guest Razorpay checkout, customer accounts, and a Super Admin panel. Express owns routes and serves a React and TypeScript client through Inertia. PostgreSQL stores catalogue, payment records, inventory history, sessions, roles and audit events.

`client/` contains the existing React UI and Vite build. `server/` contains the Express app, Inertia adapter, Prisma schema and migrations, operational scripts, tests, and the Vercel entry point. Both use the root `package.json`, `package-lock.json` and `.env`.

## Local setup

Use Node.js 22.12 or newer on the 22 line, or Node.js 24 LTS, and PostgreSQL 16 or newer. The optional `docker compose up -d postgres` command starts a development database with the credentials in the example. On Windows use `npm.cmd` if PowerShell restricts `npm.ps1`.

1. Run `npm ci`. Copy `.env.example` to `.env` if the file does not exist.
2. Set the PostgreSQL connection string, a bootstrap administrator email and a unique password. Generate `SESSION_SECRET` and `CRON_SECRET` with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
3. Run the following commands from the repository root.

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Open the local origin configured in `.env`. `/admin` opens the administration sidebar for products, inventory, orders and sales analytics. Super Admins can use the same sidebar to manage users, roles, enquiries, categories, banners, collections, store settings, audit events and active sessions. `/account` handles customer registration, login, order history, profile and password management.

`npm run db:seed:demo` optionally adds the original 15 sample products and enriches matching slugs. Use it on a development database. A normal seed creates the system roles and the first Super Admin. Rerunning it preserves existing administrator credentials and role customizations. The original project had an environment-based administrator and no persisted customer accounts.

Development runs Vite as Express middleware with React Fast Refresh. The browser uses the same origin for pages, assets and API requests. Restart `npm run dev` after editing Express source. For a standalone Node run, `npm run build` generates the Prisma client and compiles the frontend, then `npm start` serves the built application. Set `NODE_ENV=production` and the public HTTPS `APP_URL` for a production Node run.

## Migrate from MongoDB

Use the documented procedure in [MIGRATION.md](MIGRATION.md). The importer requires a read-only MongoDB connection and a migrated PostgreSQL database. Run it before demo seeding. Product and order IDs are preserved, and guest orders remain independent of customer accounts.

```bash
npm run db:import
npm run db:import -- --verify
```

## Product image storage

Product image uploads use the official `@vercel/blob` SDK from the Express server. Create a **public** Vercel Blob store and set `BLOB_READ_WRITE_TOKEN` in `.env` for local use and in Vercel's server environment. Keep the token server-side; never add a `VITE_` prefix or expose it to client code. `DATABASE_URL` remains the existing Neon PostgreSQL connection. Product image URLs continue to use the existing `Product.images` array; no database migration is needed. Admins can upload multiple images, replace or remove them, and unreferenced application uploads are deleted only after checking product, banner, and collection references.

The existing `/media/:id` route remains available while older images are migrated. Preview legacy database-backed images with:

```bash
npm run db:media-migrate -- --dry-run
```

After setting up Blob credentials and reviewing the dry-run counts, copy and verify the referenced legacy images, then switch their database URLs:

```bash
npm run db:media-migrate -- --apply
```

The migration uploads each referenced image and verifies the copied bytes before updating Neon references in a transaction. It retains the original `AdminImage` rows and files; review the storefront and admin previews before separately cleaning up any legacy copies. Unreferenced image files in the repository are not assigned to products automatically.

## Testing

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Set `VIMORA_TEST_DATABASE_URL` to a dedicated test database with the migrations applied to include the PostgreSQL HTTP tests. These tests insert isolated fixture rows into that database. See [MIGRATION.md](MIGRATION.md) for the test and benchmark results.

## Vercel deployment

Import the repository root as one Vercel project using the Express framework preset and Node.js 24. The configured build stages hashed Vite assets on the Vercel CDN under `/assets/*`. The Express Node.js Function handles pages, API endpoints and webhooks on the same domain. The Inertia HTML template and manifest are packaged with the function. Vercel Cron invokes authenticated endpoints to process one queued mail job per minute and clean up expired records hourly. These schedules require Vercel Pro or Enterprise. [Express on Vercel](https://vercel.com/docs/frameworks/backend/express) · [Cron usage and pricing](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)

Set these server-side Vercel environment variables before deploying:

| Variable | Requirement |
| --- | --- |
| `DATABASE_URL` | Required. Use the Neon pooled endpoint with TLS. The function reuses a five-connection pool across requests. |
| `APP_URL` | Required; the public HTTPS origin, without a path. |
| `SESSION_SECRET` | Required; at least 32 characters of random data. |
| `CRON_SECRET` | Required; at least 32 random characters. Vercel Cron sends it as a bearer token. |
| `TRUST_PROXY_HOPS` | Defaults to `1` on Vercel and `0` elsewhere. |
| `DATABASE_URL_UNPOOLED` | Set in the migration environment to the Neon direct connection string; Prisma migrations prefer it when present. |
| `BLOB_READ_WRITE_TOKEN` | Required for admin image uploads; Vercel Blob token. |
| `SMTP_URL`, `MAIL_FROM` | Optional, but required for account verification, password reset and order emails. |
| `RAZORPAY_MODE`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Required to accept payments; configure Test Mode first and register `/api/webhooks/razorpay`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Needed only for the one-time initial `npm run db:seed`; do not keep the bootstrap password in runtime settings after seeding. |

Run `npm run db:migrate` against the direct Neon endpoint from a trusted release environment before routing production traffic. The Vercel build generates Prisma Client without applying migrations. Use a separate Neon branch and the preview's HTTPS origin for preview verification. The Docker image remains available for a persistent Node deployment. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)

Exercise Razorpay Test Mode checkout, capture webhooks, email delivery, cron endpoints and authenticated sessions on the deployed preview before switching to live payments. Configure SPF, DKIM and DMARC through the SMTP provider. Review customer-facing policy wording, published business details, shipping charges and product photography; the storefront contains illustrative imagery and operational copy that need store-specific review.

### Containers

Use `docker build -t vimora .` to build the production runtime. Supply the same production environment variables when starting it and route HTTPS through your reverse proxy. Use `docker build --target build -t vimora-release .` for a separate release image containing the Prisma migration CLI. Run `npm run db:migrate` with the migration database credentials before updating the runtime. The Compose file starts only the development PostgreSQL service.

### Backup and recovery

Use managed point-in-time recovery if available. Take a PostgreSQL custom-format backup before a release or MongoDB cutover with `pg_dump --format=custom --file=vimora.dump "$DATABASE_URL_UNPOOLED"`. Store the backup encrypted with restricted access. Rehearse restoring it into a separate empty database using `pg_restore --exit-on-error --no-owner --dbname="$RESTORE_DATABASE_URL" vimora.dump`. Run readiness, migration status and store smoke tests on the restored database before routing traffic to it. Preserve the original MongoDB snapshot and application branch during cutover. These shell examples use POSIX variable syntax.

### Operational scope

Inventory is aggregate per product. Product imagery uses HTTPS URLs and same-origin paths. Banners and collection cards accept HTTPS image URLs. CSV import is limited to 100 rows and 1 MB. Catalogue and user exports are CSV. Monthly captured sales can be exported as Excel. Paid orders with allocated stock can be marked processing, shipped and delivered, with an optional tracking reference. Customer enquiries submitted through Contact Us appear in the Super Admin inbox. Refund processing and newsletter delivery require separate integrations.
