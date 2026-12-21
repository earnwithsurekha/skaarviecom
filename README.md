# Skaarvi Manufacturer Panel

Full-stack Next.js 14 application with App Router, Tailwind CSS, and Redux for the Skaarvi Resell Marketplace manufacturer panel.

## Login URLs

See the [login URL guide](docs/LOGIN-URLS.md) for customer support, staff, admin,
manufacturer/seller, reseller and customer sign-in paths, local links and
production URL guidance.

## Shared visual design

The storefront and role portals share rounded surfaces, brand gradients and responsive
navigation. Homepage sections remain admin-configured; product and earnings values are
unchanged. Motion respects `prefers-reduced-motion`, including banner autoplay.
Textbox focus indicators stay inside their boundaries. Shared presentation styles live
in `app/globals.css`; `premium-hero`, `premium-heading` and `premium-stat` provide the
coordinated dashboard and storefront treatments.

### Clean homepage presentation

The homepage keeps configured visibility and product-collection order, with category
navigation and all active configured banners at the top, six featured category cards after the
first non-empty product collection, and one enabled seller/reseller panel before
support. Category sort order in the category admin selects the first six featured
root categories; compact navigation shows the first five and links to the complete
catalogue. No database migration or record changes are needed for this layout.

Empty collections are omitted. Automatic collections preview up to six products
not already displayed; explicitly assigned collections retain every available
assigned product and its order. Product rows scroll horizontally with touch or
keyboard access, and View all opens the catalogue or matching category.
API failures remain visible rather than looking like empty collections.
Shopping and partner-registration banners share the carousel in their configured
order and schedule. Seller/reseller links also remain in the lower-page partner panel.
Partner cards use distinct brand gradients, decorative glow motion and hover
interactions, disabled for reduced-motion preferences. Registration destinations
and admin visibility/title settings are unchanged.

Product detail pages display a notice and disable search indexing when the optional
product metadata service is temporarily unavailable; the product API still determines
whether details can load. Investigate backend site-service errors and verify that
`SITE_URL` is the production HTTPS origin. A missing product still returns not found.

## Shipping, site content, SEO and operational security

Apply these **additive migrations to the intended database before deploying**:

```powershell
Set-Location backend
node scripts\setupSecurity.js
node scripts\setupSite.js
node scripts\setupShipping.js
# After checking the database target and approving the previews:
node scripts\setupSecurity.js --apply
node scripts\setupSite.js --apply
node scripts\setupShipping.js --apply
```

These add administrator challenges/sessions, verified-email proofs, publication records,
consent/reminder records, carrier intents and warehouse receipts. Local commands refuse remote
schema changes unless separately authorised. No legal content or credentials are seeded.
Application deployment, production schema changes and infrastructure changes are separate operations.

### Administrator access

- Admin/staff login requires the existing account password **and** a five-minute email OTP.
  Access tokens last 15 minutes; persisted sessions cap access/refresh at eight hours.
  Codes are hashed, attempt-limited and single-use. Logout revokes the persisted session.
- Configure SMTP with working TLS; port 587 uses required STARTTLS and port 465 uses implicit TLS.
  Password-less existing operators can set `ADMIN_BOOTSTRAP_EMAIL` and a unique
  `ADMIN_BOOTSTRAP_PASSWORD` of at least 12 characters in their local environment, then run
  `node scripts\setAdminPassword.js --apply`. This revokes prior sessions; it does not bypass MFA.
- Email-only bypass login is disabled. Token purposes are now enforced; **all previously issued
  legacy tokens require a one-time re-login**.
- Registration endpoints share a limit of 10 attempts per IP per hour, including invalid requests.
  The default limiter is process-local; use an appropriately configured shared rate-limit store
  and trusted-proxy settings before running multiple production instances.

### Shipping and returns

- Configure server-only `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`,
  `SHIPROCKET_SHIPPING_ENABLED=true` and `SHIPROCKET_PICKUPS_JSON`.
  The pickup object is keyed by manufacturer UUID; each registered/approved location needs
  `name` and `pincode`. Reverse shipments also need `contactName`, `address`, `city`, `state`,
  `phone` and optionally `email`. Supply real packaged dimensions/weight and a serviceable courier
  from the carrier; packaged weight must cover product weights.
- Use Admin → Shipping for creation, recovery, pickup, tracking, cancellation and financial CSV.
  Customers see seller-package tracking and carrier ETA in My Orders.
  Customer shipping remains INR 50, free only above INR 500 merchandise subtotal.
  Actual carrier quotes/invoice charges are recorded separately, never substituted into checkout.
