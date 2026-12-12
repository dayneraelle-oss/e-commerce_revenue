# PostgreSQL entity-relationship diagram

UUIDs identify operational records; `BusinessSetting` uses a singleton integer key. Financial relations use restrictive foreign keys; account-owned sessions, address book records and carts can cascade. `Order.address` and order line descriptions, prices, costs and discounts are snapshots. An address snapshot is independent of the optional address book entity. Customers are `User` records with role `CUSTOMER`; transaction history is derived from `Payment` and `Refund` rather than duplicated. Inventory uses `Product.stock` and an append-only movement ledger. Roles are stored as an enum.

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o{ ADDRESS : owns
  USER ||--o| CART : owns
  USER ||--o{ ORDER : places
  USER ||--o{ INVENTORY_MOVEMENT : acts
  USER ||--o{ EXPENSE : records
  USER ||--o{ AUDIT_LOG : acts
  USER |o--o{ PRODUCT : sells
  PRODUCT ||--o| PRODUCT_PHOTO : displays
  USER ||--o{ NOTIFICATION : receives
  ORDER ||--o{ NOTIFICATION : generates
  CATEGORY ||--o{ PRODUCT : classifies
  CART ||--o{ CART_ITEM : holds
  PRODUCT ||--o{ CART_ITEM : appears_in
  PRODUCT ||--o{ ORDER_ITEM : sold_as
  PRODUCT ||--o{ INVENTORY_MOVEMENT : changes_stock
  ORDER ||--|{ ORDER_ITEM : contains
  ORDER ||--o{ PAYMENT : funded_by
  ORDER |o--o{ INVENTORY_MOVEMENT : causes
  COUPON |o--o{ ORDER : discounts
  PAYMENT ||--o{ REFUND : reversed_by
  REFUND ||--o{ REFUND_LINE : allocates
  ORDER_ITEM ||--o{ REFUND_LINE : reversed_on
  ORDER_ITEM ||--o{ RETURN_REQUEST : requested_for
  RETURN_REQUEST |o--o| REFUND : completed_by
  USER {
    uuid id PK
    string email UK
    enum role
    boolean active
  }
  BUSINESS_SETTING {
    int id PK
    string name
    int shippingFee
    int taxBps
    timestamp updatedAt
  }
  NOTIFICATION {
    uuid id PK
    uuid userId FK
    uuid orderId FK
    timestamp readAt
  }
  PRODUCT_PHOTO {
    uuid id PK
    uuid productId FK, UK
    bytes bytes
  }
  SESSION {
    uuid id PK
    uuid userId FK
    string tokenHash UK
    timestamp expiresAt
  }
  ADDRESS {
    uuid id PK
    uuid userId FK
    json details
  }
  CATEGORY {
    uuid id PK
    string name UK
    boolean active
  }
  PRODUCT {
    uuid id PK
    uuid categoryId FK
    string sku UK
    int stock
    int price
    int cost
  }
  CART {
    uuid id PK
    uuid userId FK, UK
  }
  CART_ITEM {
    uuid id PK
    uuid cartId FK
    uuid productId FK
    int quantity
  }
  ORDER {
    uuid id PK
    uuid customerId FK
    uuid couponId FK
    json address
    string checkoutKey
    enum status
    int subtotal
    int discount
    int shipping
    int tax
    int total
    string currency
  }
  ORDER_ITEM {
    uuid id PK
    uuid productId FK
    uuid orderId FK
    int unitPrice
    int unitCost
    int quantity
    int discount
  }
  PAYMENT {
    uuid id PK
    uuid orderId FK
    string idempotencyKey UK
    string reference UK
    int amount
    enum status
    enum method
    timestamp paidAt
  }
  REFUND {
    uuid id PK
    uuid paymentId FK
    uuid returnRequestId FK, UK
    int amount
    int merchandise
    int shipping
    int tax
    enum status
    timestamp refundedAt
  }
  RETURN_REQUEST {
    uuid id PK
    uuid orderItemId FK
    int quantity
    enum status
    string reason
  }
  REFUND_LINE {
    uuid id PK
    uuid refundId FK
    uuid orderItemId FK
    int amount
    int resalableQuantity
  }
  INVENTORY_MOVEMENT {
    uuid id PK
    uuid productId FK
    uuid actorId FK
    uuid orderId FK
    int quantityDelta
    string reason
  }
  COUPON {
    uuid id PK
    string code UK
    enum type
    int value
    timestamp expiry
    int usageLimit
    int used
  }
  EXPENSE {
    uuid id PK
    uuid actorId FK
    int amount
    timestamp incurredAt
  }
  AUDIT_LOG {
    uuid id PK
    uuid actorId FK
    uuid entityId
    string entityType
    string action
    timestamp timestamp
  }
```

Composite unique keys: `CartItem(cartId, productId)`, `Order(customerId, checkoutKey)`, and `RefundLine(refundId, orderItemId)`. A partial unique index prevents repeated cancellation releases for the same order and product. `AuditLog.entityId` is polymorphic, intentionally not a foreign key.
