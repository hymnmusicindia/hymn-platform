import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { distributionPlanCards, findDistributionPlan, getReleaseRoyaltyCommissionPercent } from "../lib/distribution-plans";
import { getDistributionRoyaltyCommissionPercent } from "../lib/distribution-plans";
import { calculateRoyaltyCommission, royaltyCommissionPercentFromReleaseMetadata } from "../lib/royalty-commission";
import { SUBSCRIPTION_POLICIES } from "../lib/subscription-billing";
import { createDistributionCheckoutQuote, getTrackPricingQuote, getUgcAddonPrice, getYoutubeContentIdAddonPrice } from "../lib/distribution-pricing";
import { calculateFirstReleasePrice } from "../lib/first-release-promotion";
import { getDistributionPricing } from "../lib/distribution-db";
import { isValidYoutubeChannelUrl, shouldAutoSelectContentId } from "../lib/content-id-access";

const expected = { one_time: 99, half_yearly: 699, yearly: 1099, yearly_plus: 1999 } as const;

for (const [plan, price] of Object.entries(expected)) {
  assert.equal(findDistributionPlan(plan as keyof typeof expected).price, price, `${plan} must use the published INR price.`);
}
assert.equal(distributionPlanCards.length, 4);
const royaltyRates = { one_time: 10, half_yearly: 5, yearly: 0, yearly_plus: 0 } as const;
for (const [plan, rate] of Object.entries(royaltyRates)) {
  assert.equal(findDistributionPlan(plan as keyof typeof royaltyRates).royaltyCommissionPercent, rate, `${plan} must display its lifetime royalty share.`);
  assert.equal(getDistributionRoyaltyCommissionPercent(plan), rate, `${plan} backend commission must match the displayed plan rate.`);
  assert.equal(royaltyCommissionPercentFromReleaseMetadata({ distributionPlan: plan }), rate, `${plan} metadata must map to its plan rate.`);
}
assert.equal(getDistributionRoyaltyCommissionPercent("basic"), 5, "Legacy Half-Yearly alias must retain the matching rate.");
assert.equal(getDistributionRoyaltyCommissionPercent("pro"), 0, "Legacy Yearly alias must retain the matching rate.");
assert.equal(getDistributionRoyaltyCommissionPercent("elite"), 0, "Legacy Yearly+ alias must retain the matching rate.");
assert.equal(royaltyCommissionPercentFromReleaseMetadata({ distributionPlan: "one_time", royaltyCommissionPercent: 0 }), 0, "A saved release rate must remain authoritative if its account plan changes.");
assert.equal(royaltyCommissionPercentFromReleaseMetadata({ royaltyPlanSnapshot: "one_time", distributionPlan: "yearly" }), 10, "A one-time release keeps its original rate after the account switches to yearly.");
assert.equal(royaltyCommissionPercentFromReleaseMetadata({ royaltyPlanSnapshot: "half_yearly", distributionPlan: "yearly" }), 5, "A half-yearly release keeps its original rate after the account switches to yearly.");
assert.equal(royaltyCommissionPercentFromReleaseMetadata({ royaltyPlanSnapshot: "yearly", distributionPlan: "one_time" }), 0, "A yearly release keeps its original rate if the mutable plan field changes.");
assert.equal(getReleaseRoyaltyCommissionPercent({ royaltyCommissionPercent: null, distributionPlan: "half_yearly" }), 5, "Missing snapshots must fall back to the saved plan.");
const oneTimeRoyalty = calculateRoyaltyCommission(new Prisma.Decimal("100.000000"), 10);
assert.equal(oneTimeRoyalty.commissionAmount.toFixed(6), "10.000000");
assert.equal(oneTimeRoyalty.artistAmount.toFixed(6), "90.000000");
const halfYearlyRoyalty = calculateRoyaltyCommission(new Prisma.Decimal("100.000000"), 5);
assert.equal(halfYearlyRoyalty.commissionAmount.toFixed(6), "5.000000");
assert.equal(halfYearlyRoyalty.artistAmount.toFixed(6), "95.000000");
const yearlyRoyalty = calculateRoyaltyCommission(new Prisma.Decimal("100.000000"), 0);
assert.equal(yearlyRoyalty.commissionAmount.toFixed(6), "0.000000");
assert.equal(yearlyRoyalty.artistAmount.toFixed(6), "100.000000");
const reversedRoyalty = calculateRoyaltyCommission(new Prisma.Decimal("-100.000000"), 10);
assert.equal(reversedRoyalty.commissionAmount.toFixed(6), "-10.000000", "Negative distributor adjustments reverse HYMN's proportional share too.");
assert.equal(reversedRoyalty.artistAmount.toFixed(6), "-90.000000");
assert.equal(SUBSCRIPTION_POLICIES.half_yearly.amount, expected.half_yearly * 100);
assert.equal(SUBSCRIPTION_POLICIES.yearly.amount, expected.yearly * 100);
assert.equal(SUBSCRIPTION_POLICIES.yearly_plus.amount, expected.yearly_plus * 100);
assert.equal(findDistributionPlan("yearly").price, findDistributionPlan("half_yearly").price * 2 - 299, "Annual savings must derive from configured prices.");
const ugcPlatforms = ["Spotify", "Instagram / Facebook", "TikTok"];
assert.equal(getUgcAddonPrice(ugcPlatforms, "one_time"), 50, "UGC fee is separate from Content ID pricing.");
assert.equal(getYoutubeContentIdAddonPrice("one_time", true), 250, "Non-Yearly+ Content ID requests use the one-time ₹250 fee.");
assert.equal(getYoutubeContentIdAddonPrice("yearly", true), 250, "Yearly subscribers do not receive the Yearly+ Content ID waiver.");
assert.equal(getYoutubeContentIdAddonPrice("half_yearly", true), 250, "Half-Yearly subscribers do not receive the Yearly+ Content ID waiver.");
assert.equal(getYoutubeContentIdAddonPrice("yearly_plus", true), 250, "A selected plan alone does not grant the Yearly+ waiver.");
assert.equal(getYoutubeContentIdAddonPrice("one_time", true, "none", true), 0, "An active Yearly+ entitlement waives the Content ID request fee.");
assert.equal(getYoutubeContentIdAddonPrice("one_time", true, "pending"), 0, "A pending account request must not be charged again.");
assert.equal(getYoutubeContentIdAddonPrice("one_time", true, "approved"), 0, "Approved account access must not be charged again.");
assert.equal(getYoutubeContentIdAddonPrice("one_time", true, "declined"), 250, "A declined non-Yearly+ account may submit and pay for a new request.");
assert.equal(getYoutubeContentIdAddonPrice("one_time", true, "declined", true), 0, "A declined Yearly+ account may resubmit without a separate fee.");
assert.equal(getYoutubeContentIdAddonPrice("one_time", false), 0);
assert.equal(shouldAutoSelectContentId({ status: "approved", platforms: ["YouTube Music"], contentType: "Original/Exclusive Licensed" }), true, "Approved users should automatically include eligible YouTube Music releases.");
assert.equal(shouldAutoSelectContentId({ status: "pending", platforms: ["YouTube Music"], contentType: "Original/Exclusive Licensed" }), false, "Pending requests must not activate Content ID.");
assert.equal(shouldAutoSelectContentId({ status: "approved", platforms: ["YouTube Music"], contentType: "Cover" }), false, "Ineligible content must not activate Content ID.");
assert.equal(shouldAutoSelectContentId({ status: "approved", platforms: ["Spotify"], contentType: "Original/Exclusive Licensed" }), false, "Content ID must only auto-select for YouTube Music.");
assert.equal(isValidYoutubeChannelUrl("https://www.youtube.com/@hymn"), true);
assert.equal(isValidYoutubeChannelUrl("http://www.youtube.com/@hymn"), false, "Channel links must use HTTPS.");
assert.equal(isValidYoutubeChannelUrl("https://example.com/@hymn"), false);
assert.equal(isValidYoutubeChannelUrl("https://youtu.be/track"), false, "Video links are not channel URLs.");
assert.equal(getTrackPricingQuote(1).finalPrice + getUgcAddonPrice(ugcPlatforms, "one_time"), 149);
assert.equal(getDistributionPricing("one_time", 1, "single", ugcPlatforms, { youtubeContentIdEnabled: false }), 149, "Server price must exclude Content ID when it is not selected.");
assert.equal(getDistributionPricing("one_time", 1, "single", ugcPlatforms, { youtubeContentIdEnabled: true }), 399, "Server price must include both distinct optional add-ons only when Content ID is selected.");
assert.equal(getDistributionPricing("one_time", 1, "single", ugcPlatforms, { youtubeContentIdEnabled: true, yearlyPlusEntitled: true }), 149, "An active Yearly+ entitlement waives Content ID but not the separate UGC fee.");
assert.equal(getDistributionPricing("one_time", 1, "single", ugcPlatforms, { youtubeContentIdEnabled: true, youtubeContentIdAccessStatus: "pending" }), 149, "Pending Content ID access must not be charged or activated again.");
assert.equal(getDistributionPricing("one_time", 1, "single", ugcPlatforms, { youtubeContentIdEnabled: true, youtubeContentIdAccessStatus: "approved" }), 149, "Approved Content ID access must not incur another request fee.");
assert.equal(calculateFirstReleasePrice({ plan: "one_time", releaseType: "single", trackCount: 1, normalAmount: 99 + 50 }).finalAmount, 50, "First-release pricing should waive the single's base fee and leave UGC payable.");
assert.equal(calculateFirstReleasePrice({ plan: "one_time", releaseType: "single", trackCount: 1, normalAmount: 99 + 50 + 250 }).finalAmount, 300, "Opted-in Content ID remains additional after the base fee is waived.");

