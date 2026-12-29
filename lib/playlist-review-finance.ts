import type { Prisma } from '@prisma/client';
/** Legacy reviews retain the original full curator payout; new quotes record their split. */
export async function playlistCuratorAmounts(tx: Pick<Prisma.TransactionClient, 'auditLog'>, rows: { id: number; amountMinor: number }[]) {
  const events = await tx.auditLog.findMany({ where: { action: 'PLAYLIST_REVIEW_CHECKOUT_CREATED', entity: 'playlist_review', entityId: { in: rows.map(row => String(row.id)) } }, select: { entityId: true, metadata: true } });
  return new Map(rows.map(row => { const saved = events.find(event => event.entityId === String(row.id))?.metadata as { curatorMinor?: number } | undefined; return [row.id, typeof saved?.curatorMinor === 'number' ? saved.curatorMinor : row.amountMinor]; }));
}
