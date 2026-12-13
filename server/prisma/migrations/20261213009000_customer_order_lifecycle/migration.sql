ALTER TABLE "Order" ADD COLUMN "courier" TEXT, ADD COLUMN "estimatedDelivery" TIMESTAMP(3);
CREATE TABLE "OrderEvent" (
  "id" TEXT NOT NULL PRIMARY KEY, "orderId" TEXT NOT NULL REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "stage" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt");

CREATE TABLE "CustomerAddress" (
  "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "label" TEXT NOT NULL, "name" TEXT NOT NULL, "email" TEXT NOT NULL, "phone" TEXT NOT NULL,
  "address" TEXT NOT NULL, "city" TEXT NOT NULL, "state" TEXT NOT NULL, "pincode" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CustomerAddress_userId_updatedAt_idx" ON "CustomerAddress"("userId", "updatedAt");

CREATE TABLE "OrderRequest" (
  "id" TEXT NOT NULL PRIMARY KEY, "orderId" TEXT NOT NULL REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL, "reason" TEXT NOT NULL, "state" TEXT NOT NULL DEFAULT 'pending',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "OrderRequest_orderId_kind_key" ON "OrderRequest"("orderId", "kind");
