CREATE TABLE "agreement_studio_signatures" (
 "id" UUID PRIMARY KEY, "request_id" UUID NOT NULL REFERENCES "agreement_studio_requests"("id") ON DELETE RESTRICT,
 "document_number" INTEGER NOT NULL, "party" TEXT NOT NULL, "party_name" TEXT NOT NULL, "party_email" TEXT NOT NULL,
 "document_hash" TEXT NOT NULL, "token_hash" TEXT UNIQUE, "expires_at" TIMESTAMP(3) NOT NULL,
 "mail_state" TEXT NOT NULL DEFAULT 'PENDING', "name" TEXT, "mode" TEXT, "strokes" JSONB, "image" BYTEA,
 "signed_user_id" INTEGER, "signed_at" TIMESTAMP(3), "consent_text" TEXT, "consent_version" TEXT NOT NULL DEFAULT '2026-12-07-v1',
 "client_fingerprint" TEXT, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "agreement_signature_party" CHECK ("party" IN ('A','B')),
 CONSTRAINT "agreement_signature_mode" CHECK ("mode" IS NULL OR "mode" IN ('DRAWN','TYPED','UPLOADED')),
 CONSTRAINT "agreement_signature_complete" CHECK ("signed_at" IS NULL OR ("name" IS NOT NULL AND "mode" IS NOT NULL AND "consent_text" IS NOT NULL)),
 UNIQUE("request_id","document_number","party")
);
CREATE INDEX "agreement_studio_signatures_request_id_signed_at_idx" ON "agreement_studio_signatures"("request_id","signed_at");
