-- Keep historical prices frozen; new documents charge INR 50 per selected option.
DO $$
BEGIN
  ALTER TABLE agreement_studio_requests DROP CONSTRAINT IF EXISTS agreement_studio_price;
  ALTER TABLE agreement_studio_requests ADD CONSTRAINT agreement_studio_price CHECK (
    (plan = 'custom' AND amount_minor = 50000)
    OR (plan = 'standard' AND terms_version < '2026-12-13' AND amount_minor = 10000)
    OR (plan = 'standard' AND terms_version = '2026-12-13'
      AND amount_minor BETWEEN 10000 AND 35000
      AND amount_minor = 10000 + 5000 * (
        COALESCE(jsonb_array_length(input->'additionalClauses'), 0)
        + CASE WHEN jsonb_typeof(input->'specialTerms'->'royalty') = 'object' THEN 1 ELSE 0 END
        + CASE WHEN jsonb_typeof(input->'specialTerms'->'fee') = 'object' THEN 1 ELSE 0 END
      ))
  );
  ALTER TABLE agreement_studio_requests ALTER COLUMN terms_version SET DEFAULT '2026-12-13';
END $$;
