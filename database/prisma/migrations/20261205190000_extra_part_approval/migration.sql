-- AlterTable
ALTER TABLE "PartRequest" ADD COLUMN     "answeredAt" TIMESTAMP(3),
ADD COLUMN     "approval" TEXT,
ADD COLUMN     "unitPriceInr" INTEGER,
ADD COLUMN     "voiceKey" TEXT;

