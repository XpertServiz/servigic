-- AlterTable
ALTER TABLE "Bid" ADD COLUMN     "visitChargePKR" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "visitChargePKR" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "minVersionCustomer" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "minVersionPro" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Market" ADD COLUMN     "visitChargeMax" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "visitChargeMin" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AddressSearchUsage" (
    "month" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AddressSearchUsage_pkey" PRIMARY KEY ("month","kind")
);

-- CreateTable
CREATE TABLE "VisitCharge" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "chargePKR" INTEGER NOT NULL,
    "bidPricePKR" INTEGER NOT NULL,
    "askedPricePKR" INTEGER NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ASKED',
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "proMarkedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "adminNote" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VisitCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VisitCharge_bookingId_key" ON "VisitCharge"("bookingId");

-- CreateIndex
CREATE INDEX "VisitCharge_status_idx" ON "VisitCharge"("status");

-- CreateIndex
CREATE INDEX "VisitCharge_providerId_idx" ON "VisitCharge"("providerId");

-- AddForeignKey
ALTER TABLE "VisitCharge" ADD CONSTRAINT "VisitCharge_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Visit charges: Pakistan markets Rs 0 to 500 (Admin > Visit charges); other markets off until set.
UPDATE "Market" SET "visitChargeMax" = 500 WHERE "countryCode" = 'PK';
