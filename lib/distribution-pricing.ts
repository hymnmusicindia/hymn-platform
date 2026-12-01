import { BEAT_SINGLE_PRICE } from '@/lib/commerce-offers';
import { socialPlatforms } from "@/lib/release-config";
import { FIRST_RELEASE_BASE_DISCOUNT } from "@/lib/first-release-pricing";
import type { SubscriptionPlan } from "@/lib/types";
import { contentIdRequestFee, normalizeContentIdAccessStatus } from "@/lib/content-id-access";

const TRACK_PRICE = 99;
export const UGC_ADDON_PRICE = 50;

export type TrackPricingQuote = {
  trackCount: number;
  basePrice: number;
  discountRate: number;
  discountAmount: number;
  finalPrice: number;
  savings: number;
  nextThreshold: number | null;
  nextThresholdDiscount: number | null;
  nextThresholdPrice: number | null;
  nextThresholdSavings: number | null;
  bestValue: boolean;
};

function pluralizeTrack(count: number) {
  return count === 1 ? "track" : "tracks";
}

function nextTierFor(trackCount: number) {
  if (trackCount < 6) return { threshold: 6, discount: 0.08 };
  if (trackCount < 12) return { threshold: 12, discount: 0.10 };
  if (trackCount < 16) return { threshold: 16, discount: 0.15 };
  return { threshold: null, discount: null };
}

export function getTrackPricingQuote(trackCount: number): TrackPricingQuote {
  const safeTrackCount = Math.max(1, Math.floor(trackCount || 1));
  const basePrice = safeTrackCount * TRACK_PRICE;
  const discountRate = safeTrackCount >= 16 ? 0.15 : safeTrackCount >= 12 ? 0.10 : safeTrackCount >= 6 ? 0.08 : 0;
  const finalPrice = Math.round(basePrice * (1 - discountRate));
  const savings = basePrice - finalPrice;
  const nextTier = nextTierFor(safeTrackCount);
  const nextThresholdPrice = nextTier.threshold && nextTier.discount != null ? Math.round(nextTier.threshold * TRACK_PRICE * (1 - nextTier.discount)) : null;
  const nextThresholdSavings = nextTier.threshold && nextThresholdPrice != null ? nextTier.threshold * TRACK_PRICE - nextThresholdPrice : null;

  return {
    trackCount: safeTrackCount,
    basePrice,
    discountRate,
    discountAmount: savings,
    finalPrice,
    savings,
    nextThreshold: nextTier.threshold,
    nextThresholdDiscount: nextTier.discount,
    nextThresholdPrice,
    nextThresholdSavings,
    bestValue: safeTrackCount >= 12 && safeTrackCount <= 15
  };
}

export function getTrackPricingBadge(quote: TrackPricingQuote) {
  return quote.bestValue ? "Best Value" : null;
}

export function getTrackPricingNudge(quote: TrackPricingQuote) {
  if (quote.trackCount === 5 && quote.nextThresholdSavings != null) {
    return `Add 1 more track and save \u20B9${quote.nextThresholdSavings.toLocaleString("en-IN")}`;
  }
  if (quote.trackCount === 11 && quote.nextThresholdSavings != null) {
    return `Add 1 more track and save \u20B9${quote.nextThresholdSavings.toLocaleString("en-IN")}`;
  }
  if (quote.discountRate === 0) {
    const target = quote.nextThreshold ?? 6;
    const needed = target - quote.trackCount;
    return `Add ${needed} more ${pluralizeTrack(needed)} to unlock 8% discount`;
  }
  if (quote.discountRate === 0.08) {
    return "You unlocked 8% bulk discount ??";
  }
  if (quote.bestValue) {
    const needed = 16 - quote.trackCount;
    return `You unlocked 10% bulk discount ??. Add ${needed} more ${pluralizeTrack(needed)} to unlock 15% discount`;
  }
  if (quote.discountRate === 0.10) {
    return "You unlocked 10% bulk discount ??";
  }
  return "You unlocked 15% bulk discount ??";
}

function normalizePlatformName(value: string) {
  return value.trim().toLowerCase();
}

export function hasUgcPlatforms(platforms: string[]) {
  const selected = new Set(platforms.map(normalizePlatformName).filter(Boolean));
  return socialPlatforms.some((platform) => selected.has(normalizePlatformName(platform.name)));
}

