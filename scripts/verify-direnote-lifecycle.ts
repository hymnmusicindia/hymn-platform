import { acceptCurrentPolicies, CURRENT_POLICY_REVISION } from "../lib/policy-agreement";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { redactDireNoteDiagnostic } from "../lib/direnote";
import { prisma } from "../lib/prisma";
import { buildDireNotePayloadForRelease, submitRelease } from "../lib/distribution-service";
import { hasCurrentManualQcEvidence } from '../lib/distribution-qc-evidence';
import { distributionPayloadIdentity } from "../lib/distribution-idempotency";
import { syncDireNoteRelease } from "../lib/direnote-service";
import { getDetailedReleaseById, updatePaidDistributionRelease, saveDraftDistributionRelease, updateDetailedReleaseStatus } from "../lib/distribution-db";
import { GET as cron } from "../app/api/cron/direnote-release-sync/route";
import { startDireNoteBrowser } from "./direnote-browser-fixture";
import { getDireNoteReleaseInformation } from "../lib/direnote/direnote-client";
import { ensureCurrentDireNoteAttempt } from "../lib/distribution-idempotency";
import { pollDireNoteIngestJobs } from "../lib/direnote-ingest-jobs";
import { assertDireNoteSchemaReady } from "../lib/direnote-schema-readiness";
import { validateReleaseForDireNote } from "../lib/direnote-readiness";
import { readTrackLanguage } from "../lib/track-language";
import { startCheckoutMock, verifySubmissionCheckout } from "./verify-submission-checkout";
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { localPrivateStorage } from '../lib/private-storage';
import { artistIdentityFingerprint, cardIdentity } from '../lib/release-artist-verification';

assert.match(process.env.DATABASE_URL ?? "", /^postgresql:\/\/fixture:fixture@127\.0\.0\.1:55439\/direnote_virtual/);
let mode = "pending";
let returnedArtist: { name: string; links: Record<string, string> } | undefined;
let ingests = 0;
let ingestStatusPolls = 0;
let qcRequests = 0;
const statusUpcs: string[] = [];
const ingestPayloads: Array<Record<string, any>> = [];
let browser: Awaited<ReturnType<typeof startDireNoteBrowser>> | undefined;
let checkoutMock: Awaited<ReturnType<typeof startCheckoutMock>> | undefined;
const oldUpc = "3473620313503";
const newUpc = "3473620313534";
const oldIsrcs = ["INDN22602442", "INDN22602443"];
const newIsrcs = ["INDN22602444", "INDN22602445"];
const remark = "TRACK 2 SEEMS LIKE AN INSTRUMENTAL. PLEASE SELECT RELEVANT TRACK LANGUAGE";
const server = createServer(async (request, response) => {
  let raw = "";
  for await (const chunk of request) raw += chunk;
  const body = JSON.parse(raw || "{}");
  assert.equal(body.pin, "fixture-pin");
  assert.equal(body.client_id, "fixture-client");
  response.setHeader("Content-Type", "application/json");
  if (request.url === "/ingest_content") {
    assert.equal(request.method, "POST");
    ingestPayloads.push(body);
    ingests++;
    if (body.albumname === "Magenta" && ingests === 2) {
      response.end(JSON.stringify({ success: true, upc: newUpc, release_id: `fixture-release-${ingests}`, tracks: newIsrcs.map((isrc, index) => ({ track_number: index + 1, track_name: `Track ${index + 1}`, isrc })) }));
      return;
    }
    if (body.albumname === "Transfer fixture") {
      response.statusCode = 202;
      response.end(JSON.stringify({ success: true, job_id: `fixture-job-${ingests}`, idempotency_key: body.idempotency_key, status: "queued", poll_after_seconds: 60 }));
      return;
    }
    response.end(JSON.stringify({ success: true, job_id: `fixture-job-${ingests}`, idempotency_key: body.idempotency_key, status: "queued", poll_after_seconds: 60 }));
    return;
  }
  if (request.url === "/ingest_status") {
    ingestStatusPolls++;
    assert(body.job_id || body.idempotency_key, "Status lookup must provide a provider job reference.");
    if (body.job_id === "fixture-job-3") {
      response.end(JSON.stringify({ success: true, job_id: body.job_id, status: "completed", result: { album_name: "Transfer fixture", upc_code: "3473620313541", track_count: 2, tracks: ["INDN22602446", "INDN22602447"].map((isrc, index) => ({ track_number: index + 1, track_name: `Track ${index + 1}`, isrc })) } }));
      return;
    }
    response.end(JSON.stringify({ success: true, job_id: body.job_id || `fixture-job-${ingestStatusPolls}`, status: "processing", progress: "Fixture is processing", attempts: 1, poll_after_seconds: 60 }));
    return;
  }
  if (request.url === "/check_qc_report") {
    qcRequests++;
    const qcIsrcs = body.upc === oldUpc ? oldIsrcs : newIsrcs;
    response.end(JSON.stringify({ success: true, upc_code: body.upc, tracks: [{ track_name: "Track 2", isrc: qcIsrcs[1], scanned: true, isrc_lookup: { success: false, message: "Please correct the recording details" } }, { track_name: "Track 1", isrc: qcIsrcs[0], scanned: true, acr: { matches: [] } }] }));
    return;
  }
  statusUpcs.push(body.upc);
  if (mode === "401" || mode === "500") {
    response.statusCode = Number(mode);
    response.end(JSON.stringify({ error: "fixture-pin fixture-client" }));
    return;
  }
  if (mode === "malformed") { response.end("not JSON"); return; }
  const ids = mode === "conflicting-isrc" ? ["INDN22609999", oldIsrcs[1]] : mode === "invalid-isrc" ? ["BAD", oldIsrcs[1]] : body.upc === oldUpc ? oldIsrcs : newIsrcs;
  if (mode === "revisions") {
    response.end(JSON.stringify({ success: true, release: { album_name: "Magenta", upc_code: body.upc }, tracks: ids.flatMap((isrc, index) => [
      { track_name: `Track ${index + 1}`, isrc, status: "Rejected", remarks: remark, date: "2026-10-14 08:44:19" },
      { track_name: `Track ${index + 1}`, isrc, status: "Approved", remarks: "", date: "2026-10-14 14:08:04" }
    ]) })); return;
  }
  response.end(JSON.stringify({ success: true, release: { album_name: "Magenta", upc_code: body.upc, status: mode === "accepted" ? "Accepted" : mode === "rejected" ? "Rejected" : "Pending" }, tracks: ids.map((isrc, index) => ({ track_number: index + 1, track_name: `Track ${index + 1}`, isrc, artist: returnedArtist, status: mode === "remark" && index === 1 ? "Correction Required" : "Pending", remarks: mode === "remark" && index === 1 ? remark : "NONE" })) }));
});

