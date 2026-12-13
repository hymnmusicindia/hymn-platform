import { assertCurrentAutomaticQc, assertAutomaticQcSources, assertCurrentManualQc } from "./distribution-qc-evidence";
import { automaticReleaseRiskHold } from "./distribution-automation-risk";
import { distributionAutomationDecision } from "./distribution-automation-policy";
import { loadArtistAmendment, artistAmendmentPayload, acceptArtistAmendment } from '@/lib/release-artist-amendment';
import { getArtistProvisionIssues } from "./featured-artist-requirements";
import { cardIdentity, conflictsWithHistoricalIdentity, assertReleaseArtistVerification, releaseArtistProfiles, selectedReleaseArtistIds, snapshotMatchesCard } from '@/lib/release-artist-verification';
import {
  buildDireNotePayload,
  parseDireNoteResponse,
  redactDireNotePayload,
  redactDireNoteDiagnostic,
  submitToDireNote,
  validateDireNotePayload,
  type DireNotePayload
} from "@/lib/direnote";
import {
  createReleaseAuditLog,
  getDetailedReleaseById,
  logDistributionEvent,
  markReleaseDistributionSuccess,
  transitionDistributionQueueEntry,
  listDistributionQueueEntries,
  updateDetailedReleaseStatus
} from "@/lib/distribution-db";
import { findUserById, listArtistProfilesByUser } from "@/lib/db";
import type { Release } from "@/lib/types";
import { createAdminTaskOnce, resolveAdminTask } from "@/lib/task-queue";
import { getDireNoteConfig } from "@/lib/direnote/direnote-config";
import { activateDireNoteAttempt, claimDistributionSubmission, ensureCurrentDireNoteAttempt, finishDistributionSubmission } from "@/lib/distribution-idempotency";
import { reserveDireNoteRequest, isDireNoteRateLimit } from "@/lib/direnote-rate-limit";
import { createDistributorAssetUrl } from "@/lib/distributor-asset-delivery";
import { resolvePrivateReleaseArtworkUrl } from "@/lib/release-asset-resolution";
import { prisma } from "@/lib/prisma";
import { diffDireNotePayload } from "@/lib/direnote-payload-diff";
import { snapshotTrackContributions } from "@/lib/contributor-identity";
import { ensureDireNoteArtistMapping, verifyReleaseArtistMappings, flagArtistMappingReview } from "@/lib/direnote-artist-mapping";
import { verifiedArtistStoreLinks } from '@/lib/artist-store-links';
import { direNoteAcknowledgement } from './direnote-submission-evidence';
import { artistInstagramCorrection } from './artist-profile-correction';
import { distributionPayloadIdentity } from './distribution-idempotency';

export async function persistDireNoteArtistIds(releaseId: number, artists: Array<{ name: string; artistId: string }>, attemptId?: number) {
  if (!artists.length) return [] as number[];
  const conflicts: string[] = [];
  const result = await prisma.$transaction(async tx => {
    const release = await tx.release.findUnique({
      where: { id: releaseId },
      select: { userId: true, artistProfileId: true, tracks: { select: { metadata: true } } }
    });
    if (!release) return [] as number[];
    const attachedIds = selectedReleaseArtistIds(release.tracks, release.artistProfileId);
    if (!attachedIds.length) return [] as number[];
    for (const id of attachedIds.sort((a, b) => a - b)) await tx.$executeRaw`SELECT pg_advisory_xact_lock(81422030, ${id}::integer)`;
    const attempt = attemptId ? await tx.distributionSubmissionAttempt.findFirst({ where: { id: attemptId, releaseId, isCurrent: true } }) : null;
    if (attemptId && !attempt) return [] as number[];
    const cards = await tx.artistCard.findMany({ where: { id: { in: attachedIds }, userId: release.userId, archivedAt: null } });
    const identities = await tx.releaseArtistIdentity.findMany({ where: { releaseId } });
    const updated: number[] = [];
    for (const remote of artists) {
      const matches = cards.filter(card => (identities.find(row => row.artistCardId === card.id)?.artistName ?? card.artistName).trim().toLocaleLowerCase() === remote.name.trim().toLocaleLowerCase());
      if (matches.length !== 1) continue;
      const card = matches[0];
      if (!/^\d+$/.test(remote.artistId) || Number(remote.artistId) <= 0) continue;
      const identity = identities.find(row => row.artistCardId === card.id);
      // Re-created cards have new local IDs. Historical provider IDs remain
      // protected even on legacy releases without a frozen identity snapshot.
      const prior = await tx.releaseArtistIdentity.findMany({ where: { providerArtistId: remote.artistId, id: { not: identity?.id ?? -1 } } });
      if (prior.some(row => conflictsWithHistoricalIdentity(row, identity ?? cardIdentity(card)))) {
        await tx.direNoteReconciliationDiscrepancy.create({ data: { releaseId, field: `artist_${card.id}_identity_reused`, hymnValue: identity?.spotifyUrl ?? card.spotifyProfileUrl ?? '', direNoteValue: remote.artistId, severity: 'critical' } });
        conflicts.push(card.artistName);
        continue;
      }
      if (identity) {
        if (attempt) {
          const sent = attempt.payloadRedacted as unknown as DireNotePayload | null;
          const sentArtists = [...(sent?.artists ?? []), ...(sent?.featuring_artists ?? []), ...(sent?.tracks ?? []).flatMap(track => [...(track.artists ?? []), ...(track.featuring_artists ?? [])])];
          const expected = verifiedArtistStoreLinks({ spotify: identity.spotifyUrl, apple: identity.appleUrl, youtube: identity.youtubeUrl });
          const mappingWasSent = sentArtists.some(artist => {
            const links = verifiedArtistStoreLinks({ spotify: artist.spotify_url, apple: artist.apple_url, youtube: artist.youtube_url });
            return artist.name.trim().toLowerCase() === identity.artistName.trim().toLowerCase() && (['spotify', 'apple', 'youtube'] as const).every(key => (links[key]?.id ?? links[key]?.url ?? null) === (expected[key]?.id ?? expected[key]?.url ?? null));
          });
          if (!mappingWasSent) { conflicts.push(identity.artistName); continue; }
        }
        if (identity.providerArtistId && identity.providerArtistId !== remote.artistId) { conflicts.push(identity.artistName); continue; }
        await tx.releaseArtistIdentity.update({ where: { id: identity.id }, data: { providerArtistId: remote.artistId } });
        if (!snapshotMatchesCard(identity, card)) continue;
      }
      if (card.direNoteArtistId && card.direNoteArtistId !== remote.artistId) continue;
      await tx.artistCard.update({ where: { id: card.id }, data: { direNoteArtistId: remote.artistId } });
      updated.push(card.id);
    }
    return updated;
  }, { timeout: 30_000, maxWait: 10_000 });
  for (const name of conflicts) await flagArtistMappingReview({ releaseId, name, message: 'Ingestion returned an artist identity used by a different saved mapping. Do not repeat ingestion or overwrite the historical artist. Verify the accepted release and request provider mapping review.' });
  return result;
}

