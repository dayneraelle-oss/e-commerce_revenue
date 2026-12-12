ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN "firebaseGoogleUid" TEXT;
CREATE UNIQUE INDEX "User_firebaseGoogleUid_key" ON "User"("firebaseGoogleUid");
ALTER TABLE "User" ADD CONSTRAINT "User_login_method_check" CHECK ("passwordHash" IS NOT NULL OR "firebaseGoogleUid" IS NOT NULL);
