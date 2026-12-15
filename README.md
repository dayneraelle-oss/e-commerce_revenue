# E-Commerce Revenue System (ERD)

Storefront and operations dashboard with a Python FastAPI entry point, PostgreSQL, and a React frontend. FastAPI serves health, public categories and product reads. It starts a private Express/Prisma worker for the workflows that are still being migrated. Money is stored as integer Philippine centavos; timestamps represent UTC and report dates use Asia/Manila.

- [`backend/storefront/`](backend/storefront/) — Python API entry point and public catalog
- `backend/src/` — compatibility API for authentication, checkout, seller operations, and reports
- `backend/prisma/` — schema, SQL migrations and repeatable local seed
- `frontend/src/` — storefront, account, orders and back office
- [`docs/erd.md`](docs/erd.md) · [`docs/api.md`](docs/api.md) · [`docs/deployment.md`](docs/deployment.md) · [`docs/python-backend.md`](docs/python-backend.md) · [`docs/verification.md`](docs/verification.md)

The previous dashboard under `backend/app/` uses a separate schema. For the current storefront, use `backend/storefront/` and the Prisma migrations below.

## Local setup

Install **Python 3.11+**, **Node.js 22**, npm, and **PostgreSQL 16 or newer**. Set `DATABASE_URL` in `backend/.env` to the storefront database using the `public` schema. Check that PostgreSQL is reachable and ports 4000 and 5173 are available. Copy the environment examples from the project root if you don't already have `.env` files.

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

The frontend uses the same-origin `/api/v1` Vite proxy in development, targeting `127.0.0.1:4000` by default. If the API runs on a different port, set `ERD_DEV_API_TARGET` in the shell before starting Vite. Keep the browser URL and `FRONTEND_ORIGIN` consistent; don't mix `localhost` and `127.0.0.1`.

```sh
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
```

