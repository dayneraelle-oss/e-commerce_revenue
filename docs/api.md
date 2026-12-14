# REST API

Base path: `/api/v1`. The authoritative [OpenAPI 3.0 specification](../backend/src/openapi.ts) defines success, error and request schemas. Development serves `/api/v1/openapi.json` and Swagger UI at `/api/v1/docs/`.

| Area | Routes (relative to base) |
| --- | --- |
| Public | `GET /health`, `/products`, `/products/:id`, `/categories` |
| Authentication | `POST /auth/register` (customer or seller email and password), `/auth/google` (Google sign-in and signup), `/auth/login`, `/auth/logout`; `GET /auth/me`; `PATCH /auth/password` |
| Customer | Cart, checkout, orders, addresses, and notifications. |
| Staff and administrators | Product, category, inventory, expense, fulfillment, and recorded sale operations. |
| Administrators | Customer account status, users, refunds, coupons, audit logs, transactions, and financial reports. |

### Revenue operations

All paths below are under `/api/v1`; mutations use the same session and CSRF protections as the rest of the API.

| Endpoint | Access and behavior |
| --- | --- |
| `POST /admin/business/sales/quote` | Staff and administrators. Send `customerId`, `address`, and `lines` containing `productId` and `quantity`. Returns the current COD quote with a signed `quoteToken`. |
| `POST /admin/business/sales` | Staff and administrators. Submit the quoted fields and `quoteToken`, plus an `Idempotency-Key` header. Reserves stock and records a pending COD order without changing the customer's cart. Collections must still be confirmed after delivery. |
| `GET /admin/business/sales` | Staff and administrators. Search recorded sales by customer email or order ID. |
| `GET /admin/business/customers` | Staff and administrators. Paginated customer directory with search and active-state filters. |
| `GET /admin/business/customers/:id` | Administrators. Order history, paid order count, and lifetime captures less refunds. |
| `PATCH /admin/business/customers/:id/status` | Administrators. Set `active`; deactivation revokes sessions. |
| `GET /admin/business/transactions` | Administrators. Payment history with `method`, `status`, `search`, `captured`, and pagination filters. Includes refund totals. |
| `GET /admin/business/refunds` | Administrators. Paginated refund history with order, payment method, reason, and amount. |
| `GET`, `PUT /admin/business/settings` | Administrators. Business name, shipping fee in centavos, and tax in basis points. |
| `GET /admin/reports/comparison` | Administrators. Current range and preceding range of equal length; growth is null if the prior net revenue is nonpositive. |
| `GET /admin/reports/inventory?format=csv` | Administrators. Current stock and valuation, independent of report dates. JSON is the default; `inventoryCost` is an exact decimal string in centavos. |
| `DELETE /admin/expenses/:id` | Staff and administrators. Voids an expense and keeps it on record; voided expenses are excluded from reports. |
| `PATCH /admin/orders/:id/tracking` | Staff and administrators. Set `carrier` and `trackingNumber` on a processing, shipped or delivered order. Notifies the customer when the details change. |
| `GET /admin/order-costs`, `PATCH /admin/order-costs/:id` | Administrators. List paid lines with unknown costs, or verify a historical line using `unitCost` in centavos and a source `reason`. |
| `POST /admin/orders/:id/courier-label`, `POST /admin/orders/:id/courier-sync` | Staff and administrators. Create a label for a processing COD order or synchronize its shipment status. |
| `POST /admin/orders/:id/shipment-action` | Staff and administrators. `VOID`, `ISSUE`, `RETRY`, or `RECEIVE`; a received return requires physical confirmation and inspected quantities by order-item ID. |
| `GET /admin/cod-remittances`, `POST /admin/cod-remittances/:id` | Administrators. List and reconcile collected COD against the cash credited, fees, and a statement reference. |
| `POST /admin/cod-remittances/import/preview`, `POST /admin/cod-remittances/import/commit` | Administrators. Send `{csv}` to review statement matches, then `{csv,token}` to commit the exact matches from the preview. |
| `GET /admin/cod-coverage`, `PUT /admin/cod-coverage`, `PUT /admin/cod-coverage/:postalCode` | Administrators. List postal-code rates, set the `requireCodCoverage` policy, or save a postal code with `{name,shippingFee,enabled}`. |
| `PATCH /admin/cod-remittances/:id`, `GET /admin/cod-remittances/:id/corrections` | Administrators. Correct a remittance with its current `revision` and a reason, or review its paginated before-and-after history. |
| `GET /admin/reports/overview` | Administrators. Fetch the summary, trend, and report breakdowns from one consistent report snapshot. |
| `GET`, `PATCH /auth/order-alerts` | Customers. Read or set the `orderSmsOptIn` preference. |
| `GET /health/operations` | Operations runner. Protected by `Authorization: Bearer <token>`. Returns `503` when configured checks find an issue. |
| `GET /seller/settlement`, `GET /admin/settlements/:id` | Seller's own settlement or administrator lookup by seller ID. Includes earned, pending, and matched-remittance payout availability, plus transfer history. |
| `POST /admin/settlements/:id/payouts` | Administrators. Record a completed external payout with `amount` in centavos and a unique `reference`. An exact replay returns the existing record. |
| `POST /admin/payments/:id/refunds` | Administrators. Records a cash refund. Send an `Idempotency-Key`; matching retries return the existing record, changed details return `409`. |
| `GET`, `PUT /admin/sales-invoices/issuer` | Administrators. Registered legal name, tax ID and address used at issuance. |
| `GET /admin/sales-invoices`, `POST /admin/sales-invoices/order/:id`, `GET /admin/sales-invoices/:id`, `PATCH /admin/sales-invoices/:id/void` | Administrators. List, issue, inspect and void numbered sales invoices. |
| `GET /orders/:id/invoice` | Customer who owns the order. Returns the invoice or `null` if none was issued. |
| `PATCH /admin/settlements/:id/payouts/:payoutId/reconcile` | Administrators. Match the payout to a statement using its exact `amount` and unique `statementReference`. |

