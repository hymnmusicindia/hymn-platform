import { BEAT_BULK_PRODUCT, BULK_BEAT_COUPONS, fundedBeatCartQuote, applyCheckoutCredits, bulkBeatCreditLimit } from '@/lib/commerce-offers';
import { labelArtistQuote } from '@/lib/label-artist-pricing';
import {exclusiveBeatEligible,exclusiveBeatRestriction} from "./beat-rights-policy";
import { findCouponByCode, findUserById, getCouponUsage, listBeats } from "@/lib/db";
import {beatUsageRights,beatUsageSummary,licenceClauses,type LicenceClause} from './beat-licence-terms';
import { distributionPlanCards } from "@/lib/distribution-plans";
import { getTrackPricingQuote, getUgcAddonPrice, getYoutubeContentIdAddonPrice } from "@/lib/distribution-pricing";
import { beatLicenseLabel, beatLicensePrice, normalizeBeatLicenseType } from "@/lib/beat-store";
import type { LicenseType, User } from "@/lib/types";
import type { z } from "zod";
import type { checkoutQuoteSchema } from "@/lib/validation";

export const REFERRAL_REWARD_AMOUNT = 5;
export const REFERRAL_FRIEND_DISCOUNT = 3;
export const REFERRAL_CAMPAIGN_ENDS_AT = "";

export type CheckoutInput = z.infer<typeof checkoutQuoteSchema>;

export type CheckoutLineItem = {
  productId: string;
  label: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  usageTerms?: Array<{label:string;value:string}>;
  licenceClauses?: LicenceClause[];
  beatId?: number;
  producerId?: number;
  licenseType?: LicenseType;
};

export type CheckoutQuote = {
  productId: string;
  lineItems: CheckoutLineItem[];
  originalPrice: number;
  couponCode: string | null;
  couponDiscount: number;
  referralCreditsApplied: number;
  finalAmount: number;
  referralCreditBalance: number;
  referralBenefitApplied: number;
  messages: string[];
};

function roundMoney(value: number) {
  return Math.max(0, Math.round(value * 100) / 100);
}

function normalizeCoupon(code?: string | null) {
  return code?.trim().toUpperCase() || null;
}

