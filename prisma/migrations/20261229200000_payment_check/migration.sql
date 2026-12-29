-- Honest payment check and hadees cards. Additive only (all nullable).
ALTER TABLE "Booking" ADD COLUMN "customerPaidPKR" INTEGER,
ADD COLUMN "customerPaidReason" TEXT,
ADD COLUMN "customerPaidAt" TIMESTAMP(3),
ADD COLUMN "proReceivedPKR" INTEGER,
ADD COLUMN "proReceivedReason" TEXT,
ADD COLUMN "proReceivedAt" TIMESTAMP(3),
ADD COLUMN "paymentCheck" TEXT,
ADD COLUMN "paymentDecidedPKR" INTEGER,
ADD COLUMN "paymentDecidedAt" TIMESTAMP(3),
ADD COLUMN "paymentDecidedById" TEXT,
ADD COLUMN "paymentDecisionNote" TEXT,
ADD COLUMN "commissionCorrectionPKR" INTEGER,
ADD COLUMN "paymentReminders" INTEGER;
ALTER TABLE "SiteSettings" ADD COLUMN "honestyCards" JSONB;
