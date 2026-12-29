-- Preserve all existing values while retaining the precision of the royalty ledger.
ALTER TABLE "split_earning_line_items"
  ALTER COLUMN "gross_share_amount" TYPE DECIMAL(18,6),
  ALTER COLUMN "net_share_amount" TYPE DECIMAL(18,6);
