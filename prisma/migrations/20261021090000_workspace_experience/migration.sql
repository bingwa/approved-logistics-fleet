ALTER TABLE "users" ADD COLUMN "uiPreferences" JSONB;
ALTER TABLE "notifications" ADD COLUMN "sourceKey" TEXT, ADD COLUMN "dismissedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "notifications_sourceKey_key" ON "notifications"("sourceKey");
CREATE TABLE "driver_profiles" (
 "id" TEXT PRIMARY KEY, "userId" TEXT UNIQUE, "fullName" TEXT NOT NULL,
 "phone" TEXT NOT NULL, "email" TEXT, "licenseNumber" TEXT UNIQUE NOT NULL,
 "licenseClass" TEXT NOT NULL, "licenseExpiry" TIMESTAMP(3) NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'AVAILABLE', "assignedTruckId" TEXT,
 "emergencyName" TEXT, "emergencyPhone" TEXT, "notes" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "driver_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 CONSTRAINT "driver_profiles_assignedTruckId_fkey" FOREIGN KEY ("assignedTruckId") REFERENCES "trucks"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "driver_profiles_assignedTruckId_idx" ON "driver_profiles"("assignedTruckId");
