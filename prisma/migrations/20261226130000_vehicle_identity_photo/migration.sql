-- The numbers that identify a vehicle beyond its plate, and its photo in a table of its own.
ALTER TABLE "trucks" ADD COLUMN "chassisNumber" TEXT, ADD COLUMN "engineNumber" TEXT;
CREATE UNIQUE INDEX "trucks_chassisNumber_key" ON "trucks"("chassisNumber");
CREATE UNIQUE INDEX "trucks_engineNumber_key" ON "trucks"("engineNumber");

CREATE TABLE "truck_photos" (
    "truckId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "truck_photos_pkey" PRIMARY KEY ("truckId")
);

ALTER TABLE "truck_photos" ADD CONSTRAINT "truck_photos_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "trucks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
