-- CreateTable
CREATE TABLE "AppRegistration" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AppRegistration_shop_key" ON "AppRegistration"("shop");

-- CreateIndex
CREATE UNIQUE INDEX "AppRegistration_clientId_key" ON "AppRegistration"("clientId");
