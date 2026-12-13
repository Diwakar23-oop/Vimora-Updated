ALTER TABLE "MailJob" ALTER COLUMN "userId" DROP NOT NULL, ADD COLUMN "orderId" TEXT REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "MailJob_orderId_key" ON "MailJob"("orderId");
ALTER TABLE "MailJob" ADD CONSTRAINT "MailJob_recipient_check" CHECK (("orderId" IS NULL AND "userId" IS NOT NULL) OR ("orderId" IS NOT NULL AND "userId" IS NULL));