const quote = (input: Partial<Parameters<typeof createDistributionCheckoutQuote>[0]> = {}) => createDistributionCheckoutQuote({
  releaseId: 12,
  reviewMetadataHash: "review-hash",
  trackCount: 1,
  releaseType: "single",
  platforms: ["Spotify"],
  youtubeContentIdEnabled: false,
  firstReleaseOffer: false,
  useHymnCredits: false,
  availableCredits: 0,
  ...input
});
for (const trackCount of [1, 5, 6, 11, 12, 15, 16, 20]) {
  const standard = quote({ trackCount });
  const expectedBase = getTrackPricingQuote(trackCount).finalPrice;
  assert.equal(standard.subtotal, expectedBase, `Standard quote must use bulk pricing at ${trackCount} tracks.`);
  assert.equal(standard.payable, expectedBase);
  assert.equal(quote({ trackCount, firstReleaseOffer: true }).firstReleaseDiscount, Math.min(99, expectedBase), `Offer may discount only up to ₹99 at ${trackCount} tracks.`);
}
for (const platforms of [[], ["Spotify"], ["Instagram / Facebook"], ["TikTok"], ["Spotify", "YouTube Music"], ["Instagram / Facebook", "TikTok"]]) {
  const hasUgc = hasUgcPlatformsForTest(platforms);
  const standard = quote({ platforms });
  assert.equal(standard.ugcAddon, hasUgc ? 50 : 0, `UGC pricing must match selected platforms: ${platforms.join(",") || "none"}.`);
  assert.equal(quote({ platforms, firstReleaseOffer: true }).payable, (hasUgc ? 50 : 0), "First-release offer must leave the optional UGC fee payable for a single.");
}
for (const youtubeContentIdEnabled of [false, true]) {
  const amount = youtubeContentIdEnabled ? 250 : 0;
  assert.equal(quote({ youtubeContentIdEnabled }).youtubeContentIdAddon, amount);
  assert.equal(quote({ youtubeContentIdEnabled, firstReleaseOffer: true }).payable, amount, "First-release offer must leave opted-in Content ID payable.");
  assert.equal(quote({ youtubeContentIdEnabled, firstReleaseOffer: true, platforms: ["TikTok"] }).payable, amount + 50, "First-release offer must leave both optional add-ons payable.");
}
const yearlyPlusQuote = quote({ youtubeContentIdEnabled: true, yearlyPlusEntitled: true });
assert.equal(yearlyPlusQuote.youtubeContentIdAddon, 0, "Yearly+ requests have no separate access fee.");
assert.equal(yearlyPlusQuote.contentIdIncludedByYearlyPlus, true, "The saved quote records the Yearly+ waiver for server verification.");
for (const [availableCredits, expectedUsed] of [[0, 0], [1, 1], [49, 49], [50, 50], [51, 50], [-5, 0], [49.9, 49]] as const) {
  const creditQuote = quote({ firstReleaseOffer: true, platforms: ["TikTok"], useHymnCredits: true, availableCredits });
  assert.equal(creditQuote.creditsUsed, expectedUsed, `Credits must cap at eligible subtotal (available ${availableCredits}).`);
  assert.equal(creditQuote.payable, 50 - expectedUsed);
}
assert.equal(quote({ firstReleaseOffer: true, useHymnCredits: true, availableCredits: 99 }).payable, 0, "Credits can cover the remaining eligible subtotal after base discount.");
assert.equal(quote({ firstReleaseOffer: true, useHymnCredits: false, availableCredits: 1000 }).payable, 0, "Credits must not apply unless the customer opts in.");

function hasUgcPlatformsForTest(platforms: string[]) {
  return getUgcAddonPrice(platforms, "one_time") === 50;
}

console.log("Distribution pricing configuration is centralized and consistent with checkout policy.");