async function main() {
  checkoutMock = await startCheckoutMock();
  await new Promise<void>(resolve => server.listen(55440, "127.0.0.1", resolve));
  // Reproduce a database where the earlier history migration predates snapshots.
  await prisma.$executeRawUnsafe('ALTER TABLE "distribution_submission_attempts" DROP COLUMN "payload_redacted", DROP COLUMN "payload_diff"');
  await assert.rejects(() => assertDireNoteSchemaReady(prisma), /payload_redacted, payload_diff/);
  const snapshots = await readFile("prisma/migrations/20260908000000_direnote_payload_snapshots/migration.sql", "utf8");
  await prisma.$executeRawUnsafe(snapshots);
  await prisma.$executeRawUnsafe(snapshots);
  await assertDireNoteSchemaReady(prisma);
  assert.equal(await prisma.distributionSubmissionAttempt.count({ where: { payloadHash: "legacy-backfill" } }), 0);
  const migration = await readFile("prisma/migrations/20260906000000_direnote_attempt_history/migration.sql", "utf8");
  for (let run = 0; run < 2; run++) for (const statement of migration.split(";").filter(value => value.trim())) await prisma.$executeRawUnsafe(statement);
  const user = await prisma.user.create({ data: { googleId: "fixture-gxrry", name: "gxrry", email: "gxrry@example.test", role: "CUSTOMER", status: "ACTIVE" } });
  await acceptCurrentPolicies(user.id, CURRENT_POLICY_REVISION);
  const artist = await prisma.artistCard.create({ data: { userId: user.id, artistName: "gxrry", instagramUrl: "https://instagram.com/fixture_gxrry" } });
  const release = await prisma.release.create({ data: {
    userId: user.id, artistProfileId: artist.id, title: "Magenta", artistName: "gxrry", genre: "Pop", releaseType: "ep", releaseDate: new Date("2099-01-10"), status: "APPROVED", paymentStatus: "paid", artworkUrl: "https://cdn.example.test/cover.jpg", upc: oldUpc,
    metadata: { releaseTitle: "Magenta", releaseDate: "2099-01-10", releaseTiming: "schedule_release", language: "Hindi", mood: "Happy", secondaryGenre: "Indie Pop", labelName: "Fixture Records", copyrightOwner: "2026 Fixture Records", publishingRights: "2026 Fixture Artist", contentType: "original", platforms: ["Spotify"], territory: "Worldwide", ownershipConfirmed: true, noUnauthorizedSamples: true, collaboratorsCredited: true, platformCompliant: true, hymnNotLiable: true, agreedToTerms: true, falseMetadataAcknowledged: true },
    tracks: { create: [1, 2].map((n, index) => ({ title: n === 1 ? "purple" : "pink", trackNumber: n, primaryArtist: "gxrry", audioUrl: `https://cdn.example.test/track${n}.wav`, isrc: oldIsrcs[index], metadata: { metadata: { artistProfileIds: [artist.id] }, language: "Hindi", version: "Original", songwriters: "Fixture Artist", composers: "Fixture Artist", producers: "Fixture Artist", duration: "180", explicitContent: false } })) }
  }, include: { tracks: true } });
  await prisma.track.update({ where: { id: release.tracks[0].id }, data: { metadata: { ...(release.tracks[0].metadata as object), explicitContent: true } } });
  await prisma.$transaction(async lock => {
    await lock.$executeRaw`SELECT pg_advisory_xact_lock(81422028, ${release.id}::integer)`;
    const busy = await submitRelease(release.id);
    assert.equal(busy.submitted, false);
    assert.equal("inProgress" in busy && busy.inProgress, true);
    assert.equal(ingests, 0, "A competing submission must never ingest twice.");
  });
  const acceptedRelease = await getDetailedReleaseById(release.id);
  assert(acceptedRelease);
  const acceptedPayload = await buildDireNotePayloadForRelease(acceptedRelease);
  const acceptedIdentity = distributionPayloadIdentity(release.id, acceptedPayload);
  const acceptedAttempt = await prisma.distributionSubmissionAttempt.create({ data: { releaseId: release.id, provider: "direnote", ...acceptedIdentity, state: "submitted", providerStatus: "queued", providerReference: "fixture-job-accepted", isCurrent: true } });
  await prisma.$transaction(async lock => {
    await lock.$executeRaw`SELECT pg_advisory_xact_lock(81422028, ${release.id}::integer)`;
    const busy = await submitRelease(release.id);
    assert.equal(busy.submitted, true, "Lock contention after partner acceptance must return accepted, not unprocessed.");
    assert.equal("acceptedWhileBusy" in busy && busy.acceptedWhileBusy, true);
    assert.equal("providerReference" in busy && busy.providerReference, "fixture-job-accepted");
    assert.equal(ingests, 0, "Reporting accepted during lock contention must not ingest a second time.");
  });
  await prisma.distributionSubmissionAttempt.delete({ where: { id: acceptedAttempt.id } });
  const initial = await submitRelease(release.id);
  assert.equal(initial.submitted, true, JSON.stringify(initial));
  assert.equal(ingests, 1);
  const replay = await submitRelease(release.id);
  assert.equal(replay.submitted, true, JSON.stringify(replay));
  assert.equal(replay.duplicate, true);
  assert.equal(replay.release?.status, "sent_to_distributor");
  assert.equal(ingests, 1, "Accepted releases must not be sent twice.");
  assert.equal(ingestPayloads[0].tracks[0].explicitLyrics, "Yes");
  assert(!ingestPayloads[0].tracks[0].trackLyrics, "Explicit content must submit without lyrics.");
  const firstAttempt = await prisma.distributionSubmissionAttempt.findFirstOrThrow({ where: { releaseId: release.id, isCurrent: true } });
  assert.equal(firstAttempt.providerStatus, "queued", "A 202 acknowledgement must be represented as an asynchronous provider job.");
  assert.equal((firstAttempt.responseRedacted as any).ingestJobId, "fixture-job-1");
  const initialPoll = await pollDireNoteIngestJobs();
  assert.equal(initialPoll.processing, 1, "The minute worker must poll accepted DireNote jobs.");
  assert.equal(ingestStatusPolls, 1);
  assert.equal((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({ where: { id: firstAttempt.id } })).providerStatus, "processing");
  assert.equal(firstAttempt.upc, oldUpc);
  assert.equal((await ensureCurrentDireNoteAttempt(release.id)).id, firstAttempt.id);
  assert.equal((await ensureCurrentDireNoteAttempt(release.id)).id, firstAttempt.id);
  await prisma.release.update({ where: { id: release.id }, data: { direNoteLastAttemptedAt: new Date(0) } });
  await prisma.distributionSubmissionAttempt.update({ where: { id: firstAttempt.id }, data: { lastCheckedAt: new Date(0) } });
  const pendingCycle = await cron(new Request("http://localhost/api/cron/direnote-release-sync", { headers: { authorization: "Bearer fixture-cron", "x-hymn-cron-mode": "manual" } }));
  const pendingCycleResult = await pendingCycle.json();
  assert.equal(pendingCycleResult.checked, 1, JSON.stringify(pendingCycleResult));
  assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: release.id } })).status, "DISTRIBUTOR_PROCESSING");
  mode = "remark";
  for (let cycle = 0; cycle < 10; cycle++) {
    await prisma.release.update({ where: { id: release.id }, data: { direNoteLastAttemptedAt: new Date(0) } });
    await prisma.distributionSubmissionAttempt.update({where:{id:firstAttempt.id},data:{lastCheckedAt:new Date(0)}});
    await prisma.direNoteLog.updateMany({ where: { releaseId: release.id, action: { in: ["release_information", "upc_lookup"] } }, data: { createdAt: new Date(0) } });
    const result = await cron(new Request("http://localhost/api/cron/direnote-release-sync", { headers: { authorization: "Bearer fixture-cron", "x-hymn-cron-mode": "manual" } }));
    const cycleResult = await result.json();
    assert.equal(cycleResult.checked, 1, JSON.stringify(cycleResult));
    assert.equal(cycleResult.results[0].success, true, JSON.stringify(cycleResult));
    assert.equal(cycleResult.results[0].pending, undefined, JSON.stringify(cycleResult));
  }
  const corrected = await prisma.release.findUniqueOrThrow({ where: { id: release.id } });
  assert.equal(corrected.status, "CHANGES_REQUESTED");
  assert.match(JSON.stringify(corrected.reviewIssues), /tracks\.1\.trackLanguage/);
  assert.equal(qcRequests > 0, true, "Detailed evidence must be fetched without replacing the explicit provider correction.");
  assert.equal(qcRequests, 1, "Repeated identical correction polling must reuse the same track QC report.");
  assert.equal(await prisma.notification.count({ where: { userId: user.id, title: { startsWith: "Fix required" } } }), 1);
  assert.equal(await prisma.emailLog.count({ where: { userId: user.id, template: "release_changes_requested" } }), 1);
  assert.equal(await prisma.adminTask.count({ where: { entityId: String(release.id), type: "DireNote Correction" } }), 1);
  if (process.argv.includes("--browser")) { browser = await startDireNoteBrowser(user.id); await browser.correction(release.id); await browser.artistWizard(); await browser.newReleaseJourney(); }
  const detailed = await getDetailedReleaseById(release.id);
  assert(detailed);
  const editedTracks = detailed.tracks!.map(track => ({ ...track, metadata: { ...track.metadata, clientTrackId: `existing-track-${track.id}` }, language: "Hindi", version: track.trackNumber === 2 ? "Instrumental" : track.version }));
  if (browser) await browser.editLanguage(release.id);
  else await updatePaidDistributionRelease({ userId: user.id, releaseId: release.id, metadata: { ...detailed, tracks: editedTracks } });
  const savedInstrumental = (await getDetailedReleaseById(release.id))?.tracks?.[1];
  assert.equal(savedInstrumental?.version, "Instrumental");
  assert.equal(savedInstrumental?.language, "Hindi", "Stale stored language must not control Instrumental delivery.");
  assert.equal(readTrackLanguage(savedInstrumental), "Instrumental");
  assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: release.id } })).status, "UNDER_REVIEW", "Submitted corrections return to HYMN review.");
  assert.deepEqual((await prisma.track.findMany({ where: { releaseId: release.id }, orderBy: { trackNumber: "asc" } })).map(track => track.id), release.tracks.map(track => track.id));
  assert.equal((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({ where: { id: firstAttempt.id } })).corrections && ((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({ where: { id: firstAttempt.id } })).corrections as any).status, "customer_resolved");
  await syncDireNoteRelease(release.id);
  assert.equal(((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({ where: { id: firstAttempt.id } })).corrections as any).status, "customer_resolved");
  // An accepted old package must never masquerade as acceptance of corrections
  // when a competing approval or scheduled status refresh prevents this action.
  const pendingReview = await prisma.release.findUniqueOrThrow({ where: { id: release.id } });
  await prisma.$transaction(async lock => {
    await lock.$executeRaw`SELECT pg_advisory_xact_lock(81422028, ${release.id}::integer)`;
    const busy = await submitRelease(release.id);
    assert.equal(busy.submitted, false, "The old accepted attempt is not a new approval.");
    assert.equal("inProgress" in busy && busy.inProgress, true);
    assert.equal("retryAfterSeconds" in busy && busy.retryAfterSeconds, 10);
  });
  const reviewLease = `direnote-release-sync:${release.id}`;
  await prisma.$executeRaw`UPDATE "cron_leases" SET "leased_until" = NOW() + INTERVAL '5 minutes' WHERE "lease_key" = ${reviewLease}`;
  try {
    const busy = await submitRelease(release.id);
    assert.equal(busy.submitted, false, "A status refresh cannot approve the corrected package.");
    assert.equal("inProgress" in busy && busy.inProgress, true);
    assert.equal("retryAfterSeconds" in busy && busy.retryAfterSeconds, 10);
    assert.match(busy.error || "", /has not been processed/);
    const unchanged = await prisma.release.findUniqueOrThrow({ where: { id: release.id } });
    assert.equal(unchanged.status, pendingReview.status);
    assert.deepEqual((unchanged.metadata as any).correctionReview, (pendingReview.metadata as any).correctionReview);
    assert.equal(ingests, 1, "Busy approval must neither create nor acknowledge a new delivery.");
  } finally {
    await prisma.$executeRaw`UPDATE "cron_leases" SET "leased_until" = NOW() - INTERVAL '1 second' WHERE "lease_key" = ${reviewLease}`;
  }
  await prisma.distributionSubmissionAttempt.update({ where: { id: firstAttempt.id }, data: { startedAt: new Date(0) } });
  if (browser) await browser.submit(release.id);
  await updateDetailedReleaseStatus(release.id, "approved", "Fixture admin approved the corrected metadata.", undefined, {actorType: 'admin', actorId: user.id});
  await prisma.direNoteLog.createMany({data: Array.from({length: 100}, () => ({action: 'rate_limit_reservation', success: true, requestPayloadRedacted: {capacityFixture: true}}))});
  const capacityDeferred = await submitRelease(release.id, {actorId: user.id});
  assert.equal(capacityDeferred.submitted, false);
  assert.equal('queued' in capacityDeferred && capacityDeferred.queued, true);
  assert.equal(capacityDeferred.release?.status, 'queued_for_distribution');
  assert.equal(ingests, 1, 'Capacity deferral must never reach provider ingestion.');
  const queued = (await getDetailedReleaseById(release.id))!;
  assert.equal(hasCurrentManualQcEvidence(queued), true, 'Manual approval survives queue and transport version changes.');
  assert.equal((await syncDireNoteRelease(release.id)).skipped, 'correction_delivery_pending');
  assert.equal((await prisma.release.findUniqueOrThrow({where:{id: release.id}})).status, 'QUEUED_FOR_DISTRIBUTION', 'Old receipt must not falsely repair this correction to sent.');
  const deferredAttempt = await prisma.distributionSubmissionAttempt.findFirstOrThrow({where:{releaseId:release.id,state:'retryable'},orderBy:{id:'desc'}});
  await prisma.release.update({where:{id:release.id},data:{status:'SENT_TO_DISTRIBUTOR',version:{increment:1}}});
  assert.equal((await syncDireNoteRelease(release.id)).skipped, 'correction_delivery_pending');
  assert.equal((await prisma.release.findUniqueOrThrow({where:{id:release.id}})).status,'QUEUED_FOR_DISTRIBUTION','Historic false acceptance must recover without provider transport or identifier changes.');
  assert.equal((deferredAttempt.responseRedacted as any).transportStarted, false);
  assert.equal((deferredAttempt.responseRedacted as any).correctionAttemptId, firstAttempt.id);
  assert.equal(await prisma.auditLog.count({where:{entityId:String(release.id),action:'DIRENOTE_DELIVERY_DEFERRED'}}),1);
  const coolingDown = await submitRelease(release.id, {retry:true});
  assert.equal(coolingDown.submitted,false);
  assert.equal(ingests,1);
  await prisma.direNoteLog.updateMany({where:{action:'rate_limit_reservation',requestPayloadRedacted:{path:['capacityFixture'],equals:true}},data:{createdAt:new Date(0)}});
  await prisma.distributionSubmissionAttempt.update({where:{id:deferredAttempt.id},data:{startedAt:new Date(0),responseRedacted:{...(deferredAttempt.responseRedacted as any),retryAt:new Date(0).toISOString()}}});
  const reingested = await submitRelease(release.id, {retry:true,manualQcRevision:String((queued.metadata!.manualQc as any).packageRevision)});
  assert.equal(reingested.submitted, true, JSON.stringify(reingested));
  assert.equal(ingests, 2);
  assert.equal(ingestPayloads[0].tracks[1].trackLanguage, "Hindi");
  assert.equal(ingestPayloads[1].tracks[1].trackLanguage, "Instrumental");
  assert.equal(ingestPayloads[1].albumLanguage, browser ? "Tamil" : "Hindi");
  assert.equal(ingestPayloads[1].tracks[0].trackLanguage, "Hindi");
  assert.equal(ingestPayloads[1].contenttype, "Original/Exclusive Licensed");
  await writeFile(".cache/direnote-magenta-track2-virtual-after.json", JSON.stringify(redactDireNoteDiagnostic(ingestPayloads[1].tracks[1]), null, 2));
  assert.equal(ingestPayloads[1].upc, undefined, "Correction re-ingest must let DireNote issue a fresh UPC.");
  assert.deepEqual(ingestPayloads[1].tracks.map((track: any) => track.isrc), [undefined, undefined], "Correction re-ingest must let DireNote issue fresh ISRCs.");
  const attempts = await prisma.distributionSubmissionAttempt.findMany({ where: { releaseId: release.id }, orderBy: { id: "asc" } });
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].isCurrent, false, JSON.stringify(attempts.map(item => ({ id: item.id, isCurrent: item.isCurrent, state: item.state, upc: item.upc }))));
  assert.equal(attempts[0].upc, oldUpc);
  assert.equal(attempts[1].isCurrent, true);
  assert.equal(attempts[1].upc, newUpc);
  const activeReview=(await getDetailedReleaseById(release.id))!;
  assert.equal(activeReview.correctionReason, null, 'Accepted replacement must not retain an actionable correction reason.');
  assert.equal(activeReview.reviewIssues, null);
  assert.deepEqual((activeReview.metadata!.direNote as any).correctionMessages, []);
  assert.equal((activeReview.metadata!.direNote as any).status, 'processing');
  assert((attempts[0].corrections as any).fields.length > 0, 'Previous review evidence remains in submission history.');

  assert.deepEqual((await prisma.track.findMany({ where: { releaseId: release.id }, orderBy: { trackNumber: "asc" } })).map(track => track.isrc), newIsrcs);
  assert.equal((await prisma.externalIdentifierHistory.findFirst({ where: { releaseId: release.id, identifierType: "upc", previousValue: oldUpc, canonicalValue: newUpc } })) !== null, true);
  assert.equal((attempts[0].payloadRedacted as any).tracks[1].trackLanguage, "Hindi");
  assert.equal((attempts[1].payloadRedacted as any).tracks[1].trackLanguage, "Instrumental");
  assert.deepEqual(redactDireNoteDiagnostic(ingestPayloads[1]), attempts[1].payloadRedacted, "The entire HTTP body must match the saved canonical payload snapshot.");
  await writeFile(".cache/direnote-correction-http-body.json", JSON.stringify(redactDireNoteDiagnostic(ingestPayloads[1]), null, 2));
  assert((attempts[1].payloadDiff as any[]).some(change => change.field === "tracks.1.trackLanguage" && change.before === "Hindi" && change.after === "Instrumental"));
  assert.equal(await prisma.release.count({ where: { userId: user.id } }), browser ? 2 : 1, "The browser journey creates one additional saved draft.");
  mode = "pending";
  await prisma.release.update({ where: { id: release.id }, data: { direNoteLastAttemptedAt: new Date(0) } });
  await cron(new Request("http://localhost/api/cron/direnote-release-sync", { headers: { authorization: "Bearer fixture-cron", "x-hymn-cron-mode": "manual" } }));
  assert.equal(statusUpcs.at(-1), newUpc);
  for (const failure of ["401", "500", "malformed", "conflicting-isrc", "invalid-isrc"]) {
    mode = failure;
    await assert.rejects(() => syncDireNoteRelease(release.id));
    const unchanged = await prisma.release.findUniqueOrThrow({ where: { id: release.id } });
    assert.equal(unchanged.status, "DISTRIBUTOR_PROCESSING");
    assert.equal(unchanged.upc, newUpc);
    assert.deepEqual((await prisma.track.findMany({ where: { releaseId: release.id }, orderBy: { trackNumber: "asc" } })).map(track => track.isrc), newIsrcs);
    assert(!JSON.stringify(await prisma.direNoteLog.findMany()).includes("fixture-pin"));
  }
  mode = "remark";
  const syncLease = `direnote-release-sync:${release.id}`;
  await prisma.$executeRaw`UPDATE "cron_leases" SET "leased_until" = NOW() + INTERVAL '5 minutes', "run_id" = 'competing-poll' WHERE "lease_key" = ${syncLease}`;
  await assert.rejects(() => syncDireNoteRelease(release.id), /already being/);
  await prisma.$executeRaw`UPDATE "cron_leases" SET "leased_until" = NOW() - INTERVAL '1 second' WHERE "lease_key" = ${syncLease}`;
  await syncDireNoteRelease(release.id);
  assert.equal(await prisma.notification.count({ where: { userId: user.id, title: { startsWith: "Fix required" } } }), 2);
  mode = "accepted";
  await syncDireNoteRelease(release.id);
  assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: release.id } })).status, "DISTRIBUTOR_PROCESSING", "Generic Accepted means provider acceptance, not that the release schedule is approved.");
  assert.equal(((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({ where: { id: attempts[1].id } })).corrections as any).status, "closed");
  if (browser) { await browser.history(release.id); await browser.admin(release.id); }
  const timeout = await getDireNoteReleaseInformation(newUpc, { timeoutMs: 5, fetchImpl: async (_url, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("timeout"), { name: "AbortError" })))) });
  assert.equal(timeout.success, false);
  assert.match(timeout.error ?? "", /timed out/);
  await prisma.$transaction(async lock => {
    await lock.$executeRaw`SELECT pg_advisory_xact_lock(81422028, ${release.id}::integer)`;
    await assert.rejects(() => syncDireNoteRelease(release.id), /already being/);
  });
  await prisma.$executeRaw`INSERT INTO "cron_leases" ("lease_key", "run_id", "leased_until", "updated_at") VALUES ('direnote-release-sync', 'fixture-other-worker', NOW() + INTERVAL '5 minutes', NOW()) ON CONFLICT ("lease_key") DO UPDATE SET "run_id" = 'fixture-other-worker', "leased_until" = NOW() + INTERVAL '5 minutes'`;
  try {
    const response = await cron(new Request("http://localhost/api/cron/direnote-release-sync", { headers: { authorization: "Bearer fixture-cron", "x-hymn-cron-mode": "manual" } }));
    assert.equal((await response.json()).skipped, "already_running");
  } finally {
    await prisma.$executeRaw`UPDATE "cron_leases" SET "leased_until" = NOW() WHERE "run_id" = 'fixture-other-worker'`;
  }
  const transfer = await prisma.release.create({ data: {
    userId: user.id, artistProfileId: artist.id, title: "Transfer fixture", artistName: "gxrry", genre: "Pop", releaseType: "ep", releaseDate: new Date("2099-01-10"), status: "CHANGES_REQUESTED", paymentStatus: "paid", artworkUrl: "https://cdn.example.test/cover.jpg", direNoteStatus: "changes_required", upc: "3473620313510",
    metadata: { ...(release.metadata as object), releaseTitle: "Transfer fixture", releasePreviouslyReleased: true, originalReleaseDate: "2020-01-01" },
    tracks: { create: [1, 2].map((n, index) => ({ title: `Track ${n}`, trackNumber: n, primaryArtist: "gxrry", audioUrl: `https://cdn.example.test/track${n}.wav`, isrc: oldIsrcs[index], metadata: { language: "English", songwriters: "Fixture Artist", composers: "Fixture Artist", duration: "180" } })) }
  } });
  const transferTracks = await prisma.track.findMany({ where: { releaseId: transfer.id }, orderBy: { trackNumber: "asc" } });
  const transferAttempt = await prisma.distributionSubmissionAttempt.create({ data: {
    releaseId: transfer.id,
    provider: "direnote",
    state: "submitted",
    isCurrent: true,
    idempotencyKey: `fixture:transfer:${transfer.id}`,
    payloadHash: "fixture-transfer-submission",
    upc: transfer.upc,
    trackIdentifiers: transferTracks.map((track, index) => ({ id: track.id, isrc: oldIsrcs[index] })),
    completedAt: new Date(),
  } });
  assert.equal((await ensureCurrentDireNoteAttempt(transfer.id)).id, transferAttempt.id);
  await prisma.distributionSubmissionAttempt.update({ where: { id: transferAttempt.id }, data: { startedAt: new Date(0) } });
  const transferred = await submitRelease(transfer.id, { correctionReingest: true });
  assert.equal(transferred.submitted, true, JSON.stringify(transferred));
  assert.equal(ingestPayloads.at(-1)!.upc, undefined, "A correction re-ingest must omit the prior UPC.");
  assert.deepEqual(ingestPayloads.at(-1)!.tracks.map((track: any) => track.isrc), [undefined, undefined], "A correction re-ingest must omit the prior ISRCs.");
  const queuedTransfer = await prisma.distributionSubmissionAttempt.findFirstOrThrow({ where: { releaseId: transfer.id, isCurrent: true } });
  assert.equal((queuedTransfer.responseRedacted as any).identifierPolicy, "replace", "The async job must retain the fresh-identifier policy after its acknowledgement is saved.");
  await prisma.distributionSubmissionAttempt.updateMany({ where: { releaseId: release.id }, data: { lastCheckedAt: new Date() } });
  const transferJob = await pollDireNoteIngestJobs({ limit: 10 });
  assert.equal(transferJob.completed, 1, JSON.stringify(transferJob));
  assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: transfer.id } })).upc, "3473620313541");
  assert.deepEqual((await prisma.track.findMany({ where: { releaseId: transfer.id }, orderBy: { trackNumber: "asc" } })).map(track => track.isrc), ["INDN22602446", "INDN22602447"], "DireNote's fresh identifiers become current while old identifiers remain in history.");
  const paidDraft = await prisma.release.create({ data: { userId: user.id, artistProfileId: artist.id, title: "Paid draft", artistName: "gxrry", genre: "Pop", releaseDate: new Date("2099-01-10"), status: "DRAFT", paymentStatus: "paid" } });
  await saveDraftDistributionRelease({ userId: user.id, draftReleaseId: paidDraft.id, metadata: { artistName: "gxrry", trackName: "Paid draft", tracks: [] } as any });
  assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: paidDraft.id } })).paymentStatus, "paid", "Saving a draft must not erase payment.");
  if (browser) await browser.expiredSessionKeepsDraft(paidDraft.id);
  const paidOrder = await prisma.distributionOrder.create({ data: { userId: user.id, releaseId: paidDraft.id, plan: "one_time", amount: 99, paymentStatus: "paid", razorpayOrderId: "order_fixture_paid_draft", razorpayPaymentId: "pay_fixture_paid_draft", fulfilledAt: new Date() } });
  if (browser) {
    await prisma.release.update({ where: { id: paidDraft.id }, data: { paymentStatus: "pending" } });
    await browser.paidDraftCheckout(paidDraft.id, true);
    assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: paidDraft.id } })).paymentStatus, "paid");
    await prisma.release.update({ where: { id: paidDraft.id }, data: { paymentStatus: "pending" } });
    await prisma.distributionOrder.update({ where: { id: paidOrder.id }, data: { fulfilledAt: null } });
    await browser.paidDraftCheckout(paidDraft.id, false);
    assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: paidDraft.id } })).paymentStatus, "pending", "Unfulfilled capture must still pass verify-submit.");
    assert.equal(await prisma.distributionOrder.count({ where: { releaseId: paidDraft.id } }), 1);
    const otherUser = await prisma.user.create({ data: { googleId: "fixture-other-paid-owner", name: "Other owner", email: "other-paid@example.test", role: "CUSTOMER", status: "ACTIVE" } });
    await acceptCurrentPolicies(otherUser.id, CURRENT_POLICY_REVISION);
    await prisma.distributionOrder.update({ where: { id: paidOrder.id }, data: { userId: otherUser.id, fulfilledAt: new Date() } });
    await browser.paidDraftCheckout(paidDraft.id, true, 409);
    assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: paidDraft.id } })).paymentStatus, "pending", "Another customer's payment must never restore entitlement.");
  }
  const single = await prisma.release.create({ data: {
    userId: user.id, artistProfileId: artist.id, title: "HARADO TEST fixture", artistName: "gxrry", genre: "Pop", releaseType: "single", releaseDate: new Date("2099-01-10"), status: "APPROVED", paymentStatus: "paid", upc: "3473620313527", artworkUrl: "https://cdn.example.test/cover.jpg",
    metadata: { ...(release.metadata as object), releaseTitle: "HARADO TEST fixture", language: "English", mood: "" },
    tracks: { create: [{ title: "HARADO TEST fixture", trackNumber: 1, primaryArtist: "gxrry", audioUrl: "https://cdn.example.test/track1.wav", metadata: { language: "English", version: "Original", songwriters: "Fixture Artist", composers: "Fixture Artist" } }] }
  } });
  const singleDetail = await getDetailedReleaseById(single.id);
  assert(singleDetail);
  const readiness = await validateReleaseForDireNote(singleDetail);
  assert.equal(readiness.payload.tracks.length, 1);
  assert.equal(readiness.ready, true, JSON.stringify(readiness.issues));
  assert.match(readiness.payload.cover_art_url, /cover\.jpg$/);
  if (browser) {
    const stale = await prisma.release.create({ data: {
      userId: user.id, artistProfileId: artist.id, title: "Stale two-track fixture", artistName: "gxrry", genre: "Pop", releaseType: "ep", releaseDate: new Date("2099-01-10"), status: "LIVE", paymentStatus: "paid", artworkUrl: "https://cdn.example.test/cover.png",
      metadata: { ...(release.metadata as object), contentType: "", releaseTitle: "Stale two-track fixture" },
      tracks: { create: [1, 2].map(n => ({ title: `Stale ${n}`, trackNumber: n, primaryArtist: "gxrry", audioUrl: "https://cdn.example.test/track1.wav", metadata: { version: n === 2 ? "Instrumental" : "Original", songwriters: "Fixture Artist", composers: "Fixture Artist" } })) }
    } });
    await browser.readinessIsolation(single.id, stale.id);
  }
  for (const language of [null, "Hindi"]) {
    const derived = await prisma.release.create({ data: {
      userId: user.id, artistProfileId: artist.id, title: `Derived ${language ?? "null"}`, artistName: "gxrry", genre: "Pop", releaseType: "ep", releaseDate: new Date("2099-01-10"), status: "APPROVED", paymentStatus: "paid", artworkUrl: "https://cdn.example.test/cover.jpg",
      metadata: { ...(release.metadata as object), releaseTitle: `Derived ${language ?? "null"}` },
      tracks: { create: [1, 2].map(n => ({ title: `Derived Track ${n}`, trackNumber: n, primaryArtist: "gxrry", audioUrl: "https://cdn.example.test/track1.wav", metadata: { language: n === 2 ? language : "Hindi", version: n === 2 ? "Instrumental" : "Original", songwriters: "Fixture Artist", composers: "Fixture Artist" } })) }
    } });
    const sent = await submitRelease(derived.id);
    assert.equal(sent.submitted, true, JSON.stringify(sent));
    assert.equal(ingestPayloads.at(-1)!.tracks[1].trackLanguage, "Instrumental");
    assert.equal(ingestPayloads.at(-1)!.tracks[0].trackLanguage, "Hindi");
    if (browser) {
      const beforeReplay = ingests;
      await browser.repeatAcceptedSubmission(derived.id);
      assert.equal(ingests, beforeReplay, "Admin send/retry endpoints must not repeat accepted ingestion.");
      assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: derived.id } })).status, "SENT_TO_DISTRIBUTOR");
    }
  }
  // Automatic delivery now requires actual protected source files and the
  // artist snapshot established when the customer submitted this package.
  const privateJpeg=await sharp({create:{width:3000,height:3000,channels:3,background:'#25364a'}}).jpeg().toBuffer();
  const privateWav=Buffer.alloc(44+44100*4);privateWav.write('RIFF');privateWav.writeUInt32LE(privateWav.length-8,4);privateWav.write('WAVEfmt ',8);privateWav.writeUInt32LE(16,16);privateWav.writeUInt16LE(1,20);privateWav.writeUInt16LE(2,22);privateWav.writeUInt32LE(44100,24);privateWav.writeUInt32LE(176400,28);privateWav.writeUInt16LE(4,32);privateWav.writeUInt16LE(16,34);privateWav.write('data',36);privateWav.writeUInt32LE(privateWav.length-44,40);
  const privateArt=await localPrivateStorage.upload({ownerUserId:user.id,releaseId:single.id,assetType:'private_unreleased_artwork',fileName:'auto-qc.jpg',mimeType:'image/jpeg',bytes:privateJpeg});
  const privateAudio=await localPrivateStorage.upload({ownerUserId:user.id,releaseId:single.id,assetType:'private_audio_master',fileName:'auto-qc.wav',mimeType:'audio/wav',bytes:privateWav});
  const submittedCard=await prisma.artistCard.findUniqueOrThrow({where:{id:artist.id}});
  await prisma.releaseArtistIdentity.create({data:{releaseId:single.id,artistCardId:artist.id,...cardIdentity(submittedCard),providerArtistId:submittedCard.direNoteArtistId,sourceFingerprint:artistIdentityFingerprint(submittedCard),selectionHash:createHash('sha256').update(JSON.stringify([artist.id])).digest('hex'),confirmedBy:user.id,confirmedAt:new Date()}});
  await prisma.track.updateMany({where:{releaseId:single.id},data:{audioUrl:privateAudio.downloadPath}});
  await prisma.release.update({ where: { id: single.id }, data: { artworkUrl:privateArt.downloadPath,metadata: { ...(single.metadata as object), autoQc: { status: "pending", checkedAt: new Date().toISOString() } } } });
  const beforeAutoQc = ingests;
  const localAppOrigin=process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL='https://hymn.fixture';
  const autoQcCycle = await cron(new Request("http://localhost/api/cron/direnote-release-sync", { headers: { authorization: "Bearer fixture-cron", "x-hymn-cron-mode": "manual" } }));
  process.env.NEXT_PUBLIC_APP_URL=localAppOrigin;
  const autoQcSummary = await autoQcCycle.json();
  assert.equal(autoQcSummary.autoQcResults?.some((item: { releaseId: number; outcome: string }) => item.releaseId === single.id && item.outcome === "submitted"), true, JSON.stringify({results:autoQcSummary.autoQcResults,qc:(await prisma.release.findUniqueOrThrow({where:{id:single.id}})).metadata}));
  assert.equal(ingests, beforeAutoQc + 1, "Passed Auto QC must hand the release to DireNote exactly once.");
  await submitRelease(single.id);
  assert.equal(ingests, beforeAutoQc + 1, "Auto QC recovery and manual replay must share the provider attempt.");
  // Exercise the actual hourly handler against documented artist links returned by the mock.
  await prisma.release.updateMany({ where: { id: { not: release.id } }, data: { archivedAt: new Date() } });
  const unrelated = await prisma.artistCard.create({ data: { userId: user.id, artistName: "Unattached Artist" } });
  const pollArtist = async () => {
    await prisma.release.update({ where: { id: release.id }, data: { direNoteLastAttemptedAt: new Date(0), status: "DISTRIBUTOR_PROCESSING" } });
    await prisma.distributionSubmissionAttempt.updateMany({where:{releaseId:release.id,isCurrent:true},data:{lastCheckedAt:new Date(0)}});
    await prisma.direNoteLog.updateMany({ where: { releaseId: release.id }, data: { createdAt: new Date(0) } });
    const response = await cron(new Request("http://localhost/api/cron/direnote-release-sync", { headers: { authorization: "Bearer fixture-cron", "x-hymn-cron-mode": "manual" } }));
    assert.equal((await response.json()).checked, 1);
    return prisma.artistCard.findUniqueOrThrow({ where: { id: artist.id } });
  };
  const spotify = "https://open.spotify.com/artist/66x9igCk2Vdjrhm1ULpe6r";
  returnedArtist = { name: "Unattached Artist", links: { spotify } };
  await pollArtist();
  assert.equal((await prisma.artistCard.findUniqueOrThrow({ where: { id: unrelated.id } })).spotifyProfileUrl, null);
  returnedArtist = { name: artist.artistName, links: { spotify } };
  const partial = await pollArtist();
  assert.equal(partial.spotifyProfileUrl, spotify);
  assert.equal(partial.spotifyArtistId, "66x9igCk2Vdjrhm1ULpe6r");
  assert.equal(partial.appleMusicProfileUrl, null);
  returnedArtist.links.apple = "https://music.apple.com/us/artist/test/1800353038";
  const complete = await pollArtist();
  assert.equal(complete.appleArtistId, "1800353038");
  await pollArtist();
  assert.equal(await prisma.artistCard.count({ where: { userId: user.id, artistName: artist.artistName } }), 1);
  returnedArtist.links.spotify = "https://open.spotify.com/artist/0123456789012345678901";
  assert.equal((await pollArtist()).spotifyProfileUrl, spotify);
  await pollArtist();
  assert.equal(await prisma.direNoteReconciliationDiscrepancy.count({ where: { releaseId: release.id, field: `artist_${artist.id}_link_spotify`, status: "open" } }), 1);
  returnedArtist.links = { spotify: "https://evil.test/artist/fake", apple: "https://music.apple.com/us/album/not-an-artist/123" };
  assert.equal((await pollArtist()).spotifyProfileUrl, spotify);
  if (browser) await browser.savedArtistLinks(artist.id, spotify, "https://music.apple.com/us/artist/test/1800353038");
  console.log("Hourly artist enrichment passed: canonical attachment, partial links, IDs, repeated polling, conflict deduplication and invalid-link rejection.");
  // Reproduce the three live reconciliation bugs without production writes.
  mode = "remark";
  await syncDireNoteRelease(release.id);
  await prisma.release.update({ where: { id: release.id }, data: { status: "DELIVERY_FAILED" } });
  await syncDireNoteRelease(release.id);
  assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: release.id } })).status, "CHANGES_REQUESTED", "Repeated correction must repair a failed delivery projection.");
  const current = await ensureCurrentDireNoteAttempt(release.id);
  const originalResponse = current.responseRedacted;
  await prisma.distributionSubmissionAttempt.update({ where: { id: current.id }, data: { responseRedacted: { success: true, upc: "3473620319017" } } });
  assert.equal((await ensureCurrentDireNoteAttempt(release.id)).upc, newUpc, "Verified title + UPC + every ISRC supersede stale acknowledgement evidence.");
  await prisma.distributionSubmissionAttempt.update({ where: { id: current.id }, data: { rawStatusPayload: { success: true, release: { upc_code: oldUpc, album_name: "Other album" }, tracks: [] } } });
  await assert.rejects(() => ensureCurrentDireNoteAttempt(release.id), /conflicts/);
  await prisma.distributionSubmissionAttempt.update({ where: { id: current.id }, data: { responseRedacted: originalResponse! } });
  mode = "revisions";
  await syncDireNoteRelease(release.id);
  assert.equal((await prisma.release.findUniqueOrThrow({ where: { id: release.id } })).status, "DISTRIBUTOR_PROCESSING", "Historical track approval without an approved schedule remains provider processing.");
  assert.equal(((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({ where: { id: current.id } })).corrections as any).status, "closed");
  await prisma.distributionSubmissionAttempt.update({ where: { id: current.id }, data: { isCurrent: false,lastCheckedAt:new Date(0) } });
  const repaired = await cron(new Request("http://localhost/api/cron/direnote-release-sync", { headers: { authorization: "Bearer fixture-cron", "x-hymn-cron-mode": "manual" } }));
  assert.equal((await repaired.json()).checked, 1, "Cron must recover a missing current flag from accepted evidence.");
  assert.equal((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({ where: { id: current.id } })).isCurrent, true);
  assert.equal(ingests, beforeAutoQc + 1, "All status fallbacks must remain read-only at DireNote.");
  mode = "rejected";
  const priorQcRequests = qcRequests;
  await syncDireNoteRelease(release.id);
  assert.equal(qcRequests, priorQcRequests + 1, "A release-level rejection with no written remarks must still fetch the per-track QC report.");
  const qcRejectedRelease = await prisma.release.findUniqueOrThrow({ where: { id: release.id } });
  assert.equal(qcRejectedRelease.status, "CHANGES_REQUESTED", "Actionable ISRC QC evidence turns an unexplained rejection into a correction request.");
  assert.match(qcRejectedRelease.correctionReason ?? "", /ISRC check: Please correct the recording details/);
  const qcCorrectionEmail = await prisma.emailLog.findFirst({ where: { entityType: "release", entityId: String(release.id), template: "release_changes_requested" }, orderBy: { createdAt: "desc" } });
  assert(qcCorrectionEmail, "The QC-derived correction must queue the normal customer email.");
  assert.match(JSON.stringify(qcCorrectionEmail.payload), /Please correct the recording details/);
  console.log("Cron fallback regression checks passed: stale revisions, verified UPC precedence, failed projection repair and accepted lineage recovery.");
  if (browser) await verifySubmissionCheckout();
  console.log("Virtual PostgreSQL lifecycle, null/stale Instrumental HTTP mapping, paid draft recovery, one-track JPEG readiness and release isolation passed.");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { if (browser) await browser.stop(); if (checkoutMock) await checkoutMock.stop(); await prisma.$disconnect(); server.close(); });
