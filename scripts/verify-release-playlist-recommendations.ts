import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { selectedPlaylist, previewReleasePlaylistRecommendation as preview, processReleasePlaylistRecommendations as processMail, recommendationEventKey, RECOMMENDATION_TEMPLATE } from '../lib/email/release-playlist-recommendations';
import { releasePlaylistRecommendationEmail } from '../lib/email/templates/release-playlist-recommendations';
import { accountUnsubscribeUserId } from '../lib/registered-user-campaign';

async function main() {
  assert.match(process.env.DATABASE_URL ?? '', /@127\.0\.0\.1:\d+\/playlist_fixture$/, 'An isolated playlist database is required.');
  process.env.JWT_SECRET = 'playlist-recommendation-fixture-secret-not-for-production';
  process.env.EMAIL_ENABLED = 'false';
  const user = await prisma.user.create({ data: { googleId: randomUUID(), name: 'Recommendation artist', email: 'recommendations@fixture.invalid' } });
  const listings = await prisma.playlistReviewListing.findMany({ where: { isHymn: true } });
  for (const row of listings) await prisma.playlistReviewListing.update({ where: { id: row.id }, data: { status: 'APPROVED', capacity: 100 } });
  const create = async (title = randomUUID()) => {
    const release = await prisma.release.create({ data: { userId: user.id, title, artistName: 'Actual artist', genre: 'Pop', releaseType: 'single', releaseDate: new Date(), status: 'UNDER_REVIEW', metadata: { mood: 'Chill' }, tracks: { create: { title } } }, include: { tracks: true } });
    await prisma.emailLog.create({ data: { eventKey: `fixture:${randomUUID()}`, template: 'release_submitted', entityType: 'release', entityId: String(release.id), userId: user.id, toEmail: user.email, subject: 'Receipt', status: 'sent' } });
    return release;
  };
  const pending = async (releaseId: number, toEmail = user.email) => prisma.emailLog.create({ data: { eventKey: recommendationEventKey(releaseId), template: RECOMMENDATION_TEMPLATE, entityType: 'release', entityId: String(releaseId), userId: user.id, toEmail, subject: 'Pending recommendation', status: 'pending', payload: { channel: 'release_recommendations' } } });
  let attempts = 0;
  const send = async () => { attempts++; await new Promise(resolve => setTimeout(resolve, 10)); return { data: { id: `fixture-${attempts}` }, error: null }; };
  const run = (releaseId: number) => processMail({ releaseIds: [releaseId], send });
  for (const metadata of [null, {}, { playlistIds: [] }, { playlistReview: false }, { playlistCuration: { selected: false } }, { formData: { playlistCuration: 'none' } }]) assert.equal(selectedPlaylist(metadata), false);
  for (const metadata of [{ playlistIds: [1] }, { playlistReview: true }, { playlistCuration: '3' }, { formData: { selectedPlaylists: [2] } }]) assert.equal(selectedPlaylist(metadata), true);

  const email = releasePlaylistRecommendationEmail({ userId: user.id, userName: '<img onerror=bad>', releaseId: 123, title: '<script>Title</script>', artistName: 'DireNote Artist', genre: 'Hip-Hop', picks: [{ id: 1, name: 'One & Two', image: '1', reason: '<script>Reason</script>', feeMinor: 7500 }, { id: 2, name: 'Three', image: '3', reason: 'Pop', feeMinor: 5000 }] });
  assert.match(email.subject, /₹50/); assert.match(email.html, /hymn-music-logo-white\.png/); assert.match(email.html, /One &amp; Two playlist cover/);
  assert.ok(email.html.includes('&lt;script&gt;Title&lt;/script&gt;')); assert.ok(!email.html.includes('<script>'));
  assert.match(email.html, /playlistId=1/); assert.match(email.html, /releaseId=123/); assert.match(email.text, /not guaranteed/);
  assert.match(email.text, /\/beat-store/); assert.ok(!email.html.includes('This transactional message'));
  const unsubscribe = email.text.match(/Unsubscribe from promotional emails: (\S+)/)?.[1]; assert.ok(unsubscribe);
  assert.equal(accountUnsubscribeUserId(new URL(unsubscribe).searchParams.get('token')!), user.id);
  assert.throws(() => releasePlaylistRecommendationEmail({ userId: 1, userName: '', releaseId: 1, title: '', artistName: '', genre: '', picks: [] }));

  const release = await create();
  const first = await preview(release.id); assert.ok(first.eligible); assert.equal(first.picks[0].name, 'Dusk Till Dawn'); assert.ok(first.picks.every(pick => pick.feeMinor === 5000));
  await assert.rejects(prisma.playlistReviewListing.updateMany({ where: { isHymn: true }, data: { feeMinor: 9900 } }), /constraint/, 'The database also enforces HYMN review pricing.');
  const priced = await preview(release.id); assert.ok(priced.eligible); assert.ok(priced.picks.every(pick => pick.feeMinor === 5000), 'Use the verified HYMN catalogue price, just as checkout does.');
  for (const status of ['DRAFT', 'REJECTED', 'TAKEN_DOWN', 'ARCHIVED'] as const) { await prisma.release.update({ where: { id: release.id }, data: { status } }); assert.equal((await preview(release.id)).eligible, false); }
  await prisma.release.update({ where: { id: release.id }, data: { status: 'UNDER_REVIEW', archivedAt: new Date() } }); assert.equal((await preview(release.id)).eligible, false);
  await prisma.release.update({ where: { id: release.id }, data: { archivedAt: null } });
  await prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } }); assert.equal((await preview(release.id)).eligible, false);
  await prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE' } });
  const optout = await prisma.newsletterSubscriber.create({ data: { email: user.email.toUpperCase(), status: 'unsubscribed', unsubscribeToken: randomUUID() } });
  assert.equal((await preview(release.id)).eligible, false); await prisma.newsletterSubscriber.delete({ where: { id: optout.id } });
  await prisma.release.update({ where: { id: release.id }, data: { metadata: { selectedPlaylists: [1] } } }); assert.equal((await preview(release.id)).eligible, false);
  await prisma.release.update({ where: { id: release.id }, data: { metadata: { mood: 'Chill' } } });
  const occupant = await prisma.user.create({ data: { googleId: randomUUID(), email: 'occupied-playlists@fixture.invalid', name: 'Other artist' } });
  const occupiedIds: number[] = [];
  for (const listing of listings) {
    await prisma.playlistReviewListing.update({ where: { id: listing.id }, data: { capacity: 1 } });
    occupiedIds.push((await prisma.playlistReviewRequest.create({ data: { requestKey: randomUUID(), listingId: listing.id, customerId: occupant.id, trackTitle: 'Other track', artistName: 'Other artist', trackUrl: '', pitch: 'Fixture capacity reservation', termsVersion: 'fixture', status: 'WAITING_FOR_RELEASE', amountMinor: 5000 } })).id);
  }
  assert.equal((await preview(release.id)).eligible, false, 'Full queues are not recommended.');
  await prisma.playlistReviewRequest.deleteMany({ where: { id: { in: occupiedIds } } });
  await prisma.playlistReviewListing.updateMany({ where: { isHymn: true }, data: { capacity: 100 } });
  await prisma.release.update({ where: { id: release.id }, data: { genre: 'Unmatched fixture genre', releaseType: 'album', metadata: {} } }); assert.equal((await preview(release.id)).eligible, false);
  await prisma.release.update({ where: { id: release.id }, data: { genre: 'Pop', releaseType: 'single', metadata: { mood: 'Chill' } } });
  const a = await prisma.auditLog.create({ data: { actorId: user.id, actorType: 'user', entity: 'playlist_review', entityId: 'fixture', action: 'PLAYLIST_REVIEW_CHECKOUT_CREATED', metadata: { releaseId: release.id } } });
  assert.equal((await preview(release.id)).eligible, false); await prisma.auditLog.delete({ where: { id: a.id } });
  const oldReview = await prisma.playlistReviewRequest.create({ data: { requestKey: randomUUID(), listingId: listings[0].id, customerId: user.id, trackTitle: release.title, artistName: 'Actual artist', trackUrl: '', pitch: 'Fixture chosen review', termsVersion: 'fixture', amountMinor: 5000 } });
  assert.equal((await preview(release.id)).eligible, false); await prisma.playlistReviewRequest.delete({ where: { id: oldReview.id } });

  process.env.RELEASE_RECOMMENDATIONS_ENABLED = 'false'; assert.equal((await run(release.id)).enabled, false); assert.equal(attempts, 0); delete process.env.RELEASE_RECOMMENDATIONS_ENABLED;
  assert.equal((await processMail({ releaseIds: [release.id] })).enabled, false, 'SMTP-disabled execution is inert.');
  const results = await Promise.all(Array.from({ length: 6 }, () => run(release.id)));
  assert.equal(results.reduce((total, result) => total + result.sent, 0), 1); assert.equal(attempts, 1);
  await run(release.id); assert.equal(attempts, 1, 'Repeated processing never resends a sent recommendation.');
  assert.equal(await prisma.emailLog.count({ where: { eventKey: recommendationEventKey(release.id) } }), 1);
  const unsent = await create();
  await prisma.emailLog.updateMany({ where: { entityId: String(unsent.id), template: 'release_submitted' }, data: { status: 'pending' } });
  await run(unsent.id); assert.equal(await prisma.emailLog.count({ where: { eventKey: recommendationEventKey(unsent.id) } }), 0, 'Recommendations wait until the submission receipt is sent.');

  const retryRelease = await create();
  const refusal = Object.assign(new Error('Fixture connection refusal'), { code: 'ECONNREFUSED' });
  await processMail({ releaseIds: [retryRelease.id], send: async () => { throw refusal; } });
  let row = await prisma.emailLog.findUniqueOrThrow({ where: { eventKey: recommendationEventKey(retryRelease.id) } }); assert.equal(row.status, 'pending'); assert.equal(row.retryCount, 1);
  const before = attempts; await run(retryRelease.id); assert.equal(attempts, before, 'Connection retry respects backoff.');
  await prisma.emailLog.update({ where: { id: row.id }, data: { payload: { ...(row.payload as object), nextAttemptAt: new Date(0).toISOString() } } });
  await run(retryRelease.id); assert.equal(attempts, before + 1);

  const uncertain = await create();
  await processMail({ releaseIds: [uncertain.id], send: async () => { throw Object.assign(new Error('Fixture DATA timeout'), { code: 'ETIMEDOUT', command: 'DATA' }); } });
  row = await prisma.emailLog.findUniqueOrThrow({ where: { eventKey: recommendationEventKey(uncertain.id) } }); assert.equal(row.status, 'review'); assert.ok((row.payload as Record<string, unknown>).html);
  const beforeUncertain = attempts; await run(uncertain.id); assert.equal(attempts, beforeUncertain);
  assert.equal((await prisma.emailLog.findFirstOrThrow({ where: { template: 'release_submitted', entityId: String(uncertain.id) } })).status, 'sent', 'Marketing failure cannot change a submission receipt.');

  const preparation = await create(); const preparationJob = await pending(preparation.id); let failPreparation = true;
  const preparationDb = new Proxy(prisma, { get(target, key) {
    if (key === 'release') return new Proxy(target.release, { get(delegate, field) {
      if (field === 'findUnique') return async (args: Parameters<typeof prisma.release.findUnique>[0]) => {
        if (failPreparation) { failPreparation = false; throw Object.assign(new Error('Fixture pre-SMTP database timeout'), { code: 'P2028' }); }
        return delegate.findUnique(args);
      };
      return Reflect.get(delegate, field);
    } });
    const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
  } });
  const beforePreparation = attempts;
  await processMail({ db: preparationDb, releaseIds: [preparation.id], send });
  const prepared = await prisma.emailLog.findUniqueOrThrow({ where: { id: preparationJob.id } });
  assert.equal(prepared.status, 'pending'); assert.equal(attempts, beforePreparation, 'Preparation failure happens before any SMTP call.');
  await prisma.emailLog.update({ where: { id: prepared.id }, data: { payload: { ...(prepared.payload as object), nextAttemptAt: new Date(0).toISOString() } } });
  await run(preparation.id); assert.equal(attempts, beforePreparation + 1);

  const changed = await create(); await pending(changed.id, 'old-recipient@fixture.invalid');
  assert.equal((await run(changed.id)).cancelled, 1);
  const opted = await create(); await pending(opted.id);
  await prisma.newsletterSubscriber.create({ data: { email: user.email, status: 'unsubscribed', unsubscribeToken: randomUUID() } });
  assert.equal((await run(opted.id)).cancelled, 1, 'Opt-out after queuing is checked before SMTP.');
  await prisma.newsletterSubscriber.delete({ where: { email: user.email } });
  const selected = await create(); await pending(selected.id);
  await prisma.auditLog.create({ data: { actorId: user.id, actorType: 'user', entity: 'playlist_review', entityId: 'fixture', action: 'PLAYLIST_REVIEW_CHECKOUT_CREATED', metadata: { trackId: selected.tracks[0].id } } });
  assert.equal((await run(selected.id)).cancelled, 1, 'A selection made after queuing suppresses the email.');
  const staleRelease = await create(); const stale = await pending(staleRelease.id);
  await prisma.emailLog.update({ where: { id: stale.id }, data: { status: 'sending', payload: { claimedAt: new Date().toISOString() } } });
  await run(staleRelease.id); assert.equal((await prisma.emailLog.findUniqueOrThrow({ where: { id: stale.id } })).status, 'sending', 'An active worker claim is not interrupted.');
  await prisma.emailLog.update({ where: { id: stale.id }, data: { status: 'sending', payload: { claimedAt: new Date(Date.now() - 700000).toISOString() } } });
  await run(staleRelease.id); assert.equal((await prisma.emailLog.findUniqueOrThrow({ where: { id: stale.id } })).status, 'review');

  const acceptedRelease = await create(); let failFinalization = true;
  const intercepted = new Proxy(prisma, { get(target, key) {
    if (key === 'emailLog') return new Proxy(target.emailLog, { get(delegate, field) {
      if (field === 'update') return async (args: Parameters<typeof prisma.emailLog.update>[0]) => {
        if (args.data.status === 'sent' && failFinalization) { failFinalization = false; throw new Error('Fixture finalization failure'); }
        return delegate.update(args);
      };
      return Reflect.get(delegate, field);
    } });
    const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
  } });
  await processMail({ db: intercepted, releaseIds: [acceptedRelease.id], send });
  const accepted = await prisma.emailLog.findUniqueOrThrow({ where: { eventKey: recommendationEventKey(acceptedRelease.id) } });
  assert.equal(accepted.status, 'review'); assert.ok(accepted.providerMessageId); assert.equal((accepted.payload as Record<string, unknown>).smtpAccepted, true);
  const afterAcceptance = attempts; await run(acceptedRelease.id); assert.equal(attempts, afterAcceptance, 'Accepted SMTP is never automatically retried after a database-finalization failure.');

  for (const listing of listings) await prisma.playlistReviewListing.update({ where: { id: listing.id }, data: { capacity: listing.capacity, feeMinor: listing.feeMinor, status: listing.status } });
  console.log('PASS release recommendation integration: truthful price/minimum, logo/covers, escaped content, signed unsubscribe, relevance, availability, account/status guards, selections, opt-outs, concurrent/repeated delivery, safe retry, uncertain SMTP, stale claims, recipient changes and post-acceptance persistence failure. No live email or payment used.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
