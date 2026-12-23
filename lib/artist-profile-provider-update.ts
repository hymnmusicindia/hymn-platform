import 'server-only';
import { randomUUID } from 'node:crypto';
import type { ArtistCard, Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { artistIdentityFingerprint } from './release-artist-verification';
import { direNoteV24Schemas } from './direnote/v24-contract';
import { requestDireNoteV24 } from './direnote/v24-client';
import { getDireNoteArtistInformation, redactDireNoteDiagnostic } from './direnote';
import { confirmsDireNoteIdentityChange } from './direnote/v24-reconciliation';
import { reserveDireNoteRequest, enforceDireNoteResponseLimit } from './direnote-rate-limit';

type Identity = Pick<ArtistCard, 'artistName' | 'spotifyProfileUrl' | 'spotifyArtistId' | 'appleMusicProfileUrl' | 'appleArtistId' | 'instagramUrl' | 'youtubeUrl'>;

// Called under the card lock, in the same transaction as the local edit.
export async function prepareArtistProfileUpdate(tx: Prisma.TransactionClient, card: ArtistCard, next: Identity) {
  const outstanding = await tx.direNoteLog.findFirst({ where: { action: 'v24_update_artist', AND: [
    { requestPayloadRedacted: { path: ['artistCardId'], equals: card.id } },
    { responseJson: { path: ['state'], equals: 'unconfirmed' } },
  ] } });
  if (outstanding) throw new Error('An earlier artist update needs HYMN review before another profile edit.');
  if (!card.direNoteArtistId) return null;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(81422027)`;
  const resource = `artist:${card.direNoteArtistId}`;
  const pending = await tx.direNoteLog.findFirst({ where: { action: 'v24_update_artist', AND: [
    { requestPayloadRedacted: { path: ['resource'], equals: resource } },
    { responseJson: { path: ['state'], equals: 'unconfirmed' } },
  ] } });
  if (pending) throw new Error('An earlier artist update needs HYMN review before another profile edit.');
  const payload: Record<string, string | number | null> = { artist_id: Number(card.direNoteArtistId) };
  for (const [field, key] of [ ['artistName', 'name'], ['spotifyProfileUrl', 'spotify_url'], ['appleMusicProfileUrl', 'apple_url'], ['instagramUrl', 'instagram_url'], ['youtubeUrl', 'youtube_url'] ] as const) {
    if ((card[field] || null) !== (next[field] || null)) payload[key] = next[field] || null;
  }
  if (Object.keys(payload).length === 1) return null;
  const shared = await tx.artistCard.count({ where: { id: { not: card.id }, direNoteArtistId: card.direNoteArtistId } });
  const history = await tx.releaseArtistIdentity.count({ where: { artistCardId: { not: card.id }, providerArtistId: card.direNoteArtistId } });
  const parsed = direNoteV24Schemas.update_artist.safeParse(payload);
  const blocked = shared > 0 || history > 0 || !parsed.success;
  const log = await tx.direNoteLog.create({ data: {
    action: 'v24_update_artist', success: false,
    requestPayloadRedacted: { operationId: randomUUID(), resource, cacheKey: JSON.stringify(payload), payload, source: 'artist_profile_edit', artistCardId: card.id, fingerprint: artistIdentityFingerprint(next) },
    responseJson: { state: blocked ? 'not_sent' : 'unconfirmed' },
    errorMessage: blocked ? 'HYMN mapping review required: shared artist identity or unsupported profile change.' : 'Profile edit saved; provider update awaits confirmation.',
  } });
  return blocked ? null : log.id;
}

// Only the caller that created the audit claim dispatches it. Never replay an
// uncertain write; the existing admin reconciliation tools can check its result.
export async function sendArtistProfileUpdate(auditId: number) {
  let dispatched = false;
  try {
    const log = await prisma.direNoteLog.findUniqueOrThrow({ where: { id: auditId } });
    const request = log.requestPayloadRedacted as { payload: Record<string, string | number | null>; artistCardId: number; fingerprint: string };
    const current = await prisma.artistCard.findUnique({ where: { id: request.artistCardId } });
    if (!current || current.archivedAt || current.direNoteArtistId || artistIdentityFingerprint(current) !== request.fingerprint) throw new Error('The artist changed before dispatch.');
    await reserveDireNoteRequest('update_artist', null, null);
    dispatched = true;
    const result = await requestDireNoteV24('update_artist', request.payload, { timeoutMs: 10000 });
    await enforceDireNoteResponseLimit(result);
    if (!result.success) {
      const rejected = [400, 401, 403, 404, 409, 422, 429].includes(result.httpStatus ?? 0);
      await prisma.direNoteLog.update({ where: { id: auditId }, data: { httpStatus: result.httpStatus, responseJson: { state: rejected ? 'rejected' : 'unconfirmed', provider: redactDireNoteDiagnostic(result.data ?? null) } as Prisma.InputJsonValue, errorMessage: 'Artist update was not confirmed. HYMN mapping review is required.' } });
      return;
    }
    await reserveDireNoteRequest('artist_information', null, null);
    const proof = await getDireNoteArtistInformation(String(request.payload.artist_id), { timeoutMs: 10000 });
    await enforceDireNoteResponseLimit(proof);
    if (!proof.success || !confirmsDireNoteIdentityChange('update_artist', request.payload, proof.data as Record<string, unknown>)) throw new Error('Artist update awaits verification.');
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(81422030, ${request.artistCardId}::integer)`;
      const card = await tx.artistCard.findUnique({ where: { id: request.artistCardId } });
      if (card && !card.archivedAt && !card.direNoteArtistId && artistIdentityFingerprint(card) === request.fingerprint) {
        await tx.artistCard.update({ where: { id: card.id }, data: { direNoteArtistId: String(request.payload.artist_id), direNoteLastSyncedAt: new Date() } });
      }
      await tx.direNoteLog.update({ where: { id: auditId }, data: { success: true, httpStatus: result.httpStatus, responseJson: { state: 'confirmed', provider: redactDireNoteDiagnostic(proof.data) } as Prisma.InputJsonValue, errorMessage: null } });
    });
  } catch {
    await prisma.direNoteLog.update({ where: { id: auditId }, data: { responseJson: { state: dispatched ? 'unconfirmed' : 'not_sent' }, errorMessage: 'Artist update requires HYMN review. No automatic resend will occur.' } }).catch(() => undefined);
  }
}
