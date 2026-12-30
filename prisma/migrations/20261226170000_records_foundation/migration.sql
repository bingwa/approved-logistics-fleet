-- Fill-ups happen at filling stations; a fleet with its own tank says so.
CREATE TYPE "FuelSource" AS ENUM ('STATION', 'OWN_TANK');
CREATE TYPE "WorkArea" AS ENUM ('OIL_FILTERS', 'ENGINE', 'BRAKES', 'TYRES', 'SUSPENSION', 'STEERING', 'CLUTCH_GEARBOX', 'COOLING', 'ELECTRICAL', 'BODY', 'OTHER');

ALTER TABLE "fleet_profile" ADD COLUMN "ownFuelTank" BOOLEAN NOT NULL DEFAULT false;

-- The odometer when the vehicle was added: what the first fill-up is measured from.
ALTER TABLE "trucks" ADD COLUMN "startingMileage" INTEGER, ADD COLUMN "tankCapacity" INTEGER, ADD COLUMN "serviceIntervalKm" INTEGER;
UPDATE "trucks" t SET "startingMileage" = COALESCE(
  (SELECT f."previousOdometer" FROM "fuel_records" f WHERE f."truckId" = t."id" AND f."voidedAt" IS NULL ORDER BY f."date" ASC LIMIT 1),
  t."currentMileage");
ALTER TABLE "trucks" ALTER COLUMN "startingMileage" SET NOT NULL;

ALTER TABLE "fuel_records" ALTER COLUMN "attendantName" DROP NOT NULL,
  ADD COLUMN "source" "FuelSource" NOT NULL DEFAULT 'STATION',
  ADD COLUMN "stationName" TEXT,
  ADD COLUMN "driverId" TEXT,
  ADD COLUMN "enteredById" TEXT;
CREATE INDEX "fuel_records_truckId_date_idx" ON "fuel_records"("truckId", "date");
CREATE INDEX "fuel_records_driverId_date_idx" ON "fuel_records"("driverId", "date");
ALTER TABLE "fuel_records" ADD CONSTRAINT "fuel_records_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "driver_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fuel_records" ADD CONSTRAINT "fuel_records_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "maintenance_records" ADD COLUMN "workAreas" "WorkArea"[], ADD COLUMN "nextServiceMileage" INTEGER;

-- Who had which vehicle, and when. Today's assignments start now: earlier dates are not known.
CREATE TABLE "driver_assignments" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "truckId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "driver_assignments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "driver_assignments_driverId_startedAt_idx" ON "driver_assignments"("driverId", "startedAt");
CREATE INDEX "driver_assignments_truckId_startedAt_idx" ON "driver_assignments"("truckId", "startedAt");
ALTER TABLE "driver_assignments" ADD CONSTRAINT "driver_assignments_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "driver_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "driver_assignments" ADD CONSTRAINT "driver_assignments_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "trucks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "driver_assignments" ("id", "driverId", "truckId")
  SELECT gen_random_uuid()::text, "id", "assignedTruckId" FROM "driver_profiles" WHERE "assignedTruckId" IS NOT NULL;
