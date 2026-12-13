# Vimora

Vimora is a premium activewear storefront with catalogue and stock management, guest Razorpay checkout, customer accounts, and a Super Admin panel. Express owns routes and serves a React and TypeScript client through Inertia. PostgreSQL stores catalogue, payment records, inventory history, sessions, roles and audit events.

## Local setup

Use Node.js 22.12 or newer on the 22 line, or Node.js 24 LTS, and PostgreSQL 16 or newer. The optional `docker compose up -d postgres` command starts a development database with the credentials in the example. On Windows use `npm.cmd` if PowerShell restricts `npm.ps1`.

1. Run `npm ci`. Copy `server/.env.example` to `server/.env` if the file does not exist.
2. Set the PostgreSQL connection string, a bootstrap administrator email and a unique password. Generate a session secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
3. Run the following commands from the repository root.

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Open the local origin configured in `server/.env`. `/admin` opens the administration sidebar for products, inventory, orders and sales analytics. Super Admins can use the same sidebar to manage users, roles, enquiries, categories, banners, collections, store settings, audit events and active sessions. `/account` handles customer registration, login, order history, profile and password management.

`npm run db:seed:demo` optionally adds the original 15 sample products and enriches matching slugs. Use it on a development database. A normal seed creates the system roles and the first Super Admin. Rerunning it preserves existing administrator credentials and role customizations. The original project had an environment-based administrator and no persisted customer accounts.

Development uses Vite's build watcher and the Express server on the same origin. Reload the browser after editing frontend code. Production serves the built files from Express.

## Migrate from MongoDB

Use the documented procedure in [MIGRATION.md](MIGRATION.md). The importer requires a read-only MongoDB connection and a migrated PostgreSQL database. Run it before demo seeding. Product and order IDs are preserved, and guest orders remain independent of customer accounts.

```bash
npm run db:import
npm run db:import -- --verify
```

## Product image storage

Product image uploads use the official `@vercel/blob` SDK from the Express server. Create a **public** Vercel Blob store and set `BLOB_READ_WRITE_TOKEN` in `server/.env` for local use and in the server's deployment environment. Keep the token server-side; never add a `VITE_` prefix or expose it to client code. `DATABASE_URL` remains the existing Neon PostgreSQL connection. Product image URLs continue to use the existing `Product.images` array; no database migration is needed. Admins can upload multiple images, replace or remove them, and unreferenced application uploads are deleted only after checking product, banner, and collection references.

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

## Production deployment

1. Provide a dedicated PostgreSQL database and HTTPS reverse proxy. Set `NODE_ENV=production`, `APP_URL` to the public HTTPS origin, and `TRUST_PROXY_HOPS` to the exact number of trusted reverse proxy hops. Have the trusted proxy overwrite forwarded headers. Use secrets supplied by your hosting environment. Keep the database migration process and the runtime DB user separate if the hosting platform supports it. Give the runtime account data access without schema ownership.
2. Run `npm ci`, `npm run db:generate`, and `npm run build` during build. Run `npm run db:migrate` from one release process before serving new traffic. Use `npm start` for the application process. Point readiness checks to `/health/ready` and liveness checks to `/health/live`. The app emits structured JSON logs and uses request IDs.
3. Give the application real SMTP settings and verify delivery, password reset and verification links before requiring email verification. Configure SPF, DKIM and DMARC through your email provider. Remove the initial administrator password from the runtime environment after seeding.
4. Configure Razorpay Test Mode credentials and register `/api/webhooks/razorpay` for `payment.captured` with a separate signing secret. Exercise captured, declined and cancelled payments using your own Razorpay Test Mode account. For an order marked **Stock review required**, replenish the relevant products and use **Allocate stock** on the order. Replace credentials and change modes together if activating live payments. [Razorpay integration checklist](https://security.razorpay.com/security/checklist/)
5. Review customer-facing policy wording, published business details, shipping charges and product photography. The preserved storefront contains illustrative images and operational copy that require store-specific details.

### Containers

Use `docker build -t vimora .` to build the production runtime. Supply the same production environment variables when starting it and route HTTPS through your reverse proxy. Use `docker build --target build -t vimora-release .` for a separate release image containing the Prisma migration CLI. Run `npm run db:migrate` with the migration database credentials before updating the runtime. The Compose file starts only the development PostgreSQL service.

### Backup and recovery

Use managed point-in-time recovery if available. Take a PostgreSQL custom-format backup before a release or MongoDB cutover with `pg_dump --format=custom --file=vimora.dump "$DATABASE_URL"`. Store the backup encrypted with restricted access. Rehearse restoring it into a separate empty database using `pg_restore --exit-on-error --no-owner --dbname="$RESTORE_DATABASE_URL" vimora.dump`. Run readiness, migration status and store smoke tests on the restored database before routing traffic to it. Preserve the original MongoDB snapshot and application branch during cutover. These shell examples use POSIX variable syntax.

### Operational scope

Inventory is aggregate per product. Product imagery uses HTTPS URLs and same-origin paths. Banners and collection cards accept HTTPS image URLs. CSV import is limited to 100 rows and 1 MB. Catalogue and user exports are CSV. Monthly captured sales can be exported as Excel. Paid orders with allocated stock can be marked processing, shipped and delivered, with an optional tracking reference. Customer enquiries submitted through Contact Us appear in the Super Admin inbox. Refund processing and newsletter delivery require separate integrations.
