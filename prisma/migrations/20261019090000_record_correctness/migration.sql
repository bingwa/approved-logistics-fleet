ALTER TABLE "fuel_records"
  ADD COLUMN "fullTank" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "efficiencyDistance" INTEGER,
  ADD COLUMN "efficiencyLiters" DOUBLE PRECISION;
ALTER TABLE "compliance_documents" ADD COLUMN "notes" TEXT;
