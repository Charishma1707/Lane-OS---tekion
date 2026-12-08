-- Guided chat: saved conversation, file storage keys and the inspection service. Adds only.

-- CreateEnum
CREATE TYPE "MessageSender" AS ENUM ('CUSTOMER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'QUESTION', 'PHOTO_REQUEST', 'SAFETY', 'SUMMARY');

-- CreateEnum
CREATE TYPE "ComplaintState" AS ENUM ('ASKING', 'READY');

-- AlterTable
ALTER TABLE "AgentRun" ADD COLUMN     "complaintId" TEXT;

-- AlterTable
ALTER TABLE "Complaint" ADD COLUMN     "audioStorageKey" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "state" "ComplaintState" NOT NULL DEFAULT 'ASKING';

-- AlterTable
ALTER TABLE "ComplaintImage" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "messageId" TEXT,
ADD COLUMN     "storageKey" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "storageKey" TEXT;

-- AlterTable
ALTER TABLE "RepairImage" ADD COLUMN     "storageKey" TEXT;

-- CreateTable
CREATE TABLE "ComplaintMessage" (
    "id" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "sender" "MessageSender" NOT NULL,
    "kind" "MessageKind" NOT NULL DEFAULT 'TEXT',
    "text" TEXT NOT NULL,
    "audioStorageKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplaintMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ComplaintMessage_complaintId_seq_key" ON "ComplaintMessage"("complaintId", "seq");

-- AddForeignKey
ALTER TABLE "ComplaintImage" ADD CONSTRAINT "ComplaintImage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "ComplaintMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplaintMessage" ADD CONSTRAINT "ComplaintMessage_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The inspection service. Inactive so it never appears on the public price list.
INSERT INTO "ServiceType" ("id", "code", "name", "description", "category", "fault", "skill", "bayKind", "partCode", "severity", "durationMin", "laborInr", "priceFromInr", "safetyCritical", "active", "sortOrder", "updatedAt")
VALUES (gen_random_uuid()::text, 'inspection', 'Inspection', 'A technician examines the vehicle to find out what is needed. The cost is confirmed after the inspection.', 'Inspection', 'Needs inspection', 'GENERAL', 'GENERAL', NULL, 'MEDIUM', 60, 0, 0, false, false, 999, now())
ON CONFLICT ("code") DO NOTHING;
