import { requireUser } from '@/lib/access';
import { prisma } from '@/lib/prisma';
export const dynamic = 'force-dynamic';
export async function GET() {
  const access = await requireUser(); if ('error' in access) return access.error;
  const userId = access.user.id;
  try {
    const [releases, purchases, payouts, orders, projects] = await Promise.all([
      prisma.release.findMany({ where: { archivedAt: null, OR: [{ ownerUserId: userId }, { ownerUserId: null, userId, releaseSource: { not: 'ADMIN_MANUAL' } }] }, orderBy: { updatedAt: 'desc' }, take: 200, select: { id: true, title: true, artistName: true, upc: true, tracks: { select: { id: true, title: true, trackNumber: true }, orderBy: { trackNumber: 'asc' } } } }),
      prisma.beatPurchase.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, beat: { select: { title: true } } } }),
      prisma.payoutRequest.findMany({ where: { userId }, orderBy: { requestedAt: 'desc' }, take: 100, select: { id: true, status: true } }),
      prisma.checkoutOrder.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, productId: true, paymentStatus: true } }),
      prisma.studioServiceOrder.findMany({ where: { customerId: userId }, orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, projectTitle: true, status: true } })
    ]);
    return Response.json({ releases: releases.map(row => ({ id: row.id, label: `${row.title} · ${row.artistName}`, tracks: row.tracks, upc: row.upc })), purchases: purchases.map(row => ({ id: row.id, label: `${row.beat.title} · Purchase #${row.id}` })), payouts: payouts.map(row => ({ id: row.id, label: `Payout #${row.id} · ${row.status}` })), orders: orders.map(row => ({ id: row.id, label: `${row.productId} · Order #${row.id}` })), projects: projects.map(row => ({ id: row.id, label: `${row.projectTitle} · ${row.status.replaceAll('_', ' ')}` })), bounded: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return Response.json({ error: 'Your records could not be loaded. You can retry or describe the reference in your request.' }, { status: 503 }); }
}
