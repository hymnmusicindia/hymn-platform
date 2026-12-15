-- Freeze the plan-based royalty share on each release. Existing allocations and
-- wallet entries remain untouched; this snapshot governs future report imports.
WITH release_plans AS (
  SELECT
    r."id",
    lower(coalesce(
      r."metadata"->>'royaltyPlanSnapshot',
      r."metadata"->>'plan',
      (SELECT d."plan" FROM "distribution_orders" d
       WHERE d."release_id" = r."id" AND d."payment_status" = 'paid'
       ORDER BY d."created_at" DESC LIMIT 1),
      (SELECT coalesce((d."quote_snapshot"->>'plan'), d."plan")
       FROM "distribution_orders" d
       WHERE d."release_id" = r."id"
       ORDER BY d."created_at" DESC LIMIT 1),
      (SELECT p."plan_snapshot"
       FROM "subscription_release_usages" u
       JOIN "subscriptions" s ON s."id" = u."subscription_id"
       JOIN "subscription_payments" p ON p."subscription_id" = s."id"
       WHERE u."release_id" = r."id" AND p."status" IN ('captured', 'paid', 'success')
       ORDER BY p."created_at" DESC LIMIT 1),
      (SELECT coalesce(p."product", s."plan")
       FROM "subscription_release_usages" u
       JOIN "subscriptions" s ON s."id" = u."subscription_id"
       LEFT JOIN "subscription_plan_versions" p ON p."id" = s."plan_version_id"
       WHERE u."release_id" = r."id" LIMIT 1),
      r."metadata"->>'distributionPlan',
      r."metadata"->>'paymentModel',
      'unknown'
    )) AS "plan"
  FROM "releases" r
)
UPDATE "releases" r
SET "metadata" = jsonb_set(
  CASE WHEN jsonb_typeof(r."metadata") = 'object' THEN r."metadata" ELSE '{}'::jsonb END,
  '{royaltyCommissionPercent}',
  to_jsonb(CASE
    WHEN p."plan" IN ('one_time', 'pay_per_release') THEN 10
    WHEN p."plan" IN ('half_yearly', 'basic') THEN 5
    ELSE 0
  END),
  true
)
FROM release_plans p
WHERE p."id" = r."id";
