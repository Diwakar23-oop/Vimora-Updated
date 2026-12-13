CREATE TABLE "MailJob" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "purpose" TEXT NOT NULL CHECK ("purpose" IN ('verify', 'reset')),
  "state" TEXT NOT NULL DEFAULT 'queued' CHECK ("state" IN ('queued', 'processing', 'delivered', 'failed', 'skipped')),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MailJob_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MailJob_state_availableAt_idx" ON "MailJob"("state", "availableAt");
CREATE INDEX "MailJob_state_leaseUntil_idx" ON "MailJob"("state", "leaseUntil");
CREATE INDEX "MailJob_userId_purpose_createdAt_idx" ON "MailJob"("userId", "purpose", "createdAt");
CREATE UNIQUE INDEX "MailJob_pending_unique_idx" ON "MailJob"("userId", "purpose") WHERE state IN ('queued', 'processing');
