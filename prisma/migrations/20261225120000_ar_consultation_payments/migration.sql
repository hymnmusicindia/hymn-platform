CREATE TABLE "ar_consultation_payments" (
 "id" TEXT PRIMARY KEY, "userId" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
 "requestKey" TEXT NOT NULL, "hours" INTEGER NOT NULL CHECK ("hours" BETWEEN 1 AND 8),
 "amountMinor" INTEGER NOT NULL CHECK ("amountMinor" > 0), "currency" TEXT NOT NULL DEFAULT 'INR',
 "pricingVersion" TEXT NOT NULL, "draft" JSONB NOT NULL,
 "razorpayOrderId" TEXT UNIQUE, "razorpayPaymentId" TEXT UNIQUE, "paidAt" TIMESTAMP(3),
 "consultationId" TEXT UNIQUE REFERENCES "consultation_requests"("id") ON DELETE RESTRICT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE ("userId", "requestKey")
);
CREATE INDEX "ar_consultation_payments_paidAt_consultationId_idx" ON "ar_consultation_payments"("paidAt", "consultationId");
