# Local verification

## Store database rollout

Backed up the configured store and restored the backup into isolated PostgreSQL before applying the three pending migrations. Both app builds passed; 14 backend, 22 Python, 5 frontend unit, and 8 applicable Edge browser checks passed with disposable fixtures. The loopback production build returned healthy API and catalog responses against the configured store database after all 19 migrations were applied. No store test account or checkout was created for the smoke check.

## Business verification and storefront check

Both TypeScript builds passed on Windows. All 17 Prisma migrations applied to fresh disposable PostgreSQL databases. The backend suite passed 13 tests, the Python suite passed 22, and the frontend unit suite passed 5. Edge Playwright passed all 8 applicable mobile and desktop workflows (8 browser/project combinations skipped by design), including a seller uploading a verification document, an assigned administrator downloading it and recording a decision, and the seller opening that decision from Notifications. The API suite also checked that other accounts cannot read private verification documents. Hosted services and live providers were not exercised in this run.

## Cash refunds, invoicing and recovery

Backend and frontend builds passed, as did all 12 backend tests, all 5 frontend tests, and the targeted Edge mobile checkout flow. API checks cover simultaneous same-key cash refunds, changed refund payloads, invoice permissions, immutable invoice snapshots, and voided invoices. The actual Neon store was backed up and the pre-migration archive restored into an isolated PostgreSQL instance. The invoice migration was then applied to Neon and the local proxy health check passed. Public hosting, Resend delivery, and a real courier still require provider setup and validation.

## COD coverage and reconciliation controls

Both type checks and builds passed. All 15 migrations applied to disposable PostgreSQL. Backend tests passed 12/12, covering postal-code overrides and checkout revalidation, seller payout holds and releases, fee-adjusted profit, and signed CSV previews with duplicate, invalid, and unmatched rows. Frontend unit tests passed 3/3, and all 7 intended Edge workflows passed (7 non-applicable browser/project combinations skipped). Production rollout and the real courier's service area were not exercised.

## COD delivery recovery and reporting

Both type checks and builds passed. All 14 migrations applied on disposable PostgreSQL. Backend tests passed 11/11, including uncertain label creation, confirmed voids, refusals and redelivery, one-time inspection-based restock, stale remittance revision rejection, and concurrent report reads. Frontend unit tests passed 3/3, and all seven intended Edge workflows passed (seven inapplicable combinations skipped). The previous Prisma errors did not recur in this browser run. Courier actions used a fixture; the live carrier adapter and hosted database were not exercised.

## COD-only operations

Both type checks and builds passed. All 13 migrations applied on disposable PostgreSQL. Backend tests passed 9/9, including rejection of online checkout even with old payment credentials present, COD remittance matching, seller statement matching, mock courier label and delivery updates, queued email/SMS delivery, and monitor authorization. Frontend unit tests passed 3/3 and Edge Playwright passed all 7 intended workflows (7 non-applicable combinations skipped). The browser run logged intermittent PostgreSQL request errors on ancillary admin requests; all asserted browser workflows passed. A local PostgreSQL archive restored successfully into a disposable database and produced the restore-verification marker. Hosted provider accounts and production infrastructure were not exercised.

## Launch fixes

On Windows with Node.js 24, both type checks and builds passed. All 12 migrations applied to freshly created disposable PostgreSQL databases. Backend tests passed 9/9, including provider-fixture recovery of card refunds and expired reservations, shipment permissions, historical cost reporting, concurrent seller payout protection, and balance changes after a refund. Frontend unit tests passed 3/3 and all 7 intended Edge Playwright workflows passed (7 non-applicable combinations skipped). The storefront entry chunk fell from 698.04 to 249.50 kB minified, or from 200.77 to 78.16 kB gzip. Temporary databases were removed. The deployment preflight correctly rejected the placeholder rewrite. Hosted Firebase, Stripe and COD checkout were not exercised; see the [deployment runbook](deployment.md).

## Revenue operations