async function persistDireNoteSongwriterIds(releaseId: number, songwriters: Array<{ name: string; songwriterId: string }>) {
  if (!songwriters.length) return [] as number[];
  return prisma.$transaction(async tx => {
    const contributions = await tx.trackContribution.findMany({
      where: { track: { releaseId }, role: { in: ["SONGWRITER", "LYRICIST", "COMPOSER"] }, party: { mergedIntoId: null } },
      include: { party: true }
    });
    const updated: number[] = [];
    for (const remote of songwriters) {
      const matches = contributions.filter(item => item.creditedName.trim().toLocaleLowerCase() === remote.name.trim().toLocaleLowerCase() || item.party.legalName?.trim().toLocaleLowerCase() === remote.name.trim().toLocaleLowerCase());
      const parties = [...new Map(matches.map(item => [item.party.id, item.party])).values()];
      if (parties.length !== 1) continue;
      const party = parties[0];
      if (party.direNoteSongwriterId && party.direNoteSongwriterId !== remote.songwriterId) continue;
      await tx.contributorParty.update({ where: { id: party.id }, data: { direNoteSongwriterId: remote.songwriterId } });
      updated.push(party.id);
    }
    return [...new Set(updated)];
  }, { timeout: 30_000, maxWait: 10_000 });
}

export type DistributionValidationIssue = {
  field: string;
  message: string;
};

export type DistributorPayload = DireNotePayload;

function displayName(release: Release) {
  return release.releaseTitle || release.trackName || "Untitled release";
}

async function moveQueue(releaseId: number, nextStage: "sent_to_direnote" | "processing" | "rejected", actorId?: number | null, notes?: string, metadata?: Record<string, unknown>) {
  const entry = (await listDistributionQueueEntries()).find((item) => item.releaseId === releaseId);
  if (!entry) return null;
  try {
    return await transitionDistributionQueueEntry({ entryId: entry.id, nextStage, operatorId: actorId ?? null, notes: notes ?? null, metadata, syncReleaseStatus: false });
  } catch {
    return null;
  }
}

function validationResult(payload: DireNotePayload, options: { adminConfirmedExistingArtists?: boolean; replaceProviderIdentifiers?: boolean } = {}) {
  const result = validateDireNotePayload(payload, options);
  const config = getDireNoteConfig();
  if (!config.endpoint) result.issues.unshift({ field: "endpoint", message: "DireNote endpoint is not configured.", severity: "error" });
  return {
    ok: result.issues.length === 0,
    issues: result.issues as DistributionValidationIssue[],
    warnings: result.warnings as DistributionValidationIssue[]
  };
}

export async function buildDireNotePayloadForRelease(release: Release, options: { siteUrl?: string; adminConfirmedExistingArtists?: boolean; replaceProviderIdentifiers?: boolean } = {}) {
  const privateArtworkUrl = await resolvePrivateReleaseArtworkUrl({
    userId: release.userId,
    releaseId: release.id,
    value: release.artworkUrl
  });
  const [owner, artistProfiles, artworkUrl, tracks] = await Promise.all([
    findUserById(release.userId),
    listArtistProfilesByUser(release.userId),
    createDistributorAssetUrl(privateArtworkUrl || release.artworkUrl, options.siteUrl, release.userId),
    Promise.all((release.tracks ?? []).map(async (track) => ({ ...track, audioUrl: await createDistributorAssetUrl(track.audioUrl, options.siteUrl, release.userId) }))),
  ]);

  const sunoReceiptUrl = release.sunoReceiptUrl ?? release.suno_receipt_url;
  const licenseReceiptUrl = release.licenseReceiptUrl ?? release.license_receipt_url ?? release.licenseDocumentUrl ?? release.beatLicenseUrl;
  const proofs = {
    sunoReceiptUrl: sunoReceiptUrl ? await createDistributorAssetUrl(sunoReceiptUrl, options.siteUrl, release.userId) : sunoReceiptUrl,
    // Attached private evidence is converted to an opaque, provider-readable
    // HTTPS URL. The original private download URL is never disclosed.
    licenseReceiptUrl: licenseReceiptUrl ? await createDistributorAssetUrl(licenseReceiptUrl, options.siteUrl, release.userId) : licenseReceiptUrl
  };
  return buildDireNotePayload({ ...release, ...proofs, artworkUrl, tracks }, {
    siteUrl: options.siteUrl,
    ownerEmail: owner?.email ?? null,
    artistProfiles: await releaseArtistProfiles(release.id, artistProfiles),
    adminConfirmedExistingArtists: options.adminConfirmedExistingArtists,
    replaceProviderIdentifiers: options.replaceProviderIdentifiers
  });
}

export async function validateRelease(release: Release, options: { siteUrl?: string; adminConfirmedExistingArtists?: boolean; replaceProviderIdentifiers?: boolean } = {}) {
  const payload = await buildDireNotePayloadForRelease(release, options);
  const validation = validationResult(payload, options);
  if (validation.ok) validation.issues.push(...await getArtistProvisionIssues(payload));
  return { ...validation, ok:validation.issues.length === 0 };
}

export function buildDistributorPayload(release: Release, options: { siteUrl?: string } = {}): DistributorPayload {
  return buildDireNotePayload(release, { siteUrl: options.siteUrl });
}

