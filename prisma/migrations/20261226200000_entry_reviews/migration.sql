-- Entries saved although a check questioned them, kept for a fleet manager to look at.
CREATE TYPE "ReviewOutcome" AS ENUM ('CONFIRMED', 'VOIDED');

CREATE TABLE "entry_reviews" (
    "id" TEXT NOT NULL,
    "fuelRecordId" TEXT,
    "maintenanceRecordId" TEXT,
    "checks" JSONB NOT NULL,
    "note" TEXT,
    "outcome" "ReviewOutcome",
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entry_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "entry_reviews_one_record" CHECK (num_nonnulls("fuelRecordId", "maintenanceRecordId") = 1)
);
CREATE UNIQUE INDEX "entry_reviews_fuelRecordId_key" ON "entry_reviews"("fuelRecordId");
CREATE UNIQUE INDEX "entry_reviews_maintenanceRecordId_key" ON "entry_reviews"("maintenanceRecordId");
CREATE INDEX "entry_reviews_outcome_createdAt_idx" ON "entry_reviews"("outcome", "createdAt");
ALTER TABLE "entry_reviews" ADD CONSTRAINT "entry_reviews_fuelRecordId_fkey" FOREIGN KEY ("fuelRecordId") REFERENCES "fuel_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entry_reviews" ADD CONSTRAINT "entry_reviews_maintenanceRecordId_fkey" FOREIGN KEY ("maintenanceRecordId") REFERENCES "maintenance_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "entry_reviews" ADD CONSTRAINT "entry_reviews_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
