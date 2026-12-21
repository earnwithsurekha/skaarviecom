# Production readiness audit

**Review date:** 20 December 2026  
**Decision: Do not launch yet.** The checks below establish partial local functionality, not that every feature works or that the production deployment is secure. No production application deployment or production-data writes were performed as part of this review.

## Remediation update - 21 December 2026

The original observations below describe the audit at the time it was performed. Subsequent local changes have:

- Itemized the existing per-item platform fee in cart and checkout. Checkout also uses the server's quote or coupon breakdown and displays discounts and additional GST, including fractional currency amounts. A mocked 390px Playwright check verified the cart and checkout breakdowns; no real order or provider transaction was performed.
- Made product reviews visible on the canonical product page without opening the shipping tab. A 390px Playwright check confirmed the placement with synthetic API responses, not a live product API.
- Added a shared per-IP registration limit for the three registration routes and regression tests. This uses the default process-local store; production still needs appropriate distributed limiting, proxy configuration and monitoring.
- Replaced the seven historical insecure-behavior assertions with security regression tests and isolated the lifecycle-notification test from the real marketing/database service. The full backend suite subsequently passed: **45 suites, 314 tests**. Frontend utility checks passed and the production frontend build passed.

The hardcoded database credential was not changed at the user's request; it remains a security blocker. Authoritative inactivity enforcement, browser-readable tokens, a restrictive frontend CSP, provider integration testing, business/legal approvals and production operations verification also remain open. No schema changes were applied and no code was deployed to production.

## Scope and method

- Playwright exercised a production-mode frontend and an isolated local backend using synthetic customer, manufacturer, reseller, admin and support-staff accounts, one product and one delivered order.
- The isolated database contained cloned table definitions and synthetic data; `CREATE TABLE ... LIKE` does not reproduce foreign keys or triggers. This is not a production database certification.
- Email was stubbed; Cashfree, Shiprocket and marketing workers were disabled. No real payment, shipment, email or WhatsApp message was sent.
- Page-load checks confirm rendering only, not that every button, calculation, permission or workflow is correct. Some checks used mocked automated tests; none constitute an independent penetration test.
- Mobile checks used a 390px viewport. Document width did not exceed viewport width on the sampled storefront, checkout, customer, manufacturer, reseller and admin pages; this does not certify accessibility, all devices, or nested scrolling.

## Launch blockers and priorities

### P0 - address before any production exposure

1. **Tracked hardcoded database password.** The tracked [database connection test](../backend/test-rds-connection.js) contains a literal password assignment. Treat the credential as exposed: verify its scope, immediately revoke/rotate it if active, remove it from source and deployment configurations, check access logs, and coordinate repository-history cleanup and secret scanning. Do not copy the value into tickets or logs. Rotation and cleanup were not performed during this review.
2. **Payment and fulfillment are not launch-tested.** Real Cashfree transactions, webhook authenticity and retries, refunds, reconciliation, COD eligibility, and real logistics serviceability and shipment tracking were not tested. Complete the provider sandbox and controlled production verification listed below before accepting orders.
3. **Security regression suite is failing.** The full backend run reported **44 passing suites, 1 failing suite; 306 passing tests, 7 failing tests**. All seven failures were in [auth.security.test.js](../backend/routes/auth.security.test.js), whose assertions characterize historical insecure behavior. Replace these with positive security regression tests and rerun the full suite. The run also logged an asynchronous Jest teardown/import error; investigate and resolve it. These failing assertions do not themselves prove those historical vulnerabilities currently exist.
4. **Reseller financial model lacks confirmed approval.** The reseller UI displays commissions, earnings and withdrawals. Obtain written management approval of the pricing, margin, referral and payout rules before activating those features, then verify the approved rules and access controls end to end. Approval was not established in this review.

### P1 - fix or explicitly accept before launch

