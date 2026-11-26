# Vimora — Premium Activewear Store

A React + Vite storefront and Express + MongoDB API for a premium activewear brand. Includes a responsive Vimora storefront, MongoDB-backed product browsing, persistent shopping bag, product details, policy pages, admin authentication/API, newsletter opt-ins, and server-side Razorpay order creation and signature verification.

## 1. Install the tools on Windows
1. Install **Node.js LTS** from https://nodejs.org/ (keep the default options).
2. Install **Visual Studio Code** from https://code.visualstudio.com/.
3. Install MongoDB Community Server locally from https://www.mongodb.com/try/download/community, or create a free MongoDB Atlas database at https://www.mongodb.com/atlas.
4. Open VS Code → File → Open Folder → select the extracted `Vimora-store` folder.

## 2. Configure the backend
1. Open the `server` folder.
2. Keep your existing `server/.env`. Only if it does not exist, copy `.env.example` to `.env`; do not overwrite existing credentials.
3. Set `MONGODB_URI` to your local MongoDB URL or Atlas connection string.
4. Replace `JWT_SECRET` with a long random secret. Replace `ADMIN_EMAIL` and `ADMIN_PASSWORD` with private credentials. Never commit `.env` to GitHub.
5. For testing, create a Razorpay account and use **test mode** API keys. Put the Key ID in `RAZORPAY_KEY_ID`, Secret in `RAZORPAY_KEY_SECRET`, and set `RAZORPAY_MODE=test`. The server defaults to test mode and rejects live keys unless you deliberately change the mode. Never place the secret in React/frontend code. Live payments require Razorpay account activation and an explicit manual mode/key change.

## 3. Run the project
Open VS Code Terminal → New Terminal and run:

```bash
npm.cmd install
```

Then seed the sample products (MongoDB must be running):

```bash
npm.cmd run seed -w server
```

Start both apps:

```bash
npm.cmd run dev
```

Open **http://localhost:5173**. Backend health check: **http://localhost:5000/api/health**.

## 4. Storefront catalogue and newsletter
The storefront reads active products from `GET /api/products`; it does not use a client-side mock catalogue. Add real products through the admin portal or your existing MongoDB workflow. An empty catalogue is shown as an empty state. The repository's seed script contains demonstration products only; replace those entries and images before using it for a live store.

The repeatable seed script now defines 15 demonstration activewear products and only inserts missing slugs; it does not delete products, customers or orders. Existing demo products are enriched only where their SKU, MRP or subcategory is missing. Images are remote Unsplash placeholders, not Vimora product photography.

The product response includes `soldCount` and `recentSoldCount` from verified paid orders; the latter counts the most recent 30 days and powers the trending shelf. `POST /api/newsletter` stores an email address in MongoDB only when the visitor submits the form with consent. It does not send campaign emails; add a compliant email provider and subscriber-management workflow before using newsletter addresses for marketing.

