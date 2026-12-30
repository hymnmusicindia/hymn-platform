-- CreateTable
CREATE TABLE "marketplace_promotions" (
    "id" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "beat_id" INTEGER,
    "listing_id" INTEGER,
    "request_key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATING_ORDER',
    "daily_minor" INTEGER NOT NULL,
    "days" INTEGER NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "pricing_version" TEXT NOT NULL DEFAULT 'traffic-v1',
    "razorpay_order_id" TEXT,
    "razorpay_payment_id" TEXT,
    "paid_at" TIMESTAMP(3),
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "refund_id" TEXT,
    "refunded_minor" INTEGER NOT NULL DEFAULT 0,
    "review_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketplace_promotions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_promotions_request_key_key" ON "marketplace_promotions"("request_key");

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_promotions_razorpay_order_id_key" ON "marketplace_promotions"("razorpay_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_promotions_razorpay_payment_id_key" ON "marketplace_promotions"("razorpay_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "marketplace_promotions_refund_id_key" ON "marketplace_promotions"("refund_id");

-- CreateIndex
CREATE INDEX "marketplace_promotions_status_ends_at_idx" ON "marketplace_promotions"("status", "ends_at");

-- CreateIndex
CREATE INDEX "marketplace_promotions_user_id_created_at_idx" ON "marketplace_promotions"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "marketplace_promotions_beat_id_status_idx" ON "marketplace_promotions"("beat_id", "status");

-- CreateIndex
CREATE INDEX "marketplace_promotions_listing_id_status_idx" ON "marketplace_promotions"("listing_id", "status");

-- AddForeignKey
ALTER TABLE "marketplace_promotions" ADD CONSTRAINT "marketplace_promotions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_promotions" ADD CONSTRAINT "marketplace_promotions_beat_id_fkey" FOREIGN KEY ("beat_id") REFERENCES "beats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketplace_promotions" ADD CONSTRAINT "marketplace_promotions_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "studio_service_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Keep financial and target invariants enforced independently of the API.
ALTER TABLE "marketplace_promotions" ADD CONSTRAINT "marketplace_promotion_target" CHECK ((kind='BEAT' AND beat_id IS NOT NULL AND listing_id IS NULL) OR (kind='ENGINEER_GIG' AND listing_id IS NOT NULL AND beat_id IS NULL));
ALTER TABLE "marketplace_promotions" ADD CONSTRAINT "marketplace_promotion_price" CHECK (currency='INR' AND daily_minor BETWEEN 4000 AND 8000 AND days IN (1,3,7,14,30) AND amount_minor=daily_minor*days AND refunded_minor BETWEEN 0 AND amount_minor);
ALTER TABLE "marketplace_promotions" ADD CONSTRAINT "marketplace_promotion_paid" CHECK (status NOT IN ('ACTIVE','PAUSED') OR (paid_at IS NOT NULL AND razorpay_payment_id IS NOT NULL AND starts_at IS NOT NULL AND ends_at>starts_at));
