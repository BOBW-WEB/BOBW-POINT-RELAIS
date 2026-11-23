-- CreateTable
CREATE TABLE "PickupPoint" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "isHome" BOOLEAN NOT NULL DEFAULT false,
    "colissimoId" TEXT,
    "type" TEXT,
    "name" TEXT,
    "address1" TEXT,
    "address2" TEXT,
    "zipCode" TEXT,
    "city" TEXT,
    "countryCode" TEXT,
    "phone" TEXT,
    "hours" JSONB,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedBy" TEXT NOT NULL DEFAULT 'client',

    CONSTRAINT "PickupPoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PickupPoint_shop_orderId_key" ON "PickupPoint"("shop", "orderId");
