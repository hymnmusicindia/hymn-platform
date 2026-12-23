import assert from 'node:assert/strict';
import type { ArtistCard, Prisma } from '@prisma/client';
import { prepareArtistProfileUpdate } from '../lib/artist-profile-provider-update';
import { queueNightlyPlans, deliverNightlyPlans } from '../lib/team/nightly-plan';

async function main() {
  const card = { id: 90, artistName: 'Example Artist', direNoteArtistId: '1001', spotifyProfileUrl: null, spotifyArtistId: null, appleMusicProfileUrl: null, appleArtistId: null, instagramUrl: 'https://instagram.com/example', youtubeUrl: null } as ArtistCard;
  const next = { ...card, spotifyProfileUrl: 'https://open.spotify.com/artist/0123456789ABCDEFGHIJKL' };
  let shared = 0;
  let pending = false;
  const logs: Array<Record<string, any>> = [];
  const tx = {
    $executeRaw: async () => undefined,
    artistCard: { count: async () => shared },
    releaseArtistIdentity: { count: async () => 0 },
    direNoteLog: {
      findFirst: async () => pending ? { id: 5 } : null,
      create: async ({ data }: { data: Record<string, any> }) => { logs.push(data); return { id: logs.length }; },
    },
  } as unknown as Prisma.TransactionClient;
  assert.equal(await prepareArtistProfileUpdate(tx, card, next), 1);
  assert.deepEqual(logs[0].requestPayloadRedacted.payload, { artist_id: 1001, spotify_url: next.spotifyProfileUrl });
  assert.equal(logs[0].responseJson.state, 'unconfirmed');
  shared = 1;
  assert.equal(await prepareArtistProfileUpdate(tx, card, next), null);
  assert.equal(logs[1].responseJson.state, 'not_sent');
  shared = 0;
  assert.equal(await prepareArtistProfileUpdate(tx, card, { ...card, instagramUrl: null }), null);
  assert.equal(logs[2].responseJson.state, 'not_sent');
  pending = true;
  await assert.rejects(prepareArtistProfileUpdate(tx, card, next), /earlier artist update/);
  await assert.rejects(prepareArtistProfileUpdate(tx, { ...card, direNoteArtistId: null }, next), /earlier artist update/);
  pending = false;
  assert.equal(await prepareArtistProfileUpdate(tx, { ...card, direNoteArtistId: null }, next), null);
  const noQueries = new Proxy({}, { get() { throw new Error('Retired nightly mail must not query data.'); } });
  assert.deepEqual(await queueNightlyPlans(new Date(), noQueries as never), { queued: 0 });
  assert.equal((await deliverNightlyPlans(new Date(), async () => { throw Error('Must not send'); }, noQueries as never)).enabled, false);
  console.log('PASS artist edit claims, changed fields, shared ID review, unsupported clearing, uncertain-write guard, new card isolation and retired nightly mail. No network requests.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
