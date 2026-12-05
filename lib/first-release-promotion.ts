import { Prisma, ReleaseStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { FIRST_RELEASE_BASE_DISCOUNT } from "@/lib/first-release-pricing";
import { subscriptionHasEntitlement } from "@/lib/subscription-billing";

export const FIRST_RELEASE_PROMOTION_CODE = "FIRST_RELEASE_FREE";
export { FIRST_RELEASE_BASE_DISCOUNT };
const RESERVATION_TTL_MS = 30 * 60 * 1000;

export type CampaignAttribution = Partial<Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_content" | "utm_term", string>>;

const submittedReleaseWhere = (userId: number): Prisma.ReleaseWhereInput => ({
  AND: [
    { OR: [{ userId }, { ownerUserId: userId }] },
    // Reopening a submitted release as a draft must not restore first-release eligibility.
    // An archived, unfinished draft without submission history remains eligible.
    { OR: [
      { status: { notIn: [ReleaseStatus.DRAFT, ReleaseStatus.AWAITING_PAYMENT, ReleaseStatus.ARCHIVED] } },
      { statusTransitions: { some: { newStatus: ReleaseStatus.SUBMITTED } } },
      { metadata: { path: ["submittedAt"], not: Prisma.AnyNull } },
      { status: ReleaseStatus.ARCHIVED, paymentStatus: "paid" }
    ] }
  ]
});

function capacityWhere(promotionId: number): Prisma.PromotionRedemptionWhereInput {
  return { promotionId, OR: [
    { status: "REDEEMED" },
    { status: "RESERVED", OR: [
      { updatedAt: { gte: new Date(Date.now() - RESERVATION_TTL_MS) } },
      { release: { is: { distributionOrder: { is: { OR: [
        { paymentStatus: { not: "failed" } }, { razorpayPaymentId: { not: null } }, { fulfilledAt: { not: null } }
      ] } } } } }
    ] }
  ] };
}

async function promotion() {
  return prisma.promotion.findFirst({
    where: {
      code: FIRST_RELEASE_PROMOTION_CODE,
      active: true,
      OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }],
      AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }]
    }
  });
}

export async function isFirstReleaseOfferAvailable() {
  const offer = await promotion();
  if (!offer) return false;
  if (offer.maxRedemptions == null) return true;
  const used = await prisma.promotionRedemption.count({ where: capacityWhere(offer.id) });
  return used < offer.maxRedemptions;
}

export async function getFirstReleaseEligibility(userId: number, releaseId?: number) {
  const subscription = await prisma.subscription.findUnique({ where: { userId } });
  if (subscriptionHasEntitlement(subscription)) return { eligible: false as const, reason: "active_subscription" as const };
  if (releaseId && await prisma.release.count({ where: { id: releaseId, userId, metadata: { path: ["firstReleaseOfferExcluded"], equals: true } } })) return { eligible: false as const, reason: "promotion_excluded" as const };
  const offer = await promotion();
  if (!offer) return { eligible: false as const, reason: "promotion_inactive" as const };
  const submittedReleaseCount = await prisma.release.count({ where: submittedReleaseWhere(userId) });
  if (submittedReleaseCount > 0) return { eligible: false as const, reason: "release_already_submitted" as const };
  const redemption = await prisma.promotionRedemption.findUnique({ where: { promotionId_userId: { promotionId: offer.id, userId } } });
  if (!redemption) {
    if (offer.maxRedemptions != null) {
      const used = await prisma.promotionRedemption.count({ where: capacityWhere(offer.id) });
      if (used >= offer.maxRedemptions) return { eligible: false as const, reason: "promotion_exhausted" as const };
    }
    return { eligible: true as const, reason: "available" as const, promotionId: offer.id };
  }
  if (redemption.status === "RESERVED" && releaseId && redemption.releaseId === releaseId) {
    return { eligible: true as const, reason: "reserved" as const, promotionId: offer.id, redemption };
  }
  if (offer.maxRedemptions != null) {
    const used = await prisma.promotionRedemption.count({ where: capacityWhere(offer.id) });
    if (used >= offer.maxRedemptions) return { eligible: false as const, reason: "promotion_exhausted" as const };
  }
  if (redemption.status === "RESERVED" && redemption.updatedAt.getTime() < Date.now() - RESERVATION_TTL_MS) {
    const linkedOrder = redemption.releaseId
      ? await prisma.distributionOrder.findUnique({ where: { releaseId: redemption.releaseId }, select: { paymentStatus: true, razorpayPaymentId: true, fulfilledAt: true } })
      : null;
    if (linkedOrder && (linkedOrder.razorpayPaymentId || linkedOrder.fulfilledAt || linkedOrder.paymentStatus !== "failed")) {
      return { eligible: false as const, reason: "reserved" as const, redemption };
    }
    return { eligible: true as const, reason: "stale_reservation" as const, promotionId: offer.id };
  }
  return { eligible: false as const, reason: redemption.status === "REDEEMED" ? "already_redeemed" as const : "reserved" as const, redemption };
}

export function calculateFirstReleasePrice(input: { plan: string; releaseType: string; trackCount: number; normalAmount: number }) {
  if (input.plan !== "one_time" || input.releaseType !== "single" || input.trackCount !== 1) throw new Error("The first-release offer applies only to one new Single release.");
  const discountAmount = Math.min(FIRST_RELEASE_BASE_DISCOUNT, input.normalAmount);
  return { originalAmount: input.normalAmount, discountAmount, finalAmount: Math.max(0, input.normalAmount - discountAmount) };
}

