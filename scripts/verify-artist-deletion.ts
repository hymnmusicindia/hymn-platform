import assert from 'node:assert/strict';
import { prisma } from '../lib/prisma';
import { createArtistProfile, deleteArtistProfile } from '../lib/db';
import { releaseArtistProfiles } from '../lib/release-artist-verification';
import { withoutDeletedArtist } from '../lib/deleted-artist-selection';

async function main() {
  const target = new URL(process.env.DATABASE_URL!);
  assert.equal(target.hostname, '127.0.0.1'); assert.equal(target.port, '55449');
  assert.match(target.pathname, /^\/artist_archive_\d+$/);
  const key = Date.now();
  const user = await prisma.user.create({ data: { name: 'Deletion fixture', email: `delete-${key}@example.test`, googleId: `delete-${key}` } });
  const card = await prisma.artistCard.create({ data: { userId: user.id, artistName: 'Verve', instagramUrl: '@verve', direNoteArtistId: 'old-provider-id' } });
  const makeRelease = (status: 'LIVE' | 'DRAFT') => prisma.release.create({ data: { userId: user.id, title: status, artistName: 'Verve', artistProfileId: card.id, status, genre: 'Pop', releaseType: 'single', releaseDate: new Date('2027-04-01'), tracks: { create: { title: status, primaryArtist: 'Verve', trackNumber: 1, metadata: { artistProfileIds: [card.id], metadata: { artistProfileIds: [card.id] } } } } }, include: { tracks: true } });
  const live = await makeRelease('LIVE'), draft = await makeRelease('DRAFT');
  await prisma.externalIdentifierHistory.create({ data: { artistCardId: card.id, provider: 'direnote', identifierType: 'artist_id', canonicalValue: 'old-provider-id', source: 'fixture' } });
  assert.equal(await deleteArtistProfile(user.id + 99999, card.id), false, 'Other accounts cannot delete the card');
  assert.equal(await deleteArtistProfile(user.id, card.id), true);
  assert.equal(await prisma.artistCard.findUnique({ where: { id: card.id } }), null, 'The card is physically deleted');
  const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'ARTIST_PROFILE_DELETED', entityId: String(card.id) } });
  assert.equal((audit.previousValue as { artistName: string }).artistName, 'Verve');
  assert.equal(await prisma.externalIdentifierHistory.count({ where: { canonicalValue: 'old-provider-id', artistCardId: null } }), 1);
  const history = await prisma.releaseArtistIdentity.findUniqueOrThrow({ where: { releaseId_artistCardId: { releaseId: live.id, artistCardId: card.id } } });
  assert.equal(history.providerArtistId, 'old-provider-id');
  assert.deepEqual((await prisma.track.findUniqueOrThrow({ where: { id: live.tracks[0].id } })).metadata, live.tracks[0].metadata, 'Live metadata remains historical evidence');
  const updated = await prisma.track.findUniqueOrThrow({ where: { id: draft.tracks[0].id } });
  assert.deepEqual(updated.metadata, { artistProfileIds: [], metadata: { artistProfileIds: [] } });
  assert.equal(updated.primaryArtist, 'Verve', 'Deleting a card does not rename credited artists');
  assert.equal((await releaseArtistProfiles(live.id, []))[0].name, 'Verve', 'Historical delivery works after card deletion');
  const replacement = await createArtistProfile({ userId: user.id, name: 'Verve', isLinked: false, instagramUrl: '@verve' });
  assert.notEqual(replacement.id, card.id);
  assert.equal(await deleteArtistProfile(user.id, card.id), false);
  assert.deepEqual(withoutDeletedArtist({ featuredArtistProfileIds: [card.id, replacement.id], remixerProfileIds: [replacement.id], notes: 'keep' }, card.id), { featuredArtistProfileIds: [replacement.id], remixerProfileIds: [replacement.id], notes: 'keep' });
  console.log('PASS physical artist deletion, ownership checks, audit and identifier evidence, durable release identity, draft cleanup, unchanged credits, same-name recreation.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