function retryCountFromRelease(release: Release) {
  const value = (release as any).direnoteRetryCount ?? (release as any).distributionRetryCount ?? 0;
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function correctionReview(issues: DistributionValidationIssue[], reason: string, source: string) {
  const normalized = issues.length ? issues : [{ field: "direnote", message: reason }];
  return {
    reason,
    issueType: "other" as const,
    severity: "required_correction" as const,
    fields: normalized.slice(0, 20).map((issue, index) => ({ field: issue.field || `direnote.${index + 1}`, label: issue.field ? issue.field.replace(/[._]/g, " ") : `DireNote correction ${index + 1}`, note: issue.message })),
    adminInternalNote: `Automatically halted by ${source}.`,
    reviewedBy: "DireNote automation"
  };
}

function httpErrorMode(status: number, providerReason?: string) {
  if (providerReason === "storageQuotaExceeded") return { retryable: true, releaseStatus: "delivery_failed" as const, queueStage: null, action: "DIRENOTE_STORAGE_QUOTA_EXCEEDED" };
  if (status === 400 || status === 422) return { retryable: false, releaseStatus: "changes_requested" as const, queueStage: "rejected" as const, action: "DIRENOTE_VALIDATION_REJECTED" };
  if (status === 401) return { retryable: false, releaseStatus: "delivery_failed" as const, queueStage: "rejected" as const, action: "DIRENOTE_CREDENTIAL_ERROR" };
  if (status === 405) return { retryable: false, releaseStatus: "delivery_failed" as const, queueStage: "rejected" as const, action: "DIRENOTE_METHOD_ERROR" };
  if (status === 429 || status >= 500) return { retryable: true, releaseStatus: "queued_for_distribution" as const, queueStage: null, action: "DIRENOTE_RETRYABLE_ERROR" };
  return { retryable: false, releaseStatus: "delivery_failed" as const, queueStage: "rejected" as const, action: "DIRENOTE_FAILED" };
}

export async function submitRelease(releaseId: number, options: { actorId?: number | null; siteUrl?: string; retry?: boolean; adminConfirmedExistingArtists?: boolean; correctionReingest?: boolean; amendmentRequestId?: number; automaticQcRevision?: string; manualQcRevision?: string } = {}) {
  return prisma.$transaction(async lock => {
    const rows = await lock.$queryRaw<Array<{ locked: boolean }>>`SELECT pg_try_advisory_xact_lock(81422028, ${releaseId}::integer) AS locked`;
    if (!rows[0]?.locked) throw new Error("RELEASE_ACTION_LOCK_BUSY");
    const syncing = await lock.$queryRaw<Array<{ active: boolean }>>`SELECT EXISTS (SELECT 1 FROM "cron_leases" WHERE "lease_key" = ${`direnote-release-sync:${releaseId}`} AND "leased_until" > NOW()) AS active`;
    if (syncing[0]?.active) {
      const release = await getDetailedReleaseById(releaseId);
      return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: false, duplicate: true, inProgress: true, retryable: true, retryAfterSeconds: 10, error: "A release status refresh is running. This approval or delivery request has not been processed. Try again shortly." };
    }
    return submitLockedRelease(releaseId, options);
  }, { timeout: 180_000, maxWait: 5000 }).catch(async error => {
    if (!(error instanceof Error) || error.message !== "RELEASE_ACTION_LOCK_BUSY") throw error;
    // A short blocking lock waits for the active provider request to commit its
    // attempt before reporting. The follow-up transaction then distinguishes
    // accepted, processing, and still-busy refreshes without a blind retry.
    return prisma.$transaction(async lock => {
      await lock.$executeRaw`SET LOCAL lock_timeout = '1500ms'`;
      await lock.$executeRaw`SELECT pg_advisory_xact_lock(81422028, ${releaseId}::integer)`;
      const syncing = await lock.$queryRaw<Array<{ active: boolean }>>`SELECT EXISTS (SELECT 1 FROM "cron_leases" WHERE "lease_key" = ${`direnote-release-sync:${releaseId}`} AND "leased_until" > NOW()) AS active`;
      if (syncing[0]?.active) {
        const release = await getDetailedReleaseById(releaseId);
        return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: false, duplicate: true, inProgress: true, retryable: true, retryAfterSeconds: 10, error: "A release status refresh is running. Your approval request has not been sent yet." };
      }
      const attempt = await lock.distributionSubmissionAttempt.findFirst({ where: { releaseId, provider: "direnote", isCurrent: true }, orderBy: { id: "desc" }, select: { state: true, providerStatus: true, providerReference: true, payloadHash: true, idempotencyKey: true } });
      const release = await getDetailedReleaseById(releaseId);
      let matchesCurrentPackage = false;
      if (release && attempt) {
        try {
          const payload = await buildDireNotePayloadForRelease(release, { ...options, replaceProviderIdentifiers: Boolean(options.correctionReingest) });
          const identity = distributionPayloadIdentity(releaseId, payload);
          matchesCurrentPackage = identity.payloadHash === attempt.payloadHash || identity.idempotencyKey === attempt.idempotencyKey;
        } catch { /* An unbuildable or changed package cannot inherit prior acceptance. */ }
      }
      if (attempt?.state === "submitted" && matchesCurrentPackage) return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: true, duplicate: true, retryable: false, acceptedWhileBusy: true, providerStatus: attempt.providerStatus, providerReference: attempt.providerReference };
      const inFlight = attempt?.state === "processing" || attempt?.state === "reconciliation_required";
      if (inFlight) return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: false, duplicate: true, inProgress: true, retryable: true, retryAfterSeconds: 10, error: "DireNote submission is still being confirmed. HYMN has not confirmed acceptance yet; check Submission history before retrying." };
      return submitLockedRelease(releaseId, options);
    }, { timeout: 180_000, maxWait: 5000 }).catch(async lockError => {
      if (!(lockError instanceof Error) || !/lock timeout|canceling statement due to statement timeout/i.test(lockError.message)) throw lockError;
      const release = await getDetailedReleaseById(releaseId);
      const attempt = await prisma.distributionSubmissionAttempt.findFirst({ where: { releaseId, provider: "direnote", isCurrent: true }, orderBy: { id: "desc" }, select: { state: true, providerStatus: true, providerReference: true, payloadHash: true, idempotencyKey: true } });
      let matchesCurrentPackage = false;
      if (release && attempt) {
        try {
          const payload = await buildDireNotePayloadForRelease(release, { ...options, replaceProviderIdentifiers: Boolean(options.correctionReingest) });
          const identity = distributionPayloadIdentity(releaseId, payload);
          matchesCurrentPackage = identity.payloadHash === attempt.payloadHash || identity.idempotencyKey === attempt.idempotencyKey;
        } catch { /* An unbuildable or changed package cannot inherit prior acceptance. */ }
      }
      if (attempt?.state === "submitted" && matchesCurrentPackage) return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: true, duplicate: true, retryable: false, acceptedWhileBusy: true, providerStatus: attempt.providerStatus, providerReference: attempt.providerReference };
      const inFlight = attempt?.state === "processing" || attempt?.state === "reconciliation_required";
      return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: false, duplicate: true, inProgress: true, retryable: inFlight, retryAfterSeconds: 10, error: inFlight ? "DireNote submission is still being confirmed. HYMN has not confirmed acceptance yet; check Submission history before retrying." : "Another release action is still finishing. HYMN has not confirmed this package yet; check Submission history before trying again." };
    });
  });
}