export async function reserveFirstRelease(input: { userId: number; releaseId?: number; originalAmount: number; discountAmount: number; finalAmount: number; attribution?: CampaignAttribution; existingReservationId?: number }) {
  if (![input.originalAmount, input.discountAmount, input.finalAmount].every(value => Number.isSafeInteger(value) && value >= 0)
    || input.discountAmount > FIRST_RELEASE_BASE_DISCOUNT || input.discountAmount > input.originalAmount
    || input.finalAmount !== input.originalAmount - input.discountAmount) throw new Error("The checkout amounts are invalid. Refresh your release review before continuing.");
  for (let attempt = 0; ; attempt++) {
    try {
    return await prisma.$transaction(async (tx) => {
      if (input.existingReservationId !== undefined) {
        const prior = await tx.promotionRedemption.findUnique({ where: { id: input.existingReservationId } });
        const offer = await tx.promotion.findUnique({ where: { code: FIRST_RELEASE_PROMOTION_CODE } });
        if (!offer || !prior || prior.id !== input.existingReservationId || prior.promotionId !== offer.id || prior.status !== "RESERVED" || prior.userId !== input.userId || !input.releaseId || prior.releaseId !== input.releaseId) throw new Error("This checkout reservation is not available. Please contact HYMN support before paying again.");
        if (Number(prior.originalAmount) !== input.originalAmount || Number(prior.discountAmount) !== input.discountAmount || Number(prior.finalAmount) !== input.finalAmount) throw new Error("The checkout amounts have changed. Resume your original checkout or contact HYMN support.");
        return prior;
      }
      const subscription = await tx.subscription.findUnique({ where: { userId: input.userId } });
      if (subscriptionHasEntitlement(subscription)) throw new Error("Your active subscription already covers distribution. The first-release offer is for non-subscribers only.");
      if (input.releaseId && await tx.release.count({ where: { id: input.releaseId, userId: input.userId, metadata: { path: ["firstReleaseOfferExcluded"], equals: true } } })) throw new Error("The first-release offer is not available for this release.");
      const offer = await tx.promotion.findUnique({ where: { code: FIRST_RELEASE_PROMOTION_CODE } });
      const now = new Date();
      if (!offer) throw new Error("The first-release offer is not available.");
      const prior = await tx.promotionRedemption.findUnique({ where: { promotionId_userId: { promotionId: offer.id, userId: input.userId } } });
      if (!offer.active || (offer.startsAt && offer.startsAt > now) || (offer.endsAt && offer.endsAt <= now)) throw new Error("The first-release offer is not available.");
      const submittedReleaseCount = await tx.release.count({ where: submittedReleaseWhere(input.userId) });
      if (submittedReleaseCount > 0) throw new Error("The free first-release offer has already been used on this account.");
      if (prior?.status === "REDEEMED") throw new Error("You have already used the first-release offer.");
      if (prior?.status === "RESERVED" && prior.releaseId === input.releaseId) {
        if (Number(prior.originalAmount) !== input.originalAmount || Number(prior.discountAmount) !== input.discountAmount || Number(prior.finalAmount) !== input.finalAmount) throw new Error("The checkout amounts have changed. Resume your original checkout or contact HYMN support.");
        return prior;
      }
      if (prior?.status === "RESERVED" && prior.updatedAt.getTime() >= Date.now() - RESERVATION_TTL_MS) {
        throw new Error("The first-release offer is reserved for another release. Resume that draft or try again after its reservation expires.");
      }
      if (prior?.status === "RESERVED") {
        const linkedOrder = prior.releaseId
          ? await tx.distributionOrder.findUnique({ where: { releaseId: prior.releaseId }, select: { paymentStatus: true, razorpayPaymentId: true, fulfilledAt: true } })
          : null;
        if (linkedOrder && (linkedOrder.razorpayPaymentId || linkedOrder.fulfilledAt || linkedOrder.paymentStatus !== "failed")) {
          throw new Error("The first-release offer is attached to a checkout that may still complete. Resume that draft or contact HYMN support before starting another release.");
        }
        await tx.promotionRedemption.deleteMany({ where: { id: prior.id, status: "RESERVED" } });
      }
      if (offer.maxRedemptions != null) {
        const used = await tx.promotionRedemption.count({ where: capacityWhere(offer.id) });
        if (used >= offer.maxRedemptions) throw new Error("The first-release offer has ended.");
      }
      try {
        return await tx.promotionRedemption.create({ data: { promotionId: offer.id, userId: input.userId, releaseId: input.releaseId, originalAmount: input.originalAmount, discountAmount: input.discountAmount, finalAmount: input.finalAmount, campaignSource: input.attribution as Prisma.InputJsonValue | undefined } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new Error("You have already used or reserved your first-release offer.");
        throw error;
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") throw error;
      if (attempt >= 2) throw new Error("Checkout is busy. Please try again shortly; no new payment has been requested.");
    }
  }
}

export async function redeemFirstRelease(redemptionId: number, releaseId: number) {
  const result = await prisma.promotionRedemption.updateMany({ where: { id: redemptionId, status: "RESERVED", OR: [{ releaseId: null }, { releaseId }] }, data: { status: "REDEEMED", releaseId, redeemedAt: new Date() } });
  if (result.count !== 1) throw new Error("The first-release offer could not be redeemed.");
}

export async function releaseFirstReleaseReservation(redemptionId: number) {
  await prisma.promotionRedemption.deleteMany({ where: { id: redemptionId, status: "RESERVED", releaseId: null } });
}

export async function trackFirstReleaseEvent(input: { event: string; userId?: number; anonymousId?: string; attribution?: CampaignAttribution; metadata?: Record<string, unknown> }) {
  await prisma.acquisitionEvent.create({ data: { funnel: "first_release_free", event: input.event, userId: input.userId, anonymousId: input.anonymousId, attribution: input.attribution as Prisma.InputJsonValue | undefined, metadata: input.metadata as Prisma.InputJsonValue | undefined } });
}