- Unknown creation must be reconciled against its saved merchant reference before binding the
  carrier order ID. Never recreate an uncertain submission. AWB/pickup claims prevent duplicate
  requests; recover through authoritative order details/tracking. Unknown cancellation is checked
  without repeating the cancellation POST. Confirm carrier cancellation before cancelling the order.
- Unpaid Cashfree orders cannot ship. Multi-seller COD remains on hold until management approves
  collection allocation. **GST-snapshot orders remain blocked pending approved carrier invoice mapping.**
- Return approval schedules pickup only. Stock restoration/refund eligibility require a documented
  physical warehouse receipt; registered reverse shipments require every seller package delivered.
  Manual returns need an authorised warehouse receipt reference. Receipt processing is single-use.
  RTO tracking does not invent automatic restocking, partial-refund or settlement rules.
- Finance records actual carrier invoice/COD bank-remittance references and amounts.
  Differences remain visible; saving a remittance does not automatically confirm order payment.
  Shipping CSV exports include up to 50,000 records; larger exports fail explicitly instead of truncating.

### Footer, legal content and SEO

- Admin → Site Content manages distinct footer documents, drafts and published versions.
  Legal/business pages require recorded management **and legal** approval references.
  Unpublished policies show an approval notice and are not indexed; drafts never replace published text.
  No policy, grievance officer, registered business address or social identity is invented.
- Publish `company-profile` as approved JSON containing `legalName`, `address`, `email`, `phone`
  and `socialLinks` (`label`, HTTPS `url`). Supported labels are Facebook, Instagram, X,
  LinkedIn, YouTube and WhatsApp. Footer contact/social links use this approved profile only.
- Set the same production HTTPS `SITE_URL` on backend and frontend; set frontend
  `GOOGLE_SITE_VERIFICATION` for Search Console. Public product metadata, canonical slug URLs,
  genuine stock/rating JSON-LD, `/sitemap.xml`, `/robots.txt` and sharing previews are provided.
  Submit the sitemap in Search Console after deployment.
- Google Merchant Center scheduled fetch uses backend `/api/public/site/merchant-feed`.
  Enable `MERCHANT_FEED_ENABLED` only after company/privacy approval, genuine images/prices
  and a management-approved `MERCHANT_PRODUCT_CONDITION` (`new`, `used`, `refurbished`).
  Account submission/acceptance is not automatic; catalogues above 50,000 need partitioning.

### Consent and optional marketing

- Set backend `GA4_MEASUREMENT_ID`, `META_PIXEL_ID` and optional server-only
  `META_CONVERSION_ACCESS_TOKEN`. No optional SDK loads before current-policy consent.
  Withdrawal updates persisted consent and unloads tracking; server events recheck consent.
  Purchase conversions require an owned, verified paid order and a stable deduplication identity.
- Browser measurement is restricted to query-free public storefront/product/information routes.
  Private routes unload SDKs; referrers are suppressed. In GA4 **disable enhanced measurement,
  history-based page views, automatic forms/download/outbound-link tracking and Google signals**.
  Do not configure tag-manager rules or additional pixels that bypass these restrictions.
- Email/WhatsApp opt-in requires proof of the account's current email via email-code login.
  Set `ABANDONED_CART_REMINDERS_ENABLED=true` only after approval and provider testing.
  Reminders use current consent, wait at least one hour, suppress subsequent orders and permit
  one attempt per channel/day across processes. Failed/uncertain submissions are logged and
  are not blindly retried within that day. Essential order email/in-app notices remain independent.
- WhatsApp needs `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`,
  `WHATSAPP_TEMPLATE_LANGUAGE` and actual approved `WHATSAPP_ABANDONED_CART_TEMPLATE`
  / `WHATSAPP_ORDER_STATUS_TEMPLATE`. Cart template body has one parameter (cart URL);
  order template has two (order number/status). Live acceptance/delivery and Meta test events
  must be verified with authorised business credentials; Graph calls currently use v23.0.

### Infrastructure and recovery

- Provision and verify HTTPS at the ingress before `ENFORCE_HTTPS=true`; enable
  `TRUST_PRIVATE_PROXY` only behind the intended trusted private proxy. Set production
  `CORS_ORIGINS` explicitly. Frontend security headers prohibit framing/sniffing and suppress referrers.
  Configure `DB_SSL_CA_FILE` with the official verified RDS CA bundle for production RDS.
