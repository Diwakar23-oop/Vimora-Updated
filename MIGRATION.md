# Vimora migration

# Vimora data migration

This document records the MongoDB-to-PostgreSQL mapping and the safe cutover procedure. The current application uses PostgreSQL through Prisma.

| Original surface | Migration |
| --- | --- |
| Storefront, collection search and sorting, newest/best sellers/trending, product detail and sizes | Express routes and React Inertia pages with PostgreSQL catalogue queries |
| Shopping bag and wishlist | Preserve browser storage and legacy product IDs |
| Story, policies, help, responsive navigation | Preserve Vimora components and styling |
| Newsletter | Preserve consent-based subscription with unique email |
| Admin overview, products, stock history, CSV import/export, orders | Retain workflows and enforce database-backed permissions |
| Guest Razorpay checkout | Preserve order creation, server verification and failure/cancel handling |
| Environment administrator | Bootstrap one privileged account using the existing configured email and a bcrypt hash |
| Mongo products, orders, subscribers and inventory movements | Copy legacy IDs directly. Normalize order lines and delivery address and preserve payment proof references |
| Customer accounts and Super Admin | Add server sessions, customer-owned order history, settings, roles and audit records |

The original source defines no customer collection, binary upload, organizations or background jobs. The original checkout collects guest delivery details and the original admin manages products and reads orders. User accounts never inherit a guest order based solely on a matching email address.

