ALTER TABLE "User" ADD COLUMN "sellerShippingFee" INTEGER;
ALTER TABLE "User" ADD CONSTRAINT "User_sellerShippingFee_check"
  CHECK ("sellerShippingFee" BETWEEN 0 AND 10000000);
