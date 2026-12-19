-- AlterEnum
ALTER TYPE "Language" ADD VALUE 'ur-Latn';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "bookingType" TEXT,
ADD COLUMN     "preferredDate" TEXT,
ADD COLUMN     "preferredSlot" TEXT,
ADD COLUMN     "urgentNoOfferAt" TIMESTAMP(3),
ADD COLUMN     "voiceNoteSeconds" INTEGER,
ADD COLUMN     "voiceNoteTranscript" TEXT,
ADD COLUMN     "voiceNoteUrl" TEXT;

-- AlterTable
ALTER TABLE "Bid" ADD COLUMN     "urgentChargeIncluded" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "GuaranteeClaim" ADD COLUMN     "voiceSeconds" INTEGER;

