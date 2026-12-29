export { yearlyPlusPitchPrice } from './playlist-review-domain';
import type { Prisma } from '@prisma/client';
import { subscriptionHasEntitlement } from './subscription-billing';

export const YEARLY_PLUS_PITCH_LIMIT = 6;
export async function yearlyPlusPitchAllowance(tx: Prisma.TransactionClient, userId: number) {
  const subscription = await tx.subscription.findUnique({ where: { userId } });
  const active = Boolean(subscription && ['yearly_plus', 'elite'].includes(subscription.plan) && subscriptionHasEntitlement(subscription));
  const termKey = active && subscription ? `${subscription.id}:${(subscription.currentPeriodStart || subscription.purchasedAt).toISOString()}` : null;
  if (!termKey) return { active: false, termKey: null, used: 0, remaining: 0, releaseIds: [] as number[] };
  const events = await tx.auditLog.findMany({ where: { actorId: userId, action: 'PLAYLIST_REVIEW_CHECKOUT_CREATED', metadata: { path: ['benefitTerm'], equals: termKey } }, select: { entityId: true, metadata: true } });
  const rows = await tx.playlistReviewRequest.findMany({ where: { id: { in: events.map(event => Number(event.entityId)) }, status: { not: 'REFUNDED' }, OR: [{ status: { not: 'REFUND_PENDING' } }, { paidAt: { not: null } }] }, select: { id: true } });
  const ids = new Set(rows.map(row => row.id));
  const releaseIds = events.filter(event => ids.has(Number(event.entityId))).map(event => Number((event.metadata as { releaseId: number }).releaseId));
  return { active, termKey, used: releaseIds.length, remaining: Math.max(0, YEARLY_PLUS_PITCH_LIMIT - releaseIds.length), releaseIds };
}
