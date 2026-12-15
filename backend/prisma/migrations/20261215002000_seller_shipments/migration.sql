CREATE TYPE "ShipmentStatus" AS ENUM ('PENDING','READY','SHIPPED','DELIVERED','FAILED','REFUSED','RETURNING','RETURNED');

CREATE TABLE "OrderShipment" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "ownerKey" TEXT NOT NULL,
  "sellerId" UUID,
  "sellerName" TEXT NOT NULL,
  "collectAmount" INTEGER NOT NULL CHECK ("collectAmount" >= 0),
  "status" "ShipmentStatus" NOT NULL DEFAULT 'PENDING',
  "carrier" TEXT,
  "trackingNumber" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrderShipment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrderShipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OrderShipment_orderId_ownerKey_key" ON "OrderShipment"("orderId", "ownerKey");
CREATE INDEX "OrderShipment_sellerId_idx" ON "OrderShipment"("sellerId");
