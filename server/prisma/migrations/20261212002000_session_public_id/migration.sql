ALTER TABLE "Session" ADD COLUMN "publicId" TEXT;
UPDATE "Session" SET "publicId" = gen_random_uuid()::text;
ALTER TABLE "Session" ALTER COLUMN "publicId" SET NOT NULL;
CREATE UNIQUE INDEX "Session_publicId_key" ON "Session"("publicId");
