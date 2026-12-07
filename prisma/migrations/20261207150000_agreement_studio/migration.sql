CREATE TABLE "agreement_studio_requests" (
 "id" UUID PRIMARY KEY, "terms_version" TEXT NOT NULL DEFAULT '2026-12-07', "user_id" INTEGER, "access_hash" TEXT NOT NULL, "contact_email" TEXT NOT NULL,
 "plan" TEXT NOT NULL, "template" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT',
 "payment_status" TEXT NOT NULL DEFAULT 'UNPAID', "amount_minor" INTEGER NOT NULL,
 "provider_order_id" TEXT UNIQUE, "provider_payment_id" TEXT UNIQUE, "input" JSONB NOT NULL,
 "working_document" JSONB, "revision_used" INTEGER NOT NULL DEFAULT 0, "revision_note" TEXT,
 "callback" JSONB, "callback_status" TEXT, "version" INTEGER NOT NULL DEFAULT 1,
 "delivery_version" INTEGER NOT NULL DEFAULT 0, "recovery_hash" TEXT UNIQUE, "recovery_expires_at" TIMESTAMP(3),
 "mail_state" TEXT NOT NULL DEFAULT 'NONE', "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "agreement_studio_plan" CHECK ("plan" IN ('standard','custom')),
 CONSTRAINT "agreement_studio_price" CHECK (("plan"='standard' AND "amount_minor"=10000) OR ("plan"='custom' AND "amount_minor"=50000)),
 CONSTRAINT "agreement_studio_revision" CHECK ("revision_used" BETWEEN 0 AND 1)
);
CREATE INDEX "agreement_studio_requests_user_id_updated_at_idx" ON "agreement_studio_requests"("user_id","updated_at");
CREATE INDEX "agreement_studio_requests_access_hash_idx" ON "agreement_studio_requests"("access_hash");
CREATE INDEX "agreement_studio_requests_payment_status_status_updated_at_idx" ON "agreement_studio_requests"("payment_status","status","updated_at");
CREATE TABLE "agreement_studio_evidence" (
 "id" UUID PRIMARY KEY, "request_id" UUID NOT NULL REFERENCES "agreement_studio_requests"("id") ON DELETE CASCADE,
 "filename" TEXT NOT NULL, "checksum" TEXT NOT NULL, "bytes" BYTEA NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "agreement_studio_evidence_request_id_idx" ON "agreement_studio_evidence"("request_id");
CREATE TABLE "agreement_studio_documents" (
 "id" UUID PRIMARY KEY, "request_id" UUID NOT NULL REFERENCES "agreement_studio_requests"("id") ON DELETE CASCADE,
 "number" INTEGER NOT NULL, "document" JSONB NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("request_id","number")
);