## 5. Admin panel
Open the footer → **Admin portal**. Sign in with the exact `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `server/.env`. Admin APIs are protected by an 8-hour JWT:
- `GET /api/admin/products`
- `POST /api/admin/products`
- `PATCH /api/admin/products/:id`
- `DELETE /api/admin/products/:id`
- `GET /api/admin/orders`
- `GET /api/admin/dashboard`

The current Products tab supports create, edit, delete (unless an order references the product), Active/Draft state, featured flag, SKU, category/subcategory, description, selling price, MRP, up to 10 secure image URLs with previews, supported sizes, and aggregate stock. Discount percentage is calculated from MRP and selling price. Product search, status filter, sorting and pagination are database-backed. CSV export downloads the current filtered catalogue; CSV import accepts up to 100 rows and inserts missing slugs only, leaving existing products unchanged. Image entry is by URL; binary image upload and per-colour/per-size inventory are not implemented.

Use the per-product **Adjust stock** control for audited stock changes. It rejects zero/invalid adjustments and negative totals, requires a reason, and records the administrator, before/after totals, date and reason in MongoDB. Creating a product with initial stock also creates a history entry. Product editing that changes aggregate stock is recorded with an automatic reason.

To try these flows, sign in, create a draft product with an HTTPS image URL and several comma-separated sizes, save it, edit it and activate it, then use Adjust stock and open History. Use Export CSV, then import that file: existing slugs should be reported as skipped, not duplicated. Search, status, sorting and Previous/Next can be checked from the product list. The seed command is `npm.cmd run seed -w server` from the project root.

Admin metrics and sales charts are database-derived. Customer counts and fulfilment metrics remain unavailable until customer accounts and order fulfilment are implemented. An admin dashboard UI must not be interpreted as a complete business-management system.

The older sentence in this section suggesting product editing is future work is superseded by the Products-tab functionality above; order fulfilment updates are still pending.

The dashboard includes product creation/deletion and order listing. Product editing and fulfilment-status updates can be added as the next iteration. API requests use `Authorization: Bearer <token>`.

The admin overview now reports catalogue counts, paid sales and collected revenue, pending payments, low-stock products, daily/weekly/monthly paid sales, recent orders and best sellers from MongoDB. Customer and fulfilment statistics are unavailable because customer accounts and shipping-status workflows are not implemented. Collected revenue is not profit; expenses, refunds and product costs are not tracked. Product deletion is blocked when an order references the product; deactivate it instead to preserve order history. Product API input is validated and restricted to supported fields.

## 6. Razorpay test checkout
Razorpay's Node SDK is installed in the existing server workspace. Checkout uses the existing MongoDB `Order` collection and these APIs:
- `POST /api/checkout/create-order` — validates guest delivery details and cart quantities, reloads product prices and stock from MongoDB, stores a pending order, then creates the Razorpay order in INR.
- `POST /api/checkout/verify-payment` — checks the server-stored order reference and guest checkout token, validates the HMAC SHA-256 signature, fetches the payment from Razorpay, and marks the order paid only when Razorpay reports a captured payment with the matching amount and currency.
- `POST /api/checkout/payment-status` — records failed or cancelled checkout attempts without treating frontend status as proof of payment.

The browser receives only the public Razorpay Key ID. The secret stays in `server/.env`. This storefront currently has guest checkout and no customer login/User model; the server-issued checkout token binds verification/status changes to that guest order. `customerId` is therefore stored as `null` until customer accounts exist. The admin Orders tab shows order status, payment status and the captured Razorpay payment ID.

Keep `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` set to Razorpay **Test Mode** credentials while testing. To test, use a test product in stock, complete checkout with Razorpay's published test payment details, then inspect the admin Orders tab. Also exercise a declined test payment and close the checkout modal; the corresponding orders should remain unpaid and show failed/cancelled payment status. Do not use Live Mode keys until you deliberately configure them after testing and account activation. Payment capture must be enabled in the Razorpay account for the server to confirm a payment as paid.

If order creation fails, check the backend terminal for Razorpay's HTTP status and safe error details. `server/.env.example` contains placeholders only: replace both Razorpay values with real Test Mode credentials from your Razorpay dashboard. Never paste the Secret into chat, frontend code or logs.

The checkout callback is server-verified; frontend success/failure messages alone never change an order to paid. Before production, configure Razorpay webhooks (with webhook-signature validation) to reconcile delayed notifications and payments when a customer closes the browser, and test against your own Razorpay test account and MongoDB deployment.

## 7. Before launch — required business setup
Replace every `[placeholder]` in policy pages with the legal business name, registered/operating address, support email, phone, return address, actual delivery timelines, return window, exclusions, refund process, shipping fee, tax/GST details and privacy contact. Confirm these policies match your actual operations and applicable Indian consumer, privacy, tax and e-commerce requirements; have an Indian legal professional review them. Do not publish invented contact or registration details.

Also add: GST/tax invoice handling as applicable, customer account security, password reset, order tracking, accessibility checks, SEO metadata, transactional email, backups, monitoring, HTTPS, production environment variables, privacy/cookie consent where applicable, and a tested mobile checkout.

## 8. Images and brand assets
The demo catalogue uses remote Unsplash image URLs as temporary visual placeholders. Replace them with product photographs you own or are licensed to use, upload optimised WebP images to your image host/CDN, and update the product image URLs in `client/src/main.jsx` and `server/src/seed.js`. Do not assume these are actual Vimora product photos.

## Folder structure
- `client/` — React storefront and responsive styling
- `server/` — Express API, MongoDB models, admin auth, Razorpay server endpoints
- `server/.env.example` — configuration template
