import 'server-only';
import { prisma } from './prisma';
import { subscriptionHasEntitlement } from './subscription-billing';
import type { AdminPermissionKey } from './access';

/** Finance may inspect account identity; catalogue/support data retain their own permission gates. */
export async function revenueCustomerContext(userId: number, permissions: AdminPermissionKey[]) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: {
    id: true, name: true, email: true, avatar: true, status: true, role: true, createdAt: true,
    subscription: { select: { plan: true, planName: true, status: true, expiryDate: true, currentPeriodEnd: true, cancelAtPeriodEnd: true, releasesUsed: true, releaseLimit: true } }
  } });
  if (!user) return null;
  const catalogue = permissions.includes('releases.read'), services = permissions.includes('services.manage');
  const owned = { archivedAt: null, OR: [{ ownerUserId: userId }, { ownerUserId: null, userId, releaseSource: { not: 'ADMIN_MANUAL' as const } }] };
  const [groups, releases, openSupport, studioProjects] = await Promise.all([
    catalogue ? prisma.release.groupBy({ by: ['status'], where: owned, _count: { _all: true } }) : [],
    catalogue ? prisma.release.findMany({ where: owned, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: 5, select: { id: true, title: true, artistName: true, status: true, artworkUrl: true, updatedAt: true } }) : [],
    services ? prisma.supportTicket.count({ where: { userId, status: { notIn: ['RESOLVED', 'CLOSED'] } } }) : null,
    services ? prisma.studioServiceOrder.count({ where: { customerId: userId } }) : null
  ]);
  const counts = Object.fromEntries(groups.map(row => [row.status, row._count._all]));
  return {
    user: { id: user.id, name: user.name, email: user.email, avatar: user.avatar, status: user.status, role: user.role, createdAt: user.createdAt },
    subscription: user.subscription ? { ...user.subscription, entitled: subscriptionHasEntitlement(user.subscription) } : null,
    catalogue: catalogue ? { total: groups.reduce((sum, row) => sum + row._count._all, 0), live: counts.LIVE || 0, drafts: counts.DRAFT || 0,
      inReview: ['SUBMITTED', 'IN_QUEUE', 'IN_QC_QUEUE', 'UNDER_REVIEW', 'RESUBMITTED'].reduce((sum, status) => sum + (counts[status] || 0), 0),
      changesRequested: (counts.CHANGES_REQUESTED || 0) + (counts.DISTRIBUTOR_CHANGES_REQUIRED || 0), rejected: counts.REJECTED || 0, counts, releases } : null,
    openSupport, studioProjects, links: { user: permissions.includes('users.read') ? `/admin?tab=users&userId=${userId}` : null }, generatedAt: new Date().toISOString()
  };
}
