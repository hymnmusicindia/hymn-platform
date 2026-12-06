import 'server-only';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recommendPlaylists } from '@/lib/playlist-recommendations';
import { PLAYLIST_CATALOGUE_STATUSES, reviewFeeMinor } from '@/lib/playlist-review-domain';
import { releasePlaylistRecommendationEmail } from './templates/release-playlist-recommendations';
import { getEmailClient, getEmailConfig } from './email-client';

export const RECOMMENDATION_TEMPLATE = 'release_playlist_recommendations';
const CHANNEL = 'release_recommendations';
const LAUNCH = Date.parse('2026-12-05T18:30:00Z');
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const recommendationEventKey = (releaseId: number) => `release:${releaseId}:${RECOMMENDATION_TEMPLATE}:email`;
export function selectedPlaylist(metadata: unknown) {
  const meta = object(metadata);
  return [meta, object(meta.formData)].some(data => ['playlistIds', 'selectedPlaylists', 'playlistCuration', 'playlistReview'].some(key => {
    const value = data[key];
    return value === true || Array.isArray(value) && value.length > 0 || typeof value === 'number' && value > 0
      || typeof value === 'string' && Boolean(value.trim()) && !['none', 'false', 'no', '0', '[]', 'null'].includes(value.trim().toLowerCase())
      || typeof value === 'object' && value !== null && !Array.isArray(value) && object(value).selected !== false && object(value).enabled !== false && Object.keys(value).length > 0;
  }));
}

/** Read-only, re-run immediately before SMTP: never use a stored eligibility decision. */
export async function previewReleasePlaylistRecommendation(releaseId: number, db: PrismaClient = prisma) {
  const release = await db.release.findUnique({ where: { id: releaseId }, include: { user: { select: { id: true, email: true, name: true, status: true } }, tracks: { select: { id: true, title: true } } } });
  if (!release || release.archivedAt || release.user.status !== 'ACTIVE' || !PLAYLIST_CATALOGUE_STATUSES.includes(release.status as typeof PLAYLIST_CATALOGUE_STATUSES[number]) || !release.tracks.length) return { eligible: false as const, reason: 'Release or account is not eligible.' };
  const suppressed = await db.newsletterSubscriber.findFirst({ where: { email: { equals: release.user.email.trim(), mode: 'insensitive' }, OR: [{ status: 'unsubscribed' }, { unsubscribedAt: { not: null } }] }, select: { id: true } });
  if (suppressed) return { eligible: false as const, reason: 'Promotional email opt-out.' };
  if (selectedPlaylist(release.metadata)) return { eligible: false as const, reason: 'Playlist selection already recorded.' };
  const [checkout, legacyRequest] = await Promise.all([
    db.auditLog.findFirst({ where: { actorId: release.userId, entity: 'playlist_review', action: 'PLAYLIST_REVIEW_CHECKOUT_CREATED', OR: [{ metadata: { path: ['releaseId'], equals: release.id } }, ...release.tracks.map(track => ({ metadata: { path: ['trackId'], equals: track.id } }))] }, select: { id: true } }),
    db.playlistReviewRequest.findFirst({ where: { customerId: release.userId, trackTitle: { in: [release.title, ...release.tracks.map(track => track.title)], mode: 'insensitive' } }, select: { id: true } })
  ]);
  if (checkout || legacyRequest) return { eligible: false as const, reason: 'A playlist review was already selected for this release.' };
  const listings = await db.playlistReviewListing.findMany({ where: { status: 'APPROVED', isHymn: true, OR: [{ ownerId: null }, { ownerId: { not: release.userId } }] } });
  const active = listings.length ? await db.playlistReviewRequest.groupBy({ by: ['listingId'], where: { listingId: { in: listings.map(row => row.id) }, OR: [{ status: { in: ['IN_REVIEW', 'WAITING_FOR_RELEASE', 'WAITING_FOR_LINK'] } }, { status: 'AWAITING_PAYMENT', createdAt: { gt: new Date(Date.now() - 30 * 60000) } }] }, _count: { _all: true } }) : [];
  const counts = new Map(active.map(row => [row.listingId, row._count._all]));
  const meta = object(release.metadata), form = object(meta.formData);
  const picks = recommendPlaylists(listings.filter(row => (counts.get(row.id) ?? 0) < row.capacity), { genre: release.genre, mood: String(meta.mood ?? form.mood ?? ''), releaseType: release.releaseType }, { requireMatch: true })
    .filter((row): row is typeof row & { image: string } => Boolean(row.image))
    .map(row => ({ id: row.id, name: row.name, image: row.image, reason: row.reason, feeMinor: reviewFeeMinor(row.isHymn, row.feeMinor, true) }));
  if (!picks.length) return { eligible: false as const, reason: 'No matching playlist currently accepts reviews.' };
  const email = releasePlaylistRecommendationEmail({ userId: release.userId, userName: release.user.name, releaseId: release.id, title: release.title, artistName: release.artistName, genre: release.genre, picks });
  return { eligible: true as const, releaseId: release.id, userId: release.userId, to: release.user.email, picks, email };
}

