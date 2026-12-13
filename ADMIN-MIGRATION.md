# Vimora Super Admin migration report

The reference is the LaxmanRekha owner workspace in `C:\Users\adity\Desktop\aniket`. The target is Vimora. The reference checkout was read only. The target rollback snapshot was saved at `%TEMP%\vimora-verification\before-super-admin-completion.zip` before this pass. The snapshot excludes ignored files, including environment credentials.

## Module comparison

| Reference | Result in Vimora |
| --- | --- |
| Dashboard, navigation, profile and notifications | Burgundy and ivory workspace, collapsible sidebar, mobile drawer, profile and enquiry menu, metric cards and sales charts. Section navigation lives in the sidebar. |
| Products and categories | Paginated catalogue table, filters, product detail and edit dialogs, image upload, category management, draft duplication, bulk publish and draft, stock history, stock adjustment and CSV. |
| Customers and permissions | Vimora account CRUD, roles, session revocation and customer summaries with owned orders. The reference uses separate contacts keyed by phone. Vimora retains guest order addresses as historical snapshots. |
| Enquiries | Search and status filters, details, internal notes, notifications and filtered CSV. Customers submit enquiries from Contact Us. Reply opens the email client. |
| Orders | Search by order reference or customer, payment and fulfilment filters, date range and cursor pagination. The order dialog loads detail on demand. Existing Razorpay verification and stock-review safeguards govern fulfilment. |
| Analytics and reports | Captured sales, traffic, product views, enquiries and order outcomes, backed by the database. Browser visits are deduplicated within a browser tab session. Monthly captured sales export to Excel. |
| Banners and collections | Managed desktop and mobile images, ordering, publish status, collection products and storefront rendering. |
| Store settings | Storefront announcement, support email, registration and email verification. |

The primary layout and reusable visuals follow the Aniket workspace. Several screens use Vimora-specific fields and permissions, so page-by-page visual and feature parity is incomplete. Aniket's WhatsApp-to-order conversion, staff-entered partial payments and refunds, enquiry email templates and delivery history, full storefront configuration catalogue, contact anonymization, and campaign attribution remain outside this implementation. Live payment and external SMTP flows require provider credentials and were not exercised in this pass.

## Implementation and database changes

- Replaced inline product rows and the order cards with scrollable catalogue and order tables. Product, content, customer and order detail workflows use keyboard-dismissable dialogs.
- Added an additive Prisma migration for store activity, image assets, and order filters. Applied it to the Supabase `vimora` schema. No existing records were removed by the migration.
- Joined session, active account and current permissions in a single query. Authorization still runs on the server for each protected request, including media upload, customer details and enquiry export.
- Dashboard aggregation runs in one SQL query with a short in-process cache. Successful administrative, checkout and account mutations invalidate it. Sidebar hover prefetch caches eligible navigation in memory. Prefetch preserves session flash messages. Chart code is loaded on demand.
- Image uploads allow PNG, JPEG and WEBP with a 2 MB limit, signature checks, rate limiting, audit records and immutable public asset URLs. CSV output neutralizes spreadsheet formulas. Order and enquiry details are fetched only when opened.

## Verification and timing

Lint, TypeScript, PostgreSQL integration tests, Inertia protocol tests, prefetch flash tests and the production build passed. Chrome verified the sidebar and admin routes at 320, 390, 768 and 1440 pixels. Browser flows exercised creating a product with an uploaded image, product detail, order filtering and fulfilment, publishing content, and submitting and updating an enquiry. Server search and pagination returned 20 rows from 1,500 matching products in a disposable test database. Supabase smoke checks passed for readiness, the storefront, authenticated dashboard and analytics.

| Local fixture measurement | Before median | After median | Before p95 | After p95 |
| --- | ---: | ---: | ---: | ---: |
| Sidebar switch after hovering the link | 55 ms | 75 ms | 63 ms | 93 ms |
| Product list API | 13 ms | 21 ms | 49 ms | 126 ms |
| Dashboard API | 19 ms | 13 ms | 33 ms | 17 ms |

Ten samples per metric, in Chrome against local PostgreSQL and a small fixture. These runs show a faster dashboard API, with slower navigation and product list timings in the local comparison. The updated sidebar's measured p95 remained under 100 ms locally.

Against Supabase from this workstation, four product API samples took 1,706, 440, 447 and 462 ms. Four dashboard samples took 360, 212, 221 and 181 ms. The before run against Supabase stopped on a database connection error, so a full paired hosted comparison is unavailable. The hosted measurements do not establish a 200 ms API target.

## Deployment commands

From the Vimora repository root, use the configured target environment and run:

```bash
npm ci
npm run db:generate
npm run db:migrate
npm run build
npm start
```

Keep `server/.env` private. The development instance uses the already configured Supabase database and runs on port 5001.
