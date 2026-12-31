import type { DistributionPlan } from "@/lib/types";

export type DistributionPlanOption = Extract<DistributionPlan, "one_time" | "half_yearly" | "yearly" | "yearly_plus">;

export const distributionRoyaltyCommissionPercent = {
  one_time: 10,
  pay_per_release: 10,
  half_yearly: 5,
  basic: 5,
  yearly: 0,
  pro: 0,
  yearly_plus: 0,
  elite: 0
} as const;

export function getDistributionRoyaltyCommissionPercent(plan: unknown): number {
  if (typeof plan !== "string") return 0;
  return distributionRoyaltyCommissionPercent[plan.trim().toLowerCase() as keyof typeof distributionRoyaltyCommissionPercent] ?? 0;
}

export function normalizeDistributionPlan(plan: unknown): string | null {
  if (typeof plan !== "string") return null;
  const normalized = plan.trim().toLowerCase();
  if (["one_time", "pay_per_release"].includes(normalized)) return "one_time";
  if (["half_yearly", "basic"].includes(normalized)) return "half_yearly";
  if (["yearly", "pro"].includes(normalized)) return "yearly";
  if (["yearly_plus", "elite"].includes(normalized)) return "yearly_plus";
  return null;
}

export function getReleaseRoyaltyCommissionPercent(metadata: unknown, planFallback?: unknown): number {
  const values = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? metadata as Record<string, unknown>
    : {};
  const savedValue = values.royaltyCommissionPercent;
  const saved = typeof savedValue === "number" || typeof savedValue === "string" && savedValue.trim() !== ""
    ? Number(savedValue)
    : Number.NaN;
  if (Number.isInteger(saved) && saved >= 0 && saved <= 100) return saved;
  return getDistributionRoyaltyCommissionPercent(values.royaltyPlanSnapshot ?? values.distributionPlan ?? values.plan ?? values.paymentModel ?? planFallback);
}

export const QUICK_RELEASE_TIMING = "Quick release: typically 2–7 days after approval; store processing and holiday closures apply.";
export const YEARLY_PLUS_PITCH_COPY = "6 discounted playlist pitches per term: one per HYMN release. HYMN reviews 50% off; HYMN’s 20% share waived on independent reviews.";

export const distributionPlanCards = [
  {
    key: "one_time",
    title: "Quick Release",
    price: 99,
    cadence: "Per single release",
    tag: "Fast Start",
    description: "Perfect for one release. Includes QC, artwork check, and distributor handoff.",
    royaltyCommissionPercent: 10,
    cta: "Choose Quick Release",
    featureList: [
      QUICK_RELEASE_TIMING,
      "Single release submission",
      "5 artist profiles",
      "Metadata review",
      "Artwork and audio QC"
    ],
    featured: false,
    artistLimit: 5,
    label_editable: false
  },
  {
    key: "half_yearly",
    title: "6 Months",
    price: 699,
    cadence: "6 months",
    tag: "Subscription",
    description: "Built for artists who release often and want a clean, affordable subscription lane.",
    royaltyCommissionPercent: 5,
    cta: "Choose 6 Months",
    featureList: [
      QUICK_RELEASE_TIMING,
      "5 artist profiles",
      "Distribution to all stores",
      "Metadata, artwork, and audio review",
      "Release tracking dashboard",
      "Standard support turnaround"
    ],
    featured: false,
    artistLimit: 5,
    label_editable: false
  },
  {
    key: "yearly",
    title: "Annual",
    price: 1099,
    cadence: "12 months",
    tag: "For regular releases",
    description: "Made for active artists and labels who need the fullest feature set across the full year.",
    royaltyCommissionPercent: 0,
    cta: "Choose Annual",
    featureList: [
      QUICK_RELEASE_TIMING,
      "7 artist profiles",
      "Everything in Half-Yearly",
      "Faster support response",
      "Release planning guidance",
      "Save ₹299 versus two 6-month plans"
    ],
    featured: true,
    artistLimit: 7,
    label_editable: false
  },
  {
    key: "yearly_plus",
    title: "Yearly+ / Label",
    price: 1999,
    cadence: "12 months",
    tag: "Premium",
    description: "For serious producers and labels. Includes custom labels and the highest artist limits.",
    royaltyCommissionPercent: 0,
    cta: "Choose Yearly+ / Label",
    featureList: [
      QUICK_RELEASE_TIMING,
      "15 artist profiles",
      YEARLY_PLUS_PITCH_COPY,
      "Custom Label Name",
      "Everything in Yearly",
      "Custom branding on releases",
      "Priority support",
      "Early access to new features"
    ],
    featured: false,
    artistLimit: 15,
    label_editable: true
  }
] as const satisfies ReadonlyArray<{
  key: DistributionPlanOption;
  title: string;
  price: number;
  cadence: string;
  tag: string;
  description: string;
  royaltyCommissionPercent: number;
  cta: string;
  featureList: readonly string[];
  featured: boolean;
  artistLimit: number;
  label_editable: boolean;
}>;

export function findDistributionPlan(plan: DistributionPlanOption) {
  return distributionPlanCards.find((entry) => entry.key === plan) ?? distributionPlanCards[0];
}

// trigger vercel deploy

// vercel trigger 2
