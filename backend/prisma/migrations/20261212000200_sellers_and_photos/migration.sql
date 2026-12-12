ALTER TYPE "Role" ADD VALUE 'SELLER';
ALTER TABLE "Product" ADD COLUMN "sellerId" uuid REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Product_sellerId_active_idx" ON "Product"("sellerId", active);
CREATE TABLE "ProductPhoto" (
  id uuid PRIMARY KEY,
  "productId" uuid NOT NULL UNIQUE REFERENCES "Product"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 5242880),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL
);
