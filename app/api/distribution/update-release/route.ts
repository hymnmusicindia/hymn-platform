import { assertCorrectionSocialSelection } from "@/lib/correction-social-policy";
import { assertReleaseArtistVerification, ArtistVerificationError, selectedReleaseArtistIds } from '@/lib/release-artist-verification';
import { requireCurrentPolicyAcceptance } from "@/lib/policy-agreement";
import { releaseSaveFailure } from "@/lib/release-track-save";
import { createHash } from "node:crypto";
import { matchesReceivedCorrection } from "@/lib/release-correction-workflow";
import { after, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { localPrivateStorage, type PrivateAssetType } from "@/lib/private-storage";
import { listArtistProfilesByUser, touchArtistProfiles } from "@/lib/db";
import { getDetailedReleaseById, notifyReleaseStatusChange, updatePaidDistributionRelease } from "@/lib/distribution-db";
import type { ReleaseTrack } from "@/lib/types";
import { distributionEditSchema } from "@/lib/validation";
import { assertDireNoteAssetFormat } from "@/lib/distribution-asset-format";
import { resolvePrivateReleaseArtworkUrl } from "@/lib/release-asset-resolution";
import { prisma } from "@/lib/prisma";
import {validateReleaseDocument} from '@/lib/release-attachment-validation';

type EditTrackPayload = Omit<ReleaseTrack, "id" | "releaseId" | "createdAt"> & {
  coverLicenseUrl?: string;
  existingAudioUrl?: string;
  audioAssetId?: number;
  existingCoverLicenseConfirmed?: boolean;
  coverLicenseFileKey?: string;
};

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const policyGate = await requireCurrentPolicyAcceptance(session.sub);
  if (policyGate) return policyGate;
  let submissionKey = "";
  let editedReleaseId = 0;

  try {
    const formData = await request.formData();
    const payload = JSON.parse(String(formData.get("payload") || "{}"));
    const parsed = distributionEditSchema.parse(payload);
    editedReleaseId = parsed.metadata.editReleaseId;
    submissionKey = createHash("sha256").update(JSON.stringify(parsed.metadata)).digest("hex");

    const existingRelease = await getDetailedReleaseById(parsed.metadata.editReleaseId);
    if (!existingRelease || existingRelease.userId !== session.sub) {
      return NextResponse.json({ error: "Release not found." }, { status: 404 });
    }
    assertCorrectionSocialSelection(existingRelease, parsed.metadata);
    if (matchesReceivedCorrection(existingRelease, submissionKey)) return NextResponse.json({ release: existingRelease, alreadyReceived: true });
    const existingStatus = String(existingRelease.status ?? "").trim().toLowerCase();
    const existingPaymentStatus = String(existingRelease.paymentStatus ?? "").trim().toLowerCase();
    if (!["draft", "awaiting_payment", "changes_requested", "rejected", "resubmitted"].includes(existingStatus) || existingPaymentStatus !== "paid") {
      return NextResponse.json({ error: "Only a previously paid release opened for editing can be resubmitted here." }, { status: 409 });
    }
    await assertReleaseArtistVerification(session.sub, parsed.metadata.editReleaseId, selectedReleaseArtistIds(parsed.metadata.tracks), true);
    const savedArtistIds = new Set((await listArtistProfilesByUser(existingRelease.userId)).map((profile) => profile.id));
    const invalidPrimaryArtist = parsed.metadata.tracks.some((track) =>
      [...track.artistProfileIds, ...(track.featuredArtistProfileIds ?? []), ...(track.remixerProfileIds ?? [])].some((id) => !savedArtistIds.has(id)),
    );
    if (invalidPrimaryArtist) {
      return NextResponse.json({ error: "Select primary, featured and remixer artists from your saved artist cards before submitting." }, { status: 400 });
    }

    if (parsed.metadata.releaseTiming === "schedule_release") {
      const { earliestAvailableReleaseDate } = await import("@/lib/release-holidays");
      const minimumScheduledDate = earliestAvailableReleaseDate(20);
      if (!minimumScheduledDate) return NextResponse.json({ error: "No release dates are available in the confirmed holiday calendar. Please contact HYMN." }, { status: 400 });
      if (parsed.metadata.releaseDate < minimumScheduledDate) {
        return NextResponse.json({ error: `Scheduled releases must be at least 20 days from today. Choose ${minimumScheduledDate} or later.`, minimumScheduledDate }, { status: 400 });
      }
    }

    const savePrivate = async (file: File, assetType: PrivateAssetType) => (await localPrivateStorage.upload({ ownerUserId: session.sub, releaseId: existingRelease.id, assetType, fileName: file.name, mimeType: file.type, bytes: Buffer.from(await file.arrayBuffer()) })).downloadPath;
    const artworkUpload = formData.get(parsed.metadata.artworkFileKey);
    const rawArtworkUrl = artworkUpload instanceof File
      ? await savePrivate(artworkUpload, "private_unreleased_artwork")
      : parsed.metadata.uploadedArtworkUrl ?? parsed.metadata.existingArtworkUrl ?? existingRelease.artworkUrl;
    const artworkUrl = await resolvePrivateReleaseArtworkUrl({
      userId: existingRelease.userId,
      releaseId: existingRelease.id,
      value: rawArtworkUrl
    });

    if (!artworkUrl) {
      return NextResponse.json({ error: "Artwork upload missing." }, { status: 400 });
    }
    await assertDireNoteAssetFormat({ userId: existingRelease.userId, url: artworkUrl, kind: "artwork", label: "Cover artwork" });

    await validateReleaseDocument({userId:session.sub,value:parsed.metadata.licenseReceiptUrl,kind:'ownership',allowLink:true});
    await validateReleaseDocument({userId:session.sub,value:parsed.metadata.sunoReceiptUrl,kind:'ai',allowLink:true});
    const tracks: EditTrackPayload[] = [];
    for (const track of parsed.metadata.tracks) {
      const audioUpload = formData.get(track.audioFileKey);
      const audioUrl = audioUpload instanceof File
        ? await savePrivate(audioUpload, "private_audio_master")
        : track.uploadedAudioUrl ?? track.existingAudioUrl ?? existingRelease.tracks?.find((item) => item.trackNumber === track.trackNumber)?.audioUrl ?? "";

      if (!audioUrl) {
        return NextResponse.json({ error: `Audio upload missing for ${track.trackTitle}.` }, { status: 400 });
      }
      await assertDireNoteAssetFormat({ userId: existingRelease.userId, url: audioUrl, kind: "audio", label: `Audio for ${track.trackTitle}` });

      const previousLicence=existingRelease.tracks?.find(item=>item.trackNumber===track.trackNumber)?.coverLicenseUrl;
      let coverLicenseUrl: string | undefined = track.uploadedCoverLicenseUrl || previousLicence;
      if (track.coverLicenseFileKey) {
        const licenseUpload = formData.get(track.coverLicenseFileKey);
        if (licenseUpload instanceof File) {
          coverLicenseUrl = await savePrivate(licenseUpload, "private_cover_licence");
        } else if (!(track.existingCoverLicenseConfirmed ?? track.coverLicenseConfirmed) && !coverLicenseUrl) {
          return NextResponse.json({ error: `Cover license missing for ${track.trackTitle}.` }, { status: 400 });
        }
      }

      if(coverLicenseUrl && coverLicenseUrl!=='previously_uploaded')coverLicenseUrl=await validateReleaseDocument({userId:session.sub,value:coverLicenseUrl,kind:'cover'});
      tracks.push({
        trackTitle: track.trackTitle,
        language: track.language,
        lyrics: track.lyrics,
        metadata: { ...track.metadata, artistProfileIds: track.artistProfileIds, featuredArtistProfileIds: track.featuredArtistProfileIds, remixerProfileIds: track.remixerProfileIds },
        version: track.version,
        trackNumber: track.trackNumber,
        primaryArtist: track.primaryArtist,
        featuredArtists: track.featuredArtists,
        additionalPrimaryArtists: track.additionalPrimaryArtists,
        songwriters: track.songwriters,
        composers: track.composers,
        producers: track.producers,
        isrc: track.isrc,
        isCover: track.isCover,
        originalArtist: track.originalArtist,
        originalTrackLink: track.originalTrackLink,
        coverLicenseConfirmed: track.coverLicenseConfirmed || track.existingCoverLicenseConfirmed || Boolean(coverLicenseUrl),
        coverLicenseUrl,
        audioUrl,
        audioAssetId: track.audioAssetId,
        duration: track.duration,
        bpm: track.bpm,
        musicalKey: track.musicalKey,
        explicitContent: track.explicitContent,
        dolbyAtmos: track.dolbyAtmos,
        contributors: track.contributors
      });
    }

    const artistProfileIds = [...new Set(parsed.metadata.tracks.flatMap((track) => [
      ...(track.artistProfileIds ?? []),
      ...(track.featuredArtistProfileIds ?? []),
      ...(track.remixerProfileIds ?? [])
    ]))];
    await touchArtistProfiles(session.sub, artistProfileIds);

    const resolvedReleaseTitle = parsed.metadata.releaseType === "single" && parsed.metadata.tracks.length === 1
      ? parsed.metadata.tracks[0]?.trackTitle?.trim() || parsed.metadata.releaseTitle?.trim() || "Untitled release"
      : parsed.metadata.releaseTitle?.trim() || parsed.metadata.tracks[0]?.trackTitle || "Untitled release";
    const release = await updatePaidDistributionRelease({
      deferStatusNotifications: true,
      submissionKey,
      userId: existingRelease.userId,
      releaseId: parsed.metadata.editReleaseId,
      metadata: {
        artistName: parsed.metadata.artistName,
        trackName: parsed.metadata.tracks[0]?.trackTitle ?? resolvedReleaseTitle,
        releaseTitle: resolvedReleaseTitle,
        releaseType: parsed.metadata.releaseType,
        contentType: parsed.metadata.contentType,
        sunoReceiptUrl: parsed.metadata.sunoReceiptUrl,
        sunoLink: parsed.metadata.sunoLink,
        licenseReceiptUrl: parsed.metadata.licenseReceiptUrl,
        releasePreviouslyReleased: parsed.metadata.releasePreviouslyReleased,
        youtubeContentIdEnabled: parsed.metadata.youtubeContentIdEnabled,
        youtubeContentIdChannelUrl: parsed.metadata.youtubeContentIdChannelUrl ?? undefined,
        monetisationAccepted: parsed.metadata.monetisationAccepted,
        monetisationClauses: parsed.metadata.monetisationClauses,
        audioUrl: tracks[0]?.audioUrl ?? existingRelease.audioUrl,
        artworkUrl,
        releaseDate: parsed.metadata.releaseDate,
        originalReleaseDate: parsed.metadata.releasePreviouslyReleased ? parsed.metadata.originalReleaseDate : undefined,
        labelName: parsed.metadata.labelName,
        labelDisplayName: parsed.metadata.labelName ?? parsed.metadata.recordLabelName,
        primaryGenre: parsed.metadata.primaryGenre,
        secondaryGenre: parsed.metadata.secondaryGenre,
        genre: parsed.metadata.primaryGenre,
        mood: parsed.metadata.mood,
        language: parsed.metadata.language,
        platforms: parsed.metadata.platforms,
        territory: parsed.metadata.territory,
        upcCode: parsed.metadata.upcCode,
        releaseTiming: parsed.metadata.releaseTiming,
        ownershipConfirmed: parsed.metadata.legal.ownershipConfirmation,
        noUnauthorizedSamples: parsed.metadata.legal.noInfringement,
        collaboratorsCredited: parsed.metadata.legal.collaboratorsCredited,
        platformCompliant: parsed.metadata.legal.platformGuidelines,
        hymnNotLiable: parsed.metadata.legal.hymnNotLiable,
        agreedToTerms: parsed.metadata.legal.termsAccepted,
        falseMetadataAcknowledged: parsed.metadata.legal.falseMetadataAcknowledged,
        copyrightOwner: parsed.metadata.copyrightOwner,
        publishingRights: parsed.metadata.publishingRights,
        paymentModel: parsed.metadata.paymentModel,
        paymentStatus: "paid",
        distributionPlan: parsed.metadata.plan,
        tracks
      }
    });

    if (!release) {
      return NextResponse.json({ error: "Release not found." }, { status: 404 });
    }

    const libraryLinks = parsed.metadata.tracks
      .filter((track) => Number.isInteger(track.audioAssetId) && (track.audioAssetId ?? 0) > 0)
      .map((track) => ({ assetId: track.audioAssetId as number, releaseId: release.id, trackId: release.tracks?.find((item) => item.trackNumber === track.trackNumber)?.id ?? null }));
    if (libraryLinks.length) {
      const ownedAssets = await prisma.storedAsset.findMany({ where: { id: { in: libraryLinks.map((item) => item.assetId) }, ownerUserId: session.sub, assetType: "private_audio_master", uploadStatus: "ready", deletedAt: null, category: "TRACK_AUDIO_MASTER" }, select: { id: true } });
      const allowed = new Set(ownedAssets.map((asset) => asset.id));
      await prisma.releaseAssetLink.createMany({ data: libraryLinks.filter((item) => allowed.has(item.assetId)).map((item) => ({ ...item, role: "TRACK_AUDIO_MASTER" })), skipDuplicates: true });
    }

    if (!(release.metadata?.correctionReview as { submissionKey?: string } | undefined)?.submissionKey) after(async () => { await notifyReleaseStatusChange(release, "under_review", "Your corrections were received for HYMN review.").catch(error => console.error("Correction confirmation deferred", { releaseId: release.id, error })); });
    return NextResponse.json({ release });
  } catch (error) {
    if (error instanceof ArtistVerificationError) return NextResponse.json({ error: error.message, code: 'ARTIST_PROFILE_CONFIRMATION_REQUIRED' }, { status: 409 });
    // A response/queue failure after the save must not report a failed submission.
    // Recover only this exact owned payload, never another tab's different changes.
    if (editedReleaseId && submissionKey) {
      const received = await getDetailedReleaseById(editedReleaseId).catch(() => null);
      if (received?.userId === session.sub && matchesReceivedCorrection(received, submissionKey)) {
        console.warn("Correction saved; recovered response after post-save failure", { releaseId: editedReleaseId });
        return NextResponse.json({ release: received, alreadyReceived: true });
      }
    }
    const transient = releaseSaveFailure(error);
    if (transient) { console.error("Release persistence failed", { error }); return NextResponse.json(transient, { status: 503 }); }
    const message = error instanceof Error ? error.message : "Could not update distribution release.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
// vercel trigger 6
// vercel trigger 9
