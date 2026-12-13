ALTER TABLE "Product" ADD CONSTRAINT "Product_price_positive" CHECK (price > 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_stock_nonnegative" CHECK (stock >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_mrp_valid" CHECK ("originalPrice" IS NULL OR "originalPrice" >= price);
ALTER TABLE "Order" ADD CONSTRAINT "Order_amount_nonnegative" CHECK (amount >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_payment_status_valid" CHECK ("paymentStatus" IS NULL OR "paymentStatus" IN ('pending', 'paid', 'failed', 'cancelled'));
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_quantity_positive" CHECK (qty > 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_price_positive" CHECK (price > 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_product_reference" CHECK (("productId" IS NULL) <> ("legacyProductId" IS NULL));
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_product_reference" CHECK (("productId" IS NULL) <> ("legacyProductId" IS NULL));
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_stock_change" CHECK (
  "previousStock" >= 0 AND "newStock" >= 0 AND change <> 0 AND "previousStock"::bigint + change = "newStock"
);
ALTER TABLE "Settings" ADD CONSTRAINT "Settings_singleton" CHECK (id = 1);
ALTER TABLE "AccountToken" ADD CONSTRAINT "AccountToken_purpose" CHECK (purpose IN ('verify', 'reset'));