For a clean store on Windows, run `powershell -NoProfile -File .\scripts\setup-store.ps1` from `backend`. It saves a session secret if needed, disables the demo flags, and prompts for your administrator email and password without saving the password to `.env`. On other platforms, generate `SESSION_SECRET` with `python -c "import secrets; print(secrets.token_hex(32))"`, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` for the seed command, and run `npm run seed` with `SEED_DEMO=false`.

Start the Python API from `backend` in a virtual environment. Local startup uses the current TypeScript API source; restart the Python process after backend changes.

```sh
python -m pip install -r requirements.txt
python -m storefront
```

In a second terminal from the project root:

```sh
cd frontend
npm ci
npm run dev
```

Open [the storefront](http://localhost:5173), [API health](http://localhost:4000/api/v1/health), or [development API docs](http://localhost:4000/api/v1/docs/). Both packages include `package-lock.json`. Use `npm install` only if intentionally regenerating a missing lockfile or updating dependencies.

Cash on delivery is the only payment method. Leave `SEED_DEMO=false` for your store. Sample listings, transactions, and accounts are optional test fixtures: `SEED_DEMO=true` works only on local PostgreSQL outside production and should be used only with a disposable database.

## Access and workflows

| Role | Access |
| --- | --- |
| Customer | Own cart, checkout, orders, receipt and profile. The default role at public sign-up. |
| Seller | Own products, photo uploads, inventory and sales. Choose **Store owner / seller** when creating an account. Admins can change existing account roles in **Operations → Users**. |
| Staff | Record sales and expenses, maintain products and categories, adjust stock, fulfill orders and confirm COD collection. |
| Admin | Staff access plus customer accounts, non-administrator role management, coupons, refunds, audited business settings and financial reports. |
| Super Admin | Admin access plus management of administrator roles. Bootstrap a separate trusted account with `SEED_ADMIN_ROLE=SUPER_ADMIN` when running the seed. |

The **Notifications** menu shows recent order, payment and refund updates for customers, and new orders containing a seller's products for sellers. Read status is saved with the account.

In **Seller Center → Business verification**, sellers can submit their registration details and upload supporting documents. Administrators claim applications from **Operations → More operations → Business verification**. Only the applicant and assigned reviewer can open the conversation and download its documents. Sellers receive a notification when the reviewer records a decision.

In **Seller Center → My products**, each listing has controls to edit its details, upload or replace its photo, change its price in pesos, adjust stock, and publish or hide it. Hiding a product keeps its order history.

**Discover** is a vertical shopping feed for guests and customers. Sellers can add a direct, publicly accessible HTTPS MP4 or WebM link when editing a listing. Videos play muted as customers scroll into view; listings without a playable clip use their product photo. Tap the seller's public display name under **Sold by** to browse their other listings. Signed-in customers can add products to the cart or go straight to the existing checkout, which includes any other items already in the cart.

Sellers can create or edit fixed-peso and percentage discounts in **Seller Center → My vouchers**, with an expiration and optional redemption limit. Customers find active offers in **Vouchers** or from a seller’s storefront. Checkout accepts one code per order. Seller vouchers discount only eligible merchandise from that seller, including in mixed-seller carts.

In **Seller Center → Shipping settings**, enter a flat fee in pesos, enter zero for free shipping, or leave the fee blank to use the platform rate. Checkout charges each configured seller's fee once and adds one platform fee if the order also contains merchandise without a custom rate. COD delivery coverage still applies.

The **Admin Dashboard → Signed-in users** panel shows the count and a preview of accounts with valid sessions. Open the user directory to search or filter the full list by sign-in status. A valid session does not imply the user is currently browsing.

In the user directory, Super Admins can choose **Edit account** to change another user's display name or account status. Deactivation signs the user out on every device; edits are recorded in the audit log.

**Operations → Sales** records a reviewed COD order for an existing customer. Fulfill it and confirm collection in **Orders**. **Transactions** shows payment and refund activity; **Customers** shows account status, order history, and net spending. **Settings** stores shipping and tax for future quotes. **Profit & Loss** shows derived financial totals, exports a CSV that Excel can open, and supports browser printing or saving as PDF. Operating profit is an estimate; it excludes expenses that have not been recorded.

Stock is reserved on checkout, and cancelled orders release it once. Only eligible unpaid orders can be cancelled. Coupon redemptions are consumed on successful checkout, including if an order is later cancelled. COD is captured only after delivery and staff confirmation. Approved resalable physical returns restore stock and reverse cost; a refund alone does neither. Products and categories are archived, preserving historical order snapshots. See the [endpoint index](docs/api.md) for the full API.

Staff can record shipment tracking or use a configured COD courier gateway. Customer email and opt-in SMS updates use the configured providers. Operations matches COD remittances and seller payouts against statement entries. See [Deployment](docs/deployment.md) for configuration and reconciliation rules.

## Financial reporting policy

- Order total = merchandise subtotal − coupon discount + shipping + tax. Customers review a server-calculated quote first; checkout rejects stale prices and unavailable stock. Proportional largest-remainder allocation reconciles line discounts to the centavo. `SHIPPING_FEE_CENTAVOS` defaults to `5000` (₱50). `TAX_RATE_BPS` defaults to `0`; it applies to discounted merchandise, excludes shipping, and rounds to the nearest centavo. Receipts are **not tax invoices**; the app does not assert Philippine tax compliance.
- Sales and gross profit use the order cohort first paid during the selected range. Refunds belonging to that cohort reduce sales through the selected range end; only accepted resalable units reduce COGS. Gross profit = gross merchandise sales − discounts − merchandise refunds − recognized COGS. Shipping and tax are separate; tax is not revenue.
- Reports show how many sold units lack verified historical costs and leave affected cost and profit figures blank until the costs are verified. Updating a product cost applies only to future checkouts.
- Cash collections = captures − refunds occurring within the range on their actual event dates, which can differ from sales cohort totals. Operating profit estimate = gross profit + net shipping − recorded operating expenses − withheld COD courier fees. Fees are recognized on the original remittance recording date. Average order value is original paid order total (including shipping and tax) divided by the paid-order count, rounded to the nearest centavo.
- Local date ranges translate to half-open UTC intervals. Weekly buckets start on Monday. Unpaid and failed payments are excluded. Order breakdown uses placement date and current status; optional method and status filters do not change stock or expense figures. CSV and dashboard use the same server-side aggregation; CSV values are in centavos.

Worked example: two ₱500 units at ₱300 cost each, ₱100 discount and ₱50 shipping result in ₱950 collected, ₱900 net merchandise revenue, ₱600 COGS and ₱300 gross profit. With ₱100 expenses, estimated operating profit is ₱250. A subsequent ₱450 merchandise refund with one accepted resalable unit leaves ₱450 net merchandise, ₱300 COGS, ₱150 gross profit and ₱500 net cash through both events.

## Tests and troubleshooting

Run `npm run lint`, `npm test`, and `npm run build` in each package. The lint scripts are strict TypeScript checks. For backend integration tests create a **disposable** database with a name ending `_test`, migrate it (`DATABASE_URL=<test URL> npx prisma migrate deploy` in a dedicated shell), then set `TEST_DATABASE_URL` to it while keeping `DATABASE_URL` pointed at your normal database. The integration suite truncates tables in the test database and skips if `TEST_DATABASE_URL` is absent.

For end-to-end tests, start the API and storefront against a disposable database seeded with `SEED_DEMO=true`. In `frontend/`, run `npx playwright install chromium`, set `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` to the seeded admin credentials, and run `npm run test:e2e`. `E2E_CHANNEL=msedge` also works when Edge is installed. To have Playwright launch both local servers, set `E2E_START_SERVICES=true` and provide the same backend and frontend environment values as for a manual launch.

- Health `503`: check that PostgreSQL is running and that the host, port, database name, and credentials in `DATABASE_URL` are correct.
- Vouchers `404`: restart the local Python API, or redeploy the hosted backend from the same revision as the frontend. Verify `/api/v1/vouchers?page=1&limit=12` returns `200` on the storefront origin. An empty list means there are no eligible active offers.
- `403` on sign-in or writes: check the full `FRONTEND_ORIGIN`; reload to fetch a current CSRF token. In production check the same-origin rewrite and HTTPS cookie flags.
- Empty catalog after migration: confirm `SEED_DEMO=true` before seeding, or create products and adjust stock through Operations.
- Old PWA UI: unregister the previous service worker in browser developer tools and clear its cached assets.

For Render, Vercel, payment-provider requirements, and backup/restore, see [Deployment](docs/deployment.md). See [Verification](docs/verification.md) for actual local results.
