import { Prisma } from "@prisma/client";
import { getReleaseRoyaltyCommissionPercent } from "@/lib/distribution-plans";

export function royaltyCommissionPercentFromReleaseMetadata(metadata: unknown) {
  return getReleaseRoyaltyCommissionPercent(metadata);
}

export function calculateRoyaltyCommission(amount: Prisma.Decimal, percent: number) {
  const rate = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const commissionAmount = amount.mul(rate).div(100).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  return { commissionAmount, artistAmount: amount.sub(commissionAmount) };
}
