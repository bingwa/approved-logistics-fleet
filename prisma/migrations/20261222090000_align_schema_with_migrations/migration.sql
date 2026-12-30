-- Brings a database built from the migration history in line with schema.prisma.
-- Earlier schema changes reached development databases through prisma db push only.
-- DropForeignKey
ALTER TABLE "public"."compliance_documents" DROP CONSTRAINT "compliance_documents_createdBy_fkey";

-- DropForeignKey
ALTER TABLE "public"."fuel_records" DROP CONSTRAINT "fuel_records_createdBy_fkey";

-- DropForeignKey
ALTER TABLE "public"."fuel_records" DROP CONSTRAINT "fuel_records_truckId_fkey";

-- AlterTable
ALTER TABLE "public"."compliance_documents" DROP COLUMN "createdBy",
ADD COLUMN     "userId" TEXT,
ALTER COLUMN "expiryDate" DROP NOT NULL,
ALTER COLUMN "cost" SET DEFAULT 0,
ALTER COLUMN "issuingAuthority" DROP NOT NULL,
ALTER COLUMN "daysToExpiry" SET DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'VALID';

-- AlterTable
ALTER TABLE "public"."fuel_records" DROP COLUMN "createdBy",
ALTER COLUMN "totalCost" DROP NOT NULL,
ALTER COLUMN "distanceCovered" DROP NOT NULL,
ALTER COLUMN "efficiencyKmpl" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "compliance_documents_certificateNumber_key" ON "public"."compliance_documents"("certificateNumber");

-- AddForeignKey
ALTER TABLE "public"."fuel_records" ADD CONSTRAINT "fuel_records_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "public"."trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."compliance_documents" ADD CONSTRAINT "compliance_documents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

