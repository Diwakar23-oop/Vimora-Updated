ALTER TABLE "Settings" ADD COLUMN "announcement" TEXT, ADD COLUMN "supportEmail" TEXT;
ALTER TABLE "Order" ADD COLUMN "fulfilmentStatus" TEXT NOT NULL DEFAULT 'unfulfilled', ADD COLUMN "trackingReference" TEXT;
ALTER TABLE "Order" ADD CONSTRAINT "Order_fulfilmentStatus_check" CHECK ("fulfilmentStatus" IN ('unfulfilled', 'processing', 'shipped', 'delivered'));

CREATE TABLE "StoreCategory" (
    "key" TEXT PRIMARY KEY,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO "StoreCategory" ("key", "label", "position") VALUES
    ('MEN', 'Men', 10), ('WOMEN', 'Women', 20), ('UNISEX', 'Unisex', 30);
INSERT INTO "StoreCategory" ("key", "label")
    SELECT UPPER(category), MIN(category) FROM "Product"
    WHERE category IS NOT NULL AND category <> '' AND UPPER(category) <> 'ALL'
    GROUP BY UPPER(category) ON CONFLICT DO NOTHING;

CREATE TABLE "HeroBanner" (
    "id" TEXT PRIMARY KEY,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "image" TEXT NOT NULL,
    "mobileImage" TEXT,
    "actionLabel" TEXT NOT NULL DEFAULT 'Shop now',
    "actionPath" TEXT NOT NULL DEFAULT '/shop',
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "HeroBanner_active_position_idx" ON "HeroBanner"("active", "position");

CREATE TABLE "StoreCollection" (
    "id" TEXT PRIMARY KEY,
    "slug" TEXT NOT NULL UNIQUE,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "image" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "StoreCollection_active_position_idx" ON "StoreCollection"("active", "position");

CREATE TABLE "CollectionProduct" (
    "collectionId" TEXT NOT NULL REFERENCES "StoreCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "productId" TEXT NOT NULL REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY ("collectionId", "productId")
);
CREATE INDEX "CollectionProduct_productId_idx" ON "CollectionProduct"("productId");

CREATE TABLE "Enquiry" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new' CHECK ("status" IN ('new', 'in_progress', 'resolved', 'archived')),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "Enquiry_readAt_createdAt_idx" ON "Enquiry"("readAt", "createdAt");
CREATE INDEX "Enquiry_status_createdAt_idx" ON "Enquiry"("status", "createdAt");
