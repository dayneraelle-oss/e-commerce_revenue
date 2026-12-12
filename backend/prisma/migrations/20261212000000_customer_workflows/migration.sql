ALTER TYPE "Method" ADD VALUE 'CARD_ONLINE';
CREATE TYPE "ReturnStatus" AS ENUM ('REQUESTED','APPROVED','REJECTED','COMPLETED');
CREATE TABLE "ReturnRequest" (
  id uuid NOT NULL PRIMARY KEY,
  "orderItemId" uuid NOT NULL REFERENCES "OrderItem"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  reason text NOT NULL,
  status "ReturnStatus" NOT NULL DEFAULT 'REQUESTED',
  "decisionNote" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL
);
CREATE INDEX "ReturnRequest_orderItemId_status_idx" ON "ReturnRequest"("orderItemId", status);
CREATE INDEX "ReturnRequest_status_createdAt_idx" ON "ReturnRequest"(status, "createdAt");
ALTER TABLE "Payment" ADD COLUMN attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0), ADD COLUMN "providerSessionId" text;
CREATE UNIQUE INDEX "Payment_providerSessionId_key" ON "Payment"("providerSessionId");
ALTER TABLE "Refund" ADD COLUMN "returnRequestId" uuid REFERENCES "ReturnRequest"(id) ON DELETE RESTRICT ON UPDATE CASCADE, ADD COLUMN "providerRefundId" text;
CREATE UNIQUE INDEX "Refund_returnRequestId_key" ON "Refund"("returnRequestId");
CREATE UNIQUE INDEX "Refund_providerRefundId_key" ON "Refund"("providerRefundId");
