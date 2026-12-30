import { playlistCuratorAmounts } from './playlist-review-finance';
import { prisma } from "@/lib/prisma";
import type { RevenueEntry } from "@/lib/revenue-report";
import { distributionFunding } from "@/lib/revenue-report";
import type { SubscriptionRevenueRow } from "@/lib/subscription-revenue";
import type { DistributionOrder, Order } from "@/lib/types";

export async function listPlatformRevenue(distribution: DistributionOrder[], orders: Order[], subscriptions: SubscriptionRevenueRow[]): Promise<RevenueEntry[]> {
  const entries: RevenueEntry[] = [];
  const seen = new Set<string>();
  const add = (entry: RevenueEntry, payment?: string | null) => { if (payment && seen.has(payment)) return; if (payment) seen.add(payment); entries.push(entry); };
  // Subscription amounts are stored in paise; order and commission amounts are rupees.
  for (const row of subscriptions.filter(row => row.status === "captured" || row.status === "merchant_confirmed")) add({ id: row.id, channel: "Subscriptions", date: row.createdAt, receipt: row.amountMinor / 100, hymn: row.amountMinor / 100, currency: row.currency, reference: row.reference, customer: row.email, userId: row.userId, service: row.plan, evidence: row.verification }, row.verification === "gateway" ? row.reference : null);
  for (const row of distribution.filter(row => row.paymentStatus === "paid")) add({ id: `distribution:${row.id}`, channel: "Distribution", date: row.createdAt, receipt: row.amount, hymn: row.amount, currency: "INR", reference: row.razorpayPaymentId || row.razorpayOrderId, customer: `User #${row.userId}`, userId: row.userId, service: row.plan, sourceHref: row.releaseId ? `/admin?tab=releases&releaseId=${row.releaseId}` : undefined, evidence: row.amount > 0 ? "gateway" : "ledger", funding: distributionFunding(row), creditsUsed: row.creditsUsed }, row.razorpayPaymentId);
  if (!process.env.DATABASE_URL) {
    for (const row of orders.filter(row => row.paymentStatus === "paid")) add({ id: `commerce:${row.id}`, channel: "Beat Store", date: row.createdAt, receipt: row.amount, hymn: null, currency: "INR", reference: row.razorpayPaymentId || row.razorpayOrderId, customer: row.buyerEmail || `User #${row.userId}`, userId: row.userId, customerName: row.buyerName, service: row.items.map(item => item.beatTitle).filter(Boolean).join(", ") || row.productId || "Beat licence", evidence: "gateway" }, row.razorpayPaymentId);
    return entries;
  }
  const [sales, studioPayments, studioEarnings, royalties, royaltyCommissions, payoutFees] = await Promise.all([
    prisma.beatSale.findMany({ where: { status: "paid" }, select: { orderId: true, hymnCommissionAmount: true, refundedAmount: true, currency: true } }),
    prisma.studioPayment.findMany({ where: { capturedAt: { not: null } }, select: { id: true, orderId: true, amount: true, refundedAmount: true, currency: true, capturedAt: true, createdAt: true, razorpayPaymentId: true, razorpayOrderId: true, order: { select: { customerId: true, publicId: true, projectTitle: true } } } }),
    prisma.studioEarning.findMany({ where: { status: { notIn: ["REVERSED", "REFUNDED", "CANCELLED"] } }, select: { id: true, orderId: true, commissionAmount: true, reversedCommissionAmount: true, currency: true, createdAt: true, order: { select: { customerId: true, publicId: true, projectTitle: true } } } }),
    prisma.royaltyLineItem.findMany({ where: { hymnServiceFee: { not: 0 }, OR: [{ statementId: null }, { statement: { rolledBackAt: null } }] }, select: { id: true, hymnServiceFee: true, statementMonth: true, userId: true, statement: { select: { currency: true } }, allocations: { select: { currency: true }, take: 1 } } }),
    prisma.royaltyAllocation.findMany({ where: { commissionAmount: { not: 0 }, lineItem: { OR: [{ statementId: null }, { statement: { rolledBackAt: null } }] } }, select: { id: true, commissionAmount: true, currency: true, userId: true, lineItem: { select: { statementMonth: true, statement: { select: { currency: true } } } } } }),
    prisma.payoutRequest.findMany({ where: { status: "PAID", serviceFee: { gt: 0 } }, select: { id: true, serviceFee: true, currency: true, paidAt: true, requestedAt: true, userId: true } })
  ]);
  for (const row of orders.filter(row => row.paymentStatus === "paid")) {
    const allocated = sales.filter(sale => sale.orderId === row.id && sale.currency === "INR");
    // Partial refunds require the actual reversal ledger, never an inferred percentage.
    const hymn = allocated.length === row.items.length && allocated.length > 0 && allocated.every(sale => Number(sale.refundedAmount) === 0) ? allocated.reduce((sum, sale) => sum + Number(sale.hymnCommissionAmount), 0) : null;
    add({ id: `commerce:${row.id}`, channel: "Beat Store", date: row.createdAt, receipt: row.amount, hymn, currency: "INR", reference: row.razorpayPaymentId || row.razorpayOrderId, customer: row.buyerEmail || `User #${row.userId}`, userId: row.userId, customerName: row.buyerName, service: row.items.map(item => item.beatTitle).filter(Boolean).join(", ") || row.productId || "Beat licence", evidence: "gateway" }, row.razorpayPaymentId);
  }
  const playlistReviews = await prisma.playlistReviewRequest.findMany({ where: { paidAt: { not: null } }, include: { listing: true } });
  const curatorAmounts = await playlistCuratorAmounts(prisma, playlistReviews);
  for (const row of playlistReviews) {
    // Captured payment has a known contractual split even before review completion.
    // Curator withdrawal eligibility remains governed by review/dispute hold rules.
    const refunded = row.status === 'REFUNDED';
    add({ id: `playlist-review:${row.id}`, channel: 'Playlist reviews', date: row.paidAt!.toISOString(), receipt: refunded ? 0 : row.amountMinor / 100, hymn: refunded ? 0 : (row.listing.isHymn ? row.amountMinor : row.amountMinor - (curatorAmounts.get(row.id) || 0)) / 100, currency: 'INR', reference: row.razorpayPaymentId || `Review #${row.id}`, customer: `User #${row.customerId}`, userId: row.customerId, service: `${row.listing.name} · ${row.trackTitle}`, sourceHref: '/admin/playlist-reviews', evidence: 'gateway' }, row.razorpayPaymentId);
  }
  for (const row of studioPayments) add({ id: `studio-payment:${row.id}`, channel: "Studio", date: (row.capturedAt || row.createdAt).toISOString(), receipt: Number(row.amount.sub(row.refundedAmount)), hymn: studioEarnings.some(earning => earning.orderId === row.orderId && earning.currency === row.currency) ? 0 : null, currency: row.currency, reference: row.razorpayPaymentId || row.razorpayOrderId, customer: `Studio order #${row.orderId}`, userId: row.order.customerId, service: row.order.projectTitle, sourceHref: `/admin/studio/orders/${row.order.publicId}`, evidence: "gateway" }, row.razorpayPaymentId);
  for (const row of studioEarnings) entries.push({ id: `studio-earning:${row.id}`, channel: "Studio", date: row.createdAt.toISOString(), receipt: 0, hymn: Number(row.commissionAmount.sub(row.reversedCommissionAmount)), currency: row.currency, reference: `Studio earning #${row.id}`, customer: `Studio order #${row.orderId}`, userId: row.order.customerId, service: row.order.projectTitle, sourceHref: `/admin/studio/orders/${row.order.publicId}`, evidence: "ledger" });
  for (const row of royalties) entries.push({ id: `royalty-fee:${row.id}`, channel: "Royalty fees", date: row.statementMonth.toISOString(), receipt: 0, hymn: Number(row.hymnServiceFee), currency: row.statement?.currency || row.allocations[0]?.currency || "UNKNOWN", reference: `Royalty line #${row.id}`, customer: `User #${row.userId}`, userId: row.userId, evidence: "ledger" });
  for (const row of royaltyCommissions) entries.push({ id: `royalty-plan-share:${row.id}`, channel: "Royalty fees", date: row.lineItem.statementMonth.toISOString(), receipt: 0, hymn: Number(row.commissionAmount), currency: row.lineItem.statement?.currency || row.currency || "UNKNOWN", reference: `Royalty allocation #${row.id}`, customer: `User #${row.userId}`, userId: row.userId, evidence: "ledger" });
  for (const row of payoutFees) entries.push({ id: `payout-fee:${row.id}`, channel: "Payout fees", date: (row.paidAt || row.requestedAt).toISOString(), receipt: 0, hymn: Number(row.serviceFee), currency: row.currency, reference: `Payout #${row.id}`, customer: `User #${row.userId}`, userId: row.userId, evidence: "ledger" });
  const promotions=await prisma.marketplacePromotion.findMany({where:{paidAt:{not:null}},include:{beat:{select:{title:true}},listing:{select:{title:true}}}}).catch(error=>{if(error?.code==='P2021')return [];throw error;});
  for(const row of promotions){const receipt=(row.amountMinor-row.refundedMinor)/100;add({id:`marketplace-promotion:${row.id}`,channel:'Marketplace promotions',date:row.paidAt!.toISOString(),receipt,hymn:row.status==='PAYMENT_REVIEW'||row.status==='REFUND_PENDING'?null:receipt,currency:row.currency,reference:row.razorpayPaymentId||row.id,customer:`User #${row.userId}`,userId:row.userId,service:`${row.beat?.title||row.listing?.title||'Marketplace campaign'} - ${row.days} days`,sourceHref:'/admin/marketplace-promotions',evidence:'gateway'},row.razorpayPaymentId);}
  const identities = await prisma.user.findMany({ where: { id: { in: [...new Set(entries.flatMap(row => row.userId ? [row.userId] : []))] } }, select: { id: true, name: true, email: true, avatar: true } });
  const customers = new Map(identities.map(user => [user.id, user]));
  for (const entry of entries) {
    const user = entry.userId ? customers.get(entry.userId) : undefined;
    if (user) { entry.customerName = user.name; entry.customerEmail = user.email; entry.customerAvatar = user.avatar; }
  }
  return entries.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
