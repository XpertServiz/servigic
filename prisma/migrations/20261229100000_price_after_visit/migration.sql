-- Price after visit, pro voice note on bids, visit charge max per category, refusal reasons. Additive only (all nullable).
ALTER TABLE "ServiceCategory" ADD COLUMN "visitChargeMaxPKR" INTEGER;
ALTER TABLE "Bid" ADD COLUMN "priceAfterVisit" BOOLEAN,
ADD COLUMN "voiceNoteUrl" TEXT,
ADD COLUMN "voiceNoteSeconds" INTEGER;
ALTER TABLE "Booking" ADD COLUMN "priceAfterVisit" BOOLEAN,
ADD COLUMN "commissionPct" DOUBLE PRECISION;
ALTER TABLE "VisitCharge" ADD COLUMN "respondedById" TEXT,
ADD COLUMN "customerReason" TEXT,
ADD COLUMN "proReason" TEXT;