The migration uses a local Express protocol implementation paired with the official Inertia React v2 client. The community `@inertia-node/express` package targets v3. The server implementation is covered by protocol tests. [Inertia v2 protocol](https://inertiacore.net/docs/v2/core-concepts/the-protocol/) · [Community adapter](https://github.com/ihawxg/inertia-node)

## Data mapping

| MongoDB source | PostgreSQL target | Preserved data |
| --- | --- | --- |
| `products` | `Product` | IDs, slugs, SKUs, prices, sizes, images, stock and timestamps |
| `orders` | `Order`, `OrderItem`, `OrderAddress` | IDs, line snapshots, contact and delivery details, payment references, status, checkout token hashes and timestamps |
| `newslettersubscribers` | `NewsletterSubscriber` | IDs, emails and timestamps |
| `inventorymovements` | `InventoryMovement` | IDs, stock deltas, before and after totals, reasons, actor email and timestamps |

The original ObjectId string is the PostgreSQL primary key for each imported record. New records use UUIDs. A legacy product reference that no longer resolves is retained on the affected line or movement. Legacy customer references are preserved without granting account access to old guest orders. Product deletion retains inventory movements and is blocked while an order references the product.

`User`, `Role`, `Permission`, `UserRole`, `RolePermission`, `Session`, `AuditLog`, `AccountToken`, `Settings`, `RateLimitBucket` and `MailJob` support the new accounts, admin settings and operational workflows. The bootstrap Super Admin is protected from role changes or suspension through the web UI. Custom roles can combine the application’s registered permissions. Normal accounts see their own orders and sessions.

## Cutover

1. Create and verify backups, then rehearse on a separate target. Apply Prisma migrations before running the importer. The PostgreSQL migration role needs permission to enable the trusted `pg_trgm` extension, or have the database operator enable it in advance.
2. Pause MongoDB writes, including legacy checkout writes, during the final copy. Set `MONGODB_URI` and, if needed, `MONGODB_DATABASE` on the migration process. Use a read-only source credential.
3. Run `npm run db:import`, then `npm run db:import -- --verify`. Review source and target totals, order line and address counts, and unresolved references. Address any reported field mismatch, conflicting duplicate, malformed price, or unexpected collection before cutover. The importer compares known fields and stops on drift instead of overwriting records already copied. Run it before any PostgreSQL application writes or demo seeding.
4. Run `npm run db:seed` for the application settings and bootstrap administrator. Verify catalogue browsing, sign-in and Razorpay Test Mode with your own accounts and integrations. Switch traffic and the Razorpay webhook endpoint after verification.
5. Retain the source database and snapshot. A rollback after new PostgreSQL writes requires reconciling them before switching traffic back to MongoDB.

## Security and operations

The application uses PostgreSQL sessions with HTTP-only cookies, session rotation after login, expiration, revocation and an independent public ID for session management. Express validates mutation origins and rate-limits sign-in, recovery, newsletter and checkout requests through PostgreSQL. Account tokens are hashed, expire and can be consumed once. Permission checks run against current role assignments. Administrative mutations and exports produce audit records. SMTP work runs through a leased PostgreSQL queue with retries and delivery status in the Super Admin panel.

Checkout verifies the gateway signature, captured status, amount and currency against server-owned records. The signed capture webhook and browser confirmation share one idempotent transaction. Admins can allocate replenished inventory to a captured order flagged for stock review. [Razorpay integration checklist](https://security.razorpay.com/security/checklist/)

The two principal community Express adapters reviewed, `@inertia-node/express` and `@blacklizard/inertia-express`, publish v3 support. `@arponascension/express-inertia` advertises v2 features. The chosen local v2 adapter keeps the existing Express authorization and session setup in the application and tests the protocol it uses directly. A future Inertia major upgrade should update the protocol tests alongside the client. [Inertia Node Adapter](https://github.com/ihawxg/inertia-node) · [Blacklizard Express adapter](https://github.com/blacklizard/inertia-express) · [Arpon Ascension Express adapter](https://www.npmjs.com/package/%40arponascension/express-inertia)

## Verification

- A disposable MongoDB rehearsal copied 15 products, 1 order, 1 order line, 1 delivery address, 1 subscriber and 2 inventory movements. One movement had a missing source product and retained its legacy reference. A second import inserted zero records. Verification-only mode matched the source fields and relationships.
- `npm ci`, Prisma generation and migration deployment, ESLint, TypeScript checks, the Inertia protocol test, the PostgreSQL application integration test and the Vite production build completed. `npm audit` reported zero known vulnerabilities in the installed dependency tree.
- Integration coverage includes authorization changes, cross-user order isolation, cross-origin request rejection, database rate limiting, product CRUD and CSV import/export, the Excel export, inventory audit history, captured webhook replay, and idempotent stock allocation after replenishment.
- `npm run dev` started the Express server and Vite watcher and served a paginated Inertia catalogue. A production-mode smoke test checked the Node entry point, readiness, content security policy, gzip, immutable assets and secure session cookies behind a simulated HTTPS proxy.
- Chrome smoke tests at desktop and mobile viewports exercised the storefront, search, size guide, local bag and wishlist, Inertia navigation and browser history, stock adjustment and history, role creation, account settings, registration, verification, login, profile editing, password reset, and restricted admin routes. Verification and reset emails were delivered through the new queue to a local SMTP sink.

## Performance rehearsal

The legacy application on `main` and the rebuild used local MongoDB and PostgreSQL instances with equivalent fixture catalogues. Each measurement used five warm-up requests and 50 sequential requests to `GET /api/products`. Timings include receiving the full response on the same machine. Payloads below are uncompressed.

| Fixture and version | Returned products | Median | p95 | JSON payload |
| --- | ---: | ---: | ---: | ---: |
| 15 products · MongoDB | 15 | 3.44 ms | 4.46 ms | 8,926 bytes |
| 15 products · PostgreSQL | 15 | 3.87 ms | 6.55 ms | 9,541 bytes |
| 2,015 products · MongoDB | 2,015 | 72.07 ms | 92.91 ms | 860,706 bytes |
| 2,015 products · PostgreSQL | 24 | 4.65 ms | 6.71 ms | 12,871 bytes |

The large-catalogue result measures the effect of bounded initial responses. The rebuild was slightly slower on the 15-product fixture in this run. The initial gzip JavaScript grew from about 65 KB to 174 KB with Inertia and Motion. Account, store admin and Super Admin use separate route chunks. These are local measurements with fixture data, and production latency will depend on the deployment and catalogue.

Production MongoDB data, the merchant’s Razorpay checkout, external email delivery and the Docker image require verification in the target environment. The rehearsal used local databases and an SMTP sink.