export function getUgcAddonPrice(platforms: string[], plan?: SubscriptionPlan) {
  if (plan && plan !== "one_time") {
    return 0;
  }
  return hasUgcPlatforms(platforms) ? UGC_ADDON_PRICE : 0;
}

export function getYoutubeContentIdAddonPrice(_plan?: SubscriptionPlan, enabled?: boolean, accessStatus?: string | null, yearlyPlusEntitled = false) {
  return contentIdRequestFee(Boolean(enabled), normalizeContentIdAccessStatus(accessStatus), yearlyPlusEntitled);
}

export type DistributionCheckoutQuote = {
  version: 1;
  plan: "one_time";
  paymentModel: "one_time";
  releaseId: number;
  reviewMetadataHash: string;
  trackCount: number;
  releaseType: string;
  platforms: string[];
  youtubeContentIdEnabled: boolean;
  youtubeContentIdAccessStatus?: string | null;
  contentIdIncludedByYearlyPlus: boolean;
  currency: "INR";
  basePrice: number;
  bulkDiscount: number;
  ugcAddon: number;
  youtubeContentIdAddon: number;
  firstReleaseDiscount: number;
  subtotal: number;
  creditsUsed: number;
  payable: number;
  promotionCode: "FIRST_RELEASE_FREE" | null;
  issuedAt: string;
  beatSinglePackage?: boolean;
};

/** Server-owned immutable price breakdown for a saved single-release draft. */
export function createDistributionCheckoutQuote(input: {
  releaseId: number;
  reviewMetadataHash: string;
  trackCount: number;
  releaseType: string;
  platforms: string[];
  youtubeContentIdEnabled: boolean;
  youtubeContentIdAccessStatus?: string | null;
  yearlyPlusEntitled?: boolean;
  firstReleaseOffer: boolean;
  beatSinglePackage?: boolean;
  useHymnCredits: boolean;
  availableCredits: number;
}): DistributionCheckoutQuote {
  const trackPricing = input.beatSinglePackage && !input.firstReleaseOffer
    ? (() => { if (input.trackCount !== 1 || input.releaseType !== 'single') throw Error('The beat-linked package covers one single track.'); return {...getTrackPricingQuote(1),basePrice:BEAT_SINGLE_PRICE,finalPrice:BEAT_SINGLE_PRICE,discountAmount:0}; })()
    : getTrackPricingQuote(input.trackCount);
  const ugcAddon = getUgcAddonPrice(input.platforms, "one_time");
  const youtubeContentIdAddon = getYoutubeContentIdAddonPrice("one_time", input.youtubeContentIdEnabled, input.youtubeContentIdAccessStatus, input.yearlyPlusEntitled);
  const firstReleaseDiscount = input.firstReleaseOffer
    ? Math.min(FIRST_RELEASE_BASE_DISCOUNT, trackPricing.finalPrice)
    : 0;
  const subtotal = Math.max(0, trackPricing.finalPrice + ugcAddon + youtubeContentIdAddon - firstReleaseDiscount);
  const creditsUsed = input.useHymnCredits ? Math.min(Math.max(0, Math.floor(input.availableCredits)), subtotal) : 0;
  return {
    version: 1,
    ...(input.beatSinglePackage && !input.firstReleaseOffer ? {beatSinglePackage:true} : {}),
    plan: "one_time",
    paymentModel: "one_time",
    releaseId: input.releaseId,
    reviewMetadataHash: input.reviewMetadataHash,
    trackCount: input.trackCount,
    releaseType: input.releaseType,
    platforms: input.platforms,
    youtubeContentIdEnabled: input.youtubeContentIdEnabled,
    contentIdIncludedByYearlyPlus: Boolean(input.yearlyPlusEntitled && input.youtubeContentIdEnabled),
    currency: "INR",
    basePrice: trackPricing.basePrice,
    bulkDiscount: trackPricing.discountAmount,
    ugcAddon,
    youtubeContentIdAddon,
    firstReleaseDiscount,
    subtotal,
    creditsUsed,
    payable: subtotal - creditsUsed,
    promotionCode: input.firstReleaseOffer ? "FIRST_RELEASE_FREE" : null,
    issuedAt: new Date().toISOString()
  };
}
