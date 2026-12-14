CREATE TABLE "InvoiceIssuer" (
  id INTEGER PRIMARY KEY CHECK (id = 1), "legalName" TEXT NOT NULL, tin TEXT NOT NULL, "registeredAddress" TEXT NOT NULL
);
CREATE TABLE "SalesInvoice" (
  id UUID PRIMARY KEY, "orderId" UUID NOT NULL REFERENCES "Order"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  number TEXT NOT NULL, "issuedAt" TIMESTAMP(3) NOT NULL, "issuedBy" UUID NOT NULL, snapshot JSONB NOT NULL,
  "voidedAt" TIMESTAMP(3), "voidReason" TEXT
);
CREATE UNIQUE INDEX "SalesInvoice_orderId_key" ON "SalesInvoice" ("orderId");
CREATE UNIQUE INDEX "SalesInvoice_number_key" ON "SalesInvoice" (number);
CREATE INDEX "SalesInvoice_issuedAt_idx" ON "SalesInvoice" ("issuedAt");
