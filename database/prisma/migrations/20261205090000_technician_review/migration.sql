-- Technician review: a booking is held until a technician approves or corrects it. Adds only.

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "reviewDetail" JSONB,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT,
ADD COLUMN     "workState" TEXT;
