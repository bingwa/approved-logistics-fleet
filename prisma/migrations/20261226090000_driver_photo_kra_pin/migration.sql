-- Driver KRA PIN, and the driver's photo in a table of its own so lists never load it.
ALTER TABLE "driver_profiles" ADD COLUMN "kraPin" TEXT;
CREATE UNIQUE INDEX "driver_profiles_kraPin_key" ON "driver_profiles"("kraPin");

CREATE TABLE "driver_photos" (
    "driverId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "driver_photos_pkey" PRIMARY KEY ("driverId")
);

ALTER TABLE "driver_photos" ADD CONSTRAINT "driver_photos_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "driver_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
