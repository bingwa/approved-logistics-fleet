ALTER TABLE "users" ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "AuthThrottle" (
  "key" TEXT PRIMARY KEY, "count" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "PasswordReset" (
  "hash" TEXT PRIMARY KEY, "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL, "usedAt" TIMESTAMP(3)
);
CREATE INDEX "PasswordReset_userId_idx" ON "PasswordReset"("userId");
ALTER TABLE "users" ADD COLUMN "accessRequested" BOOLEAN NOT NULL DEFAULT false;
