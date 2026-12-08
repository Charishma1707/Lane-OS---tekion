CREATE TYPE "VehicleDocumentType" AS ENUM ('SERVICE_REPORT', 'INVOICE', 'WARRANTY', 'INSURANCE', 'REGISTRATION', 'INSPECTION_REPORT', 'IMAGE', 'OTHER');
CREATE TYPE "DocumentSource" AS ENUM ('UPLOAD', 'ASSISTANT', 'TECHNICIAN');

ALTER TABLE "Vehicle" ADD COLUMN "variant" TEXT, ADD COLUMN "fuelType" TEXT, ADD COLUMN "transmission" TEXT,
  ADD COLUMN "insuranceProvider" TEXT, ADD COLUMN "insurancePolicyNo" TEXT, ADD COLUMN "insuranceExpires" TIMESTAMP(3);

CREATE TABLE "VehicleDocument" (
  "id" TEXT NOT NULL, "vehicleId" TEXT NOT NULL, "customerId" TEXT NOT NULL, "type" "VehicleDocumentType" NOT NULL,
  "title" TEXT NOT NULL, "storageKey" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "sizeBytes" INTEGER NOT NULL,
  "source" "DocumentSource" NOT NULL DEFAULT 'UPLOAD', "ocrText" TEXT, "uploadedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VehicleDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "VehicleDocument_vehicleId_idx" ON "VehicleDocument"("vehicleId");
CREATE INDEX "VehicleDocument_customerId_idx" ON "VehicleDocument"("customerId");
ALTER TABLE "VehicleDocument" ADD CONSTRAINT "VehicleDocument_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
