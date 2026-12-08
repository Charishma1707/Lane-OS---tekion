-- Leave and bay maintenance now have days, so only the bookings on those days are moved. "Off shift" is gone:
-- a technician is either on shift or on leave.

-- AlterTable
ALTER TABLE "Technician" ADD COLUMN "leaveFrom" DATE, ADD COLUMN "leaveUntil" DATE;
ALTER TABLE "ServiceBay" ADD COLUMN "maintenanceFrom" DATE, ADD COLUMN "maintenanceUntil" DATE;

-- AlterEnum
UPDATE "Technician" SET "status" = 'ON_SHIFT' WHERE "status" = 'OFF_SHIFT';
BEGIN;
CREATE TYPE "TechnicianStatus_new" AS ENUM ('ON_SHIFT', 'ON_LEAVE');
ALTER TABLE "Technician" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Technician" ALTER COLUMN "status" TYPE "TechnicianStatus_new" USING ("status"::text::"TechnicianStatus_new");
ALTER TYPE "TechnicianStatus" RENAME TO "TechnicianStatus_old";
ALTER TYPE "TechnicianStatus_new" RENAME TO "TechnicianStatus";
DROP TYPE "TechnicianStatus_old";
ALTER TABLE "Technician" ALTER COLUMN "status" SET DEFAULT 'ON_SHIFT';
COMMIT;
