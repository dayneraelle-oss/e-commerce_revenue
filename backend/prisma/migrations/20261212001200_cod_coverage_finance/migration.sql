ALTER TABLE "BusinessSetting" ADD COLUMN "requireCodCoverage" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "CodDeliveryZone" (
  "postalCode" TEXT PRIMARY KEY CHECK ("postalCode" ~ '^[0-9]{4}$'),
  name TEXT NOT NULL,
  "shippingFee" INTEGER NOT NULL CHECK ("shippingFee" BETWEEN 0 AND 10000000),
  enabled BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CodRemittance_reconciledAt_idx" ON "CodRemittance" ("reconciledAt");
CREATE INDEX "Order_trackingNumber_idx" ON "Order" ("trackingNumber");
