BEGIN;
ALTER TABLE "MailJob" DROP CONSTRAINT "MailJob_purpose_check",
  ADD CONSTRAINT "MailJob_purpose_check" CHECK (
    ("purpose" IN ('verify', 'reset') AND "orderId" IS NULL)
    OR ("purpose" = 'order_confirmation' AND "orderId" IS NOT NULL)
  );
ALTER TABLE "Order" DROP CONSTRAINT "Order_fulfilmentStatus_check",
  ADD CONSTRAINT "Order_fulfilmentStatus_check" CHECK ("fulfilmentStatus" IN ('unfulfilled', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'));
ALTER TABLE "OrderRequest" ADD CONSTRAINT "OrderRequest_kind_check" CHECK ("kind" IN ('return', 'cancellation')),
  ADD CONSTRAINT "OrderRequest_state_check" CHECK ("state" IN ('pending', 'approved', 'rejected'));
COMMIT;