async function submitLockedRelease(releaseId: number, options: { actorId?: number | null; siteUrl?: string; retry?: boolean; adminConfirmedExistingArtists?: boolean; correctionReingest?: boolean; amendmentRequestId?: number; automaticQcRevision?: string; manualQcRevision?: string }) {
  await (await import('./artist-hub')).assertHubParticipation(releaseId);
  if (options.amendmentRequestId) throw new Error('Post-release amendments use existing-recording support requests, never content ingestion. Open the correction request.');
  let release = await getDetailedReleaseById(releaseId);
  if (!release) throw new Error("Release not found.");
  const amendment = options.amendmentRequestId ? await loadArtistAmendment(release, options.amendmentRequestId) : null;
  if (amendment?.request.status === 'submitted_to_partner') return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: true, duplicate: true, retryable: false };
  if (amendment && !['live', 'partially_live', 'scheduled', 'awaiting_live_confirmation', 'sent_to_distributor', 'distributor_processing'].includes(release.status)) throw new Error('Artist-profile amendments require an already live release.');
  if (amendment) { options = { ...options, correctionReingest: true }; release = amendment.projectedRelease; }
  const withdrawalUpc = (release.upcCode || "").replace(/[\s-]/g, "");
  if (withdrawalUpc) {
    const withdrawal = await prisma.direNoteLog.findFirst({ where: { action: "v24_withdraw_release", requestPayloadRedacted: { path: ["resource"], equals: `upc:${withdrawalUpc}` }, OR: [{ success: true }, { responseJson: { path: ["state"], equals: "unconfirmed" } }] }, select: { id: true, success: true } });
    if (withdrawal) throw new Error(withdrawal.success ? `This UPC was withdrawn from DireNote (audit #${withdrawal.id}) and cannot be resubmitted. Create a new release if appropriate.` : `This UPC has an unconfirmed withdrawal (audit #${withdrawal.id}). Reconcile the provider outcome before delivery.`);
  }
  const reviewingCorrections = ["under_review", "approved", "queued_for_distribution", "delivery_failed", "failed"].includes(release.status);
  const correctionAttempt = reviewingCorrections || options.automaticQcRevision ? await prisma.distributionSubmissionAttempt.findFirst({ where: { releaseId, provider: "direnote", isCurrent: true }, select: { corrections: true, state: true } }) : null;
  const correctionsResolved = Boolean(correctionAttempt?.corrections && typeof correctionAttempt.corrections === "object" && (correctionAttempt.corrections as Record<string, unknown>).status === "customer_resolved");
  if (options.automaticQcRevision) {
    if(process.env.DISTRIBUTION_AUTOMATION_ENABLED === "false") throw new Error("Automatic distribution is paused.");
    assertCurrentAutomaticQc(release,options.automaticQcRevision);
    await assertAutomaticQcSources(release);
    const activeOwner = await prisma.user.findFirst({where:{id:release.userId,status:'ACTIVE'},select:{id:true}});
    if(!activeOwner) throw new Error('Automatic delivery is paused for this account.');
    const { automaticDeliveryContext } = await import('./distribution-intelligent-qc');
    const decision = distributionAutomationDecision(release, await automaticDeliveryContext(releaseId, release.userId));
    if(!decision.eligible) throw new Error(decision.reason);
  }
  if (options.manualQcRevision) {
    if (process.env.DISTRIBUTION_AUTOMATION_ENABLED === "false") throw new Error("Automatic distribution is paused.");
    await assertCurrentManualQc(release, options.manualQcRevision);
    const { automaticDeliveryContext } = await import('./distribution-intelligent-qc');
    const context = await automaticDeliveryContext(releaseId, release.userId);
    const owner = await prisma.user.findFirst({ where: { id: release.userId, status: 'ACTIVE' }, select: { id: true } });
    if (!owner || release.status !== 'queued_for_distribution' || !context.retryable || context.uncertainAttempt || context.openAmendment || context.fraudHold || context.accepted && !context.correctionResolved) throw new Error('Manual delivery retry needs reconciliation or a new review.');
  }
  // Customer corrections return to HYMN review. Admin approval must send the
  // corrected payload, rather than report the previous accepted attempt as a duplicate.
  if (reviewingCorrections && correctionsResolved) options = { ...options, correctionReingest: true };
  const newerActiveDuplicate = await prisma.release.findFirst({
    where: {
      userId: release.userId,
      archivedAt: null,
      id: { not: releaseId },
      title: { equals: release.releaseTitle || release.trackName, mode: "insensitive" },
      createdAt: { gt: new Date(release.createdAt) },
      status: { notIn: ["DRAFT", "AWAITING_PAYMENT", "ARCHIVED"] }
    },
    select: { id: true, title: true, releaseDate: true }
  });
  if (newerActiveDuplicate && !options.correctionReingest) {
    throw new Error(`This release has a newer active version (#${newerActiveDuplicate.id}) and cannot be sent. Open the latest version instead.`);
  }
  if (release.paymentStatus !== "paid") throw new Error("A verified payment or entitlement is required before partner delivery.");
  const rights = [release.ownershipConfirmed, release.noUnauthorizedSamples, release.collaboratorsCredited, release.platformCompliant, release.hymnNotLiable, release.agreedToTerms, release.falseMetadataAcknowledged];
  if (rights.some(value => value !== true)) throw new Error("Complete all ownership and legal declarations before partner delivery.");
  if (options.correctionReingest && !amendment && !["changes_requested", "distributor_changes_required"].includes(release.status) && !(reviewingCorrections && correctionsResolved)) throw new Error("Only a release with requested provider corrections can be re-ingested.");

  // Check acceptance under the submission lock, before validation or approval can
  // alter a release that the distributor already owns. Corrections use an explicit re-ingest flow.
  // A deliberate retry is allowed to reclaim a failed/retryable attempt. The
  // release itself remains in QUEUED_FOR_DISTRIBUTION between attempts, so
  // treating that workflow status as an active submission would permanently
  // block every recovery retry.
  if (!options.correctionReingest) {
    const accepted = await prisma.distributionSubmissionAttempt.findFirst({
      where: { releaseId, provider: "direnote", isCurrent: true, state: "submitted" },
      select: { id: true }
    });
    const activeSubmissionStatus = [
      "queued_for_distribution",
      "submitting_to_distributor",
      "sent",
      "sent_to_distributor",
      "distributor_processing",
      "processing",
      "scheduled",
      "awaiting_live_confirmation",
      "partially_live",
      "delivered",
      "live"
    ];
    if (accepted) {
      return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: true, duplicate: true, retryable: false };
    }
    if (!options.retry && activeSubmissionStatus.includes(release.status)) {
      return { release, validation: { ok: true, issues: [], warnings: [] }, submitted: false, duplicate: true, inProgress: true, retryable: false, error: "DireNote is already processing this release. Its status will update shortly." };
    }
  }
  if (!options.correctionReingest && !["under_review", "approved", "queued_for_distribution", "delivery_failed", "failed"].includes(release.status)) throw new Error("This release is not eligible for partner submission in its current state.");

  await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: options.retry ? "DIRENOTE_RETRY_STARTED" : "APPROVE_RELEASE_STARTED" });

  await assertReleaseArtistVerification(release.userId, release.id, undefined, true);
  const originalPayload = await buildDireNotePayloadForRelease(release, { ...options, replaceProviderIdentifiers: Boolean(options.correctionReingest && !amendment) });
  const payload = amendment ? artistAmendmentPayload(originalPayload, amendment, (release.originalReleaseDate || release.releaseDate).slice(0, 10)) : originalPayload;
  const previousAttempt = options.correctionReingest ? await ensureCurrentDireNoteAttempt(releaseId) : null;
  const validation = validationResult(payload, { ...options, replaceProviderIdentifiers: Boolean(options.correctionReingest) });
  let preflightCapacityError: (Error & {code:string;retryAfterSeconds:number}) | null = null;
  if (validation.ok) {
    // Avoid repeatedly checking an album's first artists when the shared budget
    // cannot cover its mapping batch. Each actual request still reserves its slot.
    const artists = [...payload.artists, ...(payload.featuring_artists ?? []), ...payload.tracks.flatMap(track => [...(track.artists ?? []), ...(track.featuring_artists ?? [])])];
    const uniqueArtists = new Set(artists.map(artist => artist.name.trim().toLocaleLowerCase())).size;
    try {
      await reserveDireNoteRequest('content_ingestion', releaseId, options.actorId, { headroom: uniqueArtists * 2 + 1, reserve: false });
      validation.issues.push(...await getArtistProvisionIssues(payload));
    } catch (error) {
      if (!isDireNoteRateLimit(error) || amendment || !['approved','queued_for_distribution'].includes(release.status)) throw error;
      // Keep a capacity-only preflight failure on the existing deferred-attempt
      // path below. Retry must perform all artist checks before any transport.
      preflightCapacityError = error;
    }
    validation.ok = validation.issues.length === 0;
  }
  const redactedPayload = redactDireNotePayload(payload);

  if (!validation.ok) {
    const hasArtistInstagramIssue = validation.issues.some(issue => /(?:^|\.)instagram_url$/.test(issue.field));
    const reason = hasArtistInstagramIssue
      ? "HYMN needs an Instagram profile link for an artist it could not match to an existing artist profile. Add the link to the saved artist profile, then resubmit this release to HYMN for review."
      : validation.issues.map((issue) => issue.message).join(" ") || "DireNote validation failed.";
    const review = hasArtistInstagramIssue ? {
      reason,
      issueType: "artist_profile" as const,
      severity: "required_correction" as const,
      fields: validation.issues.slice(0, 20).map(issue => {
        const artistName = issue.message.match(/for (.+?)\./)?.[1];
        return { field: "artistProfile.instagram_url", label: artistName ? `Instagram profile for ${artistName}` : "Artist Instagram profile", note: `HYMN could not match this artist to a unique existing artist profile. Add the Instagram profile link or @handle to the saved artist profile.` };
      }),
      adminInternalNote: "Artist profile provisioning requires a customer Instagram profile link or handle.",
      reviewedBy: "HYMN delivery review"
    } : correctionReview(validation.issues, reason, "HYMN preflight validation");
    await updateDetailedReleaseStatus(releaseId, "changes_requested", reason, review, { manualOverride: true, actorType: "system", notify: !amendment });
    await logDistributionEvent({
      releaseId,
      requestPayload: redactedPayload,
      responsePayload: null,
      warnings: validation.warnings.map((warning) => warning.message),
      errors: validation.issues.map((issue) => issue.message),
      success: false
    });
    await moveQueue(releaseId, "rejected", options.actorId, "DireNote validation failed.", { issues: validation.issues, warnings: validation.warnings });
    await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: "DIRENOTE_VALIDATION_FAILED", details: { issues: validation.issues, warnings: validation.warnings } });
    await createAdminTaskOnce({ eventKey: `release:${releaseId}:direnote:validation`, type: "DireNote Failed", priority: "high", title: `DireNote validation failed: ${displayName(release)}`, body: validation.issues[0]?.message ?? "Release needs corrections before DireNote submission.", href: `/admin?tab=releases&releaseId=${releaseId}`, entityType: "release", entityId: releaseId });
    return { release: await getDetailedReleaseById(releaseId), validation, submitted: false, retryable: false, payload: redactedPayload };
  }

  try {
    // The reviewed amendment carries a separate, initially unbound artist identity.
    // Check all unchanged mappings against their existing snapshots; never update
    // the historical provider artist to the corrected Spotify URL.
    if (!preflightCapacityError) await verifyReleaseArtistMappings(release.userId, releaseId, amendment ? originalPayload : payload, options.actorId, amendment && !amendment.wizard ? [amendment.card.id] : []);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Artist mapping needs review before delivery.";
    await flagArtistMappingReview({ releaseId, name: displayName(release), message: reason });
    await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: "ARTIST_MAPPING_DELIVERY_PAUSED", details: { reason } });
    throw error;
  }
  await resolveAdminTask(`release:${releaseId}:artist-mapping`);
  if (options.automaticQcRevision) {
    const latest = await getDetailedReleaseById(releaseId);
    if (!latest) throw new Error('The submitted package is no longer available.');
    assertCurrentAutomaticQc(latest, options.automaticQcRevision);
    await assertAutomaticQcSources(latest);
    if(await automaticReleaseRiskHold(releaseId,latest.userId))throw new Error('A new high-risk alert requires review before automatic delivery.');
  }
  if (options.manualQcRevision) {
    const latest = await getDetailedReleaseById(releaseId);
    if (!latest) throw new Error('The approved package is no longer available.');
    await assertCurrentManualQc(latest, options.manualQcRevision);
    if (await automaticReleaseRiskHold(releaseId, latest.userId)) throw new Error('A new high-risk alert requires review before delivery.');
  }
  if (!options.retry && release.status === "under_review") {
    await updateDetailedReleaseStatus(releaseId, "approved", "HYMN review approved for DireNote submission.", undefined, options.actorId != null && !options.automaticQcRevision ? { actorType: 'admin', actorId: options.actorId } : undefined);
  }

  if (amendment && previousAttempt?.state !== 'submitted') throw new Error('Reconcile the previous provider submission before sending a post-release amendment.');
  const claim = await claimDistributionSubmission(releaseId, payload, previousAttempt?.id);
  if (claim.alreadySubmitted) return { release, validation, submitted: true, duplicate: true, retryable: false };
  if (!claim.claimed) return {
    release,
    validation,
    submitted: false,
    duplicate: true,
    retryable: claim.attempt.state === "retryable",
    retryAfterSeconds: claim.retryAfterSeconds,
    error: claim.retryAfterSeconds
      ? `DireNote submission is cooling down. Try again in ${Math.ceil(claim.retryAfterSeconds / 60)} minute${Math.ceil(claim.retryAfterSeconds / 60) === 1 ? "" : "s"}.`
      : claim.attempt.state === "reconciliation_required"
        ? "The previous DireNote delivery outcome is unconfirmed. Open Submission history and record the partner's non-receipt confirmation before retrying."
        : claim.attempt.state === "processing"
          ? "A previous DireNote submission is unresolved. Check Submission history before retrying."
          : claim.attempt.attemptCount >= 5
            ? "This submission has reached its retry limit. Review Submission history and contact support."
            : "The previous submission requires review before it can be retried. Check Submission history for the recorded error.",
  };
  // DireNote v2.5 queues ingestion asynchronously. Reuse HYMN's stable attempt
  // key on every transport retry so DireNote can return the same job safely.
  const providerPayload = { ...payload, idempotency_key: claim.attempt.idempotencyKey };
  const providerRedactedPayload = redactDireNotePayload(providerPayload);

  let providerAccepted = false;
  let providerRequestStarted = false;
  // Avoid a bracket character-class literal here: Tailwind's source extractor
  // can mistake it for an arbitrary CSS utility while scanning TypeScript.
  const correlationId = `DNM_SUB_${new Date().toISOString().replaceAll("-", "").replaceAll(":", "").replaceAll(".", "").replace("T", "").replace("Z", "").slice(0, 14)}_${claim.attempt.id}`;
  try {
    if (preflightCapacityError) throw preflightCapacityError;
    // Every operation after claiming must be guarded: a local preparation
    // failure must not strand an attempt as an unresolved network request.
    await snapshotTrackContributions(claim.attempt.id, releaseId);
    await updateDetailedReleaseStatus(releaseId, "queued_for_distribution", options.correctionReingest ? "Corrected release queued as a new DireNote submission; waiting for fresh provider identifiers." : "Validated and queued for DireNote API.", undefined, { manualOverride: Boolean(options.correctionReingest), actorType: "system", notify: !amendment });
    await updateDetailedReleaseStatus(releaseId, "submitting_to_distributor", "DireNote submission claimed and started.", undefined, { notify: !amendment });
    await prisma.distributionSubmissionAttempt.update({ where: { id: claim.attempt.id }, data: {
      payloadRedacted: JSON.parse(JSON.stringify(providerRedactedPayload)),
      payloadDiff: previousAttempt?.payloadRedacted ? JSON.parse(JSON.stringify(diffDireNotePayload(previousAttempt.payloadRedacted, providerRedactedPayload))) : undefined
    } });
    await reserveDireNoteRequest("content_ingestion", releaseId, options.actorId);
    await (await import('./artist-hub')).assertHubParticipation(releaseId);
    providerRequestStarted = true;
    const response = await submitToDireNote(providerPayload);
    const data = redactDireNoteDiagnostic(response.data ?? (response.error ? { error: response.error } : {}));
    if (!response.success) {
      const status = response.httpStatus ?? 503;
      const uncertain = response.httpStatus === null || status >= 500 || (status >= 200 && status < 300) || status === 409;
      const mode = uncertain
        ? { retryable: false, releaseStatus: "delivery_failed" as const, queueStage: null, action: "DIRENOTE_RECONCILIATION_REQUIRED" }
        : httpErrorMode(status, response.providerReason);
      const parsed = parseDireNoteResponse(data);
      const endpointNotFound = status === 404 && typeof response.raw === "string" && /page does not exist|page not found|endpoint_not_found/i.test(response.raw);
      const storageQuotaExceeded = response.providerReason === "storageQuotaExceeded";
      const message = uncertain
        ? "DireNote's delivery outcome is unconfirmed. HYMN must reconcile this attempt with the partner before resending to prevent duplicate delivery."
        : endpointNotFound
        ? "DireNote ingestion endpoint returned 404. Verify DIRENOTE_INGEST_ENDPOINT."
        : storageQuotaExceeded
          ? "DireNote cannot accept uploads because its Google Drive storage quota is full. The release is safe and was not rejected; free or increase storage on the DireNote account, then retry sending."
        : response.error || parsed.message || `DireNote API returned ${status}.`;
      console.error("[DireNote] Provider rejected submission", { releaseId, httpStatus: response.httpStatus, message, response: redactDireNoteDiagnostic(data) });
      const profileCorrection = [400, 422].includes(status) ? artistInstagramCorrection(message, release.releaseTitle || release.trackName) : null;
      const customerReason = profileCorrection?.reason ?? message;
      const review = profileCorrection ? {
        reason: profileCorrection.reason,
        issueType: "artist_profile" as const,
        severity: "required_correction" as const,
        fields: [{ field: profileCorrection.field, label: profileCorrection.label, note: profileCorrection.problem }],
        adminInternalNote: "Artist profile provisioning requires a customer Instagram profile link or handle.",
        reviewedBy: "HYMN delivery review"
      } : [400, 422].includes(status) ? correctionReview([{ field: "direnote", message }], message, "HYMN delivery review") : undefined;
      await updateDetailedReleaseStatus(
        releaseId,
        mode.releaseStatus,
        customerReason,
        review,
        { manualOverride: [400, 422].includes(status), actorType: "system", notify: !amendment }
      );
      await finishDistributionSubmission(claim.attempt.id, { state: uncertain ? "reconciliation_required" : mode.retryable ? "retryable" : "failed", httpStatus: response.httpStatus, safeError: message.slice(0, 500), responseRedacted: { message, warnings: parsed.warnings } });
      await logDistributionEvent({ releaseId, action: options.retry ? "retry_submission" : "release_submission", httpStatus: response.httpStatus, createdByAdminId: options.actorId, correlationId, requestPayload: providerRedactedPayload, responsePayload: data, responseRaw: response.raw, warnings: parsed.warnings, errors: [message], success: false });
      if (mode.queueStage) await moveQueue(releaseId, mode.queueStage, options.actorId, message, { status: response.httpStatus, response: data });
      await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: mode.action, details: { attemptId: claim.attempt.id, correlationId, status: response.httpStatus, message } });
      if (![400, 422].includes(status)) {
        await createAdminTaskOnce({ eventKey: `release:${releaseId}:direnote:provider:${response.providerReason ?? response.httpStatus ?? "unknown"}`, type: "DireNote Failed", priority: "critical", title: `DireNote provider failure: ${displayName(release)}`, body: message, href: `/admin?tab=releases&releaseId=${releaseId}`, entityType: "release", entityId: releaseId });
      }
      return { release: await getDetailedReleaseById(releaseId), validation, submitted: false, retryable: mode.retryable, retryCount: retryCountFromRelease(release) + 1, error: message, direnoteResponse: data };
    }

    const parsed = parseDireNoteResponse(data);
    const acknowledgement = direNoteAcknowledgement({httpStatus:response.httpStatus,jobId:parsed.ingestJobId,idempotencyKey:parsed.ingestIdempotencyKey,upc:parsed.upc,releaseId:parsed.distributorReleaseId});
    const queuedIngest = acknowledgement === 'queued';
    if (acknowledgement === 'unconfirmed') {
      const message = 'DireNote acknowledged the request without a usable job or release reference. Delivery needs reconciliation; do not submit again.';
      await finishDistributionSubmission(claim.attempt.id, {state:'reconciliation_required',httpStatus:response.httpStatus,safeError:message,responseRedacted:data as never});
      await updateDetailedReleaseStatus(releaseId,'delivery_failed',message,undefined,{notify:!amendment});
      await logDistributionEvent({releaseId,action:options.retry?'retry_submission':'release_submission',httpStatus:response.httpStatus,requestPayload:providerRedactedPayload,responsePayload:data,errors:[message],success:false});
      return {release:await getDetailedReleaseById(releaseId),validation,submitted:false,retryable:false,reconciliationRequired:true,error:message};
    }
    providerAccepted = true;
    if (amendment?.wizard) await acceptArtistAmendment(amendment, claim.attempt.id, parsed.ingestJobId ?? parsed.distributorReleaseId ?? parsed.upc ?? claim.attempt.idempotencyKey);
    if (queuedIngest) {
      const queuedMessage = "DireNote accepted the ingest job for processing.";
      await activateDireNoteAttempt(claim.attempt.id, {
        upc: options.correctionReingest ? null : release.upcCode ?? null,
        providerStatus: parsed.ingestJobStatus ?? "queued",
        trackIdentifiers: (release.tracks ?? []).map(track => ({ id: track.id, title: track.trackTitle, trackNumber: track.trackNumber, isrc: options.correctionReingest ? null : track.isrc ?? null })),
        responseRedacted: { ingestJobId: parsed.ingestJobId ?? null, providerIdempotencyKey: parsed.ingestIdempotencyKey ?? claim.attempt.idempotencyKey, ingestJobStatus: parsed.ingestJobStatus ?? "queued", pollAfterSeconds: parsed.pollAfterSeconds ?? 60, ...(options.correctionReingest ? { identifierPolicy: "replace" } : {}), ...(amendment ? { amendmentRequestId: amendment.request.id } : {}) } as never
      }, { replaceIdentifiers: Boolean(options.correctionReingest) });
      if (amendment && !amendment.wizard) await acceptArtistAmendment(amendment, claim.attempt.id, parsed.ingestJobId ?? claim.attempt.idempotencyKey);
      await updateDetailedReleaseStatus(releaseId, "sent_to_distributor", queuedMessage, undefined, { notify: false });
      await logDistributionEvent({ releaseId, action: options.retry ? "retry_submission" : "release_submission", httpStatus: response.httpStatus, createdByAdminId: options.actorId, correlationId, requestPayload: providerRedactedPayload, responsePayload: data, responseRaw: response.raw, warnings: parsed.warnings, success: true });
      await moveQueue(releaseId, "sent_to_direnote", options.actorId, queuedMessage, { direnoteResponse: data, warnings: parsed.warnings });
      await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: "DIRENOTE_INGEST_QUEUED", details: { attemptId: claim.attempt.id, correlationId, status: response.httpStatus, jobId: parsed.ingestJobId ?? null } });
      await resolveAdminTask(`release:${releaseId}:direnote:validation`, "DireNote accepted the ingest job.");
      await resolveAdminTask(`release:${releaseId}:direnote:network`, "DireNote accepted the ingest job.");
      await finishDistributionSubmission(claim.attempt.id, { state: "submitted", httpStatus: response.httpStatus, providerReference: parsed.ingestJobId ?? parsed.ingestIdempotencyKey ?? claim.attempt.idempotencyKey, providerStatus: parsed.ingestJobStatus ?? "queued", responseRedacted: { ingestJobId: parsed.ingestJobId ?? null, providerIdempotencyKey: parsed.ingestIdempotencyKey ?? claim.attempt.idempotencyKey, ingestJobStatus: parsed.ingestJobStatus ?? "queued", pollAfterSeconds: parsed.pollAfterSeconds ?? 60, ...(options.correctionReingest ? { identifierPolicy: "replace" } : {}), ...(amendment ? { amendmentRequestId: amendment.request.id } : {}) } });
      return { release: await getDetailedReleaseById(releaseId), validation, submitted: true, duplicate: false, retryable: false, warnings: validation.warnings };
    }
    const automaticStatus = "sent_to_distributor" as const;
    const assignedTrackIsrcs = parsed.trackIsrcs;
    await activateDireNoteAttempt(claim.attempt.id, {
      upc: parsed.upc ?? (options.correctionReingest ? null : release.upcCode ?? null),
      providerStatus: "catalogue_confirmed",
      trackIdentifiers: (release.tracks ?? []).map(track => ({
        id: track.id, title: track.trackTitle, trackNumber: track.trackNumber,
        isrc: assignedTrackIsrcs.find(remote => remote.trackNumber === track.trackNumber || remote.trackTitle === track.trackTitle)?.isrc
          ?? (options.correctionReingest ? null : track.isrc ?? null)
      })),
      responseRedacted: redactDireNoteDiagnostic(data) as never
    }, { replaceIdentifiers: Boolean(options.correctionReingest) });
    const updatedRelease = await markReleaseDistributionSuccess({
      releaseId,
      status: automaticStatus,
      notify: !amendment,
      distributorReleaseId: parsed.distributorReleaseId,
      upc: parsed.upc,
      trackIsrcs: assignedTrackIsrcs,
      responsePayload: redactDireNoteDiagnostic(data),
      warnings: parsed.warnings
    });
    if (amendment && !amendment.wizard) await acceptArtistAmendment(amendment, claim.attempt.id, parsed.distributorReleaseId ?? parsed.upc ?? claim.attempt.idempotencyKey);
    const artistCardIds = await persistDireNoteArtistIds(releaseId, parsed.artists, claim.attempt.id);
    const contributorPartyIds = await persistDireNoteSongwriterIds(releaseId, parsed.songwriters);

    await logDistributionEvent({ releaseId, action: options.retry ? "retry_submission" : "release_submission", httpStatus: response.httpStatus, createdByAdminId: options.actorId, correlationId, requestPayload: providerRedactedPayload, responsePayload: data, responseRaw: response.raw, warnings: parsed.warnings, success: true });
    await moveQueue(releaseId, "sent_to_direnote", options.actorId, "Release sent to DireNote.", { direnoteResponse: data, warnings: parsed.warnings });
    await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: "DIRENOTE_ACCEPTED", details: { attemptId: claim.attempt.id, correlationId, trigger: options.correctionReingest ? "AUTO_AFTER_REDRESSAL_APPROVAL" : "AUTO_AFTER_QC_APPROVAL", status: automaticStatus, upc: parsed.upc, warnings: parsed.warnings } });
    await resolveAdminTask(`release:${releaseId}:direnote:validation`, "DireNote submission accepted.");
    await resolveAdminTask(`release:${releaseId}:direnote:network`, "DireNote submission accepted.");
    await finishDistributionSubmission(claim.attempt.id, { state: "submitted", httpStatus: response.httpStatus, providerReference: parsed.distributorReleaseId ?? parsed.upc ?? parsed.ingestJobId ?? null, providerStatus: "catalogue_confirmed", responseRedacted: { ...(amendment ? { amendmentRequestId: amendment.request.id, identifierPolicy: "replace" } : {}), distributorReleaseId: parsed.distributorReleaseId ?? null, upc: parsed.upc ?? null, trackIsrcs: parsed.trackIsrcs, artists: parsed.artists, songwriters: parsed.songwriters, warnings: parsed.warnings, ingestJobId: parsed.ingestJobId ?? null, providerIdempotencyKey: null, ingestJobStatus: null, pollAfterSeconds: parsed.pollAfterSeconds ?? 60 } });
    if (!amendment) {
      const { queueReleaseStatusUpdate } = await import("@/lib/email/release-outbox");
      await queueReleaseStatusUpdate(prisma, releaseId, automaticStatus);
    }
    if (amendment?.wizard && parsed.upc && assignedTrackIsrcs.length === release.tracks?.length) { const { recordAmendmentQcPassed } = await import('./release-amendment-automation'); await recordAmendmentQcPassed(amendment.request.id, claim.attempt.id); }
    if (artistCardIds.length || contributorPartyIds.length) {
      const { syncDireNoteArtistInformation, syncDireNoteSongwriterInformation } = await import("@/lib/direnote-service");
      await Promise.allSettled(artistCardIds.map(async artistCardId => {
        try {
          await ensureDireNoteArtistMapping(artistCardId, releaseId, options.actorId);
          await syncDireNoteArtistInformation(artistCardId, options.actorId, releaseId);
        } catch (error) {
          await flagArtistMappingReview({ releaseId, name: displayName(release), message: error instanceof Error ? error.message : "Accepted release needs an artist mapping check. Do not resubmit it." });
        }
      }));
      await Promise.allSettled(contributorPartyIds.map(partyId => syncDireNoteSongwriterInformation(partyId, options.actorId, releaseId)));
    }
    return { release: updatedRelease, validation, submitted: true, retryable: false, warnings: parsed.warnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : "DireNote submission failed.";
    if (providerAccepted) {
      await prisma.distributionSubmissionAttempt.updateMany({
        where: { id: claim.attempt.id, state: { not: "submitted" } },
        data: { state: "reconciliation_required", safeError: "Provider accepted; local persistence requires reconciliation." }
      });
      await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: "DIRENOTE_ACCEPTED_RECONCILIATION_REQUIRED", details: { attemptId: claim.attempt.id } });
      return { release: await getDetailedReleaseById(releaseId), validation, submitted: false, retryable: false, reconciliationRequired:true, error: "DireNote accepted this submission. HYMN needs to reconcile the result; do not submit again." };
    }
    if (!providerRequestStarted && isDireNoteRateLimit(error)) {
      // Waiting for capacity is not an outbound attempt and must not exhaust
      // the transport retry budget while the provider remains unavailable.
      if (claim.attempt.attemptCount > 1) await prisma.distributionSubmissionAttempt.update({ where: { id: claim.attempt.id }, data: { attemptCount: { decrement: 1 } } });
      const retryAfterSeconds = Math.max(1, error.retryAfterSeconds);
      await finishDistributionSubmission(claim.attempt.id, { state: 'retryable', safeError: message.slice(0,500), responseRedacted: { transportStarted: false, deferredReason: 'provider_capacity', retryAt: new Date(Date.now()+retryAfterSeconds*1000).toISOString(), ...(previousAttempt ? { correctionAttemptId: previousAttempt.id } : {}) } });
      await updateDetailedReleaseStatus(releaseId, 'queued_for_distribution', 'HYMN approval is retained. Partner delivery is waiting for request capacity.', undefined, { notify: false });
      await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: 'DIRENOTE_DELIVERY_DEFERRED', details: { attemptId: claim.attempt.id, reason: 'provider_capacity', retryAfterSeconds, transportStarted: false } });
      return { release: await getDetailedReleaseById(releaseId), validation, submitted: false, queued: true, retryable: true, retryAfterSeconds, message: 'HYMN approved this package. It is queued until partner request capacity becomes available; the package has not been sent yet.' };
    }
    console.error("[DireNote] Submission pipeline failed", { releaseId, message });
    await finishDistributionSubmission(claim.attempt.id, { state: providerRequestStarted ? "reconciliation_required" : "retryable", safeError: message.slice(0, 500) });
    await updateDetailedReleaseStatus(releaseId, providerRequestStarted ? "delivery_failed" : "queued_for_distribution", message, undefined, { notify: !amendment });
    await logDistributionEvent({ releaseId, requestPayload: redactedPayload, responsePayload: null, errors: [message], success: false });
    await createReleaseAuditLog({ releaseId, userId: options.actorId ?? null, action: "DIRENOTE_NETWORK_ERROR", details: { message } });
    await createAdminTaskOnce({ eventKey: `release:${releaseId}:direnote:network`, type: "DireNote Failed", priority: "critical", title: `DireNote submission failed: ${displayName(release)}`, body: message, href: `/admin?tab=releases&releaseId=${releaseId}`, entityType: "release", entityId: releaseId });
    return { release: await getDetailedReleaseById(releaseId), validation, submitted: false, retryable: !providerRequestStarted, retryCount: retryCountFromRelease(release) + 1, error: message };
  }
}

export async function retrySubmission(releaseId: number, options: { actorId?: number | null; siteUrl?: string } = {}) {
  return submitRelease(releaseId, { ...options, retry: true });
}

export const DistributionService = {
  validateRelease,
  buildDistributorPayload,
  buildDireNotePayloadForRelease,
  submitRelease,
  retrySubmission,
  logDistributionEvent
};

// vercel trigger
// vercel trigger 8
// vercel trigger 9

// vercel trigger 12

// vercel trigger 14
