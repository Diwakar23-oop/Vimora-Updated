# VIMORA commerce implementation report

## Implemented and verified

| Area | What changed |
| --- | --- |
| Customer access | Added remember-me for customer sessions, password visibility, loading feedback, and allowlisted return-to-account redirects. The existing registration, password reset, verification, rate limiting, and staff authorization remain in use. The same-browser bag remains available after sign-in. |
| Catalogue | Added filtering by stored subcategory and matching SEO metadata. Added ratings and reviews restricted to customers with a delivered, paid purchase. Super Admin can publish or reject reviews. Product structured data uses published review counts and ratings. |
| Checkout | Added saved-address selection and server-priced percentage coupons. Cart quote and order creation check quantities, sizes, stock, and current catalogue prices. Order creation locks product and coupon rows when calculating the final charge. Checkout attempts are deduplicated and repeated valid requests recover the same provider order. |
| Customer orders | Added confirmation, searchable and paginated order history, owner-only order details, timestamped tracking, print-ready payment receipts, notification history, and return or cancellation requests. Guest confirmation requires the checkout session that verified the payment. |
| Staff orders | Added packed and out-for-delivery stages, courier, tracking reference, estimated delivery, order activity, review of return requests, and filtered Excel exports. Fulfilment changes and request decisions are audited. Dashboard counts use database data. |
| Mail | Confirmed captured orders queue one confirmation email when an order email is available. The existing SMTP worker retries delivery. The system email-jobs page includes order confirmations. |

## Main files

- Customer views and access: `client/src/CustomerPages.tsx`, `client/src/AccountPage.tsx`, `client/src/StoreLayout.tsx`, `client/src/customer.css`, `client/src/main.tsx`, `client/src/types.ts`
- Staff views: `client/src/AdminPage.tsx`, `client/src/AdminWorkspace.tsx`, `client/src/SystemPage.tsx`
- Backend: `server/src/customer.js`, `server/src/checkout.js`, `server/src/auth.js`, `server/src/admin.js`, `server/src/system.js`, `server/src/catalogue.js`, `server/src/storefront.js`, `server/src/seo.js`, `server/src/mail.js`, `server/src/index.js`
- Persistence and verification: `server/prisma/schema.prisma`, `server/prisma/migrations/`, `server/test/application.test.js`

## Database changes

Six migrations were applied to the configured Supabase `vimora` schema. They add customer addresses, order events, order requests, coupons, and product reviews. They extend orders with courier, estimated delivery, and coupon amounts. They add a unique checkout token hash, connect the mail queue to confirmed orders, and extend the existing fulfilment and mail checks. Existing order and product rows were preserved. No seed data was inserted into Supabase.

## Verification

- Prisma Client generation, ESLint, TypeScript checking, the Vite production build, and all six automated tests passed.
- The PostgreSQL integration test covered order and address ownership, valid and expired coupons, concurrent checkout requests, duplicate signed webhooks, stock allocation, invalid fulfilment transitions, tracking updates, return approval, report permissions, and Excel exports.
- Chromium exercised the customer journey on the isolated database with a payment provider fixture. It covered sign-in and return redirects, saved addresses, coupons, checkout, stock reduction, order confirmation, staff fulfilment, the tracking timeline, receipts, notifications, and review submission and publication. The tracking page passed the overflow check at 320, 390, 768, and 1440 px.

## Configuration

- `DATABASE_URL` and a high-entropy `SESSION_SECRET` are required.
- Set `APP_URL` to the HTTPS storefront origin for production. Set `NODE_ENV=production` and set `TRUST_PROXY_HOPS` for the actual hosting proxy.
- For online payments configure `RAZORPAY_MODE`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. The existing provider webhook endpoint is `/api/webhooks/razorpay`.
- For verification, password reset, and order confirmation email, configure `SMTP_URL` and `MAIL_FROM`. The local configuration currently lacks Razorpay and SMTP values.

## Remaining scope

- Live payment settlement, delivery of email, and deployment of the updated app remain unverified.
- Return approval records the operational decision. Provider refunds, paid cancellation settlement, automated restocking of returns, and refund reconciliation still require implementation and provider verification.
- Separate billing addresses, delivery-rate selection, tax calculation, COD, external carrier tracking, and regulatory tax invoices are outside the implemented flow. The receipt records the paid amount.
- Colour-level variants and inventory, server-side cart and wishlist merging across devices, and one-click reordering remain open. Buy again opens the original product so the customer can choose a current size and confirm current pricing.
- The existing responsive VIMORA design was extended to the new pages. A fresh reference-by-reference recreation and a complete regression sweep of every admin and storefront screen were outside the verification performed here.