- Request IDs/redacted server error envelopes and client error codes support correlation without
  sending arbitrary customer/token details. Frontend error boundaries offer retry.
  `/api/health` reports database readiness (503 on failure); connect logs/readiness to the
  deployment's approved monitoring/alerting system.
- `node scripts\configureBackups.js` previews retention only. Set the exact existing
  `RDS_DB_INSTANCE_IDENTIFIER`, `RDS_TARGET_ARN`, `AWS_REGION` and approved retention
  (7–35 days; default 14). `--check` reads current configuration. `--apply` additionally requires
  `PRODUCTION_INFRA_APPROVAL_REFERENCE` and encrypted storage, and schedules the change
  for the maintenance window. Verify retention and perform an **isolated restore drill**.
  No SSL provisioning, backup changes, restore drill or live provider certification is implied by a build.

## Cashfree payments and checkout

Online payments are **disabled by default**. Configure server-only `CASHFREE_ENABLED`,
`CASHFREE_ENVIRONMENT` (`sandbox` or `production`), `CASHFREE_CLIENT_ID`,
`CASHFREE_CLIENT_SECRET`, `CASHFREE_RETURN_ORIGIN` and `CASHFREE_WEBHOOK_URL`.
Do not put keys in `NEXT_PUBLIC_*`, source control or browser storage.
Use HTTPS callbacks in production; localhost HTTP is allowed only in sandbox.
Whitelist the storefront domain in Cashfree and enable the merchant's required payment methods.
Hosted Checkout uses the official v3 SDK for UPI intent/QR, cards and net banking.
It does not store card details or implement deprecated device-wide UPI Collect.

Apply the additive migration against the **intended database before deploying code**:

```powershell
Set-Location backend
node scripts\setupCashfreePayments.js
node scripts\setupCashfreePayments.js --apply
```

This adds payment/refund/webhook ledgers, checkout retry identities and GST snapshots/invoices.
It preserves existing payment methods and records. It does **not** deploy application code,
seed credentials, call Cashfree or apply anything to production automatically.

- Checkout prices, coupons, fees and shipping are recalculated on the server.
  New checkout accepts only Cashfree online payments or serviceable COD; legacy payment records are retained.
- A persisted retry key recovers the same order after a lost checkout response.
  Cashfree create-order and refund retries reuse the same provider identity/idempotency key.
- Online stock is reserved at checkout. Failed attempts do not release it or create another order.
  Explicit cancellation or an authoritative gateway expiry releases it exactly once.
- Only Cashfree Get Order + matching captured INR payment confirms payment.
  Redirects and SDK callbacks are never payment proof. Amount/currency discrepancies are flagged.
- Fulfillment, customer spending and reseller commission credit wait for verified online payment.
  Late payment after cancellation remains cancelled and requires an authorised refund.
- Raw-body signed webhooks are mounted before JSON parsing. Duplicate events are persisted;
  failed reconciliation remains retryable. Delayed legitimate deliveries are not rejected by age.
  Configure webhook IP restrictions/HTTPS at the hosting layer.
- A bounded, non-overlapping worker checks unpaid orders/refunds every minute while the backend
  runs and Cashfree is configured. It checks gateway expiry rather than guessing from local time.
  Payment confirmation notifications use a persisted retry/lease marker (at-least-once delivery).
- Customers use the payment link on order details to retry, verify, track refunds and download invoices.
  The cart is cleared only after verified payment when it still matches that order (COD retains its
  existing clear-on-order-placement behaviour).
- Full administrators and Finance staff have `/admin/payments`: reconciliation, full-refund approval,
  refund tracking/ARN, explicit confirmation of collected cash on delivered COD orders and CSV export.
  Other staff cannot access payment controls. Refunds use the recorded **final paid total**, not MRP
  or the pre-coupon total. Approval/submission is not refund completion.
- Refund recovery reuses one full-refund intent. Rejected/failed refunds must be investigated with
  Cashfree; the app does not create a second potentially chargeable refund identity automatically.
  Partial refunds, split settlement, automatic chargebacks and GST credit notes are not implemented.

### GST configuration gate

An absent `GST_CONFIG_JSON` keeps existing prices and ordinary recorded-amount invoices unchanged.
No default GST percentage or assumed exemption is introduced. An enabled/incomplete policy blocks
checkout explicitly rather than silently charging zero tax.