type Sender = NonNullable<ReturnType<typeof getEmailClient>>['emails']['send'];
/** Separate from the transactional release outbox: upsell failures cannot change receipt outcomes. */
export async function processReleasePlaylistRecommendations(options: { releaseIds?: number[]; limit?: number; send?: Sender; db?: PrismaClient } = {}) {
  const config = getEmailConfig();
  if (process.env.RELEASE_RECOMMENDATIONS_ENABLED === 'false' || !config.enabled && !options.send) return { enabled: false, sent: 0, failed: 0, cancelled: 0 };
  const db = options.db ?? prisma, limit = Math.max(1, Math.min(5, options.limit ?? 2));
  const since = new Date(Math.max(LAUNCH, Date.now() - 7 * 86400000));
  const candidates = await db.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT DISTINCT rel.id FROM email_logs receipt JOIN releases rel ON receipt.entity_id = rel.id::text AND receipt.user_id = rel.user_id
    WHERE receipt.entity_type = 'release' AND receipt.template = 'release_submitted' AND receipt.status = 'sent'
      AND receipt.created_at >= ${since} AND rel.archived_at IS NULL AND rel.status::text IN (${Prisma.join([...PLAYLIST_CATALOGUE_STATUSES])})
      ${options.releaseIds ? Prisma.sql`AND rel.id IN (${Prisma.join(options.releaseIds.length ? options.releaseIds : [-1])})` : Prisma.empty}
      AND NOT EXISTS (SELECT 1 FROM email_logs existing WHERE existing.event_key = 'release:' || rel.id::text || ':release_playlist_recommendations:email')
    ORDER BY rel.id ASC LIMIT ${limit}`);
  for (const candidate of candidates) {
    const preview = await previewReleasePlaylistRecommendation(candidate.id, db);
    await db.emailLog.upsert({ where: { eventKey: recommendationEventKey(candidate.id) }, update: {}, create: {
      eventKey: recommendationEventKey(candidate.id), template: RECOMMENDATION_TEMPLATE, entityType: 'release', entityId: String(candidate.id), provider: 'smtp',
      userId: preview.eligible ? preview.userId : null, toEmail: preview.eligible ? preview.to : '', subject: preview.eligible ? preview.email.subject : 'Release recommendations not sent',
      status: preview.eligible ? 'pending' : 'cancelled', errorMessage: preview.eligible ? null : preview.reason, payload: { channel: CHANNEL }
    } });
  }
  const scope = { template: RECOMMENDATION_TEMPLATE, ...(options.releaseIds ? { entityId: { in: options.releaseIds.map(String) } } : {}) };
  const interrupted = await db.emailLog.findMany({ where: { ...scope, status: 'sending' }, take: 50, select: { id: true, payload: true } });
  const stale = interrupted.filter(row => !Number.isFinite(Date.parse(String(object(row.payload).claimedAt))) || Date.parse(String(object(row.payload).claimedAt)) < Date.now() - 600000).map(row => row.id);
  if (stale.length) await db.emailLog.updateMany({ where: { id: { in: stale }, status: 'sending' }, data: { status: 'review', errorMessage: 'Interrupted SMTP outcome; confirm provider acceptance before retrying.' } });
  const jobs = await db.emailLog.findMany({ where: { ...scope, status: 'pending' }, orderBy: { id: 'asc' }, take: 20 });
  let sent = 0, failed = 0, cancelled = 0, processed = 0;
  const deadline = Date.now() + 20000;
  for (const job of jobs) {
    if (processed >= limit || Date.now() >= deadline) break;
    if (Date.parse(String(object(job.payload).nextAttemptAt)) > Date.now()) continue;
    if (!(await db.emailLog.updateMany({ where: { id: job.id, status: 'pending' }, data: { status: 'sending', payload: { channel: CHANNEL, claimedAt: new Date().toISOString() } } })).count) continue;
    processed++;
    let accepted = false;
    let transportAttempted = false;
    let evidence: Prisma.InputJsonObject = { channel: CHANNEL, claimedAt: new Date().toISOString() };
    let providerMessageId: string | null = null;
    try {
      const preview = await previewReleasePlaylistRecommendation(Number(job.entityId), db);
      if (!preview.eligible || preview.userId !== job.userId || preview.to.toLowerCase() !== job.toEmail.toLowerCase()) {
        await db.emailLog.update({ where: { id: job.id }, data: { status: 'cancelled', errorMessage: preview.eligible ? 'Recipient changed before delivery.' : preview.reason } }); cancelled++; continue;
      }
      evidence = { ...evidence, html: preview.email.html, text: preview.email.text, listingIds: preview.picks.map(pick => pick.id), feesMinor: preview.picks.map(pick => pick.feeMinor) };
      await db.emailLog.update({ where: { id: job.id }, data: { subject: preview.email.subject, payload: evidence } });
      transportAttempted = true;
      const result = await (options.send ?? getEmailClient({ timeoutMs: 8000 })!.emails.send)({ from: config.from, to: preview.to, replyTo: config.replyTo, ...preview.email });
      if (result.error) throw new Error(result.error.message);
      accepted = true;
      providerMessageId = result.data?.id ?? null;
      await db.emailLog.update({ where: { id: job.id }, data: { status: 'sent', sentAt: new Date(), providerMessageId: result.data?.id ?? null, errorMessage: null } }); sent++;
    } catch (error) {
      const failure = error as { code?: string; command?: string };
      const retry = job.retryCount + 1;
      const safe = !accepted && (!transportAttempted || ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(failure.code ?? '') || failure.code === 'ETIMEDOUT' && failure.command === 'CONN');
      await db.emailLog.update({ where: { id: job.id }, data: { status: safe && retry <= 3 ? 'pending' : 'review', retryCount: retry, ...(accepted ? { providerMessageId } : {}), errorMessage: safe ? transportAttempted ? 'SMTP connection unavailable; bounded retry scheduled.' : 'Eligibility preparation unavailable; bounded retry scheduled before any SMTP attempt.' : 'Delivery outcome needs review; no automatic resend.', payload: { ...evidence, smtpAccepted: accepted, nextAttemptAt: new Date(Date.now() + 60000 * 2 ** retry).toISOString() } } }); failed++;
    }
  }
  return { enabled: true, sent, failed, cancelled, processed };
}
