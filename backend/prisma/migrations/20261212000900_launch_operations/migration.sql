ALTER TABLE "Product" ADD COLUMN "costKnown" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Order" ADD COLUMN "carrier" TEXT, ADD COLUMN "trackingNumber" TEXT, ADD COLUMN "reservationExpiresAt" TIMESTAMP(3);
ALTER TABLE "OrderItem" ADD COLUMN "unitCostKnown" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "sellerSnapshotId" UUID, ADD COLUMN "sellerCommissionBps" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ADD COLUMN "pendingRefundDraft" JSONB, ADD COLUMN "pendingProviderRefundId" TEXT;

UPDATE "Product" SET "costKnown" = false WHERE "sellerId" IS NOT NULL AND "cost" = 0;
UPDATE "OrderItem" AS i SET "sellerSnapshotId" = p."sellerId", "unitCostKnown" = (p."sellerId" IS NULL OR i."unitCost" <> 0) FROM "Product" AS p WHERE i."productId" = p.id;
UPDATE "Order" AS o SET "reservationExpiresAt" = o."createdAt" + INTERVAL '1 hour' WHERE o.status IN ('PENDING','CONFIRMED','PROCESSING') AND EXISTS (SELECT 1 FROM "Payment" p WHERE p."orderId" = o.id AND p.method = 'CARD_ONLINE' AND p."paidAt" IS NULL);

CREATE INDEX "Order_reservationExpiresAt_idx" ON "Order"("reservationExpiresAt");
CREATE INDEX "OrderItem_sellerSnapshotId_idx" ON "OrderItem"("sellerSnapshotId");
CREATE INDEX "Payment_pendingRefundAt_idx" ON "Payment"("pendingRefundAt");
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_sellerCommissionBps_check" CHECK ("sellerCommissionBps" BETWEEN 0 AND 10000);

CREATE TABLE "SellerPayout" (
    "id" UUID NOT NULL,
    "sellerId" UUID NOT NULL,
    "amount" INTEGER NOT NULL CHECK ("amount" > 0),
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SellerPayout_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SellerPayout_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SellerPayout_reference_key" ON "SellerPayout"("reference");
CREATE INDEX "SellerPayout_sellerId_createdAt_idx" ON "SellerPayout"("sellerId", "createdAt");