The JSON policy requires `approved: true`, `approvalReference`, `pricing` (`inclusive`/`exclusive`),
`couponTreatment` (`platform-funded`/`reduce-taxable-value`), `requiresEinvoice`, `invoiceDeclaration`,
and explicit `financialTreatment: "separate-tax-ledger"` (no automatic tax distribution through existing payouts).
It also requires:

- `suppliers`: keyed by manufacturer ID (and the explicitly approved charge issuer ID); each has
  `legalName`, `address`, valid `stateCode`, `gstin`, a unique 1–3 character `invoicePrefix`,
  and explicit `reverseCharge: false`. Reverse-charge accounting is not implemented.
- `productRules`: keyed by product ID; each has approved numeric `rate`, `hsn` and 3-letter `unitCode`.
- `charges.shipping` and `charges.platform`: each has approved numeric `rate`, `hsn`, `unitCode`,
  boolean `inclusive`, and `issuer` pointing to an approved supplier. Even a zero rate must be explicit.
- Delivery address `stateCode` and optional registered recipient `gstin`.

Within the same state, tax is CGST + SGST (CGST + UTGST in applicable union territories);
inter-state supplies use IGST. Delhi, Puducherry and Jammu & Kashmir use their state GST treatment.
Calculations/discount allocations use integer paise and retain immutable checkout/supplier snapshots.
Each supplier receives a separate invoice with transactionally numbered financial-year series after
verified payment (or confirmed COD collection). Reports expose recorded item taxes and leave older
unrecorded amounts blank. Admin Payments also exports the complete GST invoice ledger, including charge invoices,
for reconciliation; neither export replaces statutory filing.

Generated GST PDFs require supplier authorisation/signature; they are **not a certification of tax
compliance or a filing submission**. Supplier registration, HSN/rates, place-of-supply, discount treatment,
signatures, GST liability/settlement and statutory reporting must be approved before enabling this policy.
If e-invoicing is required, checkout is deliberately blocked until IRN integration is provided.
Existing seller/reseller financial formulas are unchanged; this is not an approved new tax-settlement model.

