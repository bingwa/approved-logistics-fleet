-- Fleet details collected during setup, and whether each person has been offered the tour.
CREATE TYPE "FleetOperation" AS ENUM ('LOGISTICS', 'SACCO', 'MIXED');

CREATE TABLE "fleet_profile" (
    "id" TEXT NOT NULL DEFAULT 'fleet',
    "name" TEXT,
    "operation" "FleetOperation",
    "base" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "registrationNumber" TEXT,
    "kraPin" TEXT,
    "setupStep" INTEGER NOT NULL DEFAULT 0,
    "setupDeferredAt" TIMESTAMP(3),
    "setupCompletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fleet_profile_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "users" ADD COLUMN "tourSeenAt" TIMESTAMP(3);
