CREATE TABLE "StoreView" (
    "id" TEXT PRIMARY KEY,
    "visitor" TEXT NOT NULL,
    "screen" TEXT NOT NULL CHECK ("screen" IN ('home', 'catalogue', 'product')),
    "productId" TEXT REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "StoreView_createdAt_idx" ON "StoreView"("createdAt");
CREATE INDEX "StoreView_productId_createdAt_idx" ON "StoreView"("productId", "createdAt");

CREATE TABLE "AdminImage" (
    "id" TEXT PRIMARY KEY,
    "mime" TEXT NOT NULL CHECK ("mime" IN ('image/png', 'image/jpeg', 'image/webp')),
    "content" BYTEA NOT NULL CHECK (octet_length(content) <= 2097152),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "Order_fulfilmentStatus_createdAt_idx" ON "Order"("fulfilmentStatus", "createdAt");
CREATE INDEX "OrderAddress_email_idx" ON "OrderAddress"("email");
