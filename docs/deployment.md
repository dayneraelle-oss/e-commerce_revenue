# Deployment

## Local preview with the real store database

Use the existing store `DATABASE_URL` in `backend/.env`. Back up the store before migrations. Do not seed demo data. In a PowerShell terminal from `backend`, build the worker and start a loopback-only API:

```powershell
npx prisma generate
npm run build
$env:NODE_ENV='production'
$env:SEED_DEMO='false'
$env:ERD_HTTP_HOST='127.0.0.1'
$env:PORT='4103'
$env:FRONTEND_ORIGIN='http://localhost:5183'
python -m storefront
```

In a second terminal from `frontend`, build and preview the storefront:

```powershell
$env:VITE_API_URL='/api/v1'
$env:ERD_DEV_API_TARGET='http://127.0.0.1:4103'
npm run build
npm run preview -- --host localhost --port 5183 --strictPort
```

Open `http://localhost:5183/login`. Use `localhost` in the browser if that is the hostname authorized in Firebase. The preview uses the configured store database and is available only on this machine; for a public storefront, use the hosting setup below.

## Render backend

The root [`render.yaml`](../render.yaml) can provision the Docker API on Render with a release migration command and health check. It uses your existing PostgreSQL database through `DATABASE_URL`. Enter the public frontend origin and provider settings in the Render dashboard. If the existing store already has authenticator enrollments, set `MFA_ENCRYPTION_KEY` to the exact value used to encrypt them (the old `SESSION_SECRET` if no separate MFA key was set). Otherwise use a new random key.

Create a PostgreSQL instance and a Docker web service. Use `backend` as the build context with `backend/Dockerfile`, which provides Python and the Node 22 compatibility worker. See the [Python backend guide](python-backend.md) for the migration status.

- Build: the Dockerfile installs both sets of dependencies and builds the compatibility worker.
- Pre-deploy (or one-time release command): `npx prisma migrate deploy`.
- Start: `python -m storefront` (the Docker default); the server binds `0.0.0.0` and Render supplies `PORT`.
- Health check: `/api/v1/health`.
- Environment: `DATABASE_URL` using the `public` schema, `NODE_ENV=production`, a random `SESSION_SECRET`, and `FRONTEND_ORIGIN=https://<production-frontend-host>`. Set `FORWARDED_ALLOW_IPS` to your trusted reverse proxy addresses if the proxy forwards client IPs.
- Bootstrap the admin using `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_DEMO=false`, then `npm run seed` in a release shell with the required dependencies. Remove the seed password from service configuration afterward. The seed does not reset existing credentials.

## Vercel frontend

Set root directory `frontend`, framework Vite, Node 22, and output `dist`. In the Vercel project environment, set `ERD_BACKEND_ORIGIN` to the HTTPS URL shown in your Render service dashboard, without `/api/v1` or another path, and set `VITE_API_URL=/api/v1`. Check that the Render URL responds at `/api/v1/health` before redeploying Vercel. Set the variables separately for each Vercel environment you deploy. No repository edit is needed when the API hostname changes.

The programmatic configuration in `frontend/vercel.mjs` rejects a missing or invalid backend origin and puts the API rewrite before the SPA fallback. Its build preflight also rejects a cross-origin `VITE_API_URL` or partial Firebase configuration. Firebase is optional for email and password signup. Same-origin proxying lets the API issue a host-only Secure, HttpOnly, SameSite=Lax cookie. Set `FRONTEND_ORIGIN` on Render to the exact browser-visible Vercel origin. Preview deployments that need authentication should use a backend configured for their own origin.

Smoke test on deployed URLs: verify health through the Vercel proxy, register or sign in, reload a protected page directly, complete a COD checkout, verify that the order survives refresh, and test a rejected cross-origin mutation. In the browser, confirm the production cookie has `Secure` and `HttpOnly`. No deployment was performed as part of the local implementation.

For a hosted acceptance check, use an inbox you control. Verify the sending domain in Resend and set `RESEND_API_KEY` and `TRANSACTIONAL_EMAIL_FROM` in Render. Confirm both messages reach the inbox with the provider check below, then request and use a real password-reset link and confirm a real order notification arrives. Authorize the public storefront hostname in Firebase and complete Google sign-in through to the dashboard. In staging, place a COD order, advance it through processing, enter manual shipment tracking if no courier is configured, mark it delivered, confirm the actual cash amount, and reconcile it in **COD remittances**. Confirm the payment, order, and remittance agree in Operations.

## Cash on delivery only

Checkout, staff-entered orders and cash refunds use COD only. Historical payment rows are preserved. If migrating a store that used Stripe, close any outstanding sessions and reconcile provider balances before turning off its webhook; remove Stripe settings. An authorized employee confirms actual cash collection once delivery is confirmed. **Operations → COD remittances** records the cash credited, withheld fee, and cashbook or courier statement reference. Variances require a note. Cash refunds are recorded after manual disbursement.

The cash refund API requires an `Idempotency-Key`. The browser retains the original key for retries until the result is known. After a network interruption, retry with the original details; do not disburse cash a second time.