Official references: [Cashfree Hosted Checkout](https://www.cashfree.com/docs/payments/online/web/redirect),
[API reference](https://www.cashfree.com/docs/api-reference/payments/latest/orders/create),
[webhook verification](https://www.cashfree.com/docs/payments/online/webhooks/signature-verification),
and [GST Council legislation/resources](https://gstcouncil.gov.in/).

Before launch, complete **real Cashfree sandbox** tests for UPI intent/QR on supported devices, cards,
net banking, success/failure/drop/retry, concurrent attempts, delayed/duplicate webhooks, expiry,
full-refund recovery/ARN, COD serviceability/collection, coupons, shipping and approved GST invoices.
Then check live credentials/domain/webhooks and perform authorised low-value production verification.
Mocked automated tests cannot certify these external flows. Administrator and staff access now
requires a password and verified email OTP; configure and test SMTP before financial operations.

## Admin dashboard

Existing seller/reseller management, product approvals, categories, orders, returns/replacements,
settlements/payouts, settings, banners, homepage sections and moderated reviews remain available.
The admin navigation also includes customers, inventory monitoring, coupons, notifications,
marketplace tickets, staff access and persistent activity logs.
Customer profiles can be searched/edited and accounts enabled/disabled. Seller suspension
notes and account activity are updated transactionally; protected seller/customer access checks
respect deactivation even with an existing token.

Before deploying this code, apply the additive schema against the **intended database**:

```powershell
Set-Location backend
node .\scripts\setupAdminDashboard.js --apply
```

Without `--apply`, the script previews only. It adds the `staff` user role (preserving existing
roles/default), `admin_staff`, `admin_activity_logs`, `admin_coupons`, the order coupon snapshot
and seller suspension notes. It does not delete data, create staff accounts or change existing
financial formulas. A code build does not apply this migration or deploy to production.

- Full administrators retain all modules and alone manage staff, coupons and financial settings.
- Operations: customers, orders, returns/replacements, inventory, support and notifications.
- Finance: reports, seller settlements, reseller payouts and wallets.
- Catalogue: products/approvals, reviews, categories, inventory, banners, homepage and demand analytics;
  changing product financial pricing is still restricted to full administrators.
- Support: read-only customers/orders, support conversations and notifications.
- Staff use `/login/staff` with an administrator-created password; email-only bypass login is denied.
  Active account and assigned role are checked on every admin API request, so disabling staff or
  changing their role takes effect on the next request. The legacy customer-support role retains
  its existing read-only admin order access.
- Coupons support fixed/percentage merchandise discounts, minimum spend, optional expiry and
  enable/disable. They are platform-funded, cannot discount shipping/fees and do not alter seller
  or reseller item earnings. Checkout revalidates the coupon and calculates amounts from locked
  product prices using the existing cart fee/shipping rules, ignoring client totals. Past orders
  retain their code and discount; disabling a coupon prevents new use.
- Notifications are targeted **in-app** messages, not email/SMS/push broadcasts.
- Marketplace support covers customer, seller and reseller tickets using the existing shared tables.
- Reports use recorded order/item amounts without multiplying line earnings by quantity again
  or duplicating order totals across item joins. Date ranges include the whole end date.
  Sales reports exclude cancelled/returned orders; the financial ledger includes all statuses.
  CSV export includes all matching rows independently of screen pagination, escapes text/formulas
  for Excel, and explicitly rejects exports of 10,000 or more rows rather than truncating them.
- GST exports include recorded item tax snapshots when configured; legacy tax amounts remain blank.
  These are **not GST filing reports or tax invoices** and exclude separate shipping/platform charge invoices.
- Mutations and report exports are recorded before execution with actor, role, method, path and
  response status; bodies/passwords/tokens are excluded. Audit storage failures block the action.

## 🚀 Tech Stack

### Frontend
- **Framework**: Next.js 14 (App Router)
- **Styling**: Tailwind CSS
- **State Management**: Redux Toolkit + Redux Persist
- **Forms**: React Hook Form + Zod validation
- **Charts**: Recharts
- **UI Components**: Custom components with Tailwind CSS
- **Icons**: Lucide React + React Icons
- **Animations**: Framer Motion

### Backend (Next.js API Routes)
- **Database**: PostgreSQL with Sequelize ORM
- **Authentication**: JWT (JSON Web Tokens)
- **File Storage**: AWS S3
- **Email**: Nodemailer / SendGrid
- **SMS**: Twilio / MSG91
- **WhatsApp**: WhatsApp Business API

## 📁 Project Structure

```
skaarvi-reseller/
├── app/                          # Next.js App Router
│   ├── api/                      # API Routes (Backend)
│   │   ├── auth/                 # Authentication endpoints
│   │   ├── manufacturers/        # Manufacturer endpoints
│   │   ├── products/             # Product endpoints
│   │   ├── orders/               # Order endpoints
│   │   ├── analytics/            # Analytics endpoints
│   │   └── earnings/             # Earnings endpoints
│   ├── (auth)/                   # Auth pages group
│   │   ├── login/
│   │   └── register/
│   ├── manufacturer/             # Protected manufacturer pages
│   │   ├── dashboard/
│   │   ├── products/
│   │   ├── orders/
│   │   ├── inventory/
│   │   ├── earnings/
│   │   └── settlements/
│   ├── layout.js                 # Root layout
│   ├── providers.js              # Redux & other providers
│   ├── globals.css               # Global styles
│   └── page.js                   # Root page (redirects)
├── components/                   # React components
│   ├── layout/                   # Layout components
│   ├── manufacturer/             # Manufacturer-specific components
│   └── ui/                       # Reusable UI components
├── store/                        # Redux store
│   ├── slices/                   # Redux slices
│   └── index.js                  # Store configuration
├── lib/                          # Utility libraries
│   ├── database.js               # Database connection
│   ├── aws.js                    # AWS S3 configuration
│   ├── jwt.js                    # JWT utilities
│   ├── constants.js              # App constants
│   └── utils.js                  # Helper functions
├── hooks/                        # Custom React hooks
├── .env.local.example            # Environment variables template
├── next.config.js                # Next.js configuration
├── tailwind.config.js            # Tailwind CSS configuration
└── package.json                  # Dependencies
```

## 🛠️ Setup Instructions

### 1. Install Dependencies

```bash
cd skaarvi-reseller
npm install
```

### 2. Environment Configuration

Copy `.env.local.example` to `.env.local` and configure your variables:

```bash
cp .env.local.example .env.local
```

Update the following in `.env.local`:
- Backend server URL (`BACKEND_URL`, for example `http://localhost:5000` locally)
- Database credentials (PostgreSQL)
- JWT secret key
- AWS S3 credentials
- Email/SMS/WhatsApp API keys
- Razorpay credentials

For checkout delivery checks, configure `SHIPROCKET_EMAIL` and
`SHIPROCKET_PASSWORD` in the Express backend environment. The check uses each
selected product's weight and manufacturer PIN, with a minimum charge weight
of 0.5 kg per unit, and the customer's selected payment method. Products with
missing weights or pickup PINs cannot be checked and must be corrected by the
manufacturer. The server checks availability again before creating an order.
The delivery endpoints have a per-process request limit; production deployments
behind the Next.js proxy should also enforce per-client limits at the edge,
because the backend sees the proxy's IP.

### 3. Database Setup

Ensure PostgreSQL is running and create the database:

```bash
createdb skaarvi_resell_db
```

Run the database schema:

```bash
psql -U postgres -d skaarvi_resell_db -f ../DATABASE-SCHEMA.sql
```

For the Express/MySQL backend's marketplace categories, run the following from
`backend` after the categories table is initialized (and, for a fresh database,
after `npm run seed:categories`):

```bash
node scripts/reorganizeCategories.js
node scripts/reorganizeCategories.js --apply
```

The first command previews the changes; the second applies them transactionally.
This one-time update preserves existing category IDs, product assignments and
disabled status. It reorders and renames the specified categories, so don't
rerun it after administrators have customized their category hierarchy.

For homepage promotions, run `node scripts/setupHomepagePromotions.js` from
`backend` to preview, then add `--apply` to add the banner fields and create
the three default promotions. To deactivate specific old homepage banners
without deleting them, add `--replace=<id1>,<id2>` to both commands. Existing
promotions are not overwritten on reruns. Schema changes must be applied
before deploying the updated banner API.
To update the three seeded promotions to the new artwork, preview with
`--refresh-artwork`, then add `--apply`. This only replaces the previous
default images and leaves administrator-customized images unchanged.
When the artwork is hosted externally, pass
`--artwork-base-url=https://example.com/path` to use the three PNG files from
that location. Upload them and verify public access before running the script.

Admins can upload desktop and optional mobile artwork, choose an as-is image
or headline-and-CTA layout, set the destination and display order, and schedule
each homepage or promotional banner. Both types appear on the homepage.
Date-only end dates include the entire selected day. Banners use the same height
at each screen width. Image-only artwork fills the area without cropping and
may be stretched. Split-layout artwork retains its proportions.

For homepage section management, preview `node scripts/setupHomepageSections.js`
from `backend`, then run it with `--apply` before deploying the updated API.
The setup preserves existing section settings. Administrators can use Homepage
in the dashboard to reorder sections, change visibility and assign products.
Unassigned product sections select products automatically; trending uses the
trending flag or recorded views, and best sellers use recorded sales. Header
and footer remain fixed. Today's Deals is excluded pending a pricing decision.

For product-card pricing, preview `node scripts/setupProductMrp.js` from
`backend`, then run it with `--apply` before deploying the updated API. Existing
products keep an unset MRP until an administrator enters one in product pricing.
Discounts are shown only when a genuine MRP exceeds the selling price. Ratings
are shown only when approved reviews are available.
Cards check stock again when adding to the cart; products with variants require
size or color selection on their detail page.

Public and customer product listings search and filter the full catalog, with
server-side sorting and pagination. Category selection includes its immediate
subcategories; brand uses the product brand or, if absent, the manufacturer
brand. Size and colour must match the same variant, and the in-stock filter
requires that matching variant to have stock. Rating filters use approved reviews
only; discount filters require a valid MRP above the selling price. Popularity
sorts by sales and then views. Filter options come from visible approved products.

For product reviews, preview `node scripts/setupProductReviews.js` from
`backend`, then run it with `--apply` before deploying the updated API.
Only customers with a delivered order for a product can submit one review;
administrators approve or reject it under Product Reviews. Public ratings and
reviews include approved reviews only. The product-page PIN check uses the
selected payment method and reports courier dates only when supplied; checkout
rechecks delivery and determines shipping charges. Replacements are not
automatically fulfilled. Customers may request replacements within seven days
of delivery, subject to admin approval, with no simultaneous active return.
Support coordinates approved exchanges; approval does not adjust stock or issue
a refund. Warranty details are shown only when provided in specifications.

For the customer dashboard, run `node scripts/setupCustomerDashboard.js`
from `backend` to preview, then add `--apply` to create saved-address and
replacement-request tables before deploying the updated API. Existing orders
are unchanged. The dashboard links to profile, saved addresses (also usable at
checkout), orders/tracking, cancellation, wishlist, returns/replacements, recorded
refund status, PDF order invoices, support chat and notifications. Admins manage
replacement decisions under Replacements. PDF invoices show recorded order
amounts. Approved, configuration-gated supplier GST invoices are available from the payment page;
otherwise contact support for supplier tax documentation.

For the seller/manufacturer dashboard, preview `node scripts/setupSellerDashboard.js`
from `backend`, then add `--apply` before deploying the updated API. It creates
profile-review requests and ensures the existing shared support ticket tables
exist, without seeding tickets or changing approved manufacturer details.
The customer-dashboard migration is also required for replacement visibility.

The seller navigation includes business/KYC/bank details, CSV bulk upload,
inventory, orders/shipping, returns/replacements, seller-only PDF order invoices,
commission/payment history, settlements, analytics, reports and support tickets.
GST remains optional where not applicable. Business, bank and document changes
are staged for review: active details remain unchanged until approved under
admin **Seller Reviews / Marketplace Support**. Only one pending change request is allowed
per seller; a later submission replaces the latest reviewed request. Registration
approval remains under **Manufacturers** and is separate from profile-change approval.

CSV imports accept up to 100 new products / 1MB, use the downloadable template,
and save each row as a draft through the existing product API. Category IDs,
manufacturer price and weight are required; images and size/colour variants are
added in the editor before submission. Successful rows remain saved when other
rows fail; re-upload only failed rows to avoid duplicate products. Sellers cannot
set approved status or pricing margins. Listing edits require reapproval; draft
and inactive intent is preserved. Product creation/editing requires approved
seller registration, and product approval requires an approved seller and images.
Inventory-only operations retain their existing behavior.

Sellers can view returns/replacements for their own items; admin retains
approval and refund control. Seller invoices contain only the seller's recorded
items and payable amounts, not fabricated GST, tax or allocated shipping charges.
Commission rules and settlement amounts are unchanged. Support tickets use the
shared ticket tables; admins can reply and manage seller ticket status.

The separate reseller portal provides registration, catalogue, existing selling
prices and percentage margins, saved products, product-specific sharing links
(including WhatsApp), orders/history/tracking, referrals, analytics, earnings,
wallet/payout history, bank/KYC details, promotional materials and support tickets.
Generate a link from a product card or detail page to share it or shop through
the existing customer checkout. Customer sign-in is required to place the order;
no direct reseller-on-behalf ordering workflow was introduced.

Reseller APIs verify an active reseller record belonging to the signed-in user,
including dual-role customer accounts. JWT reseller IDs are not used as proof of
ownership. Individual financial data and click statistics are restricted to the
owner or authorised admin interfaces. Peer leaderboard finances are marked
private, and referral lists no longer expose peer earnings or a fabricated
network-commission estimate. Product-sales analytics count only owned order items.
Current pricing, margin and payout calculations remain unchanged; a new financial
model still requires management approval.

KYC reads/writes use the existing `resellers.aadhar_number` and `pan_number`
columns; bank/KYC changes do not claim verification or change payout rules.
No new database migration is needed for this reseller-dashboard update.
The existing shared support tables are required. Ticket details and replies are
available in the reseller portal, and admins manage seller and reseller tickets
under **Seller Reviews / Marketplace Support**.

### 4. Start Development Server

```bash
npm run dev
```

The application will start on `http://localhost:3000`

### 5. Build for Production

```bash
npm run build
npm start
```

## 🎨 Design Features

### Modern UI with Tailwind CSS
- ✨ Gradient backgrounds
- 🎯 Smooth animations with Framer Motion
- 📱 Fully responsive design
- 🌙 Card-based layouts with hover effects
- 🎨 Custom color palette (Primary, Success, Warning, Danger)
- 📊 Interactive charts and visualizations

### Key Components
- **Dashboard Cards**: Animated summary cards with icons
- **Data Tables**: Sortable, filterable tables with pagination
- **Forms**: Multi-step forms with validation
- **File Upload**: Drag-and-drop with preview
- **Charts**: Line, bar, and pie charts for analytics
- **Notifications**: Toast notifications and notification center
- **Status Badges**: Color-coded status indicators
- **Loading States**: Skeletons and spinners

## 📡 API Routes

### Authentication
- `POST /api/auth/send-otp` - Send OTP
- `POST /api/auth/verify-otp` - Verify OTP and login
- `POST /api/auth/logout` - Logout user

### Manufacturers
- `GET /api/manufacturers/dashboard` - Get dashboard data
- `GET /api/manufacturers/profile` - Get profile
- `PUT /api/seller/profile` - Submit business/KYC/bank changes for admin approval
- `GET /api/seller/profile` - Profile and latest review status
- `GET /api/seller/returns` - Seller-owned returns and replacements
- `GET /api/seller/finances` - Product commission details and payment history
- `GET /api/seller/invoices` and `GET /api/seller/invoices/:id` - Seller invoice list/PDF
- `GET/POST /api/seller/tickets` - Seller support tickets
- `GET /api/seller/tickets/:id` and `POST /api/seller/tickets/:id/reply` - Ticket conversation
- `GET /api/admin/seller/profile-requests` and `PATCH /api/admin/seller/profile-requests/:id` - Review changes
- `GET /api/admin/seller/tickets`, `GET /api/admin/seller/tickets/:id` and `POST /api/admin/seller/tickets/:id/reply` - Seller ticket management
- Legacy `PUT /api/manufacturers/profile` rejects immediate changes; use the reviewed endpoint above.

### Products
- `GET /api/products` - Get all products
- `GET /api/products/[id]` - Get product details
- `POST /api/products` - Create product
- `PUT /api/products/[id]` - Update product
- `DELETE /api/products/[id]` - Delete product

### Orders
- `GET /api/orders` - Get all orders
- `GET /api/orders/[id]` - Get order details
- `PATCH /api/orders/[id]/status` - Update order status

### Analytics
- `GET /api/analytics/products/[id]/demand` - Get reseller demand analytics
- `GET /api/analytics/sales` - Get sales analytics

## 🔐 Authentication Flow

### JWT-Based Authentication
1. User enters mobile number
2. OTP is sent via SMS
3. User verifies OTP
4. JWT tokens are generated with claims (userId, role, email, etc.)
5. Tokens stored in Redux (persisted to localStorage)
6. Automatic token refresh on expiry

### JWT Claims
- `userId` - User UUID
- `mobile` - Phone number
- `email` - Email address
- `role` - User role (manufacturer/reseller/customer)
- `isVerified` - Account verification status

**See [AUTHENTICATION.md](./AUTHENTICATION.md) for complete documentation.**

Firebase web and Android notification setup is documented in
[FIREBASE-NOTIFICATIONS.md](./FIREBASE-NOTIFICATIONS.md).

## 🎯 Key Features

### Reseller Demand Analytics (Unique)
- Track how many resellers saved a product
- Monitor product shares
- Analyze link clicks
- Calculate conversion rates
- Identify trending products

### Dashboard
- Total products, orders, sales overview
- Earnings breakdown
- Pending settlements
- Real-time metrics

### Product Management
- Add/edit products with rich media
- Multiple image upload
- Video and catalog support
- Inventory management
- Stock alerts
- Product search suggestions use each portal's accessible product results and
  support keyboard selection. Available search fields vary by page.

### Order Management
- View and filter orders
- Update order status
- Add tracking information
- Order timeline visualization

### Earnings & Settlements
- Revenue breakdown
- Platform fee calculation
- Settlement history
- Downloadable reports

## 🚦 Development Workflow

### Code Structure
- Use functional components with hooks
- Keep components small and focused
- Use Redux for global state
- Use React Query for server state (optional)
- Follow naming conventions

### Styling
- Use Tailwind utility classes
- Create reusable component classes in `globals.css`
- Follow mobile-first approach
- Use `cn()` utility for conditional classes

### API Development
- Create route handlers in `app/api/`
- Use NextResponse for responses
- Implement proper error handling
- Add authentication middleware

## 📝 TODO

- [ ] Implement authentication middleware for API routes
- [ ] Connect database models
- [ ] Add file upload functionality
- [ ] Implement email/SMS services
- [ ] Create UI components library
- [ ] Add form validation
- [ ] Build dashboard pages
- [ ] Implement product management
- [ ] Add order management features
- [ ] Create analytics charts
- [ ] Add notifications system
- [ ] Implement settlements

## 🔧 Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm start` - Start production server
- `npm run lint` - Run ESLint
- `npm run format` - Format code with Prettier

## 📄 License

MIT

## 👥 Contributors

Skaarvi Team
