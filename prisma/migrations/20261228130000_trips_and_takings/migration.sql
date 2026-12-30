-- What the fleet earns: trips by truck, and daily takings by matatu. New tables only.
-- CreateEnum
CREATE TYPE "public"."TripPriceBasis" AS ENUM ('TRIP', 'TONNE');

-- CreateEnum
CREATE TYPE "public"."TripCostKind" AS ENUM ('ALLOWANCE', 'TOLLS', 'LOADING', 'PARKING', 'OTHER');

-- CreateEnum
CREATE TYPE "public"."PaymentMethod" AS ENUM ('MPESA', 'BANK', 'CHEQUE', 'CASH');

-- CreateEnum
CREATE TYPE "public"."TakingsBasis" AS ENUM ('TARGET', 'ALL');

-- CreateEnum
CREATE TYPE "public"."TakingsReason" AS ENUM ('BREAKDOWN', 'SERVICE', 'FEW_PASSENGERS', 'TRAFFIC_OR_WEATHER', 'POLICE', 'CREW_ABSENT', 'OTHER');

-- CreateTable
CREATE TABLE "public"."customers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."trips" (
    "id" TEXT NOT NULL,
    "truckId" TEXT NOT NULL,
    "driverId" TEXT,
    "customerId" TEXT,
    "startedOn" DATE NOT NULL,
    "deliveredOn" DATE,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "cargo" TEXT,
    "tonnes" DECIMAL(8,2),
    "distanceKm" INTEGER,
    "deliveryNote" TEXT,
    "priceBasis" "public"."TripPriceBasis" NOT NULL DEFAULT 'TRIP',
    "rate" DECIMAL(12,2),
    "price" DECIMAL(12,2),
    "notes" TEXT,
    "enteredById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."trip_costs" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "kind" "public"."TripCostKind" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "enteredById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."trip_payments" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paidOn" DATE NOT NULL,
    "method" "public"."PaymentMethod" NOT NULL,
    "reference" TEXT,
    "enteredById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."takings_terms" (
    "truckId" TEXT NOT NULL,
    "basis" "public"."TakingsBasis" NOT NULL,
    "dailyTarget" DECIMAL(12,2),
    "crewBuysFuel" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "takings_terms_pkey" PRIMARY KEY ("truckId")
);

-- CreateTable
CREATE TABLE "public"."daily_takings" (
    "id" TEXT NOT NULL,
    "truckId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "worked" BOOLEAN NOT NULL DEFAULT true,
    "basis" "public"."TakingsBasis" NOT NULL,
    "target" DECIMAL(12,2),
    "amount" DECIMAL(12,2) NOT NULL,
    "crewBuysFuel" BOOLEAN NOT NULL,
    "crewPay" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "fees" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "driverId" TEXT,
    "conductor" TEXT,
    "reason" "public"."TakingsReason",
    "note" TEXT,
    "enteredById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_takings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_nameKey_key" ON "public"."customers"("nameKey");

-- CreateIndex
CREATE INDEX "trips_truckId_startedOn_idx" ON "public"."trips"("truckId", "startedOn");

-- CreateIndex
CREATE INDEX "trips_driverId_startedOn_idx" ON "public"."trips"("driverId", "startedOn");

-- CreateIndex
CREATE INDEX "trips_customerId_startedOn_idx" ON "public"."trips"("customerId", "startedOn");

-- CreateIndex
CREATE INDEX "trip_costs_tripId_idx" ON "public"."trip_costs"("tripId");

-- CreateIndex
CREATE INDEX "trip_payments_tripId_idx" ON "public"."trip_payments"("tripId");

-- CreateIndex
CREATE INDEX "daily_takings_truckId_day_idx" ON "public"."daily_takings"("truckId", "day");

-- CreateIndex
CREATE INDEX "daily_takings_driverId_day_idx" ON "public"."daily_takings"("driverId", "day");

-- CreateIndex
CREATE INDEX "daily_takings_day_idx" ON "public"."daily_takings"("day");

-- AddForeignKey
ALTER TABLE "public"."trips" ADD CONSTRAINT "trips_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "public"."trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."trips" ADD CONSTRAINT "trips_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "public"."driver_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."trips" ADD CONSTRAINT "trips_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "public"."customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."trips" ADD CONSTRAINT "trips_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."trip_costs" ADD CONSTRAINT "trip_costs_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "public"."trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."trip_costs" ADD CONSTRAINT "trip_costs_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."trip_payments" ADD CONSTRAINT "trip_payments_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "public"."trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."trip_payments" ADD CONSTRAINT "trip_payments_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."takings_terms" ADD CONSTRAINT "takings_terms_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "public"."trucks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."daily_takings" ADD CONSTRAINT "daily_takings_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "public"."trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."daily_takings" ADD CONSTRAINT "daily_takings_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "public"."driver_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."daily_takings" ADD CONSTRAINT "daily_takings_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One record per matatu per day, leaving out void ones so a corrected day can be entered again.
CREATE UNIQUE INDEX "takings_one_per_day" ON "daily_takings"("truckId", "day") WHERE "voidedAt" IS NULL;

-- Money can never be negative, and a payment or cost is always for something.
ALTER TABLE "trips" ADD CONSTRAINT "trips_amounts" CHECK ("price" >= 0 AND "rate" >= 0 AND "tonnes" > 0 AND "distanceKm" > 0);
ALTER TABLE "trips" ADD CONSTRAINT "trips_dates" CHECK ("deliveredOn" >= "startedOn");
ALTER TABLE "trip_costs" ADD CONSTRAINT "trip_costs_amount" CHECK ("amount" > 0);
ALTER TABLE "trip_payments" ADD CONSTRAINT "trip_payments_amount" CHECK ("amount" > 0);
ALTER TABLE "daily_takings" ADD CONSTRAINT "daily_takings_amounts" CHECK ("amount" >= 0 AND "target" >= 0 AND "crewPay" >= 0 AND "fees" >= 0);