async function buildLineItems(input: CheckoutInput): Promise<CheckoutLineItem[]> {
  const beats = await listBeats();

  return input.items.map((item) => {
    if (item.type === "beat") {
      const beat = beats.find((entry) => entry.id === item.beatId);
      if (!beat || !beat.enabled) throw new Error("One of the selected beats is unavailable.");
      const licenseType = normalizeBeatLicenseType(item.licenseType);
      if(licenseType==="exclusive"&&!exclusiveBeatEligible(beat))throw new Error(exclusiveBeatRestriction);
      const reservationActive = beat.status === "EXCLUSIVE_RESERVED" && (!beat.exclusiveReservationExpiresAt || new Date(beat.exclusiveReservationExpiresAt).getTime() > Date.now());
      if (reservationActive) throw new Error(`“${beat.title}” is temporarily held by an exclusive checkout. If you closed that checkout, wait for its reservation to clear before trying again.`);
      if (!beat.enabled || (!["PUBLISHED", "EXCLUSIVE_RESERVED"].includes(String(beat.status)))) throw new Error("This beat is not available for licensing.");

      const rights=licenseType==='exclusive'?{specialTerms:beat.specialTerms??null,copyrightAssigned:beat.exclusiveLegalMode==='RIGHTS_ASSIGNMENT',contentIdPolicy:beat.sampleDeclaration==='NO_UNCONTROLLED_SAMPLES'?'ALLOWED':'NOT_ALLOWED'}:beatUsageRights(beat);
      const unitPrice = beatLicensePrice(beat, licenseType);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new Error("This licence is not available.");
      return {
        productId: `beat:${beat.id}:${licenseType}`,
        label: beat.title,
        usageTerms:licenseType==='exclusive'?[{label:'Rights',value:'Exclusive use; earlier licences survive'},{label:'Copyright',value:beat.exclusiveLegalMode==='RIGHTS_ASSIGNMENT'?'Express assignment':'Retained by producer'},{label:'Content ID',value:beat.sampleDeclaration==='NO_UNCONTROLLED_SAMPLES'?'Subject to platform eligibility':'Not allowed'}]:beatUsageSummary(beat),
        licenceClauses:licenceClauses(licenseType==='exclusive',beat.producerName||'Producer',rights),
        description: `${beat.availableLicenses?.includes(licenseType)?"Available file. ":"Producer delivery after purchase: the selected format will be prepared and emailed. "}` + (licenseType === "exclusive" ? "Exclusive use subject to earlier licences; Content ID requires platform eligibility" : `${beatLicenseLabel(licenseType)}. General commercial licence with no Content ID.`),
        quantity: 1,
        unitPrice,
        total: unitPrice,
        beatId: beat.id,
        producerId: beat.producerId,
        licenseType
      };
    }

    const plan = distributionPlanCards.find((entry) => entry.key === item.plan);
    if (!plan) throw new Error("Invalid distribution plan selected.");
    if (item.extraArtistSlots && item.plan !== 'yearly_plus') throw Error('Extra artists are available with Yearly+ only.');
    const basePrice = item.plan === "one_time"
      ? getTrackPricingQuote(item.trackCount).finalPrice + getUgcAddonPrice(item.platforms, item.plan) + getYoutubeContentIdAddonPrice(item.plan, item.youtubeContentIdEnabled)
      : item.plan === 'yearly_plus' ? labelArtistQuote(item.extraArtistSlots ?? 0).total / 100 : plan.price;

    return {
      productId: `distribution:${item.plan}`,
      label: plan.title,
      description: item.plan === "one_time" ? `${item.trackCount} track release submission` : `${plan.cadence} distribution subscription${item.plan === "yearly_plus" ? ` | 15 included + ${item.extraArtistSlots ?? 0} extra artists${(item.extraArtistSlots ?? 0) > 7 ? " | 5% off extras" : ""}. Extra slots renew annually.` : ""}`,
      quantity: 1,
      unitPrice: basePrice,
      total: basePrice
    };
  });
}

