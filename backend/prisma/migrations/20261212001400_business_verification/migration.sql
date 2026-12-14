CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "BusinessVerification" (
  id UUID PRIMARY KEY,
  "sellerId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewerId" UUID REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "businessName" TEXT NOT NULL,
  registry TEXT NOT NULL CHECK (registry IN ('DTI', 'SEC', 'CDA', 'OTHER')),
  "registrationNumber" TEXT NOT NULL,
  status "VerificationStatus" NOT NULL DEFAULT 'PENDING',
  "decisionNote" TEXT,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((status = 'PENDING' AND "decisionNote" IS NULL AND "decidedAt" IS NULL)
     OR (status <> 'PENDING' AND "reviewerId" IS NOT NULL AND "decisionNote" IS NOT NULL AND "decidedAt" IS NOT NULL))
);
CREATE INDEX "BusinessVerification_sellerId_createdAt_idx" ON "BusinessVerification"("sellerId", "createdAt");
CREATE INDEX "BusinessVerification_reviewerId_status_createdAt_idx" ON "BusinessVerification"("reviewerId", status, "createdAt");
CREATE UNIQUE INDEX "BusinessVerification_current_seller_key" ON "BusinessVerification"("sellerId") WHERE status IN ('PENDING', 'APPROVED');

CREATE TABLE "VerificationMessage" (
  id UUID PRIMARY KEY,
  "verificationId" UUID NOT NULL REFERENCES "BusinessVerification"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "senderId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  body TEXT,
  "mediaType" TEXT,
  "fileBytes" BYTEA,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((body IS NOT NULL AND "fileBytes" IS NULL AND "mediaType" IS NULL)
     OR (body IS NULL AND "fileBytes" IS NOT NULL AND "mediaType" IS NOT NULL AND "mediaType" IN ('image/jpeg', 'image/png', 'application/pdf')))
);
CREATE INDEX "VerificationMessage_verificationId_createdAt_id_idx" ON "VerificationMessage"("verificationId", "createdAt", id);

ALTER TABLE "Notification" ALTER COLUMN "orderId" DROP NOT NULL;
ALTER TABLE "Notification" ADD COLUMN "verificationId" UUID REFERENCES "BusinessVerification"(id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_exactly_one_subject" CHECK (num_nonnulls("orderId", "verificationId") = 1);
CREATE INDEX "Notification_verificationId_idx" ON "Notification"("verificationId");
