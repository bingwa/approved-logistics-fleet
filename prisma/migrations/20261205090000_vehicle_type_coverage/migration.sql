-- Vehicle type drives the required compliance documents.
CREATE TYPE "VehicleType" AS ENUM ('TRUCK', 'MATATU');
ALTER TABLE "trucks" ADD COLUMN "vehicleType" "VehicleType" NOT NULL DEFAULT 'TRUCK';

-- Matatu-specific documents.
ALTER TYPE "DocumentType" ADD VALUE 'PSV_LICENSE';
ALTER TYPE "DocumentType" ADD VALUE 'SPEED_GOVERNOR';
