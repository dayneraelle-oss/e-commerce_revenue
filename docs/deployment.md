# Deployment

## Render backend

Create a PostgreSQL instance and a Docker web service. Use `backend` as the build context with `backend/Dockerfile`, which provides Python and the Node 22 compatibility worker. See the [Python backend guide](python-backend.md) for the migration status.

- Build: the Dockerfile installs both sets of dependencies and builds the compatibility worker.
- Pre-deploy (or one-time release command): `npx prisma migrate deploy`.
- Start: `python -m storefront` (the Docker default); the server binds `0.0.0.0` and Render supplies `PORT`.
- Health check: `/api/v1/health`.
- Environment: `DATABASE_URL` using the `public` schema, `NODE_ENV=production`, a random `SESSION_SECRET`, and `FRONTEND_ORIGIN=https://<production-frontend-host>`. Set `FORWARDED_ALLOW_IPS` to your trusted reverse proxy addresses if the proxy forwards client IPs.
- Bootstrap the admin using `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_DEMO=false`, then `npm run seed` in a release shell with the required dependencies. Remove the seed password from service configuration afterward. The seed does not reset existing credentials.

## Vercel frontend

Set root directory `frontend`, framework Vite, Node 22, and output `dist`. Use the build command from `vercel.json`; its preflight rejects the placeholder backend, a cross-origin API setting, or missing Firebase signup configuration. Set `VITE_API_URL=/api/v1`. Replace `https://your-api.onrender.com` in `frontend/vercel.json` with the actual Render origin. Deploy the API rewrite **before** the SPA fallback. Same-origin proxying is needed for unrelated Render and Vercel domains: the API issues a host-only Secure, HttpOnly, SameSite=Lax cookie in production. Configure the exact browser-visible frontend origin on Render and redeploy after changes. Preview hosts need their own permitted origin and backend environment if authentication is required there.

Smoke test on deployed URLs: verify health through the Vercel proxy, register or sign in, reload a protected page directly, complete a COD checkout, verify that the order survives refresh, and test a rejected cross-origin mutation. In the browser, confirm the production cookie has `Secure` and `HttpOnly`. No deployment was performed as part of the local implementation.

## Cash on delivery only

Checkout, staff-entered orders and cash refunds use COD only. Historical payment rows are preserved. If migrating a store that used Stripe, close any outstanding sessions and reconcile provider balances before turning off its webhook; remove Stripe settings. An authorized employee confirms actual cash collection once delivery is confirmed. **Operations → COD remittances** records the cash credited, withheld fee, and cashbook or courier statement reference. Variances require a note. Cash refunds are recorded after manual disbursement.

## Courier and customer updates

