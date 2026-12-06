-- Records are voided, never deleted: who, when and why are kept for audit.
ALTER TABLE "fuel_records" ADD COLUMN "voidedAt" TIMESTAMP(3), ADD COLUMN "voidReason" TEXT, ADD COLUMN "voidedById" TEXT;
ALTER TABLE "maintenance_records" ADD COLUMN "voidedAt" TIMESTAMP(3), ADD COLUMN "voidReason" TEXT, ADD COLUMN "voidedById" TEXT;
ALTER TABLE "compliance_documents" ADD COLUMN "voidedAt" TIMESTAMP(3), ADD COLUMN "voidReason" TEXT, ADD COLUMN "voidedById" TEXT;