export async function buildCheckoutQuote(userId: number, input: CheckoutInput): Promise<CheckoutQuote> {
  const distribution = input.items.filter((item) => item.type === "distribution");
  if (distribution.some((item) => item.plan === "one_time")) throw new Error("Review and submit your release through the distribution form before checkout.");
  if (distribution.length && input.items.length !== 1) throw new Error("Purchase subscriptions separately from beats.");
  if (distribution.length && (input.couponCode || input.useReferralCredits)) throw new Error("Coupons and checkout credits are not available for recurring subscriptions.");
  const beatIds = input.items.flatMap((item) => item.type === "beat" ? [item.beatId] : []);
  if (new Set(beatIds).size !== beatIds.length) throw new Error("Choose one licence per beat before checkout.");
  const user = await findUserById(userId);
  if (!user) throw new Error("User not found.");

  const lineItems = await buildLineItems(input);
  const originalPrice = roundMoney(lineItems.reduce((sum, item) => sum + item.total, 0));
  const messages: string[] = [];

  let couponDiscount = 0;
  let couponCode = normalizeCoupon(input.couponCode);
  const potentialBulkCoupon = couponCode && Object.prototype.hasOwnProperty.call(BULK_BEAT_COUPONS, couponCode) ? BULK_BEAT_COUPONS[couponCode as keyof typeof BULK_BEAT_COUPONS] : null;
  // Existing administrator-created promotions retain precedence over offer aliases.
  const existingCoupon = potentialBulkCoupon ? await findCouponByCode(couponCode!) : null;
  const bulkCoupon = existingCoupon ? null : potentialBulkCoupon;
  const bulkEligible = input.items.length >= 3 && input.items.length <= 20 && input.items.every(item => item.type === 'beat' && normalizeBeatLicenseType(item.licenseType) !== 'exclusive');
  if (bulkCoupon && (!bulkEligible || input.items.length < bulkCoupon)) throw Error(`This offer requires at least ${bulkCoupon} different non-exclusive beats.`);
  const bulkOffer = bulkEligible && (!couponCode || bulkCoupon) ? fundedBeatCartQuote(lineItems.map(item=>Math.round(item.total*100))) : null;
  if (bulkOffer && lineItems.some(item=>item.producerId===userId)) throw Error('Bulk offers cannot be used to purchase your own beats.');
  if (bulkOffer) {
    couponDiscount = bulkOffer.discountMinor / 100;
    couponCode = null;
    messages.push(`${bulkOffer.rate}% multi-beat offer applied. Producer payouts are preserved. Other coupons do not stack with this offer.`);
  }
  if (couponCode) {
    const coupon = existingCoupon ?? await findCouponByCode(couponCode);
    if (!coupon) throw new Error("Coupon code is invalid.");
    if (coupon.expiryDate && new Date(coupon.expiryDate).getTime() < Date.now()) {
      throw new Error("Coupon code has expired.");
    }

    const usage = await getCouponUsage(coupon.code, userId);
    if (coupon.usageLimit != null && usage.total >= coupon.usageLimit) {
      throw new Error("Coupon usage limit has been reached.");
    }
    if (usage.byUser >= coupon.perUserLimit) {
      throw new Error("You have already used this coupon.");
    }

    couponDiscount = coupon.discountType === "percentage"
      ? roundMoney(originalPrice * (coupon.discountValue / 100))
      : roundMoney(coupon.discountValue);
    couponDiscount = Math.min(couponDiscount, originalPrice);
    messages.push(`Coupon ${coupon.code} applied.`);
  }

  const afterCoupon = roundMoney(originalPrice - couponDiscount);
  const referralCreditBalance = roundMoney(Number(user.referralCredits ?? 0));
  const eligibleCreditBalance=bulkOffer?Math.min(referralCreditBalance,bulkBeatCreditLimit(bulkOffer)):referralCreditBalance;
  const referralCreditsApplied = input.useReferralCredits ? applyCheckoutCredits(Math.round(afterCoupon*100),eligibleCreditBalance).credits : 0;
  if(bulkOffer&&input.useReferralCredits&&referralCreditBalance>eligibleCreditBalance)messages.push(`Up to Rs ${eligibleCreditBalance} HYMN credits can be used with this bulk offer. Your remaining balance stays available.`);
  const referralBenefitApplied = 0;
  const finalAmount = roundMoney(afterCoupon - referralCreditsApplied - referralBenefitApplied);
  if(finalAmount>0&&finalAmount<1)throw Error('The minimum payable amount is Rs 1. Adjust the selection or coupon before checkout.');

  if (referralCreditsApplied > 0) messages.push(`HYMN checkout credits worth Rs ${referralCreditsApplied.toLocaleString("en-IN")} applied.`);

  return {
    productId: bulkOffer ? BEAT_BULK_PRODUCT : lineItems.length === 1 ? lineItems[0].productId : "bundle",
    lineItems,
    originalPrice,
    couponCode,
    couponDiscount,
    referralCreditsApplied,
    finalAmount,
    referralCreditBalance,
    referralBenefitApplied,
    messages
  };
}

export function quoteToOrderItems(quote: CheckoutQuote) {
  return quote.lineItems
    .filter((item) => item.beatId && item.licenseType)
    .map((item) => ({
      beatId: item.beatId as number,
      licenseType: normalizeBeatLicenseType(item.licenseType),
      price: item.total
    }));
}

export function buildReferralLink(user: User, origin: string) {
  return `${origin.replace(/\/$/, "")}/join?ref=${encodeURIComponent(user.referralCode)}`;
}
