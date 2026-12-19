-- AlterTable
ALTER TABLE "ProviderProfile" ADD COLUMN     "policeRejectedReason" TEXT,
ADD COLUMN     "policeVerifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "source" TEXT;

-- CreateTable
CREATE TABLE "GuaranteeClaim" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "assignedProviderId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "voiceUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "respondBy" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "escalatedAt" TIMESTAMP(3),
    "reworkDoneAt" TIMESTAMP(3),
    "reassignedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "partsPKR" INTEGER,
    "partsNote" TEXT,
    "partsStatus" TEXT,
    "payDecision" TEXT,
    "payAmountPKR" INTEGER,
    "adminNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuaranteeClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KycViewLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KycViewLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceGuideItem" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "subServiceId" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'AUTO',
    "manualMinPKR" INTEGER,
    "manualMaxPKR" INTEGER,
    "autoMinPKR" INTEGER,
    "autoMaxPKR" INTEGER,
    "autoSample" INTEGER NOT NULL DEFAULT 0,
    "autoUpdatedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceGuideItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuaranteeClaim_bookingId_key" ON "GuaranteeClaim"("bookingId");

-- CreateIndex
CREATE INDEX "GuaranteeClaim_status_idx" ON "GuaranteeClaim"("status");

-- CreateIndex
CREATE INDEX "GuaranteeClaim_providerId_idx" ON "GuaranteeClaim"("providerId");

-- CreateIndex
CREATE INDEX "GuaranteeClaim_assignedProviderId_idx" ON "GuaranteeClaim"("assignedProviderId");

-- CreateIndex
CREATE INDEX "KycViewLog_providerId_idx" ON "KycViewLog"("providerId");

-- CreateIndex
CREATE INDEX "KycViewLog_createdAt_idx" ON "KycViewLog"("createdAt");

-- CreateIndex
CREATE INDEX "PriceGuideItem_city_idx" ON "PriceGuideItem"("city");

-- CreateIndex
CREATE UNIQUE INDEX "PriceGuideItem_categoryId_subServiceId_city_key" ON "PriceGuideItem"("categoryId", "subServiceId", "city");

-- AddForeignKey
ALTER TABLE "GuaranteeClaim" ADD CONSTRAINT "GuaranteeClaim_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Jobs posted by an admin before the source was recorded
UPDATE "Job" SET "source" = 'admin' WHERE "postedByAdminId" IS NOT NULL AND "source" IS NULL;
