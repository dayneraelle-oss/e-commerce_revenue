ALTER TABLE "Order" ADD COLUMN "courierLabelPending" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "deliveryIssue" TEXT, ADD COLUMN "deliveryAttempt" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD CONSTRAINT "Order_deliveryIssue_check" CHECK ("deliveryIssue" IN ('FAILED','REFUSED','RETURNING','RETURNED'));
ALTER TABLE "CodRemittance" ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "CodRemittanceCorrection" (
  "paymentId" UUID NOT NULL REFERENCES "CodRemittance"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0), "actorId" UUID NOT NULL, reason TEXT NOT NULL,
  before JSONB NOT NULL, after JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("paymentId", revision)
);