## Sales invoices

Apply the invoice migration, then use **Operations → More operations → Sales invoices** to save the registered business name, TIN, and address. Enter a number from your approved invoice series when issuing an invoice for a delivered, collected COD order. A customer can open or print the invoice from their own order. Issuance snapshots the order and issuer details and voids remain in the register. The app does not register an invoice series with tax authorities or generate statutory credit notes; verify your required layout, tax breakdown, and credit-note procedures before issuing official invoices.

## Courier and customer updates

- Manual tracking works without integration. For automatic labels and tracking, configure an HTTPS COD courier adapter (`COD_COURIER_URL`, `COD_COURIER_TOKEN`). The adapter must support bearer authentication and idempotent `POST /shipments` (`Idempotency-Key`, JSON `{orderId,currency,collectAmount,address}`; amount in centavos) plus `GET /shipments/:id`. Both return `{id,carrier,trackingNumber,labelUrl,status}`, where `labelUrl` is nullable HTTPS and status is `LABEL_CREATED`, `IN_TRANSIT`, `DELIVERED`, or `EXCEPTION`. Use the provider's COD rate and collect amount settings in the adapter. A label is not proof of dispatch; verified courier delivery does not confirm cash collection. Test the adapter before handing over live parcels.
- Deploy the `20261215002000_seller_shipments` migration and regenerate the Prisma client before releasing the API with seller fulfillment. New orders with seller-owned products get one package per seller and a separate ShopEase package if applicable. Staff confirm the order and move it to Processing; sellers pack and dispatch under **Seller Center → Orders**, using the COD amount shown for that package. Staff verify outcomes using the seller's tracking number under **Admin → Orders → Review**. The existing automatic courier adapter remains available for centrally managed orders under **Shipment tracking**.
- Verify a staging order with two sellers. The first verified delivery should show **1 of 2 packages delivered** to the customer; order-level COD confirmation must remain unavailable until both are verified. Reconcile a fully collected split order by its order UUID and combined courier totals. If a package is returned, record the outcome and handle partial cash reconciliation separately; do not confirm the original total or automatically restock the returned items.
- Use `RESEND_API_KEY` plus `ORDER_EMAIL_FROM` (on a verified domain) for email. Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM` for SMS; customers opt in from Profile. Jobs retry from PostgreSQL while the API is running. Verify deliverability with real test orders, including a refund and a tracking update.
- `TRANSACTIONAL_EMAIL_FROM` provides a shared verified sender for order and recovery mail. `ORDER_EMAIL_FROM` and `PASSWORD_RESET_FROM` override it. From `backend`, run `npx tsx scripts/provider-check.ts email you@example.com` and check that both messages reach your inbox. To check a courier adapter without creating a shipment, run `npx tsx scripts/provider-check.ts courier <known-shipment-id>`.

## Launch operations and seller settlement

For dispatch exceptions, use **Operations → Shipment tracking → Resolve shipment**. The carrier adapter should support idempotent `POST /shipments/:id/void` and `POST /shipments/:id/retry` with `{orderId}` and the usual shipment response. A void must return `VOIDED`; a successful retry returns `LABEL_CREATED` or `IN_TRANSIT`. Provider polling also accepts `FAILED`, `REFUSED`, `RETURNING`, `RETURNED`, and `VOIDED`. Retry an uncertain label request from the same order so the same provider idempotency key is reused. For a returned parcel, confirm receipt and enter only the resalable units; the unpaid order closes without recording a collection. For manually tracked shipments, record the carrier's confirmation or exception and the reason in the same screen.

To revise a COD reconciliation, select **Correct or view history** on the remittance. Its original values, updated values, and reason are retained in the correction history.

- In **Operations → COD coverage**, add the four-digit postal codes and rates confirmed by your courier, then enable **Only accept orders to enabled postal codes**. Until that switch is on, unlisted codes keep the default shipping rate. Explicitly blocked codes are always rejected. This is a store-managed list; keep it current when the carrier changes coverage.
- In **Operations → COD remittances**, upload or paste a UTF-8 CSV with the header `order_id,tracking_number,reference,received_centavos,fee_centavos` and up to 100 statement lines. Supply a full order UUID, tracking number, or both. Preview first; only unique, collected COD payments whose credited cash plus fee equals the collection are imported. Exceptions stay visible in preview for manual handling. If matching data changes, preview again.
- Withheld COD fees flow into Profit & Loss on the date the remittance was first recorded. A fee correction updates that original period. Do not enter those same fees again as operating expenses. Other courier charges still need to be recorded separately.

- Apply Prisma migrations before starting the new API. Use **Operations → Unverified costs** to enter historical costs from source records; set the current product cost separately for future orders.
- **Shipment tracking** lets staff save carrier and tracking numbers once an order is processing. Customers see the details on their orders.
- Set `SELLER_COMMISSION_BPS` (0–10,000; default 0) after agreeing on a commission policy. The rate is saved per line at checkout; older orders are backfilled at 0%. The settlement ledger displays earned and available balances separately: delivered, collected COD merchandise becomes available once cash has been received and its remittance matches. Refunds and corrections can reduce availability. Shipping and tax are excluded. An admin records completed external payouts and matches them to a cashbook or bank statement entry by exact amount and unique statement reference. Review any pre-existing seller transfers before enabling this workflow on a live store.

## Backups

From `backend`, run `node scripts/postgres-backup.cjs backup`; on Windows it defaults to `%LOCALAPPDATA%\ERD\backups`. Set `PG_BIN` if the PostgreSQL tools aren't found and `ERD_BACKUP_DIR` to override the destination. Run `node scripts/postgres-backup.cjs restore-check "<archive path>"` to restore into a short-lived, empty database and check migration, product, and order counts. The restore check needs permission to create a database; use it on a separate PostgreSQL server if the hosting provider restricts that permission. Schedule the backup command with Task Scheduler on Windows. Check its last result and the archive timestamp regularly.

For a hosted store, enable provider-managed automated backups or point-in-time recovery, keep encrypted copies off-host, and periodically restore into an isolated environment. Verify migration status and reconcile known sales and refunds. Backups contain customer data; restrict access and keep them out of Git.

Run `restore-check` weekly against a recent archive. `ERD_RESTORE_DATABASE_URL` can point at a dedicated restore server. The command creates and deletes a disposable database and writes a successful restore marker to `ERD_BACKUP_DIR`.
Set `ERD_BACKUP_DATABASE_URL` to a direct PostgreSQL connection for dumps from hosted stores using a pooler. `ERD_RESTORE_DATABASE_URL` is required for hosted restore checks; use a dedicated server. For a Neon archive restored to stock PostgreSQL that does not recognize `pg_attver`, set `ERD_RESTORE_NEON_PORTABLE=true`. This removes only Neon column-version settings from the initial schema; rows and constraints are restored directly from the archive.

## Operations monitoring

Administrators can open **More operations → Operations health** to view pending operational alerts and check whether email, courier and external monitoring are configured.

Use an external uptime check for `/api/v1/health`. Set a random `OPERATIONS_MONITOR_TOKEN` (32+ characters) on the API and a separate scheduled runner. On the runner, set `ERD_MONITOR_ORIGIN` to the HTTPS API origin and run `node scripts/operations-check.cjs` every 5–15 minutes. Set `ERD_ALERT_WEBHOOK` to a notification endpoint accepting `{text}` JSON. The script reports long-unpaid delivered COD orders, overdue remittances, failed notifications and courier issues. Set `ERD_MONITOR_BACKUP=true` on a runner with access to the backup directory to also enforce daily archives and a weekly restore marker. Test alerts before accepting orders.

Set `ERD_STOREFRONT_ORIGIN` and run `node backend/scripts/hosted-smoke.cjs` to check public HTML, the same-origin API proxy, database health and auth configuration without making an order. The `Hosted storefront health` workflow runs this hourly when the repository variable is configured, and checks operations when `ERD_MONITOR_ORIGIN` and `OPERATIONS_MONITOR_TOKEN` are set. Manually complete Google sign-in and COD checkout on staging for end-to-end verification.

## Password recovery

Verify a sending domain in Resend. Add `RESEND_API_KEY` and `PASSWORD_RESET_FROM` (for example, `accounts@your-verified-domain.example`) to the backend environment. Set `FRONTEND_ORIGIN` to the public HTTPS storefront before enabling emails. Test delivery to a real inbox and verify that the reset link works once and signs out existing sessions. Without email configuration, the recovery page tells users to contact the store operator.

## Staff two-step verification

Set a persistent, random `MFA_ENCRYPTION_KEY` (at least 32 characters) before enrolling staff. Keep it in the same secure secret store as the session secret; replacing it makes existing authenticator codes unusable. Without a separate key, `SESSION_SECRET` also protects the authenticator secrets. Staff and administrators enroll from **Profile → Two-step verification** using their store password, then save the one-time recovery codes shown after enrollment. Enrolled accounts sign in with a store password plus a code. After confirming staff with privileged roles have a store password and can enroll, set `ADMIN_MFA_REQUIRED=true` to restrict privileged API access until the user signs in with two-step verification.

For an unavailable verification reviewer, an assigned admin can return their own pending review to the queue. A super administrator can also return any assigned pending review from **Business verification → All assigned pending reviews**. The seller is notified and the reason is audited.

## Google sign-in with Firebase

Enable **Google** under Firebase Authentication sign-in providers, and authorize `localhost` for development and the public storefront hostname for deployment. Copy the web app values into `frontend/.env` (or Vercel): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`. Set `FIREBASE_PROJECT_ID` to the same project ID in `backend/.env` (or Render). Apply database migrations and restart the API and Vite, or redeploy both hosts. The API verifies the signed Firebase ID token for this project using Google's public keys; no service-account JSON is required for this verification.

Customers and sellers can register with Google or an email and store password. On the sign-in page, an unregistered Google account defaults to Customer. Returning accounts keep their current role. Password accounts can choose **Profile → Connect Google account** using the same email.
