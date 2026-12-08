-- What the upload check found for each document. Only adds an empty column.
-- AlterTable
ALTER TABLE "VehicleDocument" ADD COLUMN     "details" JSONB;

