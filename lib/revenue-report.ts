export type RevenueChannel = "Subscriptions" | "Distribution" | "Beat Store" | "Studio" | "Royalty fees" | "Payout fees" | "Playlist reviews" | "Marketplace promotions";
export type RevenueFunding = "payment" | "subscription" | "credits" | "hybrid" | "free" | "ledger";
export const revenueFundingLabels: Record<RevenueFunding, string> = { payment: "Payments", subscription: "Subscription", credits: "Credits", hybrid: "Credits + payment", free: "Free release", ledger: "Commission allocation" };
export type RevenueEntry = {
  id: string; channel: RevenueChannel; date: string; receipt: number; hymn: number | null;
  currency: string; reference: string; customer: string; evidence: "gateway" | "merchant_confirmation" | "ledger";
  funding?: RevenueFunding; creditsUsed?: number;
  userId?: number; customerName?: string; customerEmail?: string; customerAvatar?: string | null;
  service?: string; sourceHref?: string;
};

export function revenuePaymentLabel(row: RevenueEntry) {
  if (row.receipt < 0) return "Adjustment";
  if (row.receipt > 0) return row.evidence === "merchant_confirmation" ? "Manually confirmed" : "Paid";
  const funding = revenueFunding(row);
  return funding === "subscription" ? "Plan covered" : funding === "credits" ? "Credits used" : funding === "free" ? "No charge" : "Commission";
}

/** Uses stable account IDs, never email/name guesses; independent of visible period filters. */
export function customerRevenueSummary(entries: RevenueEntry[], userId: number) {
  const rows = entries.filter(row => row.userId === userId);
  const currencies = [...new Set(rows.map(row => row.currency))].map(currency => {
    const items = rows.filter(row => row.currency === currency);
    return { currency, amount: items.reduce((sum, row) => sum + row.receipt, 0), manual: items.filter(row => row.evidence === "merchant_confirmation").reduce((sum, row) => sum + row.receipt, 0) };
  });
  const payments = rows.filter(row => row.receipt > 0).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return { currencies, paymentCount: payments.length, firstPayment: payments[0]?.date ?? null, lastPayment: payments.at(-1)?.date ?? null,
    services: revenueChannels.map(channel => ({ channel, amount: rows.filter(row => row.channel === channel && row.currency === "INR").reduce((sum, row) => sum + row.receipt, 0) })).filter(row => row.amount !== 0) };
}
export function revenueFunding(row: RevenueEntry): RevenueFunding {
  return row.funding ?? (row.evidence === "ledger" ? "ledger" : row.channel === "Subscriptions" ? "subscription" : "payment");
}
export function distributionFunding(row: { amount: number; creditsUsed?: number; razorpayOrderId: string }): RevenueFunding {
  if ((row.creditsUsed ?? 0) > 0 || /^(credit_distribution_|credits_)/.test(row.razorpayOrderId)) return row.amount > 0 ? "hybrid" : "credits";
  if (row.amount === 0 && /^(sub_entitlement_|subscription_)/.test(row.razorpayOrderId)) return "subscription";
  return row.amount > 0 ? "payment" : "free";
}
export const revenueChannels: RevenueChannel[] = ["Subscriptions", "Distribution", "Beat Store", "Studio", "Royalty fees", "Payout fees", "Playlist reviews", "Marketplace promotions"];

/** Amounts are INR rupees. Gross collections and the platform's share are different measures. */
export function summarizeRevenue(entries: RevenueEntry[]) {
  const inr = entries.filter(row => row.currency === "INR");
  const channels = revenueChannels.map(channel => ({ channel, receipts: inr.filter(row => row.channel === channel).reduce((sum, row) => sum + row.receipt, 0), hymn: inr.filter(row => row.channel === channel).reduce((sum, row) => sum + (row.hymn ?? 0), 0) }));
  return {
    receipts: inr.reduce((sum, row) => sum + row.receipt, 0),
    hymn: inr.reduce((sum, row) => sum + (row.hymn ?? 0), 0),
    merchantConfirmed: inr.filter(row => row.evidence === "merchant_confirmation").reduce((sum, row) => sum + row.receipt, 0),
    unallocated: inr.filter(row => row.hymn === null).reduce((sum, row) => sum + row.receipt, 0),
    channels, otherCurrencies: [...new Set(entries.filter(row => row.currency !== "INR").map(row => row.currency))]
  };
}

export function monthlyRevenue(entries: RevenueEntry[]) {
  const months = new Map<string, { month: string; receipts: number; hymn: number }>();
  for (const row of entries.filter(row => row.currency === "INR")) {
    // ISO keys keep months in chronological order across years.
    const parts = new Intl.DateTimeFormat("en", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" }).formatToParts(new Date(row.date));
    const key = `${parts.find(p => p.type === "year")?.value}-${parts.find(p => p.type === "month")?.value}`;
    const current = months.get(key) ?? { month: key, receipts: 0, hymn: 0 };
    current.receipts += row.receipt; current.hymn += row.hymn ?? 0; months.set(key, current);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}
