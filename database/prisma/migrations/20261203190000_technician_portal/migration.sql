ALTER TYPE "RepairStage" ADD VALUE IF NOT EXISTS 'INSPECTION_STARTED';
ALTER TYPE "RepairStage" ADD VALUE IF NOT EXISTS 'WAITING_FOR_PARTS';
ALTER TYPE "RepairStage" ADD VALUE IF NOT EXISTS 'WAITING_FOR_APPROVAL';
ALTER TYPE "RepairStage" ADD VALUE IF NOT EXISTS 'DELIVERED';

CREATE TYPE "PartRequestStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'ORDERED', 'ARRIVED');

ALTER TABLE "Technician" ADD COLUMN "languages" TEXT[] DEFAULT ARRAY[]::TEXT[], ADD COLUMN "specializations" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "certifications" JSONB NOT NULL DEFAULT '[]', ADD COLUMN "experienceYears" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "bio" TEXT;

CREATE TABLE "Skill" (
  "id" TEXT NOT NULL, "code" TEXT NOT NULL, "name" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0, "translations" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "Skill_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Skill_code_key" ON "Skill"("code");

CREATE TABLE "RepairNote" (
  "id" TEXT NOT NULL, "repairId" TEXT NOT NULL, "authorId" TEXT NOT NULL, "text" TEXT NOT NULL,
  "visibleToCustomer" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RepairNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RepairNote_repairId_idx" ON "RepairNote"("repairId");
ALTER TABLE "RepairNote" ADD CONSTRAINT "RepairNote_repairId_fkey" FOREIGN KEY ("repairId") REFERENCES "Repair"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PartRequest" (
  "id" TEXT NOT NULL, "appointmentId" TEXT NOT NULL, "requestedById" TEXT NOT NULL, "partName" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1, "reason" TEXT NOT NULL, "status" "PartRequestStatus" NOT NULL DEFAULT 'REQUESTED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PartRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PartRequest_appointmentId_idx" ON "PartRequest"("appointmentId");
ALTER TABLE "PartRequest" ADD CONSTRAINT "PartRequest_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