1. **Unexplained fee in cart and checkout.** With one synthetic item priced at Rs 599 and free shipping, both `/cart` and `/checkout` displayed subtotal Rs 599 and total Rs 604 without a fee line. The cart calculation adds Rs 5 per item in [cartSlice.js](../store/slices/cartSlice.js); the public summaries in [cart](../app/cart/page.js) and [checkout](../app/checkout/page.js) omit the line. Show all charges consistently, obtain business approval for the fee, and reconcile frontend, order, invoice, payment and refund amounts.
2. **Inactivity timeout is not authoritative.** [sessionTimeout.js](../backend/middleware/sessionTimeout.js) only checks an optional, client-supplied activity header and continues if it is absent or handling fails. Enforce inactivity against trusted server-side session activity, while retaining appropriate absolute expiry and revocation. Persisted admin sessions have a separate absolute limit; that does not make this inactivity check authoritative.
3. **Browser-readable tokens and missing CSP.** Access and refresh tokens are stored in `localStorage`, including for admin sign-in in [AdminSignIn.js](../components/AdminSignIn.js); an XSS issue could expose them. Helmet CSP is explicitly disabled in [server.js](../backend/server.js). Review the session design, move sensitive tokens to appropriately protected cookies where feasible with CSRF protection, deploy a restrictive CSP compatible with required resources, and test the resulting flows. This is a risk assessment, not a demonstrated XSS exploit.
4. **Registration abuse protection needs review.** The registration-specific limiter is commented out in [server.js](../backend/server.js). Verify all registration and verification routes have suitable server-side limits and monitoring, including deployment-wide/shared limits and proxy handling; do not assume the separate login limiter protects registration.
5. **Customer-facing claims require approval.** [ProductPolicies.js](../components/product/ProductPolicies.js) states a seven-day return/replacement period, the public cart says “Free Returns within 7 days,” and the return form promises a refund timeline. The homepage contains a hardcoded support email in [page.js](../app/page.js). Confirm operational accuracy and legal/management approval, or gate/remove unsupported claims until approved.
6. **Production operations and data protection are unverified.** Confirm TLS and secure headers, secret management, least-privilege database access, backups and a successful restore drill, monitoring/alerts, incident response, logging redaction, data retention and recovery objectives in the actual deployment.
7. **Investigate browser errors.** During rapid navigation the browser logged isolated 404, 429 and 500 responses. Their endpoints and causes were not reliably captured, so their production impact is unknown; reproduce with network traces and server logs rather than treating page loads as proof of health.

### P2 - usability and completeness

- On the canonical `/p/<slug>` page, customer reviews are under **Shipping & Returns**, rather than a clearly labeled reviews tab. The approved synthetic review did appear after opening that tab; `/products/<id>` displays reviews in its own section. Improve discoverability and make the routes consistent.
- CSV download returned HTTP 200 with a CSV content type and a success notification for one revenue report. The downloaded file's contents, escaping, spreadsheet safety, other report types and large-data behavior were not validated.
- Validate all search filters and sort orders against multiple products with known differences; one synthetic product cannot establish sorting or comprehensive filter correctness.

## What was observed working locally

| Area | Evidence | Important limit |
| --- | --- | --- |
| Storefront | Homepage sections and a product card rendered; product name, brand, MRP, selling price, discount and stock were shown. Search found the synthetic product. | Only one product and seeded homepage sections were used; no production catalog audit. |
| Product details | Product information, stock, seller, price and zoom dialog rendered. Invalid PIN was rejected; a valid-format PIN reported delivery checking was not configured. | No real provider availability, delivery date, multi-image/video, variations or shipping quote was validated. |
| Cart and checkout | Add to cart populated the cart; guest checkout prompted sign-in. Checkout rendered COD and disabled online payment in this test configuration. | Fee itemization is incorrect as described above; no order was placed. |
| Customer account | Synthetic customer password login, address creation and wishlist add worked. Delivered-order details and tracking placeholder rendered; invoice response was HTTP 200 PDF. | PDF contents and tax accuracy were not checked; cancellation, return submission, replacement, refund and actual tracking were not completed. |
| Reviews | A delivered-order customer submitted a review (HTTP 201); admin approval returned HTTP 200; the approved review appeared on both product routes. | Moderation rejection, abuse controls and edge cases remain untested. |
| Seller | Manufacturer password login worked; the approved fixture product appeared. A synthetic support ticket was created and persisted in the list. | Product creation/approval, bulk upload, inventory changes, order and settlement actions were not exercised. |
| Reseller | Synthetic reseller password login and dashboard navigation worked. | Sharing, referrals, financial calculations, orders and payouts were not verified. |
| Admin and staff | Admin password plus synthetic email OTP login succeeded; no token was present after the password-only challenge. A wrong OTP returned HTTP 401. Support staff logged in with MFA; customer access returned 200 while staff administration and payments returned 403. | Stubbed email is not delivery verification; these are sampled permissions, not exhaustive authorization testing. |
| Reports | Synthetic revenue data appeared in the admin report; the CSV endpoint returned HTTP 200 and `text/csv`. | File content and all other report variants remain to be tested. |
| Automated checks | Frontend utility tests: **5 passed**. Frontend production build passed. | Full backend suite failed as above. Passing mocked/unit tests do not establish live integrations. |

