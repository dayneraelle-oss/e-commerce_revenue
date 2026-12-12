ALTER TABLE "Payment" ADD COLUMN "pendingRefundKey" text, ADD COLUMN "pendingRefundAt" timestamp(3), ADD CONSTRAINT "payment_refund_reservation_valid" CHECK (("pendingRefundKey" IS NULL) = ("pendingRefundAt" IS NULL));
ALTER TABLE "Refund" ADD COLUMN "payoutKey" text;
CREATE UNIQUE INDEX "Refund_payoutKey_key" ON "Refund"("payoutKey");
