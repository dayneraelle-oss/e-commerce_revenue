ALTER TABLE "Coupon" ADD COLUMN "sellerId" UUID REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Coupon_sellerId_active_idx" ON "Coupon"("sellerId", active);