## Page-load inventory

The following pages rendered for the corresponding synthetic role. Their listed actions, calculations and integrations remain unverified unless separately identified above.

- **Customer:** dashboard, profile, addresses, orders, returns, refunds, wishlist, support, notifications, products and cart; synthetic order detail and payment-confirmation page.
- **Manufacturer:** dashboard, business/KYC/bank profile, products, bulk upload, inventory, orders, returns, invoices, analytics, earnings, settlements, commission/payments, support and reports.
- **Reseller:** dashboard, store, products, saved products, orders, earnings, wallet, withdrawals, referrals, leaderboard, media center, analytics, link tracking, support and profile.
- **Admin:** dashboard, workspace, customers, orders, returns, replacements, manufacturers, seller support, support tickets, resellers, upgrade requests, products, inventory, reviews, categories, wallets, withdrawals, settlements, payments, referrals, banners, coupons, homepage, site/legal, shipping, demand analytics, live chat, reports, notifications, staff access, activity and settings.

## Required end-to-end testing before launch

1. **Accounts and authorization:** registration, email verification, password recovery, account deactivation, session expiry/revocation, admin MFA recovery and rate limits. Test each role against both allowed and denied endpoints, including ownership isolation and financial data exposure.
2. **Catalog and discovery:** seller registration and admin approval; product draft, image/video/variant uploads, bulk upload validation, listing approval/rejection, stock updates and out-of-stock behavior. Test all requested category, subcategory, price, brand, size, colour, rating, availability and discount filters and each requested sort with multiple known products.
3. **Customer purchase:** address edit/delete, coupons, taxes, shipping and transparent totals; order placement, stock reservation/concurrency, Buy Now, cancellation, invoice download and GST invoice correctness.
4. **Payments:** in Cashfree sandbox test UPI, cards, net banking, success, failure, cancellation, pending, timeout, duplicate/out-of-order webhooks, signature verification, retries, reconciliation and full/partial refunds. Verify that redirect alone never marks payment successful. Perform controlled production verification only with explicit authorization and a rollback/reconciliation plan.
5. **Shipping and returns:** real PIN and COD serviceability, charges and estimates, label creation, shipment events, delivery confirmation, return/replacement request and approval, pickup, refund tracking, return-to-origin and COD reconciliation. Verify customer notifications and exception handling.
6. **Seller and reseller finance:** verify approved commission and margin formulas, rounding, stock/order ownership, returns and cancellations, statements, settlement/payout authorization, duplicate prevention, reconciliation and audit logs. Avoid enabling unapproved financial rules.
7. **Admin actions and reports:** exercise CRUD/approval flows for users, products, categories, inventory, coupons, banners, homepage, legal content, tickets and role assignments. Check audit logs and export every required report with representative data, invalid input and access-control cases.
8. **Communications and marketing:** verify consent, opt-out, provider configuration, actual email/WhatsApp delivery, abandoned-cart timing, GA4/Meta/Search Console/Merchant Center, sitemap, metadata, structured data and social sharing on a staging domain.
9. **Quality and resilience:** rerun all automated tests with a clean exit, perform cross-browser/device and accessibility checks, measure performance, test failure/retry/recovery, verify error monitoring and restore a backup into an isolated environment.
10. **Legal and release:** obtain approved policies, agreements, registered-company and grievance details, support contacts, financial model and production operating procedures. Confirm deployed app version, database migrations, provider secrets, DNS/TLS and rollback readiness; assign owners and record sign-off.

## Production database and deployment

The earlier schema application was reported as completed separately; this review did not revalidate the production schema, foreign keys, triggers, production data, deployed application version or infrastructure. Database migrations alone do not deploy application code or configure providers. Reconcile all of these in an approved staging-to-production release process.
