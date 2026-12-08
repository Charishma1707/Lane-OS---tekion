-- AlterTable
ALTER TABLE "Technician" ADD COLUMN     "photoKey" TEXT;

-- CreateTable
CREATE TABLE "TechnicianRating" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "technicianId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "comment" TEXT,
    "sample" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TechnicianRating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TechnicianRating_appointmentId_key" ON "TechnicianRating"("appointmentId");

-- CreateIndex
CREATE INDEX "TechnicianRating_technicianId_idx" ON "TechnicianRating"("technicianId");

-- AddForeignKey
ALTER TABLE "TechnicianRating" ADD CONSTRAINT "TechnicianRating_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicianRating" ADD CONSTRAINT "TechnicianRating_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "Technician"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechnicianRating" ADD CONSTRAINT "TechnicianRating_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