- Manual tracking works without integration. For automatic labels and tracking, configure an HTTPS COD courier adapter (`COD_COURIER_URL`, `COD_COURIER_TOKEN`). The adapter must support bearer authentication and idempotent `POST /shipments` (`Idempotency-Key`, JSON `{orderId,currency,collectAmount,address}`; amount in centavos) plus `GET /shipments/:id`. Both return `{id,carrier,trackingNumber,labelUrl,status}`, where `labelUrl` is nullable HTTPS and status is `LABEL_CREATED`, `IN_TRANSIT`, `DELIVERED`, or `EXCEPTION`. Use the provider's COD rate and collect amount settings in the adapter. A label is not proof of dispatch; verified courier delivery does not confirm cash collection. Test the adapter before handing over live parcels.
- Use `RESEND_API_KEY` plus `ORDER_EMAIL_FROM` (on a verified domain) for email. Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM` for SMS; customers opt in from Profile. Jobs retry from PostgreSQL while the API is running. Verify deliverability with real test orders, including a refund and a tracking update.

## Launch operations and seller settlement

For dispatch exceptions, use **Operations → Shipment tracking → Resolve shipment**. The carrier adapter should support idempotent `POST /shipments/:id/void` and `POST /shipments/:id/retry` with `{orderId}` and the usual shipment response. A void must return `VOIDED`; a successful retry returns `LABEL_CREATED` or `IN_TRANSIT`. Provider polling also accepts `FAILED`, `REFUSED`, `RETURNING`, `RETURNED`, and `VOIDED`. Retry an uncertain label request from the same order so the same provider idempotency key is reused. For a returned parcel, confirm receipt and enter only the resalable units; the unpaid order closes without recording a collection. For manually tracked shipments, record the carrier's confirmation or exception and the reason in the same screen.

To revise a COD reconciliation, select **Correct or view history** on the remittance. Its original values, updated values, and reason are retained in the correction history.

- Apply Prisma migrations before starting the new API. Use **Operations → Unverified costs** to enter historical costs from source records; set the current product cost separately for future orders.
- **Shipment tracking** lets staff save carrier and tracking numbers once an order is processing. Customers see the details on their orders.
- Set `SELLER_COMMISSION_BPS` (0–10,000; default 0) after agreeing on a commission policy. The rate is saved per line at checkout; older orders are backfilled at 0%. The settlement ledger uses delivered, collected merchandise, after discounts and merchandise refunds. Shipping and tax are excluded. An admin records completed external payouts and matches them to a cashbook or bank statement entry by exact amount and unique statement reference. Review any pre-existing seller transfers before enabling this workflow on a live store.

## Backups

From `backend`, run `node scripts/postgres-backup.cjs backup`; on Windows it defaults to `%LOCALAPPDATA%\ERD\backups`. Set `PG_BIN` if the PostgreSQL tools aren't found and `ERD_BACKUP_DIR` to override the destination. Run `node scripts/postgres-backup.cjs restore-check "<archive path>"` to restore into a short-lived, empty database and check migration, product, and order counts. The restore check needs permission to create a database; use it on a separate PostgreSQL server if the hosting provider restricts that permission. Schedule the backup command with Task Scheduler on Windows. Check its last result and the archive timestamp regularly.

For a hosted store, enable provider-managed automated backups or point-in-time recovery, keep encrypted copies off-host, and periodically restore into an isolated environment. Verify migration status and reconcile known sales and refunds. Backups contain customer data; restrict access and keep them out of Git.

Run `restore-check` weekly against a recent archive. `ERD_RESTORE_DATABASE_URL` can point at a dedicated restore server. The command creates and deletes a disposable database and writes a successful restore marker to `ERD_BACKUP_DIR`.

## Operations monitoring

Use an external uptime check for `/api/v1/health`. Set a random `OPERATIONS_MONITOR_TOKEN` (32+ characters) on the API and a separate scheduled runner. On the runner, set `ERD_MONITOR_ORIGIN` to the HTTPS API origin and run `node scripts/operations-check.cjs` every 5–15 minutes. Set `ERD_ALERT_WEBHOOK` to a notification endpoint accepting `{text}` JSON. The script reports long-unpaid delivered COD orders, overdue remittances, failed notifications and courier issues. Set `ERD_MONITOR_BACKUP=true` on a runner with access to the backup directory to also enforce daily archives and a weekly restore marker. Test alerts before accepting orders.

## Password recovery

Verify a sending domain in Resend. Add `RESEND_API_KEY` and `PASSWORD_RESET_FROM` (for example, `accounts@your-verified-domain.example`) to the backend environment. Set `FRONTEND_ORIGIN` to the public HTTPS storefront before enabling emails. Test delivery to a real inbox and verify that the reset link works once and signs out existing sessions. Without email configuration, the recovery page tells users to contact the store operator.

## Google sign-in with Firebase

Enable **Google** under Firebase Authentication sign-in providers, and authorize `localhost` for development and the public storefront hostname for deployment. Copy the web app values into `frontend/.env` (or Vercel): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID`. Set `FIREBASE_PROJECT_ID` to the same project ID in `backend/.env` (or Render). Apply database migrations and restart the API and Vite, or redeploy both hosts. The API verifies the signed Firebase ID token for this project using Google's public keys; no service-account JSON is required for this verification.

Google is required for public signup. Choose **Customer** or **Store owner / seller** before continuing with Google on the registration page. On the sign-in page, an unregistered Google account defaults to Customer. Returning accounts keep their current role. Existing password accounts can still log in and choose **Profile → Connect Google account** using the same email. Firebase signup is unavailable in the app when the configuration is missing.
