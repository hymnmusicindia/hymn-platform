import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getDetailedReleaseByUserId, saveDraftDistributionRelease } from "@/lib/distribution-db";
import { FIRST_RELEASE_PROMOTION_CODE, getFirstReleaseEligibility } from "@/lib/first-release-promotion";
import { resolvePrivateReleaseArtworkUrl } from "@/lib/release-asset-resolution";
import { getContentIdEligibility } from "@/lib/content-id-eligibility";
import { recordGrowthEvent } from "@/lib/growth";
import { prisma } from "@/lib/prisma";
import { releaseSaveFailure } from "@/lib/release-track-save";
import { firstReleaseAttribution } from "@/lib/first-release-flow";
import {validateReleaseDocument} from '@/lib/release-attachment-validation';
import { normalizeContentIdAccessStatus, shouldAutoSelectContentId } from "@/lib/content-id-access";
import { assertCorrectionSocialSelection } from "@/lib/correction-social-policy";

export const maxDuration = 180;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  try {
    const formData = await request.formData();
    const payload = JSON.parse(String(formData.get("payload") || "{}"));
    const metadata = payload.metadata ?? {};
    const contentIdEligible = getContentIdEligibility(metadata.contentType).eligible;
    const contentIdAccess = await prisma.contentIdAccess.findUnique({ where: { userId: session.sub }, select: { status: true, channelUrl: true } });
    const contentIdAccessStatus = normalizeContentIdAccessStatus(contentIdAccess?.status);
    if (typeof metadata.licenseReceiptUrl === "string" && /^https?:/i.test(metadata.licenseReceiptUrl)) {
      const proofUrl = new URL(metadata.licenseReceiptUrl);
      if (!/^https?:$/.test(proofUrl.protocol) || metadata.licenseReceiptUrl.length > 2048) throw new Error("Document link must be a valid http or https URL.");
    }
    const draftReleaseId = payload.draftReleaseId ? Number(payload.draftReleaseId) : undefined;
    const existingRelease = draftReleaseId ? await getDetailedReleaseByUserId(session.sub, draftReleaseId) : null;
    if (draftReleaseId && !existingRelease) {
      return NextResponse.json({ error: "The release being edited was not found." }, { status: 404 });
    }
    const correctionDraft = payload.saveMode === "correction";
    if (correctionDraft && (!existingRelease || !["changes_requested", "rejected"].includes(existingRelease.status) || existingRelease.paymentStatus !== "paid")) return NextResponse.json({ error: "Only a paid release awaiting corrections can be saved as a correction draft." }, { status: 409 });
    if (correctionDraft && existingRelease) assertCorrectionSocialSelection(existingRelease, metadata);
    if (existingRelease && existingRelease.status !== "draft" && !correctionDraft) {
      return NextResponse.json({ error: "This release is no longer a draft. Open its release dashboard to see the current review status; corrections must be submitted through the correction workflow.", code: "RELEASE_NOT_DRAFT", currentStatus: existingRelease.status }, { status: 409 });
    }
    const rejectPublicDeliverable = (value: unknown) => {
      const url = String(value || "");
      if (process.env.NODE_ENV === "production" && /^(https?:)?\/\//i.test(url)) throw new Error("Public upload URLs are not accepted for unreleased release assets.");
      return url;
    };

    const artworkUrl = rejectPublicDeliverable(await resolvePrivateReleaseArtworkUrl({
      userId: session.sub,
      releaseId: draftReleaseId,
      value: metadata.uploadedArtworkUrl || metadata.existingArtworkUrl || existingRelease?.artworkUrl || ""
    }));
    const requestedFirstReleaseOffer = metadata.promotionCode === FIRST_RELEASE_PROMOTION_CODE;
    const existingMetadata = existingRelease?.metadata && typeof existingRelease.metadata === "object" ? existingRelease.metadata as Record<string, unknown> : {};
    const existingFirstReleaseOffer = existingMetadata.promotionCode === FIRST_RELEASE_PROMOTION_CODE;
    const redeemedFirstRelease = draftReleaseId ? await prisma.promotionRedemption.findFirst({ where: { releaseId: draftReleaseId, userId: session.sub, status: "REDEEMED", promotion: { code: FIRST_RELEASE_PROMOTION_CODE } }, select: { id: true } }) : null;
    const promotionEligibility = requestedFirstReleaseOffer || existingFirstReleaseOffer ? await getFirstReleaseEligibility(session.sub, draftReleaseId) : null;
    const preserveFirstReleaseOffer = Boolean(redeemedFirstRelease || (
      (requestedFirstReleaseOffer || existingFirstReleaseOffer) &&
      promotionEligibility?.eligible &&
      metadata.releaseType === "single" &&
      (metadata.tracks?.length ?? 0) === 1
    ));

    const tracks = [];
    for (const track of metadata.tracks ?? []) {
      const existingTrack = existingRelease?.tracks?.find((item: any) => item.trackNumber === track.trackNumber);
      const audioUrl = rejectPublicDeliverable(track.uploadedAudioUrl ?? track.existingAudioUrl ?? existingTrack?.audioUrl ?? "");

      let coverLicenseUrl: string | undefined;
      if (track.isCover) {
        const previous=existingTrack?.coverLicenseUrl;
        coverLicenseUrl=previous==='previously_uploaded' && !track.uploadedCoverLicenseUrl ? previous : await validateReleaseDocument({userId:session.sub,value:track.uploadedCoverLicenseUrl || previous,kind:'cover'});
      }

      tracks.push({
        trackTitle: track.trackTitle ?? "",
        language: track.language,
        lyrics: track.lyrics,
        version: track.version ?? undefined,
        trackNumber: track.trackNumber ?? tracks.length + 1,
        primaryArtist: track.primaryArtist ?? metadata.artistName ?? "",
        artistProfileIds: Array.isArray(track.artistProfileIds) ? track.artistProfileIds : [],
        featuredArtistProfileIds: Array.isArray(track.featuredArtistProfileIds) ? track.featuredArtistProfileIds : [],
        remixerProfileIds: Array.isArray(track.remixerProfileIds) ? track.remixerProfileIds : [],
        featuredArtists: track.featuredArtists ?? undefined,
        additionalPrimaryArtists: track.additionalPrimaryArtists ?? undefined,
        songwriters: track.songwriters ?? metadata.artistName ?? "",
        composers: track.composers ?? metadata.artistName ?? "",
        producers: track.producers ?? metadata.artistName ?? "",
        isrc: track.isrc ?? undefined,
        isCover: Boolean(track.isCover),
        originalArtist: track.originalArtist ?? undefined,
        originalTrackLink: track.originalTrackLink ?? undefined,
        coverLicenseConfirmed: Boolean(track.coverLicenseConfirmed || track.existingCoverLicenseConfirmed || coverLicenseUrl),
        coverLicenseUrl,
        audioUrl,
        duration: track.duration ?? "",
        bpm: track.bpm ?? null,
        musicalKey: track.musicalKey ?? undefined,
        explicitContent: Boolean(track.explicitContent),
        dolbyAtmos: Boolean(track.dolbyAtmos),
        contributors: track.contributors ?? [],
        metadata: {
          ...(track.metadata && typeof track.metadata === "object" ? track.metadata : {}),
          artistProfileIds: Array.isArray(track.artistProfileIds) ? track.artistProfileIds : [],
          featuredArtistProfileIds: Array.isArray(track.featuredArtistProfileIds) ? track.featuredArtistProfileIds : [],
          remixerProfileIds: Array.isArray(track.remixerProfileIds) ? track.remixerProfileIds : [],
          audioAssetId: Number.isInteger(Number(track.audioAssetId)) ? Number(track.audioAssetId) : undefined
        }
      });
    }

    // DireNote models a single as one catalog product whose album and track
    // titles must be identical. Treat the track title as authoritative while
    // editing so duplicated singles cannot retain a stale "- Copy" album name.
    const releaseTitle = metadata.releaseType === "single" && tracks.length === 1
      ? tracks[0].trackTitle
      : metadata.releaseTitle ?? tracks[0]?.trackTitle ?? "Untitled release";

    const release = await saveDraftDistributionRelease({
      userId: session.sub,
      draftReleaseId,
      ...(correctionDraft ? { saveMode: "correction" as const } : {}),
      expectedUpdatedAt: typeof payload.expectedUpdatedAt === "string" ? payload.expectedUpdatedAt : null,
      metadata: {
        artistName: metadata.artistName ?? "",
        trackName: metadata.tracks?.[0]?.trackTitle ?? metadata.trackName ?? metadata.releaseTitle ?? "",
        releaseTitle,
        releaseType: metadata.releaseType ?? "single",
        wizardFormatIntent: metadata.wizardFormatIntent,
        ...(existingMetadata.beatSinglePackage === 'BEAT_SINGLE_120_V1' ? {beatSinglePackage:'BEAT_SINGLE_120_V1',beatPurchaseId:existingMetadata.beatPurchaseId} : {}),
        contentType: metadata.contentType,
        sunoReceiptUrl: metadata.sunoReceiptUrl,
        sunoLink: metadata.sunoLink,
        licenseReceiptUrl: metadata.licenseReceiptUrl,
        releasePreviouslyReleased: metadata.releasePreviouslyReleased,
        audioUrl: tracks[0]?.audioUrl ?? "",
        artworkUrl,
        releaseDate: metadata.releaseDate ?? "",
        originalReleaseDate: metadata.originalReleaseDate ?? null,
        labelName: metadata.labelName ?? metadata.recordLabelName ?? null,
        labelDisplayName: metadata.labelDisplayName ?? metadata.recordLabelName ?? null,
        primaryGenre: metadata.primaryGenre ?? null,
        secondaryGenre: metadata.secondaryGenre ?? null,
        genre: metadata.genre ?? metadata.primaryGenre ?? null,
        mood: typeof metadata.mood === "string" ? metadata.mood.trim() : "",
        language: metadata.language ?? "",
        platforms: metadata.platforms ?? [],
        youtubeContentIdEnabled: !correctionDraft && contentIdEligible && (contentIdAccessStatus === "approved"
          ? shouldAutoSelectContentId({ status: contentIdAccessStatus, platforms: Array.isArray(metadata.platforms) ? metadata.platforms.filter((item: unknown): item is string => typeof item === "string") : [], contentType: metadata.contentType })
          : contentIdAccessStatus === "pending" ? false : Boolean(metadata.youtubeContentIdEnabled)),
        youtubeContentIdChannelUrl: contentIdEligible
          ? contentIdAccessStatus === "approved" ? contentIdAccess?.channelUrl || metadata.youtubeContentIdChannelUrl || "" : metadata.youtubeContentIdChannelUrl ?? ""
          : "",
        monetisationAccepted: Boolean(metadata.monetisationAccepted),
        monetisationClauses: metadata.monetisationClauses ?? {},
        territory: metadata.territory ?? "Worldwide",
        upcCode: metadata.upcCode ?? null,
        releaseTiming: metadata.releaseTiming ?? "quick_release",
        copyrightOwner: metadata.copyrightOwner ?? "",
        publishingRights: metadata.publishingRights ?? "",
        paymentModel: metadata.paymentModel ?? "one_time",
        distributionPlan: metadata.plan ?? "one_time",
        ...(existingMetadata.firstReleaseOfferExcluded === true ? { firstReleaseOfferExcluded: true } : {}),
        ...(preserveFirstReleaseOffer ? { promotionCode: FIRST_RELEASE_PROMOTION_CODE, campaignAttribution: firstReleaseAttribution(metadata.attribution ?? existingMetadata.campaignAttribution ?? {}) } : {}),
        ownershipConfirmed: Boolean(metadata.legal?.ownershipConfirmation),
        noUnauthorizedSamples: Boolean(metadata.legal?.noInfringement),
        collaboratorsCredited: Boolean(metadata.legal?.collaboratorsCredited),
        platformCompliant: Boolean(metadata.legal?.platformGuidelines),
        hymnNotLiable: Boolean(metadata.legal?.hymnNotLiable),
        agreedToTerms: Boolean(metadata.legal?.termsAccepted),
        falseMetadataAcknowledged: Boolean(metadata.legal?.falseMetadataAcknowledged),
        tracks
      }
    });

    const libraryLinks = (metadata.tracks ?? []).flatMap((track: any) => {
      const assetId = Number(track.audioAssetId);
      const trackNumber = Number(track.trackNumber);
      const savedTrack = release?.tracks?.find((item: any) => item.trackNumber === trackNumber);
      return Number.isInteger(assetId) && assetId > 0 && savedTrack?.id ? [{ assetId, releaseId: release.id, trackId: savedTrack.id }] : [];
    });
    if (libraryLinks.length) {
      const ownedAssets = await prisma.storedAsset.findMany({ where: { id: { in: libraryLinks.map((item: { assetId: number }) => item.assetId) }, ownerUserId: session.sub, assetType: "private_audio_master", uploadStatus: "ready", deletedAt: null, category: "TRACK_AUDIO_MASTER" }, select: { id: true } });
      const allowed = new Set(ownedAssets.map((item: { id: number }) => item.id));
      await prisma.releaseAssetLink.createMany({ data: libraryLinks.filter((item: { assetId: number }) => allowed.has(item.assetId)).map((item: { assetId: number; releaseId: number; trackId: number | null }) => ({ ...item, role: "TRACK_AUDIO_MASTER" })), skipDuplicates: true });
    }

    if (!draftReleaseId && release?.id) {
      await recordGrowthEvent({ event: "release_started", key: `release-start:${release.id}`, userId: session.sub, properties: { release_id: release.id } });
    }
    return NextResponse.json({ release, firstReleaseOffer: preserveFirstReleaseOffer }, { status: 201 });
  } catch (error) {
    const transient = releaseSaveFailure(error);
    if (transient) { console.error("Release draft save failed", { error }); return NextResponse.json(transient, { status: 503 }); }
    console.error("Save Draft Error:", error);
    const message = error instanceof Error ? error.message : "Could not save draft release.";
    const conflict = message.includes("updated elsewhere");
    return NextResponse.json({ error: message, ...(conflict ? { code: "DRAFT_VERSION_CONFLICT" } : {}) }, { status: conflict ? 409 : 400 });
  }
}
// vercel trigger 4
// vercel trigger 9
