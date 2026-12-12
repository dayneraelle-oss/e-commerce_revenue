ALTER TABLE "Order" ADD COLUMN "courierShipmentId" TEXT, ADD COLUMN "courierLabelUrl" TEXT, ADD COLUMN "courierStatus" TEXT, ADD COLUMN "courierCheckedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "orderSmsOptIn" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "Order_courierShipmentId_key" ON "Order" ("courierShipmentId");
ALTER TABLE "SellerPayout" ADD COLUMN "statementReference" TEXT, ADD COLUMN "reconciledAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "SellerPayout_statementReference_key" ON "SellerPayout" ("statementReference");
CREATE TABLE "CodRemittance" (
  "paymentId" UUID PRIMARY KEY REFERENCES "Payment"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  reference TEXT NOT NULL, received INTEGER NOT NULL CHECK (received >= 0), fee INTEGER NOT NULL CHECK (fee >= 0), note TEXT,
  "reconciledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CodRemittance_reference_idx" ON "CodRemittance" (reference);
CREATE TABLE "NotificationDelivery" (
  "notificationId" UUID NOT NULL REFERENCES "Notification"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('EMAIL','SMS')), attempts INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "sentAt" TIMESTAMP(3),
  PRIMARY KEY ("notificationId",channel)
);
CREATE INDEX "NotificationDelivery_nextAttemptAt_idx" ON "NotificationDelivery" ("nextAttemptAt");
CREATE FUNCTION erd_queue_customer_notification() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW."forSeller" THEN
    INSERT INTO "NotificationDelivery" ("notificationId", channel, "nextAttemptAt") VALUES (NEW.id,'EMAIL',timezone('UTC',clock_timestamp())), (NEW.id,'SMS',timezone('UTC',clock_timestamp()));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER erd_queue_customer_notification AFTER INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION erd_queue_customer_notification();