Mutations require the exact configured `Origin`. After sign-in, send the session cookie and `X-CSRF-Token` from login or `/auth/me`; do not store the cookie or CSRF token in local storage. Checkout calls `POST /checkout/quote` first, then `POST /checkout` with the same details, the returned `quoteToken`, and `Idempotency-Key` (8–100 characters). A stale quote returns `409`; request a new quote without changing stock or coupon usage. Exact checkout replays return `200`; a different payload for an existing key returns `409`. On `422`, `error.fields` identifies invalid input. Lists return `{ data, meta: { page, limit, total } }` where paginated.

Customers manage their own saved addresses at `/addresses` and request returns at `/orders/:id/returns`. Admins list `/admin/returns`, review at `/admin/returns/:id`, and complete an approved return through the refund endpoint with its `returnRequestId`. Checkout accepts only `method: "COD"`, and refunds record cash disbursements. Historical payment methods may still appear in reports.

Customers list their account-synced saved products with `GET /saved-products` and save or remove a product with `PUT` or `DELETE /saved-products/:id`.

`from` and `to` are inclusive Manila dates (`YYYY-MM-DD`), up to 366 days. `grouping` accepts `daily`, `weekly`, `monthly`, or `yearly`; weekly periods start Monday. Optional report `method` and `status` filters use the enums in the spec. CSV `report` selects a report, defaults to `summary`, and preserves centavos as integers. The operating margin is expressed in basis points. Net revenue is net merchandise plus net shipping; collected tax is excluded.

`unknownCostUnits` counts sold units with unverified cost. Affected cost and profit totals are `null` in JSON and empty in CSV. Inventory `cost` and `inventoryCost` are also `null` for unverified product cost.

`courierFees` tracks withheld COD fees on the original remittance recording date and reduces estimated operating profit. The cash collections metric still tracks customer payment and refund events.