The local store applied all 11 Prisma migrations. Both builds passed, as did the three frontend unit tests. Seven backend tests passed on disposable PostgreSQL, including staff-entered COD quotes, safe replay without a second stock reservation, preserved customer carts, permission checks, expense voiding, ledger reconciliation, and customer deactivation. Two targeted Edge workflows passed: recording a quoted sale and opening Profit & Loss, and restoring an admin report after refresh and exporting CSV. Test fixtures were not inserted into the store database.

## Local seller routing and role checks

The frontend had a stale local API URL pointing to the legacy Python service. The Vite development client now uses its same-origin API proxy. On Windows, all four intended Edge workflows passed against disposable PostgreSQL, even with the stale `VITE_API_URL` deliberately supplied: signed-out seller deep link, seller sign-in and listing isolation, mobile customer checkout, and admin report refresh and CSV download. The four other browser/project combinations skipped by design. The backend integration suite also passed with seller photo upload, public visibility, ownership, and removal checks. No fixtures were inserted into the store database.

## Checkout, addresses, returns and card integration update

The updated code was verified locally on Windows with **Node.js 22.22.0** and PostgreSQL 18.1. `npm run migration` applied both new migrations to `erd` and `erd_test`. The backend type check and build passed; `npm test` passed all four tests, including database-backed stale quote, tax, address ownership, return, retry, signed Stripe webhook and idempotent payout checks. Stripe API calls used test fixtures. The frontend type check, three Vitest tests and Vite build passed; Vite reported a bundle-size advisory.

Both Edge Playwright workflows passed on the updated code: mobile saved an address, selected it at checkout, reviewed the discounted total and reloaded the order receipt; desktop reloaded an authenticated report and downloaded the filtered CSV. The two non-applicable project/test combinations were skipped. Hosted Render/Vercel verification and a Stripe test-mode run against a real provider account still require account configuration; follow the [deployment runbook](deployment.md).

## Initial implementation

Checks were run on Windows using the available Node.js v24.14.1 and a temporary, loopback-only PostgreSQL 18.1 instance. Project and CI target Node.js 22. Docker was installed, but its Linux engine was not available. `docker compose config -q` passed; database migrations used the local PostgreSQL instance instead.

| Check | Observed result |
| --- | --- |
| Prisma client generation | Passed; Prisma 6.19.3. |
| `prisma migrate deploy` | Both migrations applied successfully on fresh `erd` and `erd_test` databases. |
| `npm run seed` | Passed twice in succession with demo records enabled. |
| Backend `npm run lint`, `npm test`, `npm run build` | Type check and build passed. Four tests passed with `TEST_DATABASE_URL`, including the real PostgreSQL/Supertest suite; none skipped. The database-backed `/api/v1/health` request returned `200` in that suite. |
| Frontend `npm run lint`, `npm test`, `npm run build` | Type check and build passed, and all three Testing Library tests passed. Vite reported a bundle-size advisory. |
| Playwright (`node node_modules/@playwright/test/cli.js test --reporter=list --trace off`) | Both intended Edge workflows passed: mobile customer registration, cart refresh, COD checkout, receipt refresh and forbidden routing; desktop admin report refresh, authenticated session restoration and filtered CSV download. The two non-applicable browser/project combinations were skipped by design. Both tests checked for uncaught page errors. The first desktop run timed out on refresh; the rerun waited for session restoration explicitly and used a single-connection local database pool. |
| Live HTTP smoke check | `curl.exe` returned `{"data":{"status":"ok"}}` for `/api/v1/health` both directly and through the Vite proxy. |

The API suite verified checkout replay and competing-stock transactions, rollback after a failed checkout, ownership and role guards, COD and simulated captures, refund allocation and resalable returns, expense edits, report cutoff behavior and centavo parity with CSV. It verified the worked example down to the exact centavo, including ₱250 estimated operating profit before refund, ₱150 gross profit afterward, and ₱500 cumulative cash.

The GitHub Actions workflow provisions PostgreSQL 16, installs Node.js 22, and runs the same checks plus Playwright. GitHub CI and the Render/Vercel deployment (including production proxy and cookie behavior) were not verified from this workspace. Both lockfiles are present; the workspace has no Git metadata.
