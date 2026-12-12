ALTER TABLE "Product" ADD CONSTRAINT "product_nonnegative" CHECK (price >= 0 AND cost >= 0 AND stock >= 0);
ALTER TABLE "CartItem" ADD CONSTRAINT "cart_positive_quantity" CHECK (quantity BETWEEN 1 AND 99);
ALTER TABLE "Order" ADD CONSTRAINT "order_totals_reconcile" CHECK (subtotal >= 0 AND discount BETWEEN 0 AND subtotal AND shipping >= 0 AND tax >= 0 AND total = subtotal::bigint - discount + shipping + tax);
ALTER TABLE "OrderItem" ADD CONSTRAINT "item_amounts_valid" CHECK (quantity > 0 AND "unitPrice" >= 0 AND "unitCost" >= 0 AND discount BETWEEN 0 AND (quantity::bigint * "unitPrice"));
ALTER TABLE "Payment" ADD CONSTRAINT "payment_amount_status_valid" CHECK (amount >= 0 AND ((status IN ('PAID','PARTIALLY_REFUNDED','REFUNDED')) = ("paidAt" IS NOT NULL)));
ALTER TABLE "Refund" ADD CONSTRAINT "refund_amounts_valid" CHECK (merchandise >= 0 AND shipping >= 0 AND tax >= 0 AND amount = merchandise::bigint + shipping + tax);
ALTER TABLE "RefundLine" ADD CONSTRAINT "refund_line_valid" CHECK (amount >= 0 AND "resalableQuantity" >= 0 AND (amount > 0 OR "resalableQuantity" > 0));
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "movement_nonzero" CHECK ("quantityDelta" <> 0);
ALTER TABLE "Expense" ADD CONSTRAINT "expense_positive" CHECK (amount > 0);
ALTER TABLE "Coupon" ADD CONSTRAINT "coupon_valid" CHECK (value > 0 AND (type <> 'PERCENT' OR value <= 100) AND used >= 0 AND ("usageLimit" IS NULL OR ("usageLimit" > 0 AND used <= "usageLimit")));
CREATE UNIQUE INDEX "one_cancellation_release_per_product" ON "InventoryMovement" ("orderId", "productId") WHERE reason = 'CANCELLATION_RELEASE';

CREATE FUNCTION enforce_refund_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE captured bigint;
DECLARE other_amount bigint;
BEGIN
  SELECT CASE WHEN "paidAt" IS NOT NULL THEN amount ELSE -1 END INTO captured FROM "Payment" WHERE id = NEW."paymentId" FOR UPDATE;
  SELECT COALESCE(SUM(amount), 0) INTO other_amount FROM "Refund" WHERE "paymentId" = NEW."paymentId" AND id <> NEW.id;
  IF captured IS NULL OR other_amount + NEW.amount > captured THEN
    RAISE EXCEPTION 'Refund exceeds captured payment' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "refund_capture_limit" BEFORE INSERT OR UPDATE OF amount, "paymentId" ON "Refund" FOR EACH ROW EXECUTE FUNCTION enforce_refund_capture();
