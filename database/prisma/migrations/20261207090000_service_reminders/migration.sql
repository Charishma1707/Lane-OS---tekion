-- Service reminders: when each service falls due, and what was found for each car. Only adds new tables and types.
-- CreateEnum
CREATE TYPE "ReminderTrigger" AS ENUM ('INTERVAL', 'WARRANTY_END');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('DUE', 'SENT', 'BOOKED', 'DISMISSED', 'DONE_ELSEWHERE');

-- CreateTable
CREATE TABLE "MaintenanceRule" (
    "id" TEXT NOT NULL,
    "serviceTypeId" TEXT NOT NULL,
    "trigger" "ReminderTrigger" NOT NULL DEFAULT 'INTERVAL',
    "everyKm" INTEGER,
    "everyMonths" INTEGER,
    "fuelTypes" TEXT[],
    "leadDays" INTEGER NOT NULL DEFAULT 14,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaintenanceRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceReminder" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "status" "ReminderStatus" NOT NULL DEFAULT 'DUE',
    "dueDate" TIMESTAMP(3) NOT NULL,
    "dueKm" INTEGER,
    "reason" JSONB NOT NULL,
    "valueInr" INTEGER NOT NULL,
    "message" TEXT,
    "evidence" TEXT,
    "sentAt" TIMESTAMP(3),
    "sendCount" INTEGER NOT NULL DEFAULT 0,
    "appointmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MaintenanceRule_serviceTypeId_trigger_key" ON "MaintenanceRule"("serviceTypeId", "trigger");

-- CreateIndex
CREATE INDEX "ServiceReminder_vehicleId_idx" ON "ServiceReminder"("vehicleId");

-- CreateIndex
CREATE INDEX "ServiceReminder_status_idx" ON "ServiceReminder"("status");

-- AddForeignKey
ALTER TABLE "MaintenanceRule" ADD CONSTRAINT "MaintenanceRule_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceReminder" ADD CONSTRAINT "ServiceReminder_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceReminder" ADD CONSTRAINT "ServiceReminder_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "MaintenanceRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

