"use client";
import { measuredPaymentOptions, measurePaymentFailures } from '@/lib/conversion-payment-options';
import { ArtworkTextCheck } from "./artwork-text-check";
import { openSubscriptions } from "./subscription-options";
import { ReleaseDateCalendar } from "./distribution/release-date-calendar";
import { earliestAvailableReleaseDate, releaseDateRestriction } from "@/lib/release-holidays";
import { AdjacentServices } from './adjacent-services';
import { BEAT_SINGLE_PRICE } from '@/lib/commerce-offers';
import { TrackMetadataOverview } from "./distribution/track-metadata-overview";
import {subscriptionPaymentFailureMessage} from "@/lib/subscription-recurrence";
import { DistributionReferenceBrowser } from "./distribution-insights-panel";
import { correctionSocialRestricted } from "@/lib/correction-social-policy";
import { CorrectionStoreNotice } from "./distribution/correction-store-notice";
import { AudioBatchDrop } from "./distribution/audio-batch-drop";
import { ContentOwnershipChoice } from "./distribution/content-ownership-choice";
import { StoreChoice } from "./distribution/store-choice";
import { IncludedStores } from "./distribution/included-stores";
import { ReleaseAmendmentConfirmation } from './release-amendment-confirmation';
import { activeAmendmentStatuses } from '@/lib/release-amendment-presentation';
import "./release-welcome.css";
import "./release-form-polish.css";
import { SaveIndicator } from "./distribution/save-indicator";
import "./release-sheet.css";
import "./release-editor-layout.css";
import "./release-mobile.css";
import "./release-track-manager.css";
import { ReleaseTrackActions } from "./release-track-actions";
import layoutStyles from "./distribution-layout.module.css";
import { ReleasePrefillPanel } from "./distribution/release-prefill-panel";
import { matchingSafePrefills, usablePrefill } from "@/lib/release-prefill-review";
import { ReleaseFieldErrors } from "./distribution/release-field-errors";
import { ReleaseReviewDialog } from "./distribution/release-review-dialog";
import { ArtistCardCorrectionDialog } from './artist-card-correction-dialog';
import { AgreementEvidenceLayout } from './agreement-evidence-banner';
import { AgreementCloudPicker } from './agreement-cloud-picker';
import { MissingReleaseDetailsDialog, type RequiredReleaseDetail } from './distribution/missing-release-details-dialog';
import { instagramProfilePattern } from '@/lib/validation';
import { serverRequiredDetail } from '@/lib/release-required-details';
import { useReleaseSheetNavigation } from "./distribution/use-release-sheet-navigation";
import { ReleaseStageCarousel } from "./release-stage-carousel";
import { ReleaseNavigationSlot } from "./release-navigation-slot";
import { loadBioRazorpay as loadRazorpayCheckout } from "@/lib/client-razorpay";

import { customerMessage } from "@/lib/customer-message";
import { checkoutPlan } from "@/lib/distribution-checkout-plan";
import { distributionSubmittedUrl, isCompletedDistributionSubmission } from "@/lib/distribution-return";
import { getContentIdEligibility } from "@/lib/content-id-eligibility";
import { shouldAutoSelectContentId, type ContentIdAccessStatus } from "@/lib/content-id-access";
import { FIRST_RELEASE_BASE_DISCOUNT } from "@/lib/first-release-pricing";
import { wizardTrackTitle } from "@/lib/distribution-title";

import clsx from "clsx";
import { OperationProgressLabel } from "./ui/operation-progress-label";
import { FinalReleaseConfirmation } from "./final-release-confirmation";
import { useOperationProgress } from "./ui/use-operation-progress";
import { uploadReleaseDocument } from "@/lib/client-release-document-upload";
import { normalizeUploadMime } from "@/lib/upload-mime";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Crown,
  Disc3,
  FileUp,
  LoaderCircle,
  Search,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  GripVertical,
  UploadCloud,
  X,
} from "lucide-react";
import { useArtistProfileVerification, MissingArtistInstagramError } from "@/components/distribution/artist-profile-verification";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CustomerOverlay } from "@/components/customer-overlay";
import { useAccessibleDialog } from "@/components/ui/use-accessible-dialog";
import NextImage from "next/image";
import { useRouter } from "next/navigation";
import { resolveReleaseArtistIds, replaceReleaseArtists } from "@/lib/release-artist-scope";
import { submitCorrectionPackage } from "@/lib/client-correction-submit";
import { artistCreditNames, artistSelectionIssue, selectedArtistCreditNames, restoreArtistProfileIds, selectPrimaryArtistProfile } from "@/lib/release-artist-validation";
import { ArtistPicker } from "@/components/artist-picker";
import { ArtistRoleHelp } from "@/components/artist-role-help";
import { prepareAudioWaveformFile, seedAudioWaveform } from "@/lib/client-audio-waveform";
import { AudioWaveform } from "@/components/audio-waveform";
import { GenreSelector } from "@/components/genre-selector";
import { MoodSelector } from "@/components/mood-selector";
import {
  ContributorsModal,
  CountrySelector,
  MonetisationConsentModal,
  SuccessState,
  createMonetisationClauseState,
  type ContributorDraft,
  type ContributorModalState,
  type MonetisationClauseState,
} from "@/components/release-form-support";

type PrivateUploadType = "private_audio_master" | "private_unreleased_artwork" | "private_cover_licence" | "private_ownership_proof" | "private_ai_receipt";

function uploadPrivateAsset(file: File, assetType: PrivateUploadType, options: { releaseId?: number; signal?: AbortSignal; onProgress?: (loaded: number, total: number) => void; attempt?: number } = {}) {
  if (options.releaseId && (assetType === "private_ownership_proof" || assetType === "private_ai_receipt" || assetType === "private_cover_licence")) return uploadReleaseDocument(file, assetType, { ...options, releaseId: options.releaseId });
  return new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/assets");
    request.responseType = "json";
    request.upload.onprogress = (event) => options.onProgress?.(event.loaded, event.total || file.size);
    request.onerror = () => {
      if ((options.attempt ?? 0) < 2 && !options.signal?.aborted) {
        window.setTimeout(() => uploadPrivateAsset(file, assetType, { ...options, attempt: (options.attempt ?? 0) + 1 }).then(resolve, reject), 800 * 2 ** (options.attempt ?? 0));
      } else reject(new Error("Could not reach the upload service after 3 attempts. Check your connection and try again."));
    };
    request.onabort = () => reject(new DOMException("Upload cancelled.", "AbortError"));
    request.onload = () => {
      const body = typeof request.response === "string"
        ? (() => { try { return JSON.parse(request.response); } catch { return {}; } })()
        : request.response || {};
      if (request.status < 200 || request.status >= 300) {
        if (request.status >= 500 && (options.attempt ?? 0) < 2 && !options.signal?.aborted) {
          window.setTimeout(() => uploadPrivateAsset(file, assetType, { ...options, attempt: (options.attempt ?? 0) + 1 }).then(resolve, reject), 800 * 2 ** (options.attempt ?? 0));
          return;
        }
        reject(new Error(body.error || `Private upload failed (HTTP ${request.status || "unknown"}).`));
        return;
      }
      if (!body.asset?.downloadPath) {
        reject(new Error("The upload completed without a download path."));
        return;
      }
      resolve(body.asset.downloadPath);
    };
    options.signal?.addEventListener("abort", () => request.abort(), { once: true });
    const form = new FormData();
    form.set("file", file);
    form.set("assetType", assetType);
    if (options.releaseId) form.set("releaseId", String(options.releaseId));
    request.send(form);
  });
}

async function uploadPrivateAudio(file: File, options: { releaseId: number; trackId?: number; clientTrackId?: string; signal?: AbortSignal; onProgress?: (loaded: number, total: number) => void } ) {
  const configResponse = await fetch(`/api/uploads/sessions?releaseId=${options.releaseId}`, { signal: options.signal });
  const configBody = await configResponse.json();
  if (!configResponse.ok) throw new Error(configBody.error || "Could not prepare the upload.");
  const chunkSize = Number(configBody.config?.chunkSize);
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1) throw new Error("Upload configuration is unavailable.");
  const chunkHashes: string[] = [];
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    options.signal?.throwIfAborted();
    const hash = await crypto.subtle.digest("SHA-256", await file.slice(offset, offset + chunkSize).arrayBuffer());
    chunkHashes.push(Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join(""));
  }
  const createResponse = await fetch("/api/uploads/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, signal: options.signal, body: JSON.stringify({ releaseId: options.releaseId, trackId: options.trackId, clientTrackId: options.clientTrackId, assetCategory: "TRACK_AUDIO_MASTER", originalFilename: file.name, mimeType: file.type, totalSize: file.size, chunkHashes }) });
  const created = await createResponse.json().catch(() => ({}));
  if (!createResponse.ok) throw new Error(created.error || "Could not start resumable upload.");
  const uploadId = String(created.session.id);
  const size = Number(created.session.chunkSize);
  const total = Number(created.session.totalChunks);
  const existing = new Set<number>(Array.isArray(created.session.uploadedChunks) ? created.session.uploadedChunks : []);
  const uploaded = new Array<number>(total).fill(0).map((_, index) => existing.has(index) ? Math.min(size, file.size - index * size) : 0);
  let nextIndex = 0;

  const uploadChunk = async (index: number) => {
    const start = index * size;
    const chunk = file.slice(start, Math.min(start + size, file.size));
    if (existing.has(index)) return;
    let attempt = 0;
    while (true) try {
      await new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("PUT", `/api/uploads/sessions/${uploadId}/chunks/${index}`);
      request.responseType = "json";
      request.upload.onprogress = (event) => {
        uploaded[index] = Math.min(event.loaded, chunk.size);
        options.onProgress?.(uploaded.reduce((sum, value) => sum + value, 0), file.size);
      };
      request.onerror = () => reject(new Error("Could not reach the chunk upload service."));
      request.onabort = () => reject(new DOMException("Upload cancelled.", "AbortError"));
      request.onload = () => {
        const body = typeof request.response === "string"
          ? (() => { try { return JSON.parse(request.response); } catch { return {}; } })()
          : request.response || {};
        if (request.status < 200 || request.status >= 300) {
          reject(new Error(body.error || `Audio upload failed (HTTP ${request.status || "unknown"}).`));
          return;
        }
        uploaded[index] = chunk.size;
        options.onProgress?.(uploaded.reduce((sum, value) => sum + value, 0), file.size);
        resolve();
      };
      options.signal?.addEventListener("abort", () => request.abort(), { once: true });
      request.setRequestHeader("Content-Type", "application/octet-stream");
      request.send(chunk);
    });
      break;
    } catch (error) {
      attempt += 1;
      if (attempt >= Number(created.config?.retryLimit || 3) || options.signal?.aborted) throw error;
      await new Promise(resolve => window.setTimeout(resolve, 500 * (2 ** (attempt - 1))));
    }
  };

  const concurrency = Math.max(1, Math.min(Number(created.config?.maxConcurrency || 3), total));
  const workers = Array.from({ length: concurrency }, async () => {
    while (nextIndex < total) {
      const index = nextIndex++;
      await uploadChunk(index);
    }
  });
  await Promise.all(workers);

  let body: any = {};
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await fetch(`/api/uploads/sessions/${uploadId}/complete`, { method: "POST", signal: options.signal });
    body = await response.json().catch(() => ({}));
    if (response.ok && body.asset?.downloadPath) break;
    if (response.status !== 202 && response.status !== 504) throw new Error(body.error || `Could not finalize audio upload (HTTP ${response.status}).`);
    await new Promise(resolve => window.setTimeout(resolve, 1500));
  }
  if (!body.asset?.downloadPath) throw new Error("The audio upload could not be finalized. Please try again.");
  return body.asset.downloadPath as string;
}
import { ArtworkSquareDropzone } from "@/components/artwork-square-dropzone";
import { UploadDropzone } from "@/components/upload-dropzone";
import { ContextualHelp } from "@/components/contextual-help";
import {
  findDistributionPlan,
  type DistributionPlanOption,
} from "@/lib/distribution-plans";
import {
  getTrackPricingQuote,
  getUgcAddonPrice,
  getYoutubeContentIdAddonPrice,
} from "@/lib/distribution-pricing";
import {
  socialPlatforms,
  storePlatforms,
  versionOptions,
} from "@/lib/release-config";
import type {
  ArtistProfile,
  ContributorCredit,
  DistributionQueueSummary,
  Release,
} from "@/lib/types";
import { DIRENOTE_GENRES, DIRENOTE_SUBGENRES_BY_GENRE, DIRENOTE_LANGUAGES, DIRENOTE_CONTENT_TYPES, normalizeDireNoteContentType } from "@/lib/direnote-config";
import { readTrackLanguage } from "@/lib/track-language";
import { releaseAlreadyInReview } from "@/lib/release-correction-workflow";
import { LanguageFieldHelp } from "@/components/language-field-help";
import type { ReleasePrefillSuggestion } from "@/lib/release-prefill";

type TrackDraft = {
  id: string;
  trackNumber: number;
  trackTitle: string;
  suggestedTitleUnconfirmed: boolean;
  existingIsrcCode: string;
  versionPreset: string;
  customVersion: string;
  primaryArtistIds: number[];
  primaryArtistQuery: string;
  featuredArtists: string;
  featuredArtistIds: number[];
  featuredArtistQuery: string;
  remixers: string;
  remixerIds: number[];
  remixerQuery: string;
  songwriters: ContributorDraft[];
  composers: ContributorDraft[];
  producers: ContributorDraft[];
  isCover: boolean;
  originalArtist: string;
  originalTrackLink: string;
  coverLicenseFile: File | null;
  coverLicenseFileName: string;
  existingCoverLicenseConfirmed: boolean;
  audioFile: File | null;
  audioFileName: string;
  existingAudioUrl: string;
  audioAssetId?: number;
  audioUploadStatus: "idle" | "uploading" | "uploaded" | "failed";
  audioUploadProgress: number;
  audioBytesUploaded: number;
  audioTotalBytes: number;
  requiresAudioReplacement: boolean;
  audioPreviewUrl: string;
  duration: string;
  titleLanguage: string;
  lyrics: string;
  explicitContent: boolean;
  dolbyAtmos: boolean;
};

type AudioLibraryPrefill = {
  assetId: number;
  audioUrl: string;
  fileName: string;
  checksum: string;
  prior?: { release: Record<string, any>; track: Record<string, any> | null } | null;
};

type PendingAudioUpload = {
  id: string;
  clientTrackId: string | null;
  originalFilename: string;
  totalSize: number;
  bytesUploaded: number;
  status: string;
};

type ReleaseDraft = {
  contentType: string;
  sunoReceiptUrl: string;
  sunoLink: string;
  licenseReceiptUrl: string;
  releasePreviouslyReleased: boolean;
  upcCode: string;
  existingIsrcCode: string;
  releaseTitle: string;
  recordLabelName: string;
  primaryGenre: string;
  secondaryGenre: string;
  mood: string;
  language: string;
  territory: "Worldwide" | "Selected countries";
  selectedCountries: string[];
  releaseTiming: "quick_release" | "schedule_release";
  scheduledReleaseDate: string;
  originalReleaseDate: string;
  copyrightOwner: string;
  publishingRights: string;
};

type LegalState = {
  ownershipConfirmation: boolean;
  noInfringement: boolean;
  collaboratorsCredited: boolean;
  platformGuidelines: boolean;
  hymnNotLiable: boolean;
  termsAccepted: boolean;
  falseMetadataAcknowledged: boolean;
  fraudWarningAccepted: boolean;
};

type ValidationIssue = RequiredReleaseDetail;

const RELEASE_WELCOME_MS = 2400;

const steps = [
  "Add music",
  "Artists",
  "Release info",
  "Tracks",
  "Artwork & audio",
  "Delivery",
  "",
  "Review & submit",
] as const;
const visibleStepIndexes = [1, 0, 3, 4, 2, 5, 7] as const;
const menuStepIndexes = visibleStepIndexes;
const stepMenuLabels: Record<number, string> = {
  0: "Music",
  1: "Artists",
  2: "Release details",
  3: "Credits & tracks",
  4: "Cover artwork",
  5: "Delivery",
  7: "Review",
};
const defaultLegalState: LegalState = {
  ownershipConfirmation: false,
  noInfringement: false,
  collaboratorsCredited: false,
  platformGuidelines: false,
  hymnNotLiable: false,
  termsAccepted: false,
  falseMetadataAcknowledged: false,
  fraudWarningAccepted: false,
};

function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto)
    return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createContributor(): ContributorDraft {
  return {
    id: createId(),
    partyId: undefined,
    legalName: "",
    artistName: "",
    ipi: "",
    iprsMember: false,
    instagramUrl: "",
    xUrl: "",
  };
}

function createTrack(trackNumber = 1): TrackDraft {
  return {
    id: createId(),
    trackNumber,
    trackTitle: "",
    suggestedTitleUnconfirmed: false,
    existingIsrcCode: "",
    versionPreset: "Original",
    customVersion: "",
    primaryArtistIds: [],
    primaryArtistQuery: "",
    featuredArtists: "",
    featuredArtistIds: [],
    featuredArtistQuery: "",
    remixers: "",
    remixerIds: [],
    remixerQuery: "",
    songwriters: [createContributor()],
    composers: [createContributor()],
    producers: [createContributor()],
    isCover: false,
    originalArtist: "",
    originalTrackLink: "",
    coverLicenseFile: null,
    coverLicenseFileName: "",
    existingCoverLicenseConfirmed: false,
    audioFile: null,
    audioFileName: "",
    existingAudioUrl: "",
    audioUploadStatus: "idle",
    audioUploadProgress: 0,
    audioBytesUploaded: 0,
    audioTotalBytes: 0,
    requiresAudioReplacement: false,
    audioPreviewUrl: "",
    duration: "",
    titleLanguage: "",
    lyrics: "",
    explicitContent: false,
    dolbyAtmos: false,
  };
}

function isPlaceholderTrackTitle(value: string) {
  return /^(?:track\s*\d+|untitled(?:\s+(?:track|single|release))?)$/i.test(value.trim());
}

function correctionMentions(release: Release | null | undefined, pattern: RegExp) {
  return Boolean(release?.reviewIssues?.fields.some((issue) => pattern.test(`${issue.field} ${issue.label} ${issue.note ?? ""}`)));
}
function correctionRequiresTrackAudio(release: Release | null | undefined, index: number) {
  return Boolean(release?.reviewIssues?.fields.some((issue) => {
    const text = `${issue.field} ${issue.label} ${issue.note ?? ""}`;
    // Provider commentary often mentions audio generally. Require an explicit
    // track field or a clear request to replace that track's master.
    if (new RegExp(`^tracks\\.${index}\\.(?:audio_url|audio)$`, "i").test(issue.field.trim())) return true;
    const trackRef = new RegExp(`\\b(?:track|recording)\\s*#?${index + 1}\\b`, "i").test(text);
    return trackRef && /(?:replace|upload|provide|resend).{0,50}(?:audio|master)|(?:audio|master).{0,50}(?:replace|upload|provide|resend)/i.test(text);
  }));
}
function fileNameFromUrl(value: string) {
  if (!value) return "";
  const clean = value.split("?")[0].split("#")[0];
  const parts = clean.split("/");
  return decodeURIComponent(parts[parts.length - 1] || "");
}

function splitContributorNames(value?: string | null, role?: ContributorCredit["role"], structured?: ContributorCredit[]) {
  const matching = structured?.filter((entry) => entry.role === role) ?? [];
  if (matching.length) return matching.map((entry) => ({
    id: entry.clientReference || createId(),
    partyId: entry.partyId,
    legalName: entry.legalName || "",
    artistName: entry.artistName || "",
    ipi: entry.ipi || "",
    iprsMember: Boolean(entry.iprsMember),
    instagramUrl: entry.instagramUrl || "",
    xUrl: entry.xUrl || ""
  }));
  const names = (value ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) return [createContributor()];
  return names.map((name) => ({
    id: createId(),
    legalName: role === "producer" ? "" : name,
    artistName: role === "producer" ? name : "",
  }));
}

function safeRevokePreviewUrl(value: string) {
  if (value.startsWith("blob:")) URL.revokeObjectURL(value);
}

function createInitialReleaseDraft(
  initialRelease: Release | null | undefined,
  minimumScheduledDate: string,
  prefillSuggestions: ReleasePrefillSuggestion[] = [],
  audioLibraryPrefill?: AudioLibraryPrefill,
  preserveReleaseDate = false,
): ReleaseDraft {
  if (!initialRelease) {
    const suggested = Object.fromEntries(prefillSuggestions.map((item) => [item.field, item.value]));
    const prior = audioLibraryPrefill?.prior?.release;
    const priorMetadata = prior?.metadata && typeof prior.metadata === "object" ? prior.metadata as Record<string, any> : {};
    return {
      releasePreviouslyReleased: Boolean(prior),
      contentType: "", sunoReceiptUrl: "", sunoLink: "", licenseReceiptUrl: "",
      upcCode: "",
      existingIsrcCode: "",
      releaseTitle: "",
      recordLabelName: (prior?.labelName || prior?.labelDisplayName || suggested.recordLabelName) ?? "",
      primaryGenre: (prior?.primaryGenre || prior?.genre || priorMetadata.primaryGenre || suggested.primaryGenre) ?? "",
      secondaryGenre: (prior?.secondaryGenre || priorMetadata.secondaryGenre || suggested.secondaryGenre) ?? "",
      mood: prior?.mood || priorMetadata.mood || "",
      language: (prior?.language || priorMetadata.language || suggested.language) ?? "",
      territory: prior?.territory || priorMetadata.territory || "Worldwide",
      selectedCountries: [],
      releaseTiming: "quick_release",
      scheduledReleaseDate: minimumScheduledDate,
      originalReleaseDate: "",
      copyrightOwner: (prior?.copyrightOwner || priorMetadata.copyrightOwner || suggested.copyrightOwner) ?? "",
      publishingRights: (prior?.publishingRights || priorMetadata.publishingRights || suggested.publishingRights) ?? "",
    };
  }

  const territory =
    initialRelease.territory && initialRelease.territory !== "Worldwide"
      ? "Selected countries"
      : "Worldwide";
  const existingScheduledDate = initialRelease.releaseDate?.slice(0, 10) ?? "";
  return {
    releasePreviouslyReleased: Boolean(
      initialRelease.releasePreviouslyReleased,
    ),
    contentType: normalizeDireNoteContentType(initialRelease.contentType),
    sunoReceiptUrl: initialRelease.sunoReceiptUrl ?? initialRelease.suno_receipt_url ?? "",
    sunoLink: initialRelease.sunoLink ?? "",
    licenseReceiptUrl: initialRelease.licenseReceiptUrl ?? initialRelease.license_receipt_url ?? initialRelease.licenseDocumentUrl ?? initialRelease.beatLicenseUrl ?? "",
    upcCode: initialRelease.upcCode ?? "",
    originalReleaseDate: initialRelease.originalReleaseDate?.slice(0, 10) ?? "",
    existingIsrcCode: initialRelease.tracks?.[0]?.isrc ?? "",
    releaseTitle: initialRelease.status === "draft" && /^(?:untitled(?:\s+(?:single|ep|album|release))?)$/i.test(initialRelease.releaseTitle?.trim() || "")
      ? ""
      : initialRelease.releaseTitle?.trim() || "",
    recordLabelName:
      initialRelease.labelName?.trim() ||
      initialRelease.labelDisplayName?.trim() ||
      "",
    primaryGenre:
      initialRelease.primaryGenre?.trim() || initialRelease.genre?.trim() || "",
    secondaryGenre:
      initialRelease.secondaryGenre?.trim() ||
      initialRelease.primaryGenre?.trim() ||
      initialRelease.genre?.trim() ||
      "",
    mood:
      typeof initialRelease.mood === "string" ? initialRelease.mood.trim() : "",
    language: initialRelease.language || "",
    territory: territory as ReleaseDraft["territory"],
    selectedCountries:
      territory === "Selected countries"
        ? (initialRelease.territory
            ?.replace(/^Worldwide excluding\s+/i, "")
            .split(",")
            .map((country) => country.trim())
            .filter(Boolean) ?? [])
        : [],
    releaseTiming:
      initialRelease.releaseTiming === "schedule_release"
        ? "schedule_release"
        : "quick_release",
    scheduledReleaseDate:
      initialRelease.releaseTiming === "schedule_release" &&
      (preserveReleaseDate || existingScheduledDate >= minimumScheduledDate)
        ? existingScheduledDate
        : minimumScheduledDate,
    copyrightOwner: initialRelease.copyrightOwner?.trim() || "",
    publishingRights: initialRelease.publishingRights?.trim() || "",
  };
}

function createInitialLegalState(
  initialRelease: Release | null | undefined,
): LegalState {
  if (!initialRelease) return defaultLegalState;
  return {
    ownershipConfirmation: Boolean(initialRelease.ownershipConfirmed),
    noInfringement: Boolean(initialRelease.noUnauthorizedSamples),
    collaboratorsCredited: Boolean(initialRelease.collaboratorsCredited),
    platformGuidelines: Boolean(initialRelease.platformCompliant),
    hymnNotLiable: Boolean(initialRelease.hymnNotLiable),
    termsAccepted: Boolean(initialRelease.agreedToTerms),
    falseMetadataAcknowledged: Boolean(
      initialRelease.falseMetadataAcknowledged,
    ),
    fraudWarningAccepted: true,
  };
}

function createTracksFromRelease(
  initialRelease: Release | null | undefined,
  audioLibraryPrefill?: AudioLibraryPrefill,
): TrackDraft[] {
  const sourceTracks = initialRelease?.tracks?.length
    ? initialRelease.tracks
    : audioLibraryPrefill?.prior?.track
      ? [audioLibraryPrefill.prior.track as any]
    : initialRelease
      ? [
          {
            id: 1,
            releaseId: initialRelease.id,
            trackTitle:
              initialRelease.trackName || initialRelease.releaseTitle || "",
            version: undefined,
            trackNumber: 1,
            primaryArtist: initialRelease.artistName,
            featuredArtists: undefined,
            additionalPrimaryArtists: undefined,
            songwriters: initialRelease.artistName,
            composers: initialRelease.artistName,
            producers: initialRelease.artistName,
            isrc: undefined,
            isCover: false,
            originalArtist: undefined,
            originalTrackLink: undefined,
            coverLicenseConfirmed: false,
             audioUrl: initialRelease.audioUrl,
            duration: "",
            bpm: null,
            musicalKey: undefined,
            explicitContent: false,
            dolbyAtmos: false,
            createdAt: initialRelease.createdAt,
          },
        ]
      : [];

  return (sourceTracks.length ? sourceTracks : [null]).map((track, index) => {
    const version = (track?.version?.trim() ||
      "Original") as (typeof versionOptions)[number];
    const legacyExplicitVersion = version.toLowerCase() === "explicit";
    const trackMetadata = track?.metadata && typeof track.metadata === "object"
      ? track.metadata as Record<string, unknown>
      : {};
    const nestedTrackMetadata = trackMetadata.metadata && typeof trackMetadata.metadata === "object"
      ? trackMetadata.metadata as Record<string, unknown>
      : {};
    const savedArtistProfileIds = Array.isArray(track?.artistProfileIds) ? track.artistProfileIds : Array.isArray(trackMetadata.artistProfileIds)
      ? trackMetadata.artistProfileIds
      : Array.isArray(nestedTrackMetadata.artistProfileIds)
        ? nestedTrackMetadata.artistProfileIds
        : [];
    const savedPrimaryArtistIds = savedArtistProfileIds
      .map((id: unknown) => Number(id))
      .filter((id: number): id is number => Number.isInteger(id) && id > 0);
    return {
      id: typeof (trackMetadata.clientTrackId ?? nestedTrackMetadata.clientTrackId) === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(String(trackMetadata.clientTrackId ?? nestedTrackMetadata.clientTrackId))
        ? String(trackMetadata.clientTrackId ?? nestedTrackMetadata.clientTrackId)
        : initialRelease && typeof track?.id === "number" ? `existing-track-${track.id}` : createId(),
      trackNumber: track?.trackNumber ?? index + 1,
      trackTitle: wizardTrackTitle(track?.trackTitle, Boolean(initialRelease)),
      suggestedTitleUnconfirmed: trackMetadata.suggestedTitleUnconfirmed === true || nestedTrackMetadata.suggestedTitleUnconfirmed === true,
      existingIsrcCode: track?.isrc?.trim() || "",
      versionPreset: legacyExplicitVersion
        ? "Original"
        : versionOptions.includes(version)
          ? version
          : "Other",
      customVersion:
        legacyExplicitVersion || versionOptions.includes(version) ? "" : version,
      primaryArtistIds: savedPrimaryArtistIds,
      primaryArtistQuery: "",
      featuredArtists: track?.featuredArtists?.trim() || "",
      featuredArtistIds: restoreArtistProfileIds(track?.featuredArtistProfileIds ?? trackMetadata.featuredArtistProfileIds ?? nestedTrackMetadata.featuredArtistProfileIds),
      featuredArtistQuery: artistCreditNames(track?.featuredArtists || "")[0] || "",
      remixers: track?.additionalPrimaryArtists?.trim() || "",
      remixerIds: restoreArtistProfileIds(track?.remixerProfileIds ?? trackMetadata.remixerProfileIds ?? nestedTrackMetadata.remixerProfileIds),
      remixerQuery: artistCreditNames(track?.additionalPrimaryArtists || "")[0] || "",
      songwriters: splitContributorNames(track?.songwriters, "songwriter", track?.contributors),
      composers: splitContributorNames(track?.composers, "composer", track?.contributors),
      producers: splitContributorNames(track?.producers, "producer", track?.contributors),
      isCover: Boolean(track?.isCover),
      originalArtist: track?.originalArtist?.trim() || "",
      originalTrackLink: track?.originalTrackLink?.trim() || "",
      coverLicenseFile: null,
      coverLicenseFileName: track?.coverLicenseConfirmed
        ? "Existing license proof"
        : "",
      existingCoverLicenseConfirmed: Boolean(track?.coverLicenseConfirmed),
      audioFile: null,
      audioFileName: typeof (trackMetadata.audioFileName ?? nestedTrackMetadata.audioFileName) === "string" ? String(trackMetadata.audioFileName ?? nestedTrackMetadata.audioFileName) : fileNameFromUrl(
        track?.audioUrl || initialRelease?.audioUrl || "",
      ),
       existingAudioUrl: track?.audioUrl || initialRelease?.audioUrl || (audioLibraryPrefill && !initialRelease ? audioLibraryPrefill.audioUrl : ""),
       audioAssetId: audioLibraryPrefill && !initialRelease ? audioLibraryPrefill.assetId : undefined,
       audioUploadStatus:
         track?.audioUrl || initialRelease?.audioUrl || (audioLibraryPrefill && !initialRelease ? audioLibraryPrefill.audioUrl : "") ? "uploaded" : "idle",
       audioUploadProgress: track?.audioUrl || initialRelease?.audioUrl || (audioLibraryPrefill && !initialRelease ? audioLibraryPrefill.audioUrl : "") ? 100 : 0,
      audioBytesUploaded: 0,
      audioTotalBytes: 0,
      requiresAudioReplacement: correctionRequiresTrackAudio(initialRelease, index),
       audioPreviewUrl: track?.audioUrl || initialRelease?.audioUrl || (audioLibraryPrefill && !initialRelease ? audioLibraryPrefill.audioUrl : ""),
      duration: track?.duration?.trim() || "",
      titleLanguage: readTrackLanguage(track),
      lyrics: track?.lyrics ?? track?.trackLyrics ?? "",
      explicitContent: Boolean(track?.explicitContent) || legacyExplicitVersion,
      dolbyAtmos: Boolean(track?.dolbyAtmos),
    };
  });
}
function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function contributorsValid(entries: ContributorDraft[]) {
  return (
    entries.length > 0 &&
    entries.every((entry) => entry.legalName.trim().split(/\s+/).length >= 2)
  );
}

function producersValid(entries: ContributorDraft[]) {
  return entries.length > 0 && entries.every((entry) => entry.artistName.trim().length > 0);
}

function contributorNames(entries: ContributorDraft[]) {
  return entries
    .map((entry) => entry.legalName.trim())
    .filter(Boolean)
    .join(", ");
}

function producerNames(entries: ContributorDraft[]) {
  return entries
    .map((entry) => entry.artistName.trim())
    .filter(Boolean)
    .join(", ");
}

function contributorCredits(
  role: ContributorCredit["role"],
  entries: ContributorDraft[],
): ContributorCredit[] {
  return entries
    .map((entry) => ({
      role,
      partyId: entry.partyId,
      clientReference: entry.id,
      legalName: entry.legalName.trim(),
      artistName: entry.artistName.trim() || undefined,
      ipi: entry.ipi?.trim() || undefined,
      iprsMember: Boolean(entry.iprsMember),
      instagramUrl: entry.instagramUrl?.trim() || undefined,
      xUrl: entry.xUrl?.trim() || undefined,
    }))
    .filter((entry) => role === "producer" ? entry.artistName : entry.legalName);
}

function releaseTypeFromCount(trackCount: number) {
  if (trackCount <= 1) return "single" as const;
  if (trackCount <= 4) return "ep" as const;
  return "album" as const;
}

function recordJourneyEvent(releaseId: number | null, event: "stage_reached" | "audio_upload_failed" | "audio_upload_resumed" | "draft_conflict" | "submission_started" | "submission_failed", stage: number, format: string | null, trackCount: number, phase?: string) {
  if (!releaseId) return;
  void fetch("/api/distribution/journey-events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ releaseId, event, stage, format, trackCount, phase }) }).catch(() => undefined);
}

async function getAudioDuration(file: File) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    const duration = await new Promise<number>((resolve, reject) => {
      audio.onloadedmetadata = () => resolve(audio.duration);
      audio.onerror = () => reject(new Error("Could not read audio duration."));
      audio.src = objectUrl;
    });
    return Number.isFinite(duration) ? formatDuration(duration) : "";
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function readAsDataUrl(file: File) {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

async function validateArtwork(file: File) {
  if (file.type !== "image/jpeg" || !/\.(jpe?g)$/i.test(file.name))
    throw new Error("Distribution requirement: Cover artwork must be in JPG / JPEG format only (no PNG or other file types).");
  const objectUrl = URL.createObjectURL(file);
  try {
    const dimensions = await new Promise<{ width: number; height: number }>(
      (resolve, reject) => {
        const image = new Image();
        image.onload = () =>
          resolve({ width: image.width, height: image.height });
        image.onerror = () =>
          reject(new Error("Could not read artwork dimensions."));
        image.src = objectUrl;
      },
    );
    if (dimensions.width !== dimensions.height)
      throw new Error("Distribution requirement: Cover artwork must be a perfect square (1:1).");
    if (dimensions.width < 3000 || dimensions.height < 3000)
      throw new Error("Distribution requirement: Cover artwork must be at least 3000 x 3000 pixels.");
    return dimensions;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatFileSize(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileFormat(file?: File | null, fallbackName?: string) {
  const source = file?.type || fallbackName?.split(".").pop() || "";
  return source
    .replace(/^audio\//, "")
    .replace(/^image\//, "")
    .toUpperCase();
}

function socialPlatformSelected(platforms: string[]) {
  return socialPlatforms.some((platform) => platforms.includes(platform.name));
}

const languageOptions = [...DIRENOTE_LANGUAGES];

function normalizeWorkflowStatus(status?: string | null) {
  return String(status ?? "").trim().toLowerCase();
}

function normalizePaymentStatus(status?: string | null) {
  return String(status ?? "").trim().toLowerCase();
}

function isPaidCorrectionRelease(release?: Release | null) {
  if (!release?.id) return false;
  const status = normalizeWorkflowStatus(release.status);
  const paymentStatus = normalizePaymentStatus(release.paymentStatus);
  return paymentStatus === "paid" && ["draft", "awaiting_payment", "changes_requested", "rejected", "resubmitted"].includes(status);
}

function SearchableSelect({
  label,
  value,
  options,
  placeholder,
  invalid,
  correctionRequired,
  help,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  placeholder: string;
  invalid?: boolean;
  correctionRequired?: boolean;
  help?: ReactNode;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return options.filter(
      (option, index, list) =>
        list.indexOf(option) === index &&
        (!normalized || option.toLowerCase().includes(normalized)),
    );
  }, [options, query]);

  function closePicker() {
    setOpen(false);
    setQuery("");
  }

  const pickerRef = useAccessibleDialog(open, closePicker);

  const picker = open ? (
    <div className="genre-picker-backdrop fixed inset-0 z-[120] flex items-end justify-center bg-[var(--overlay)] p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) closePicker(); }}>
      <section ref={pickerRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Choose ${label.toLowerCase()}`} className="genre-picker-modal flex max-h-[82vh] w-full flex-col overflow-hidden rounded-t-[1.5rem] border shadow-2xl sm:max-w-lg sm:rounded-[1.5rem]" style={{ borderColor: "var(--border)", background: "var(--bg-elevated)" }}>
        <header className="flex items-center justify-between gap-4 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
          <h3 className="font-semibold" style={{ color: "var(--text)" }}>Choose {label.toLowerCase()}</h3>
          <button type="button" onClick={closePicker} aria-label={`Close ${label.toLowerCase()} picker`} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--bg-soft)] hover:text-[var(--text)]"><X className="h-4 w-4" /></button>
        </header>
        <div className="border-b p-4" style={{ borderColor: "var(--border)" }}>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: "var(--text-soft)" }} /><input className="field pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${label.toLowerCase()}s`} autoFocus /></div>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
          {filtered.map((option) => (
            <button key={option} type="button" className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-[var(--bg-soft)]" style={{ color: "var(--text)" }} onClick={() => { onChange(option); closePicker(); }}>
              <span>{option}</span>{option === value ? <Check className="h-4 w-4 text-[var(--accent)]" /> : null}
            </button>
          ))}
          {filtered.length === 0 ? <p className="px-3 py-8 text-center text-sm" style={{ color: "var(--text-soft)" }}>No {label.toLowerCase()} found.</p> : null}
        </div>
      </section>
    </div>
  ) : null;

  return (
    <div>
      <div
        className="mb-2 block text-sm font-medium"
        style={{ color: "var(--text-muted)" }}
      >
        {label}
        {correctionRequired ? <span className="release-correction-required" aria-label="Correction required">*</span> : null}
        {help}
      </div>
      <button
        type="button"
        className={clsx(
          "field flex min-h-[52px] items-center justify-between gap-3 text-left",
          invalid ? "field-invalid" : "",
        )}
        onClick={() => setOpen(true)}
      >
        <span style={{ color: value ? "var(--text)" : "var(--text-soft)" }}>
          {value || placeholder}
        </span>
        <ChevronDown
          className="h-4 w-4"
          style={{ color: "var(--text-soft)" }}
        />
      </button>
      {picker ? <CustomerOverlay>{picker}</CustomerOverlay> : null}
    </div>
  );
}

function StepIntro({
  title,
  meta,
}: {
  title: ReactNode;
  meta?: string;
}) {
  return (
    <header className="release-step-intro flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h2
          className="text-2xl font-semibold md:text-3xl"
          style={{ color: "var(--text)" }}
        >
          {title}
        </h2>
      </div>
      {meta ? (
        <span
          className="release-step-meta w-fit border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em]"
          style={{
            borderColor: "var(--border)",
            background: "var(--bg-soft)",
            color: "var(--text-muted)",
          }}
        >
          {meta}
        </span>
      ) : null}
    </header>
  );
}

export function ReleaseForm({
  userName,
  initialStage,
  selectedPlan,
  hasActiveSubscription = false,
  hasYearlyPlusEntitlement = false,
  hymnCreditBalance = 0,
  initialRelease,
  returnedFromSubmission = false,
  firstReleaseOffer = false,
  campaignAttribution = {},
  prefillSuggestions = [],
  audioLibraryPrefill,
  initialCorrectionField,
  amendmentMode = false,
  amendmentSourceRevision,
  contentIdAccessStatus = "none",
  contentIdChannelUrl,
}: {
  userName?: string;
  initialStage?: number;
  selectedPlan: DistributionPlanOption;
  hasActiveSubscription?: boolean;
  hasYearlyPlusEntitlement?: boolean;
  hymnCreditBalance?: number;
  initialRelease?: Release | null;
  returnedFromSubmission?: boolean;
  firstReleaseOffer?: boolean;
  campaignAttribution?: Record<string, string>;
  prefillSuggestions?: ReleasePrefillSuggestion[];
  audioLibraryPrefill?: AudioLibraryPrefill;
  initialCorrectionField?: string;
  amendmentMode?: boolean;
  amendmentSourceRevision?: string;
  contentIdAccessStatus?: ContentIdAccessStatus;
  contentIdChannelUrl?: string | null;
}) {
  const router = useRouter();
  const [amendmentReceipt, setAmendmentReceipt] = useState<{ id: number; status: string; existing?: boolean } | null>(() => amendmentMode && initialRelease?.amendment && activeAmendmentStatuses.includes(initialRelease.amendment.status) ? { ...initialRelease.amendment, existing: true } : null);
  const today = useMemo(() => new Date(), []);
  const quickReleaseDate = useMemo(
    () => earliestAvailableReleaseDate(3, today),
    [today],
  );
  const minimumScheduledDate = useMemo(
    () => earliestAvailableReleaseDate(20, today),
    [today],
  );
  const correctionTrackMatch = initialRelease?.reviewIssues?.fields.some(issue => issue.field === initialCorrectionField)
    ? initialCorrectionField?.match(/^tracks\.(\d+)\./) : null;
  const correctionTrackIndex = correctionTrackMatch ? Number(correctionTrackMatch[1]) : null;
  const [step, setStep] = useState(correctionTrackIndex !== null ? 3 : (amendmentMode || initialRelease?.status === "draft") && initialStage != null && [0, 4, 1, 3, 2, 5, 7].includes(initialStage) ? initialStage : initialRelease ? 7 : 1);
  const resumeStageResolvedRef = useRef(false);
  const [journeyIntro, setJourneyIntro] = useState<"welcome" | null>(initialRelease || audioLibraryPrefill ? null : "welcome");
  const [journeyExiting, setJourneyExiting] = useState(false);
  const journeyTransitionTimerRef = useRef<number | null>(null);
  const [formatIntent, setFormatIntent] = useState<"single" | "ep" | "album" | null>(() => {
    const saved = initialRelease?.metadata && typeof initialRelease.metadata === "object" ? (initialRelease.metadata as Record<string, unknown>).wizardFormatIntent : null;
    return firstReleaseOffer ? "single" : saved === "single" || saved === "ep" || saved === "album" ? saved : initialRelease?.releaseType ?? "single";
  });
  const singleReleaseGift = !hasActiveSubscription && (firstReleaseOffer || (initialRelease?.paymentStatus === "paid" && initialRelease?.metadata && typeof initialRelease.metadata === "object" && (initialRelease.metadata as Record<string, unknown>).promotionCode === "FIRST_RELEASE_FREE"));
  const trackCampaignEvent = (event: string, metadata?: Record<string, unknown>) => {
    if (!firstReleaseOffer) return;
    void fetch("/api/promotions/first-release", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, attribution: campaignAttribution, metadata }) }).catch(() => undefined);
  };
  const firstReleaseStartedRef = useRef(false);
  useEffect(() => {
    if (!firstReleaseOffer || firstReleaseStartedRef.current) return;
    firstReleaseStartedRef.current = true;
    trackCampaignEvent("first_release_started");
  }, [firstReleaseOffer]);
  const stepMotion = "";
  const [stepTransitioning, setStepTransitioning] = useState(false);
  const [artistSaveError, setArtistSaveError] = useState<string | null>(null);
  const stepTransitionRef = useRef(false);
  const stepTransitionTimerRef = useRef<number | null>(null);
  const [mobileStepMenuOpen, setMobileStepMenuOpen] = useState(false);
  const [expandedTrack, setExpandedTrack] = useState(correctionTrackIndex ?? 0);
  const [artistRemovalCandidateId, setArtistRemovalCandidateId] = useState<number | null>(null);
  const [artistRemovingId, setArtistRemovingId] = useState<number | null>(null);
  const [trackArtistRemovalCandidate, setTrackArtistRemovalCandidate] = useState<string | null>(null);
  const audioPreviewObjectUrlsRef = useRef<Set<string>>(new Set());
  const [draggedTrackIndex, setDraggedTrackIndex] = useState<number | null>(null);
  const [versionPickerTrack, setVersionPickerTrack] = useState<number | null>(null);
  const [queue, setQueue] = useState<DistributionQueueSummary | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [useHymnCredits, setUseHymnCredits] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submissionComplete, setSubmissionComplete] = useState(false);
  const [finalConfirmationOpen, setFinalConfirmationOpen] = useState(false);
  const confirmationFingerprintRef = useRef<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [serverArtistCorrectionName, setServerArtistCorrectionName] = useState<string | null>(null);
  const [artistCorrectionOpen, setArtistCorrectionOpen] = useState(false);
  const [missingDetails, setMissingDetails] = useState<RequiredReleaseDetail[]>([]);
  const submissionFeedback = useOperationProgress(submitting, uploadProgress > 0 ? uploadProgress : undefined, submissionComplete, status ?? undefined);
  const [batchUploading, setBatchUploading] = useState(false);
  const batchUploadLockRef = useRef(false);
  const [trackDropTarget, setTrackDropTarget] = useState<{ index: number; edge: "before" | "after" } | null>(null);
  const replacingAudioRef = useRef(new Set<string>());
  const [replacingAudioCount, setReplacingAudioCount] = useState(0);
  const [trackListNotice, setTrackListNotice] = useState("");
  const [pendingAudioUploads, setPendingAudioUploads] = useState<PendingAudioUpload[]>([]);
  const [rightsUploadProgress, setRightsUploadProgress] = useState<number | null>(null);
  const [rightsUploadError, setRightsUploadError] = useState<string | null>(null);
  const [rightsDocumentationOpen, setRightsDocumentationOpen] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<"waiting" | "saving" | "saved" | "error">(
    initialRelease ? "saved" : "waiting",
  );
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const [draftConflict, setDraftConflict] = useState(false);
  const draftVersionRef = useRef<string | null>(initialRelease?.draftVersion ?? null);
  const allowReloadRef = useRef(false);
  const [hasStartedEditing, setHasStartedEditing] = useState(Boolean(initialRelease));
  const [attemptedStep, setAttemptedStep] = useState<number | null>(null);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(() => new Set());
  const [validationErrorKeys, setValidationErrorKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const artistProfileVerification = useArtistProfileVerification();
  const submissionDialogRef = useAccessibleDialog(submitting && !artistProfileVerification.open && status !== "Opening Razorpay...", () => {});
  const initialDraftProfiles = initialRelease?.draftArtistProfiles ?? [];
  const [knownProfiles, setKnownProfiles] = useState<
    Record<number, ArtistProfile>
  >(() => Object.fromEntries(initialDraftProfiles.map(profile => [profile.id, profile])));
  const [artistProfilesLoaded, setArtistProfilesLoaded] = useState(false);
  useEffect(() => {
    fetch("/api/artists", { signal: AbortSignal.timeout(15_000) })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => { setKnownProfiles(current => ({ ...Object.fromEntries(initialDraftProfiles.map(profile => [profile.id, profile])), ...current, ...Object.fromEntries(((data.artists ?? []) as ArtistProfile[]).map(profile => [profile.id, profile])) })); setArtistProfilesLoaded(true); })
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!submitting) return;
    const previousOverflow = document.body.style.overflow;
    const guardNavigation = (event: BeforeUnloadEvent) => { if (!allowReloadRef.current) event.preventDefault(); };
    document.body.style.overflow = "hidden";
    window.addEventListener("beforeunload", guardNavigation);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("beforeunload", guardNavigation);
    };
  }, [submitting]);
  const [artworkFile, setArtworkFile] = useState<File | null>(null);
  const [artworkPreview, setArtworkPreview] = useState<string | null>(
    initialRelease?.artworkUrl ?? null,
  );
  const [persistedArtworkUrl, setPersistedArtworkUrl] = useState<string | null>(
    initialRelease?.artworkUrl ?? null,
  );
  const [artworkDimensions, setArtworkDimensions] = useState<string | null>(
    null,
  );
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [clearedCorrectionFields, setClearedCorrectionFields] = useState<Set<string>>(() => new Set());
  const [contributorsModal, setContributorsModal] =
    useState<ContributorModalState>({
      open: false,
      trackIndex: null,
      songwriters: [createContributor()],
      composers: [createContributor()],
      producers: [createContributor()],
    });
  const [monetisationModalOpen, setMonetisationModalOpen] = useState(false);
  const [draftReleaseId, setDraftReleaseId] = useState<number | null>(() =>
    initialRelease?.id ?? null,
  );
  useEffect(() => {
    if (!draftReleaseId) return;
    let cancelled = false;
    fetch(`/api/uploads/sessions?releaseId=${draftReleaseId}`)
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => {
        if (cancelled) return;
        setPendingAudioUploads((Array.isArray(data.sessions) ? data.sessions : []).filter((session: PendingAudioUpload & { assetCategory?: string }) => session.assetCategory === "TRACK_AUDIO_MASTER" && ["CREATED", "UPLOADING", "PAUSED", "FAILED"].includes(session.status) && session.bytesUploaded > 0));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [draftReleaseId]);
  useEffect(() => {
    if (!draftReleaseId || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.pathname !== "/distribution/start" || url.searchParams.get("stage") === String(step)) return;
    url.searchParams.set("stage", String(step));
    window.history.replaceState(window.history.state, "", url);
  }, [draftReleaseId, step]);
  const socialCorrectionLocked = !amendmentMode && correctionSocialRestricted(initialRelease ?? {});
  const [socialConsentAccepted, setSocialConsentAccepted] = useState(
    () =>
      initialRelease?.monetisationAccepted ??
      (initialRelease?.platforms?.length
        ? socialPlatformSelected(initialRelease.platforms)
        : false),
  );
  const [monetisationClauses, setMonetisationClauses] =
    useState<MonetisationClauseState>(() => {
      const base = createMonetisationClauseState();
      if (!initialRelease?.monetisationClauses) return base;
      return {
        ...base,
        ...Object.fromEntries(
          Object.entries(initialRelease.monetisationClauses).filter(
            ([key]) => key in base,
          ),
        ),
      } as MonetisationClauseState;
    });
  const [youtubeContentIdEnabled, setYoutubeContentIdEnabled] = useState(() =>
    contentIdAccessStatus === "approved" && initialRelease?.platforms?.includes("YouTube Music") === true,
  );
  const [youtubeContentIdChannelUrl, setYoutubeContentIdChannelUrl] = useState(
    () => initialRelease?.youtubeContentIdChannelUrl ?? contentIdChannelUrl ?? "",
  );
  const [release, setRelease] = useState<ReleaseDraft>(() =>
    createInitialReleaseDraft(initialRelease, minimumScheduledDate, prefillSuggestions, audioLibraryPrefill, amendmentMode),
  );
  const contentIdEligibility = useMemo(
    () => getContentIdEligibility(release.contentType),
    [release.contentType],
  );
  const requiresAiProof = release.contentType === "AI Generated";
  // HYMN requires evidence of the third-party licence that gives an artist
  // the right to distribute non-exclusive content. Original and exclusively
  // controlled masters are covered by the ownership declaration instead.
  const requiresLicenceProof = release.contentType === "Non-Exclusive Licensed";
  const [pendingPrefills, setPendingPrefills] = useState(() => new Set(prefillSuggestions.filter(item => item.field !== "recordLabelName" || selectedPlan === "yearly_plus").map(item => item.field)));
  const [preferencesStatus, setPreferencesStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [legal, setLegal] = useState<LegalState>(() =>
    createInitialLegalState(initialRelease),
  );
  const defaultStorePlatforms = useMemo(
    () =>
      storePlatforms.map((platform) => platform.name),
    [],
  );
  const [platforms, setPlatforms] = useState<string[]>(
    () => initialRelease?.platforms
      ? [...new Set([...initialRelease.platforms, ...(initialRelease.platforms.includes("150+ More Stores") ? defaultStorePlatforms.filter(name=>!["Spotify", "Apple Music", "YouTube Music", "Amazon Music", "JioSaavn"].includes(name)) : [])])]
      : defaultStorePlatforms,
  );
  useEffect(() => {
    if (contentIdAccessStatus !== "approved") {
      setYoutubeContentIdEnabled(false);
      return;
    }
    if (contentIdAccessStatus === "approved") {
      setYoutubeContentIdEnabled(shouldAutoSelectContentId({
        status: contentIdAccessStatus,
        platforms,
        contentType: release.contentType
      }));
      setYoutubeContentIdChannelUrl(current => current || contentIdChannelUrl || "");
    }
  }, [contentIdAccessStatus, contentIdChannelUrl, platforms, release.contentType]);

  useEffect(() => {
    if (contentIdEligibility.eligible || !youtubeContentIdEnabled) return;
    setYoutubeContentIdEnabled(false);
    setYoutubeContentIdChannelUrl("");
  }, [contentIdEligibility.eligible, youtubeContentIdEnabled]);
  useEffect(() => {
    if (contentIdEligibility.eligible && !socialCorrectionLocked) return;
    setYoutubeContentIdEnabled(false);
    setSocialConsentAccepted(false);
    setPlatforms((current) => current.filter((item) => !socialPlatforms.some((platform) => platform.name === item)));
  }, [contentIdEligibility.eligible, socialCorrectionLocked]);
  const [tracks, setTracks] = useState<TrackDraft[]>(() =>
    createTracksFromRelease(initialRelease, audioLibraryPrefill),
  );
  const [chosenReleaseArtistIds, setChosenReleaseArtistIds] = useState<number[] | null>(null);
  const releaseArtistIds = useMemo(() => chosenReleaseArtistIds ?? resolveReleaseArtistIds(initialRelease?.artistName ?? "", Object.values(knownProfiles)), [chosenReleaseArtistIds, initialRelease?.artistName, knownProfiles]);
  const primaryArtistName = chosenReleaseArtistIds === null && initialRelease ? initialRelease.artistName : releaseArtistIds.map(id => knownProfiles[id]?.name).filter(Boolean).join(", ");
  const [releaseArtistQuery, setReleaseArtistQuery] = useState("");
  const [submittedRelease, setSubmittedRelease] = useState<Release | null>(
    !amendmentMode && initialRelease && (releaseAlreadyInReview(initialRelease.status) || returnedFromSubmission && isCompletedDistributionSubmission(initialRelease)) ? initialRelease : null,
  );
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [shakingField, setShakingField] = useState<string | null>(null);
  const isPaidReleaseResubmission = amendmentMode || isPaidCorrectionRelease(initialRelease);
  useEffect(() => () => {
    if (stepTransitionTimerRef.current != null) window.clearTimeout(stepTransitionTimerRef.current);
    if (journeyTransitionTimerRef.current != null) window.clearTimeout(journeyTransitionTimerRef.current);
  }, []);
  const scheduledDateWasMoved = Boolean(
    initialRelease?.releaseTiming === "schedule_release" &&
      initialRelease.releaseDate &&
      initialRelease.releaseDate.slice(0, 10) < minimumScheduledDate,
  );
  const draftCreationRef = useRef(false);
  const draftCreationPromiseRef = useRef<Promise<number> | null>(null);
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});
  const releaseType = useMemo(
    () => releaseTypeFromCount(tracks.length),
    [tracks.length],
  );
  useEffect(() => {
    setFormatIntent(releaseType);
  }, [releaseType]);
  const lastJourneyStageRef = useRef<string | null>(null);
  useEffect(() => {
    if (!draftReleaseId) return;
    if (initialRelease?.status === "draft" && initialStage == null && !resumeStageResolvedRef.current) return;
    const key = `${draftReleaseId}:${step}`;
    if (lastJourneyStageRef.current === key) return;
    lastJourneyStageRef.current = key;
    recordJourneyEvent(draftReleaseId, "stage_reached", step, formatIntent, tracks.length);
  }, [draftReleaseId, formatIntent, initialRelease, initialStage, step, tracks.length]);
  const conflictTrackedRef = useRef(false);
  useEffect(() => {
    if (draftConflict && !conflictTrackedRef.current) {
      conflictTrackedRef.current = true;
      recordJourneyEvent(draftReleaseId, "draft_conflict", step, formatIntent, tracks.length);
    }
  }, [draftConflict, draftReleaseId, formatIntent, step, tracks.length]);
  const requiresReleaseTitle = releaseType !== "single";
  const displayedReleaseTitle = useMemo(
    () =>
      releaseType === "single"
        ? tracks[0]?.trackTitle.trim() || ""
        : release.releaseTitle.trim(),
    [release.releaseTitle, releaseType, tracks],
  );
  const artworkAllowedNames = useMemo(() => [...new Set([
    displayedReleaseTitle,
    primaryArtistName || '',
    ...(primaryArtistName || '').split(/[,;]/),
    ...tracks.flatMap(track => [
      track.trackTitle,
      ...track.featuredArtists.split(/[,;]/),
      ...track.remixers.split(/[,;]/),
      ...[...track.primaryArtistIds, ...track.featuredArtistIds, ...track.remixerIds].map(id => knownProfiles[id]?.name || ''),
    ]),
  ].map(name => name.trim()).filter(Boolean))], [displayedReleaseTitle, primaryArtistName, tracks, knownProfiles]);
  const ensureUploadDraft = useCallback(async () => {
    if (draftReleaseId) return draftReleaseId;
    if (initialRelease?.id) return initialRelease.id;
    if (!draftCreationPromiseRef.current) {
      draftCreationRef.current = true;
      draftCreationPromiseRef.current = fetch("/api/distribution/drafts", { signal: AbortSignal.timeout(45000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: displayedReleaseTitle, wizardFormatIntent: formatIntent, ...(firstReleaseOffer ? { promotionCode: "FIRST_RELEASE_FREE", attribution: campaignAttribution } : {}) }) })
        .then(async response => { const data = await response.json(); if (!response.ok) { if (response.status === 409) router.refresh(); throw new Error(data.error || "Could not start draft."); } draftVersionRef.current = typeof data.draft?.updatedAt === "string" ? data.draft.updatedAt : null; return Number(data.draft?.id); })
        .then(id => { if (!Number.isInteger(id) || id < 1) throw new Error("Draft creation returned an invalid identifier."); setDraftReleaseId(id); return id; })
        .catch(error => { draftCreationRef.current = false; draftCreationPromiseRef.current = null; throw error; });
    }
    return draftCreationPromiseRef.current;
  }, [displayedReleaseTitle, draftReleaseId, initialRelease, firstReleaseOffer, campaignAttribution, formatIntent, router]);
  const selectedReleaseDate =
    amendmentMode && release.releaseTiming !== "schedule_release" && initialRelease?.releaseDate ? initialRelease.releaseDate.slice(0,10) : release.releaseTiming === "schedule_release"
      ? release.scheduledReleaseDate
      : quickReleaseDate;
  const releaseDateSummaryTitle = release.releaseTiming === "quick_release" ? "Release timing" : "Release date";
  const releaseDateSummaryValue = release.releaseTiming === "quick_release"
    ? "As soon as possible after approval"
    : selectedReleaseDate || "Pending";
  const releaseDateValid =
    amendmentMode && selectedReleaseDate === initialRelease?.releaseDate?.slice(0,10) ? true : release.releaseTiming === "quick_release" ? Boolean(quickReleaseDate) :
    (Boolean(release.scheduledReleaseDate) &&
      release.scheduledReleaseDate >= minimumScheduledDate && !releaseDateRestriction(release.scheduledReleaseDate));
  const currentPlan = findDistributionPlan(selectedPlan);
  const subscriptionCovered = hasActiveSubscription && selectedPlan !== "one_time";
  const customLabelAllowed = selectedPlan === "yearly_plus";
  const trackPricingQuote = useMemo(
    () => getTrackPricingQuote(tracks.length),
    [tracks.length],
  );

  const ugcAddOnAmount = useMemo(
    () => getUgcAddonPrice(platforms, selectedPlan),
    [platforms, selectedPlan],
  );
  const youtubeContentIdAddOnAmount = getYoutubeContentIdAddonPrice(selectedPlan, youtubeContentIdEnabled, contentIdAccessStatus, hasYearlyPlusEntitlement);
  const beatSinglePackage = Boolean(initialRelease?.metadata && typeof initialRelease.metadata === 'object' && (initialRelease.metadata as Record<string,unknown>).beatSinglePackage === 'BEAT_SINGLE_120_V1' && releaseType === 'single' && tracks.length === 1 && !firstReleaseOffer);
  const singleBasePrice = beatSinglePackage ? BEAT_SINGLE_PRICE : trackPricingQuote.basePrice;
  const singleFinalPrice = beatSinglePackage ? BEAT_SINGLE_PRICE : trackPricingQuote.finalPrice;
  const distributionBaseAmount =
    selectedPlan === "one_time"
      ? singleBasePrice
      : currentPlan.price;
  const distributionAmount =
    (selectedPlan === "one_time"
      ? singleFinalPrice
      : currentPlan.price) + ugcAddOnAmount + youtubeContentIdAddOnAmount;
  const firstReleaseDiscount = firstReleaseOffer && selectedPlan === "one_time" && releaseType === "single" && tracks.length === 1 ? Math.min(FIRST_RELEASE_BASE_DISCOUNT, trackPricingQuote.finalPrice) : 0;
  const finalDistributionAmount = Math.max(0, distributionAmount - firstReleaseDiscount);
  const hymnCreditsApplied = useHymnCredits && !subscriptionCovered && selectedPlan === "one_time" ? Math.min(Math.max(0, hymnCreditBalance), finalDistributionAmount) : 0;
  const distributionCheckoutAmount = Math.max(0, (subscriptionCovered ? youtubeContentIdAddOnAmount : finalDistributionAmount) - hymnCreditsApplied);
  const legalComplete = useMemo(
    () => Object.values(legal).every(Boolean),
    [legal],
  );
  function setReleaseRightsConfirmed(accepted: boolean) {
    setLegal({
      ownershipConfirmation: accepted,
      noInfringement: accepted,
      collaboratorsCredited: accepted,
      platformGuidelines: accepted,
      hymnNotLiable: accepted,
      termsAccepted: accepted,
      falseMetadataAcknowledged: accepted,
      fraudWarningAccepted: accepted,
    });
  }
  const storeSelections = useMemo(
    () =>
      storePlatforms
        .filter((platform) => platforms.includes(platform.name))
        .map((platform) => platform.name),
    [platforms],
  );
  const territoryValue =
    release.selectedCountries.length > 0
      ? `Worldwide excluding ${release.selectedCountries.join(", ")}`
      : "Worldwide";
  const audioComplete =
    tracks.length > 0 &&
    tracks.every(
      (track) =>
        track.audioUploadStatus === "uploaded" &&
        Boolean(track.existingAudioUrl),
    );
  const metadataComplete = Boolean(
    displayedReleaseTitle.trim() &&
      release.recordLabelName.trim() &&
      release.primaryGenre &&
      release.secondaryGenre &&
      release.language.trim() &&
      platforms.length > 0 &&
      release.copyrightOwner.trim(),
  );
  const creditsComplete = tracks.every(
    (track) =>
      contributorsValid(track.songwriters) &&
      contributorsValid(track.composers) &&
      producersValid(track.producers),
  );
  const readinessItems = useMemo(() => [
    {
      label: "Artwork Uploaded",
      shortLabel: "Artwork",
      complete: Boolean(artworkFile || artworkPreview),
    },
    { label: "Audio Uploaded", shortLabel: "Audio", complete: audioComplete },
    {
      label: "Metadata Complete",
      shortLabel: "Metadata",
      complete: metadataComplete,
    },
    {
      label: "Credits Complete",
      shortLabel: "Credits",
      complete: creditsComplete,
    },
    {
      label: "Legal Complete",
      shortLabel: "Legal Confirmation",
      complete: legalComplete,
    },
    {
      label: "Distribution Ready",
      shortLabel: "Distribution",
      complete:
        metadataComplete &&
        audioComplete &&
        creditsComplete &&
        legalComplete &&
        Boolean(artworkFile || artworkPreview),
    },
  ], [artworkFile, artworkPreview, audioComplete, creditsComplete, legalComplete, metadataComplete]);
  const readinessScore = Math.round(
    (readinessItems.filter((item) => item.complete).length /
      readinessItems.length) *
      100,
  );
  // Start protecting a new release after the first user edit. Existing drafts
  // continue to autosave immediately. Readiness remains a submission signal,
  // not a condition for protecting the artist's work.
  const autosaveEligible = Boolean(initialRelease || draftReleaseId || hasStartedEditing);
  const correctionDraft = !amendmentMode && Boolean(initialRelease && ["changes_requested", "rejected"].includes(initialRelease.status));
  const canSaveWorkingDraft = !amendmentMode && (!initialRelease || initialRelease.status === "draft" || correctionDraft);
  const autosaveLabel = !autosaveEligible
    ? "Autosave starts when you begin"
    : autosaveStatus === "saving"
      ? "Saving…"
      : autosaveStatus === "error"
        ? "Save failed"
        : autosaveStatus === "saved"
          ? "Saved"
          : "Changes pending";
  const autosaveSnapshot = useMemo(
    () => ({
      title: displayedReleaseTitle,
      artistName: primaryArtistName,
      genre: release.primaryGenre,
      releaseDate: selectedReleaseDate,
      artworkUrl: persistedArtworkUrl ?? initialRelease?.artworkUrl ?? undefined,
      audioUrl: tracks[0]?.existingAudioUrl || undefined,
      metadata: {
        ...release,
        releaseType,
        wizardFormatIntent: formatIntent,
        platforms,
        youtubeContentIdEnabled,
        youtubeContentIdChannelUrl,
        legal,
        draftCompletionPercent: readinessScore,
        missingFields: readinessItems
          .filter((item) => !item.complete)
          .map((item) => item.label),
        tracks: tracks.map((track, index) => ({
          clientTrackId: track.id,
          trackTitle: track.trackTitle,
          suggestedTitleUnconfirmed: track.suggestedTitleUnconfirmed,
          language: readTrackLanguage({ language: track.titleLanguage, version: track.versionPreset === "Other" ? track.customVersion : track.versionPreset }),
          lyrics: track.lyrics,
          version: track.versionPreset === "Other" ? track.customVersion : track.versionPreset,
          isrc: track.existingIsrcCode,
          trackNumber: index + 1,
          primaryArtist: track.primaryArtistIds
            .map((id) => knownProfiles[id]?.name)
            .filter(Boolean)
            .join(", "),
          artistProfileIds: track.primaryArtistIds,
          featuredArtistProfileIds: track.featuredArtistIds,
          remixerProfileIds: track.remixerIds,
          metadata: { clientTrackId: track.id },
          featuredArtists: track.featuredArtists,
          additionalPrimaryArtists: track.remixers,
          songwriters: contributorNames(track.songwriters),
          composers: contributorNames(track.composers),
          producers: producerNames(track.producers),
          isCover: track.isCover,
          originalArtist: track.originalArtist,
          originalTrackLink: track.originalTrackLink,
          coverLicenseConfirmed: track.existingCoverLicenseConfirmed,
          audioUrl: track.existingAudioUrl,
          audioAssetId: track.audioAssetId,
          audioFileName: track.audioFileName,
          duration: track.duration,
          bpm: null,
          musicalKey: "",
          explicitContent: track.explicitContent,
          dolbyAtmos: track.dolbyAtmos,
          contributors: [
            ...contributorCredits("songwriter", track.songwriters),
            ...contributorCredits("composer", track.composers),
            ...contributorCredits("producer", track.producers),
          ],
        })),
      },
    }),
    [
      persistedArtworkUrl,
      initialRelease?.artworkUrl,
      displayedReleaseTitle,
      knownProfiles,
      primaryArtistName,
      legal,
      platforms,
      readinessItems,
      readinessScore,
      release,
      releaseType,
      formatIntent,
      selectedReleaseDate,
      tracks,
      youtubeContentIdChannelUrl,
      youtubeContentIdEnabled,
    ],
  );
  const reviewMetadataFingerprint = useMemo(() => JSON.stringify(autosaveSnapshot), [autosaveSnapshot]);
  const autosavePendingRef = useRef<Promise<void>>(Promise.resolve());
  const savingReleaseRef = useRef(false);
  const preparedSubmissionRef = useRef<Awaited<ReturnType<typeof uploadFilesDirectly>> | null>(null);
  const lastSavedFingerprintRef = useRef(reviewMetadataFingerprint);
  const confirmedReviewFingerprintRef = useRef<string | null>(null);
  const hasUnsavedChanges = lastSavedFingerprintRef.current !== reviewMetadataFingerprint;
  useEffect(() => {
    if ((!hasUnsavedChanges && !batchUploading && !replacingAudioCount) || submittedRelease) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => { if (allowReloadRef.current) return; event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [batchUploading, replacingAudioCount, hasUnsavedChanges, submittedRelease]);
  useEffect(() => {
    if (confirmedReviewFingerprintRef.current && confirmedReviewFingerprintRef.current !== reviewMetadataFingerprint) {
      confirmedReviewFingerprintRef.current = null;
      setReviewConfirmed(false);
    }
  }, [reviewMetadataFingerprint]);
  useEffect(() => {
    fetch("/api/distribution/queue")
      .then((response) => response.json())
      .then((data) => setQueue(data.summary))
      .catch(() => setQueue(null));
  }, []);

  useEffect(() => {
    if (!autosaveEligible || initialRelease || draftReleaseId || draftCreationRef.current) return;
    draftCreationRef.current = true;
    void ensureUploadDraft()
      .then((id) => {
        if (id > 0) {
          const campaignQuery = firstReleaseOffer
            ? `&campaign=first-release${Object.entries(campaignAttribution).map(([key, value]) => `&${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("")}`
            : "";
          window.history.replaceState(window.history.state, "", `/distribution/start?edit=${id}${campaignQuery}&stage=${step}`);
        }
      })
      .catch(() => {
        draftCreationRef.current = false;
      });
  }, [autosaveEligible, campaignAttribution, displayedReleaseTitle, draftReleaseId, ensureUploadDraft, firstReleaseOffer, initialRelease, step]);

  useEffect(() => {
    if (!artistProfilesLoaded || !autosaveEligible || !draftReleaseId || submitting || submittedRelease || draftConflict || (initialRelease && initialRelease.status !== "draft")) return;
    setAutosaveStatus("waiting");
    const timer = window.setTimeout(() => {
      if (savingReleaseRef.current) return;
      setAutosaveError(null);
      setAutosaveStatus("saving");
      autosavePendingRef.current = autosavePendingRef.current.catch(() => undefined).then(() => fetch(`/api/distribution/drafts/${draftReleaseId}`, {
        signal: AbortSignal.timeout(45000),
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...autosaveSnapshot, expectedUpdatedAt: draftVersionRef.current }),
      }))
        .then(async (response) => {
          const data = await response.json().catch(() => ({}));
          if (data.code === "DRAFT_VERSION_CONFLICT") { setDraftConflict(true); throw new Error(data.error); }
          if (!response.ok) throw new Error(data.error || "Autosave failed");
          draftVersionRef.current = typeof data.savedAt === "string" ? data.savedAt : draftVersionRef.current;
          lastSavedFingerprintRef.current = reviewMetadataFingerprint;
          setAutosaveStatus("saved");
        })
        .catch((error) => {
          setAutosaveError(error instanceof Error ? error.message : "Could not save your changes. Please try again.");
          setAutosaveStatus("error");
          if (error instanceof Error) setStatus(error.message);
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [artistProfilesLoaded, autosaveEligible, autosaveSnapshot, draftConflict, draftReleaseId, reviewMetadataFingerprint, submittedRelease, submitting, initialRelease]);

  async function retryAutosave() {
    if (initialRelease && initialRelease.status !== "draft") return false;
    if (draftConflict || submitting) return false;
    if (!draftReleaseId) {
      await saveDraftRelease();
      return true;
    }
    setAutosaveError(null);
    setAutosaveStatus("saving");
    try {
      const response = await fetch(`/api/distribution/drafts/${draftReleaseId}`, { signal: AbortSignal.timeout(45000), method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...autosaveSnapshot, expectedUpdatedAt: draftVersionRef.current }) });
      const data = await response.json().catch(() => ({}));
      if (data.code === "DRAFT_VERSION_CONFLICT") { setDraftConflict(true); throw new Error(data.error); }
      if (!response.ok) throw new Error(data.error || "Save failed");
      draftVersionRef.current = typeof data.savedAt === "string" ? data.savedAt : draftVersionRef.current;
      lastSavedFingerprintRef.current = reviewMetadataFingerprint;
      setAutosaveStatus("saved");
      return true;
    } catch (error) {
      setAutosaveError(error instanceof Error ? error.message : "Could not save your changes. Please try again.");
      setAutosaveStatus("error");
      if (error instanceof Error) setStatus(error.message);
      return false;
    }
  }

  async function quitReleaseJourney() {
    if (submitting) return;
    await autosavePendingRef.current.catch(() => undefined);
    if (autosaveEligible && hasUnsavedChanges && (!initialRelease || initialRelease.status === "draft")) {
      const saved = await retryAutosave();
      if (!saved) return;
      if (!draftReleaseId) return;
    }
    router.push("/distribution");
  }

  useEffect(() => {
    if (customLabelAllowed) return;
    setRelease((current) =>
      current.recordLabelName.trim()
        ? current
        : { ...current, recordLabelName: "HYMN Music" },
    );
  }, [customLabelAllowed]);

  useEffect(() => { void loadRazorpayCheckout().catch(() => undefined); }, []);

  useEffect(() => () => {
    audioPreviewObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    audioPreviewObjectUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    setMobileStepMenuOpen(false);
  }, [step]);

  const registerField = (key: string) => (node: HTMLElement | null) => {
    fieldRefs.current[key] = node;
  };
  useEffect(() => {
    if (correctionTrackIndex === null || !initialRelease?.reviewIssues?.fields.some((issue) =>
      issue.field === initialCorrectionField && /track[\s_-]*language/i.test(`${issue.field} ${issue.note}`),
    )) return;
    const timer = window.setTimeout(() => {
      const field = fieldRefs.current[`track-${correctionTrackIndex}-title-language`];
      field?.scrollIntoView({ block: "center", behavior: "smooth" });
      field?.querySelector("button")?.focus({ preventScroll: true });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [correctionTrackIndex, initialCorrectionField, initialRelease]);
  const clearCorrectionField = (...keys: string[]) => {
    if (!keys.length) return;
    setClearedCorrectionFields((current) => {
      const next = new Set(current);
      keys.forEach((key) => next.add(key));
      return next;
    });
  };
  const fieldClass = (key: string, invalid: boolean) =>
    clsx(
      "field",
      invalid || validationErrorKeys.has(key) || correctionFieldActive(key) ? "field-invalid" : "",
      shakingField === key ? "field-shake" : "",
    );

  const correctionFieldActive = (key: string) => {
    if (!initialRelease?.reviewIssues?.fields?.length) return false;
    if (clearedCorrectionFields.has(key)) return false;
    const trackLanguageMatch = key.match(/^tracks\.(\d+)\.trackLanguage$/);
    if (trackLanguageMatch) return initialRelease.reviewIssues.fields.some((issue) =>
      issue.field.startsWith(`tracks.${trackLanguageMatch[1]}.`) && /track[\s_-]*language/i.test(`${issue.field} ${issue.note}`),
    );
    if (key === "language") return initialRelease.reviewIssues.fields.some((issue) =>
      !issue.field.startsWith("tracks.") && /language/i.test(`${issue.field} ${issue.note}`),
    );
    const patterns: Record<string, RegExp> = {
      "release-title": /release.*title|albumname|album name|track.*title|trackname/i,
      "record-label": /label|labelname/i,
      "genre-picker": /genre|subgenre|albumgenre|albumsubgenre/i,
      mood: /mood|albummood/i,
      language: /language|albumlanguage/i,
      "release-date": /release.*date|trackreleasedate|date/i,
      "artwork-upload": /artwork|cover|cover_art_url/i,
      "audio-upload": /audio|audio_url|track.*audio/i,
      "ownership-rights": /rights|copyright|publishing|cline|pline|contenttype|content\s*id|license|suno|ai/i,
      "copyright-owner": /copyright|c\s*-?line|cline|rights/i,
      "publishing-rights": /publishing|p\s*-?line|pline|rights/i,
      "content-type": /contenttype|content type|content\s*id|ownership|rights|license|suno|ai/i,
    };
    const pattern = patterns[key] ?? new RegExp(key.replace(/[-_]/g, ".*"), "i");
    return correctionMentions(initialRelease, pattern);
  };
  const CorrectionRequiredMark = ({ field }: { field: string }) =>
    correctionFieldActive(field) ? (
      <span className="release-correction-required" aria-label="Correction required">*</span>
    ) : null;
  const correctionLabel = (label: string, field: string) => (
    <>
      {label}
      <CorrectionRequiredMark field={field} />
    </>
  );

  function triggerFieldFocus(issue: ValidationIssue) {
    if (issue.key === "audio-upload" || issue.key === "release-primary-artists") setExpandedTrack(0);
    setValidationErrorKeys(current => new Set([...current, issue.key]));
    if (issue.trackIndex != null) setExpandedTrack(issue.trackIndex);
    goToStep(issue.step);
    setShakingField(issue.key);
    window.setTimeout(() => {
      const target = fieldRefs.current[issue.key] ?? (issue.key === "audio-upload" ? fieldRefs.current["track-0-audio"] : issue.key === "release-primary-artists" ? fieldRefs.current["track-0-artists"] : null);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLButtonElement
      )
        target.focus({preventScroll:true});
      else target.querySelector<HTMLElement>('button:not([disabled]),input:not([type="hidden"]),select,textarea,[tabindex="0"]')?.focus({preventScroll:true});
    }, 80);
    window.setTimeout(
      () =>
        setShakingField((current) => (current === issue.key ? null : current)),
      420,
    );
  }

  const upsertKnownProfile = (profile: ArtistProfile) =>
    setKnownProfiles((current) => ({ ...current, [profile.id]: profile }));
  const profilesFor = (ids: number[]) =>
    ids.map((id) => knownProfiles[id]).filter(Boolean);
  const namesFor = (ids: number[]) =>
    profilesFor(ids)
      .map((profile) => profile.name)
      .join(", ");
  const updateTrack = (index: number, patch: Partial<TrackDraft>) =>
    setTracks((current) =>
      current.map((track, trackIndex) =>
        trackIndex === index ? { ...track, ...patch } : track,
      ),
    );
  const updatePrimaryArtistsForAllTracks = (next: number[]) => {
    setChosenReleaseArtistIds(next);
    setReleaseArtistQuery("");
    setTracks(current => current.map(track => ({ ...track, primaryArtistIds: replaceReleaseArtists(track.primaryArtistIds, releaseArtistIds, next) })));
  };
  const withProfileProducerCredit = (producers: ContributorDraft[], profile: ArtistProfile) => {
    const artistName = profile.isProducer ? (profile.producerArtistName?.trim() || profile.name.trim()) : "";
    if (!artistName || producers.some((producer) => producer.artistName.trim().toLowerCase() === artistName.toLowerCase())) return producers;
    const credit = { ...createContributor(), legalName: profile.producerLegalName?.trim() || "", artistName };
    return producers.length === 1 && !producers[0].legalName.trim() && !producers[0].artistName.trim() ? [credit] : [...producers, credit];
  };
  const selectPrimaryArtistForAllTracks = (profile: ArtistProfile) => {
    const next = [...new Set([...releaseArtistIds, profile.id])];
    setChosenReleaseArtistIds(next);
    setReleaseArtistQuery("");
    setTracks(current => current.map(track => ({ ...track,
      primaryArtistIds: selectPrimaryArtistProfile(replaceReleaseArtists(track.primaryArtistIds, releaseArtistIds, next), knownProfiles, profile),
      producers: withProfileProducerCredit(track.producers, profile),
    })));
  };
  const setTrackList = (updater: (current: TrackDraft[]) => TrackDraft[]) =>
    setTracks((current) =>
      updater(current).map((track, index) => ({
        ...track,
        trackNumber: index + 1,
      })),
    );
  const addTrack = () => {
    if (amendmentMode) { setStatus("Track count is locked for this amendment."); return; }
    if (singleReleaseGift) return;
    if (tracks.length >= 30) { setStatus("An Album can contain up to 30 tracks."); return; }
    setTrackList((current) => [...current, { ...createTrack(current.length + 1), primaryArtistIds: [...releaseArtistIds] }]);
    setExpandedTrack(tracks.length);
  };

  function resolvePrefill(field: ReleasePrefillSuggestion["field"], use: boolean) {
    const suggestion=prefillSuggestions.find(item=>item.field===field);
    if(!suggestion)return;
    if(use&&!usablePrefill(suggestion,release,customLabelAllowed))return;
    setRelease(current=>{
      if(!use)return current[field]===suggestion.value?{...current,[field]:""}:current;
      const next={...current,[field]:suggestion.value};
      if(field==="primaryGenre"&&!(DIRENOTE_SUBGENRES_BY_GENRE[next.primaryGenre]??[]).includes(next.secondaryGenre))next.secondaryGenre="";
      return next;
    });
    setPendingPrefills(current=>{const next=new Set(current);next.delete(field);return next;});
  }

  function approveSafePrefills() {
    const matched=new Set(matchingSafePrefills(prefillSuggestions,pendingPrefills,release,customLabelAllowed).map(item=>item.field));
    setPendingPrefills(current=>new Set([...current].filter(field=>!matched.has(field))));
  }

  async function saveCurrentReleaseDefaults() {
    setPreferencesStatus("saving");
    try {
      const response = await fetch("/api/distribution/preferences", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ defaultArtistProfileId: releaseArtistIds[0], preferredTitleLanguage: release.language, preferredGenre: release.primaryGenre, preferredSubgenre: release.secondaryGenre, rightsDefaults: { compositionOwner: release.copyrightOwner, masterRecordingOwner: release.publishingRights, defaultLabelName: release.recordLabelName, defaultCLineName: release.copyrightOwner, defaultPLineName: release.publishingRights } }) });
      if (!response.ok) throw new Error("Could not save defaults.");
      setPreferencesStatus("saved");
    } catch { setPreferencesStatus("error"); }
  }

  async function clearReleaseDefaults() {
    if (!window.confirm("Clear your saved distribution and rights defaults? Existing drafts will not change.")) return;
    setPreferencesStatus("saving");
    try {
      const response = await fetch("/api/distribution/preferences", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clear: true }) });
      if (!response.ok) throw new Error("Could not clear defaults.");
      setPreferencesStatus("idle");
    } catch { setPreferencesStatus("error"); }
  }

  function removeTrack(index: number) {
    if (replacingAudioRef.current.size || batchUploading || tracks.some(track => track.audioUploadStatus === "uploading")) return;
    if (amendmentMode) { setStatus("Existing tracks and their ISRCs are locked."); return; }
    setTrackList((current) => {
      const target = current[index];
      if (target?.audioPreviewUrl) {
        safeRevokePreviewUrl(target.audioPreviewUrl);
        audioPreviewObjectUrlsRef.current.delete(target.audioPreviewUrl);
      }
      return current.filter((_, trackIndex) => trackIndex !== index);
    });
    setExpandedTrack((value) =>
      Math.max(0, Math.min(value, tracks.length - 2)),
    );
  }

  function clearTrackAudio(index: number) {
    if (replacingAudioRef.current.size || batchUploading) return;
    const target = tracks[index];
    if (target?.audioPreviewUrl) {
      safeRevokePreviewUrl(target.audioPreviewUrl);
      audioPreviewObjectUrlsRef.current.delete(target.audioPreviewUrl);
    }
    updateTrack(index, {
      audioFile: null,
      audioFileName: "",
      existingAudioUrl: "",
      audioPreviewUrl: "",
      audioUploadStatus: "idle",
      audioUploadProgress: 0,
      audioBytesUploaded: 0,
      audioTotalBytes: 0,
      duration: "",
      requiresAudioReplacement: false,
    });
  }

  function moveTrack(index: number, direction: -1 | 1) {
    if (amendmentMode) { setStatus("Track order and original ISRCs are locked for this amendment."); return; }
    if (batchUploading || replacingAudioRef.current.size || tracks.some(track => track.audioUploadStatus === "uploading")) return;
    const target = index + direction;
    if (target < 0 || target >= tracks.length) return;
    setTrackList((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setExpandedTrack(target);
    setTrackListNotice(`Moved ${tracks[index].trackTitle || tracks[index].audioFileName || "track"} to position ${target + 1} of ${tracks.length}.`);
  }

  function reorderTrack(from: number, to: number) {
    if (amendmentMode || batchUploading || replacingAudioRef.current.size || tracks.some(track => track.audioUploadStatus === "uploading")) return;
    if (from === to || from < 0 || to < 0 || from >= tracks.length || to >= tracks.length) return;
    const focusedControl = document.activeElement instanceof HTMLElement && document.activeElement.closest(".release-managed-master") ? document.activeElement : null;
    setTrackList((current) => {
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next.map((track, index) => ({ ...track, trackNumber: index + 1 }));
    });
    setExpandedTrack((current) => {
      if (current === from) return to;
      if (from < to && current > from && current <= to) return current - 1;
      if (to < from && current >= to && current < from) return current + 1;
      return current;
    });
    setTrackListNotice(`Moved ${tracks[from].trackTitle || tracks[from].audioFileName || "track"} to position ${to + 1} of ${tracks.length}.`);
    if (focusedControl) window.requestAnimationFrame(() => {
      if (!focusedControl.isConnected) return;
      focusedControl.focus({ preventScroll: true });
      focusedControl.closest(".release-managed-master")?.scrollIntoView({ block: "nearest" });
    });
  }

  async function replaceTrackAudio(trackId: string, file: File, signal: AbortSignal, reportProgress: (loaded: number, total: number) => void) {
    if (replacingAudioRef.current.size || batchUploading || tracks.some(track => track.audioUploadStatus === "uploading")) throw new Error("Wait for the current upload to finish.");
    if (!/\.(wav|mp3)$/i.test(file.name) || !["", "audio/wav", "audio/x-wav", "audio/mpeg"].includes(file.type)) throw new Error("Choose a WAV or MP3 audio master.");
    if (!file.size) throw new Error("The selected file is empty.");
    const original = tracks.find(track => track.id === trackId);
    if (!original) throw new Error("This track is no longer available.");
    const waveform = prepareAudioWaveformFile(file);
    replacingAudioRef.current.add(trackId); setReplacingAudioCount(replacingAudioRef.current.size);
    try {
      const duration = await getAudioDuration(file);
      signal.throwIfAborted();
      const releaseId = await ensureUploadDraft();
      const downloadPath = await uploadPrivateAudio(file, { releaseId, clientTrackId: trackId, signal, onProgress: reportProgress });
      signal.throwIfAborted();
      seedAudioWaveform(downloadPath, waveform);
      // Swap only the audio fields after success; credits, identifiers and order stay with this track.
      setTracks(current => current.map(track => track.id === trackId ? { ...track, audioFile: null, audioFileName: file.name, existingAudioUrl: downloadPath, audioPreviewUrl: downloadPath, audioAssetId: undefined, duration, audioUploadStatus: "uploaded", audioUploadProgress: 100, audioBytesUploaded: file.size, audioTotalBytes: file.size, requiresAudioReplacement: false } : track));
      if (original.audioPreviewUrl.startsWith("blob:")) { safeRevokePreviewUrl(original.audioPreviewUrl); audioPreviewObjectUrlsRef.current.delete(original.audioPreviewUrl); }
      clearCorrectionField("audio-upload", `track-${original.trackNumber - 1}-audio`);
      setTrackListNotice(`Replaced audio for ${original.trackTitle || file.name}. Track details and credits preserved.`);
    } finally { replacingAudioRef.current.delete(trackId); setReplacingAudioCount(replacingAudioRef.current.size); }
  }

  function togglePlatform(platform: string, type: "store" | "social") {
    const active = platforms.includes(platform);
    if (type === "social" && (socialCorrectionLocked || !socialConsentAccepted)) {
      return;
    }
    setPlatforms((current) => {
      const next = active
        ? current.filter((item) => item !== platform)
        : [...current, platform];
      if (platform === "YouTube Music" && !next.includes(platform)) {
        setYoutubeContentIdEnabled(false);
        setYoutubeContentIdChannelUrl("");
      }
      return next;
    });
  }

  async function uploadCloudAgreement(file: File) {
    setRightsUploadError(null);setRightsUploadProgress(0);
    try {
      const releaseId=await ensureUploadDraft();
      const url=await uploadPrivateAsset(file,"private_ownership_proof",{releaseId,onProgress:(loaded,total)=>setRightsUploadProgress(Math.round(loaded/total*100))});
      setRelease(current=>({...current,licenseReceiptUrl:url}));
    } catch(error) {setRightsUploadError(error instanceof Error?error.message:"Could not attach your agreement.");throw error;}
    finally {setRightsUploadProgress(null);}
  }

  async function uploadRequiredRightsProof(file: File) {
    if (normalizeUploadMime(file.type, file.name) !== "application/pdf" || file.size < 1 || file.size > 10 * 1024 * 1024) {
      setRightsUploadError("Upload a PDF smaller than 10 MB.");
      return;
    }
    try {
      setRightsUploadError(null);
      setRightsUploadProgress(0);
      const releaseId = await ensureUploadDraft();
      const assetType = requiresAiProof ? "private_ai_receipt" : "private_ownership_proof";
      const url = await uploadPrivateAsset(file, assetType, {
        releaseId,
        onProgress: (loaded, total) => setRightsUploadProgress(Math.round((loaded / total) * 100)),
      });
      setRelease((current) => requiresAiProof ? { ...current, sunoReceiptUrl: url } : { ...current, licenseReceiptUrl: url });
    } catch (error) {
      setRightsUploadError(error instanceof Error ? error.message : "Could not upload document.");
    } finally {
      setRightsUploadProgress(null);
    }
  }

  async function handleAudioFile(
    index: number,
    file: File,
    controls: {
      signal: AbortSignal;
      reportProgress: (loaded: number, total: number) => void;
    },
    clientTrackId?: string,
  ) {
    const supportedMime = ["audio/wav", "audio/x-wav", "audio/mpeg"].includes(file.type);
    if (!supportedMime || !/\.(wav|mp3)$/i.test(file.name)) {
      throw new Error("HYMN requires WAV or MP3 audio. FLAC and other formats are not accepted.");
    }
    setStatus(null);
    const waveform = prepareAudioWaveformFile(file);
    clearCorrectionField("audio-upload", `track-${index}-audio`);
    const currentTrack = tracks[index];
    const trackId = clientTrackId ?? currentTrack?.id;
    const patchTrack = (patch: Partial<TrackDraft>) => setTracks((current) => current.map((track) => track.id === trackId ? { ...track, ...patch } : track));
    const previewUrl = URL.createObjectURL(file);
    audioPreviewObjectUrlsRef.current.add(previewUrl);
    if (currentTrack?.audioPreviewUrl) {
      safeRevokePreviewUrl(currentTrack.audioPreviewUrl);
      audioPreviewObjectUrlsRef.current.delete(currentTrack.audioPreviewUrl);
    }
    patchTrack({
      trackTitle: currentTrack?.trackTitle.trim() || "",
      suggestedTitleUnconfirmed: currentTrack?.trackTitle.trim() ? currentTrack.suggestedTitleUnconfirmed : true,
      audioFile: file,
      audioFileName: file.name,
      existingAudioUrl: "",
      audioPreviewUrl: previewUrl,
      audioUploadStatus: "uploading",
      audioUploadProgress: 0,
      audioBytesUploaded: 0,
      audioTotalBytes: file.size,
      requiresAudioReplacement: false,
    });
    try {
      const duration = await getAudioDuration(file).catch(() => { throw new Error("Could not read the uploaded audio."); });
      patchTrack({ duration });
      const releaseId = await ensureUploadDraft();
      const downloadPath = await uploadPrivateAudio(file, {
        releaseId,
        clientTrackId: trackId ?? "",
        signal: controls.signal,
        onProgress: (loaded, total) => {
          controls.reportProgress(loaded, total);
          patchTrack({ audioUploadProgress: Math.min(99, Math.round(loaded / Math.max(total, 1) * 100)), audioBytesUploaded: loaded, audioTotalBytes: total });
        },
      });
      seedAudioWaveform(downloadPath, waveform);
      patchTrack({
        audioFile: null,
        audioFileName: file.name,
        existingAudioUrl: downloadPath,
        audioPreviewUrl: downloadPath,
        duration,
        audioUploadStatus: "uploaded",
        audioUploadProgress: 100,
        audioBytesUploaded: file.size,
        audioTotalBytes: file.size,
      });
      safeRevokePreviewUrl(previewUrl);
      audioPreviewObjectUrlsRef.current.delete(previewUrl);
      trackCampaignEvent("audio_uploaded", { trackIndex: index });
      setPendingAudioUploads((current) => current.filter((session) => session.clientTrackId !== (clientTrackId ?? currentTrack?.id)));
    } catch (error) {
      patchTrack({ audioUploadStatus: "failed", requiresAudioReplacement: true });
      safeRevokePreviewUrl(previewUrl);
      audioPreviewObjectUrlsRef.current.delete(previewUrl);
      recordJourneyEvent(draftReleaseId, "audio_upload_failed", step, formatIntent, tracks.length);
      throw error;
    }
  }

  async function uploadAudioBatch(selected: File[], available: number) {
    const reuseFirst = tracks.length === 1 && !tracks[0].existingAudioUrl && !tracks[0].audioFile && !tracks[0].audioPreviewUrl;
    if (tracks.length + selected.length - (reuseFirst ? 1 : 0) > available) {
      setStatus(singleReleaseGift ? "This free Single includes one track." : `You can upload up to ${available} tracks.`);
      return;
    }
    setStatus(null);
    setBatchUploading(true);
    const startsAt = reuseFirst ? 0 : tracks.length;
    const newTracks = selected.map((_, offset) => startsAt + offset).filter((index) => index >= tracks.length).map((index) => ({ ...createTrack(index + 1), primaryArtistIds: [...releaseArtistIds] }));
    if (newTracks.length) setTrackList((current) => [...current, ...newTracks]);
    try {
      await Promise.all(selected.map(async (file, offset) => {
        const index = startsAt + offset;
        const controller = new AbortController();
        const id = index < tracks.length ? tracks[index].id : newTracks[index - tracks.length].id;
        try {
          await handleAudioFile(index, file, { signal: controller.signal, reportProgress: () => undefined }, id);
        } catch (error) {
          setStatus(error instanceof Error ? error.message : "One or more tracks could not be uploaded. Retry the failed track below.");
        }
      }));
    } finally {
      setBatchUploading(false);
    }
  }

  async function handleAudioBatch(files: FileList | File[]) {
    if (amendmentMode) { setStatus("Existing tracks and their ISRCs are locked. Replace an existing master instead."); return; }
    if (batchUploadLockRef.current || batchUploading || replacingAudioRef.current.size || tracks.some(track => track.audioUploadStatus === "uploading")) return;
    const selected = Array.from(files);
    if (!selected.length) return;
    if (selected.some(file => !/\.(wav|mp3)$/i.test(file.name) || !["audio/wav", "audio/x-wav", "audio/mpeg"].includes(file.type))) {
      setStatus("Choose only WAV or MP3 audio masters. No files from this batch were added.");
      return;
    }
    batchUploadLockRef.current = true;
    try {
      const existingAudioCount = tracks.filter(track => Boolean(track.existingAudioUrl || track.audioFile || track.audioPreviewUrl)).length;
      if (singleReleaseGift) {
        if (existingAudioCount === 0) await uploadAudioBatch(selected.slice(0, 1), 1);
        if (existingAudioCount + selected.length > 1) setStatus("Your free first release covers one Single, so only the first track can be used.");
        return;
      }
      await uploadAudioBatch(selected, 30);
    } finally {
      batchUploadLockRef.current = false;
    }
  }

  async function resumeAudioUpload(session: PendingAudioUpload, file: File) {
    if (replacingAudioRef.current.size || batchUploading) { setStatus("Finish or cancel the current upload first."); return; }
    if (file.name !== session.originalFilename || file.size !== session.totalSize) {
      setStatus(`Choose the original ${session.originalFilename} file to resume this upload.`);
      return;
    }
    const matchingIndex = tracks.findIndex((track) => track.id === session.clientTrackId);
    const reuseFirst = matchingIndex < 0 && tracks.length === 1 && !tracks[0].existingAudioUrl && !tracks[0].audioFile && !tracks[0].audioPreviewUrl;
    const index = matchingIndex >= 0 ? matchingIndex : reuseFirst ? 0 : tracks.length;
    const trackId = session.clientTrackId || (index < tracks.length ? tracks[index].id : createId());
    if (matchingIndex < 0 && !reuseFirst) setTrackList((current) => [...current, { ...createTrack(index + 1), id: trackId, primaryArtistIds: [...releaseArtistIds] }]);
    else if (reuseFirst) updateTrack(0, { id: trackId });
    try {
      await handleAudioFile(index, file, { signal: new AbortController().signal, reportProgress: () => undefined }, session.clientTrackId || "");
      setPendingAudioUploads((current) => current.filter((pending) => pending.id !== session.id));
      recordJourneyEvent(draftReleaseId, "audio_upload_resumed", step, formatIntent, tracks.length);
      setStatus(null);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not resume this upload. Retry with the same file.");
    }
  }

  function handleCoverLicense(index: number, file: File | null) {
    if (!file)
      return updateTrack(index, {
        coverLicenseFile: null,
        coverLicenseFileName: "",
      });
    if (file.type !== "application/pdf") {
      setStatus("Cover license must be uploaded as a PDF.");
      return updateTrack(index, {
        coverLicenseFile: null,
        coverLicenseFileName: "",
      });
    }
    updateTrack(index, {
      coverLicenseFile: file,
      coverLicenseFileName: file.name,
      existingCoverLicenseConfirmed: true,
    });
  }

  async function handleArtwork(file: File) {
    let dimensions: { width: number; height: number };
    try {
      dimensions = await validateArtwork(file);
    } catch (error) {
      setArtworkFile(null);
      setArtworkDimensions(null);
      setArtworkError(
        error instanceof Error ? error.message : "Artwork validation failed.",
      );
      throw error;
    }
    if (artworkPreview) safeRevokePreviewUrl(artworkPreview);
    clearCorrectionField("artwork-upload");
    setPersistedArtworkUrl(null);
    setArtworkFile(file);
    setArtworkPreview(await readAsDataUrl(file));
    setArtworkDimensions(`${dimensions.width} x ${dimensions.height}`);
    setArtworkError(null);
    trackCampaignEvent("artwork_uploaded");

    try {
      const releaseId = await ensureUploadDraft();
      const downloadPath = await uploadPrivateAsset(file, "private_unreleased_artwork", {
        releaseId,
      });
      setPersistedArtworkUrl(downloadPath);
      setArtworkPreview(downloadPath);
    } catch (error) {
      setStatus(
        error instanceof Error
          ? `${error.message} The local preview is still available; please try selecting the artwork again before leaving.`
          : "Could not save cover artwork. Please try selecting it again before leaving.",
      );
    }
  }

  function openContributors(index: number, initialRole?: ContributorModalState["initialRole"]) {
    const track = tracks[index];
    setContributorsModal({
      open: true,
      trackIndex: index,
      initialRole,
      songwriters: track.songwriters,
      composers: track.composers,
      producers: track.producers,
    });
  }

  function closeContributors() {
    setContributorsModal((current) => ({
      ...current,
      open: false,
      trackIndex: null,
    }));
  }

  function trackArtistIssue(track: TrackDraft, index: number): ValidationIssue | null {
    for (const [role, names, ids] of [["primary", namesFor(track.primaryArtistIds), track.primaryArtistIds], ["featured", track.featuredArtists, track.featuredArtistIds], ["remixer", track.remixers, track.remixerIds]] as const) {
      const message = artistSelectionIssue(names, ids, Object.values(knownProfiles), role, role === "primary");
      if (message) return { step: 3, key: `track-${index}-${role === "primary" ? "artists" : role}`, trackIndex: index, message: `Track ${index + 1} (${track.trackTitle || "Untitled"}): ${message}` };
    }
    return null;
  }
  function selectTrackCredit(index: number, role: "featured" | "remixer", profile: ArtistProfile) {
    const track = tracks[index], ids = role === "featured" ? track.featuredArtistIds : track.remixerIds;
    const previous = profilesFor(ids), selected = [...previous.filter(item => item.id !== profile.id), profile];
    const names = selectedArtistCreditNames(role === "featured" ? track.featuredArtists : track.remixers, previous, selected);
    upsertKnownProfile(profile);
    updateTrack(index, role === "featured" ? { featuredArtistIds: selected.map(item => item.id), featuredArtists: names, featuredArtistQuery: "" } : { remixerIds: selected.map(item => item.id), remixers: names, remixerQuery: "" });
  }
  function removeTrackCredit(index: number, role: "featured" | "remixer", id: number) {
    const track = tracks[index], ids = role === "featured" ? track.featuredArtistIds : track.remixerIds;
    const previous = profilesFor(ids), selected = previous.filter(item => item.id !== id);
    const names = selectedArtistCreditNames(role === "featured" ? track.featuredArtists : track.remixers, previous, selected);
    updateTrack(index, role === "featured" ? { featuredArtistIds: selected.map(item => item.id), featuredArtists: names } : { remixerIds: selected.map(item => item.id), remixers: names });
  }

  function trackIssues(
    track: TrackDraft,
    index: number,
  ): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    const artistIssue = trackArtistIssue(track, index);
    if (artistIssue) issues.push(artistIssue);
    if (track.versionPreset !== "Instrumental" && !(DIRENOTE_LANGUAGES as readonly string[]).includes(track.titleLanguage))
      issues.push({ step: 3, key: `track-${index}-title-language`, trackIndex: index, message: `Select a language for Track ${index + 1}.` });
    if (!track.trackTitle.trim() || isPlaceholderTrackTitle(track.trackTitle))
      issues.push({
        step: 3,
        key: `track-${index}-title`,
        trackIndex: index,
        message: "Enter the actual title for every track before continuing.",
      });
    if (track.suggestedTitleUnconfirmed)
      issues.push({ step: 3, key: `track-${index}-title`, trackIndex: index, message: "Confirm or edit the title suggested from the audio filename." });
    if (track.requiresAudioReplacement)
      issues.push({
        step: 3,
        key: `track-${index}-audio`,
        trackIndex: index,
        message: "Replace this audio master with a HYMN-compliant WAV or MP3 file.",
      });
    if (track.versionPreset === "Other" && !track.customVersion.trim())
      issues.push({
        step: 3,
        key: `track-${index}-version`,
        trackIndex: index,
        message: "Enter the custom version label for tracks using Other.",
      });
    if (track.primaryArtistIds.length === 0)
      issues.push({
        step: 3,
        key: `track-${index}-artists`,
        trackIndex: index,
        message: "Select at least one saved primary artist card for every track.",
      });
    const missingCredits = [
      !contributorsValid(track.songwriters) ? "songwriter legal names" : "",
      !contributorsValid(track.composers) ? "composer legal names" : "",
      !producersValid(track.producers) ? "producer artist names" : "",
    ].filter(Boolean);
    if (missingCredits.length) issues.push({
      step: 3, key: `track-${index}-contributors`, trackIndex: index,
      message: `Track ${index + 1}: Add ${missingCredits.join(", ")}. Complete or remove any empty credit rows.`,
    });
    if (!track.audioFile && !track.existingAudioUrl && !track.audioPreviewUrl)
      issues.push({
        step: 3,
        key: `track-${index}-audio`,
        trackIndex: index,
        message: "Upload audio for every track before continuing.",
      });
    if (track.isCover && !track.originalArtist.trim())
      issues.push({
        step: 3,
        key: `track-${index}-original-artist`,
        trackIndex: index,
        message: "Cover songs need the original artist name.",
      });
    if (track.isCover && !track.originalTrackLink.trim())
      issues.push({
        step: 3,
        key: `track-${index}-original-link`,
        trackIndex: index,
        message: "Cover songs need a reference link to the original release.",
      });
    if (
      track.isCover &&
      !track.coverLicenseFile &&
      !track.existingCoverLicenseConfirmed
    )
      issues.push({
        step: 3,
        key: `track-${index}-cover-license`,
        trackIndex: index,
        message: "Cover songs need a PDF license or rights proof upload.",
      });
    return issues.filter((issue,index)=>issues.findIndex(other=>other.key===issue.key)===index);
  }
  function trackIssue(track: TrackDraft,index:number):ValidationIssue|null { return trackIssues(track,index)[0] ?? null; }

  const releaseInfoIssues = (): ValidationIssue[] =>
    [
      pendingPrefills.size > 0
        ? { step: 2, key: "prefill-review", message: `Review ${pendingPrefills.size} suggested field${pendingPrefills.size === 1 ? "" : "s"} before continuing.` }
        : null,
      release.releasePreviouslyReleased && !release.upcCode.trim()
        ? {
            step: 3,
            key: "existing-upc",
            message:
              "Existing UPC is required for a previously released release.",
          }
        : null,
      ...(release.releasePreviouslyReleased ? tracks.flatMap((track,index)=>track.existingIsrcCode.trim()?[]:[{step:3,key:`track-${index}-isrc`,trackIndex:index,message:`Enter the existing ISRC for Track ${index+1}.`}]) : []),
      requiresReleaseTitle && !release.releaseTitle.trim()
        ? {
            step: 2,
            key: "release-title",
            message:
              releaseType === "ep"
                ? "Add an EP name before continuing."
                : "Add an album name before continuing.",
          }
        : null,
      !release.recordLabelName.trim()
        ? {
            step: 2,
            key: "record-label",
            message: "Enter the record label or imprint name.",
          }
        : null,
      !(DIRENOTE_GENRES as readonly string[]).includes(release.primaryGenre) || !(DIRENOTE_SUBGENRES_BY_GENRE[release.primaryGenre]??[]).includes(release.secondaryGenre)
        ? {
            step: 2,
            key: "genre-picker",
            message: "Choose a valid genre and matching subgenre.",
          }
        : null,
      !(DIRENOTE_LANGUAGES as readonly string[]).includes(release.language)
        ? {
            step: 2,
            key: "language",
            message: "Choose a supported release language.",
          }
        : null,
      !releaseDateValid
        ? {
            step: 2,
            key: "release-date",
            message: releaseDateRestriction(selectedReleaseDate) ?? "Scheduled releases must be at least 20 days from today, outside holiday breaks.",
          }
        : null,
    ].filter((issue): issue is ValidationIssue => Boolean(issue));
  const releaseInfoIssue = (): ValidationIssue | null =>
    releaseInfoIssues()[0] ?? null;

  const artworkIssue = (): ValidationIssue | null =>
    !artworkPreview || artworkError
      ? {
          step: 4,
          key: "artwork-upload",
          message: artworkError || "Upload cover artwork before continuing.",
        }
      : null;

  const destinationsIssues = (): ValidationIssue[] =>
    [
      !(DIRENOTE_CONTENT_TYPES as readonly string[]).includes(release.contentType)
        ? { step: 5, key: "content-type", message: "Select the content ownership for this release." } : null,
      requiresLicenceProof && !release.licenseReceiptUrl.trim()
        ? { step: 5, key: "rights-document", message: "Upload your licence agreement PDF before submitting this release." } : null,
      requiresAiProof && !release.sunoReceiptUrl.trim()
        ? { step: 5, key: "rights-document", message: "Upload your AI-generation receipt PDF before submitting this release." } : null,
      requiresAiProof && !release.sunoLink.trim()
        ? { step: 5, key: "ai-generation-link", message: "Add the original AI-generation track or project link before submitting this release." } : null,
      platforms.length === 0
        ? {
            step: 5,
            key: "store-selection",
            message: "Choose at least one store or social destination.",
          }
        : null,
      !release.copyrightOwner.trim()
        ? {
            step: 5,
            key: "copyright-owner",
            message: "Copyright owner is required before continuing.",
          }
        : null,
      !release.publishingRights.trim()
        ? {
            step: 5,
            key: "publishing-rights",
            message: "P-Line is required before continuing.",
          }
        : null,
      socialPlatformSelected(platforms) && !socialConsentAccepted
        ? {
            step: 5,
            key: "social-confirmation",
            message: "Enable monetisation before selecting UGC platforms.",
          }
        : null,
      !Object.values(legal).every(Boolean)
        ? {
            step: 5,
            key: "legal-checks",
            message:
              "Confirm the rights and permissions for this release before continuing.",
          }
        : null,
    ].filter((issue): issue is ValidationIssue => Boolean(issue));
  const destinationsIssue = (): ValidationIssue | null =>
    destinationsIssues()[0] ?? null;

  const primaryArtistProblem = artistSelectionIssue(primaryArtistName, releaseArtistIds, Object.values(knownProfiles), "primary", true);
  const primaryArtistIssue: ValidationIssue | null = primaryArtistProblem ? { step: 1, key: "release-primary-artists", message: primaryArtistProblem } : null;
  const validationIssues = [
    primaryArtistIssue,
    ...tracks.flatMap((track,index)=>trackIssues(track,index)),
    ...releaseInfoIssues(),
    artworkIssue(),
    ...destinationsIssues(),
  ].filter((issue): issue is ValidationIssue => Boolean(issue));
  const invalidFieldKeys = validationIssues.map(issue=>issue.key).join("|");
  useEffect(()=>{
    const invalid=new Set(invalidFieldKeys.split("|").filter(Boolean));
    setValidationErrorKeys(current=>{const next=new Set([...current].filter(key=>invalid.has(key)));return next.size===current.size?current:next;});
  },[invalidFieldKeys]);

  const primaryArtistComplete = !primaryArtistIssue;
  const audioAssetsComplete = tracks.every((track) => Boolean(track.audioFile || track.existingAudioUrl || track.audioPreviewUrl));
  const uploadedMusicTracks = tracks.filter((track) => Boolean(track.audioFile || track.existingAudioUrl || track.audioPreviewUrl)).length;
  const musicQueueVisible = amendmentMode || tracks.length > 1 || batchUploading || tracks.some(track => Boolean(track.audioFileName || track.audioFile || track.existingAudioUrl || track.audioPreviewUrl));
  const musicUploadBusy = batchUploading || replacingAudioCount > 0 || tracks.some(track => track.audioUploadStatus === "uploading");
  const canAddMusic = !amendmentMode && (!singleReleaseGift || uploadedMusicTracks === 0) && tracks.length < 30;
  const stepChecks = [
    audioComplete,
    primaryArtistComplete && !destinationsIssues().some((issue) => issue.step === 1),
    !releaseInfoIssue(),
    tracks.every((track, index) => !trackIssue(track, index)),
    !artworkIssue(),
    !destinationsIssues().some((issue) => issue.step === 5),
    true,
    validationIssues.length === 0 && (reviewConfirmed || isPaidReleaseResubmission),
  ];
  const initialUnfinishedStep = visibleStepIndexes.find((index) => !stepChecks[index]);
  useEffect(() => {
    if (resumeStageResolvedRef.current || !initialRelease || initialRelease.status !== "draft" || initialStage != null || correctionTrackIndex !== null) return;
    resumeStageResolvedRef.current = true;
    if (initialUnfinishedStep != null) setStep(initialUnfinishedStep);
  }, [initialRelease, initialStage, correctionTrackIndex, initialUnfinishedStep]);
  const validationIssueCount = validationIssues.length;
  const completion = Math.round(
    (visibleStepIndexes.filter((index) => stepChecks[index]).length /
      visibleStepIndexes.length) *
      100,
  );
  const artistCount = new Set(
    tracks.flatMap((track) => [
      ...track.primaryArtistIds.map((id) => `profile:${id}`),
    ]),
  ).size;
  const showErrors = validationErrorKeys.size > 0 || submitting;
  const stepValidity = steps.map((_, index) =>
    stepChecks[index]
      ? "complete"
      : validationIssues.some((issue) => issue.step === index)
        ? "invalid"
        : "neutral",
  );

  function firstIssueForStep(stepIndex: number): ValidationIssue | null {
    if (stepIndex === 0) return !audioComplete ? { step: 0, key: "audio-upload", message: "Upload every audio master before continuing." } : null;
    if (stepIndex === 1) return primaryArtistIssue ?? destinationsIssues().find((issue) => issue.step === 1) ?? null;
    if (stepIndex === 2) return releaseInfoIssue();
    if (stepIndex === 3)
      return (
        tracks.map((track, index) => trackIssue(track, index)).find(Boolean) ??
        null
      );
    if (stepIndex === 4) return artworkIssue();
    if (stepIndex === 5) return destinationsIssues().find((issue) => issue.step === stepIndex) ?? null;
    return (
      [1, 3, 2, 4, 5].map((index) => firstIssueForStep(index)).find(Boolean) ??
      null
    );
  }

  function stepHasCorrection(stepIndex: number) {
    const correctionKeysByStep: Record<number, string[]> = {
      1: ["primary-artist"],
      2: ["release-title", "record-label", "genre-picker", "mood", "language", "release-date"],
      3: ["audio-upload"],
      4: ["artwork-upload", "audio-upload"],
      5: ["ownership-rights", "copyright-owner", "publishing-rights", "content-type"],
    };
    return (correctionKeysByStep[stepIndex] ?? []).some((key) => correctionFieldActive(key));
  }

  function stepButtonStyles(index: number) {
    const hasCorrection = stepHasCorrection(index);
    const rawValidity = hasCorrection ? "invalid" : stepValidity[index];
    const validity = rawValidity;
    const isCurrent = step === index;
    const style =
      validity === "complete"
        ? {
            borderColor: "rgba(34,197,94,0.45)",
            background: "var(--success-soft)",
            color: "var(--success)",
          }
        : validity === "invalid"
          ? {
              borderColor: "rgba(248,113,113,0.45)",
              background: "var(--danger-soft)",
              color: "var(--danger)",
            }
          : isCurrent
            ? { background: "var(--accent)", color: "var(--accent-foreground)" }
            : {
                borderColor: "var(--border)",
                background: "transparent",
                color: "var(--text-muted)",
              };
    const className = clsx(
      "release-step-button pressable hover-lift rounded-xl px-3 py-3 text-xs font-semibold uppercase tracking-[0.16em]",
      isCurrent && "is-current",
      validity === "complete" && "is-complete",
      validity === "invalid" && "is-invalid",
      isCurrent && validity !== "complete" && validity !== "invalid"
        ? ""
        : "border",
    );
    return { className, style, validity, isCurrent, hasCorrection };
  }

  function jumpToStep(index: number) {
    if (index === 7) { enterReviewMode(); return; }
    goToStep(index);
    setMobileStepMenuOpen(false);
  }

  function goToStep(nextStep: number) {
    if (entryStage !== null) return;
    if (nextStep === 7) { setReviewOpen(true); trackCampaignEvent("review_reached"); return; }
    setReviewOpen(false);
    const target = nextStep === 0 || nextStep === 1 ? 3 : nextStep;
    setVisitedSteps(current => new Set([...current, target]));
    setStep(target);
    // Let the dialog restore focus before positioning the selected editing section.
    requestAnimationFrame(() => requestAnimationFrame(() => sheetNavigation.scrollToStage(target)));
  }

  function enterReviewMode() {
    if (replacingAudioRef.current.size || batchUploading || tracks.some(track => track.audioUploadStatus === "uploading")) {
      setStatus("Finish or cancel the current audio upload before reviewing your release.");
      return;
    }
    const issue = validationIssues[0];
    if (issue) {
      setVisitedSteps((current) => new Set([...current, issue.step]));
      setMissingDetails(validationIssues);
      setValidationErrorKeys(new Set(validationIssues.map(item => item.key)));
      setStatus(null);
      return;
    }
    goToStep(7);
  }

  async function continueFromArtists() {
    if (stepTransitionRef.current) return;
    const missingInstagram = releaseArtistIds.map(id => knownProfiles[id]).find(profile => profile && !instagramProfilePattern.test(profile.instagramUrl?.trim() || ''));
    if (missingInstagram) {
      setMissingDetails([{ key: 'artist-instagram', step: 1, artistName: missingInstagram.name, message: `Add a valid Instagram profile link for ${missingInstagram.name}. It is required before continuing to your music.` }]);
      return;
    }
    if (!primaryArtistComplete) {
      const issue = primaryArtistIssue!;
      setAttemptedStep(1);
      setValidationErrorKeys((current) => new Set([...current, issue.key]));
      setStatus(issue.message);
      setMissingDetails([issue]);
      return;
    }
    stepTransitionRef.current = true;
    setStepTransitioning(true);
    setAttemptedStep(null);
    setStatus(null);
    setArtistSaveError(null);
    // Artist selection now precedes audio. Persist it before the upload flow
    // starts, otherwise a fast upload and reload can reopen a draft without its
    // selected profile IDs.
    try {
      if (!initialRelease || initialRelease.status === "draft") {
        const id = await ensureUploadDraft();
        setAutosaveError(null);
        setAutosaveStatus("saving");
        autosavePendingRef.current = autosavePendingRef.current.catch(() => undefined).then(async () => {
          const response = await fetch(`/api/distribution/drafts/${id}`, {
            signal: AbortSignal.timeout(45000),
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...autosaveSnapshot, expectedUpdatedAt: draftVersionRef.current }),
          });
          const data = await response.json().catch(() => ({}));
          if (data.code === "DRAFT_VERSION_CONFLICT") setDraftConflict(true);
          if (!response.ok) throw new Error(data.error || "Could not save the selected artists.");
          draftVersionRef.current = typeof data.savedAt === "string" ? data.savedAt : draftVersionRef.current;
        });
        await autosavePendingRef.current;
        lastSavedFingerprintRef.current = reviewMetadataFingerprint;
        setAutosaveStatus("saved");
      }
    } catch (error) {
      setAutosaveError(error instanceof Error ? error.message : "Could not save your changes. Please try again.");
      setAutosaveStatus("error");
      const message = error instanceof Error && error.name === "TimeoutError" ? "Saving took too long. Please try Continue again." : error instanceof Error ? error.message : "Could not save the selected artists. Try again.";
      setStatus(message);
      setArtistSaveError(message);
      stepTransitionRef.current = false;
      setStepTransitioning(false);
      return;
    }
    setVisitedSteps((current) => new Set([...current, 1]));
    setStep(0);
    setEntryStage(0);
    if (stepTransitionTimerRef.current != null) window.clearTimeout(stepTransitionTimerRef.current);
    stepTransitionTimerRef.current = window.setTimeout(() => {
      stepTransitionRef.current = false;
      setStepTransitioning(false);
      stepTransitionTimerRef.current = null;
    }, 750);
  }

  function continueFromMusic() {
    if (replacingAudioRef.current.size || tracks.some(track => track.audioUploadStatus === "uploading")) return;
    setEntryStage(null);
    setAttemptedStep(null);
    setStatus(null);
    setStep(3);
  }

  async function uploadFilesDirectly() {
    const filesToUpload: {
      name: string;
      file: File;
      assetType: "private_unreleased_artwork" | "private_audio_master" | "private_cover_licence";
      setter: (url: string) => void;
    }[] = [];
    let artworkUrl: string | undefined;
    if (artworkFile && !persistedArtworkUrl)
      filesToUpload.push({
        name: `artwork-${Date.now()}-${artworkFile.name.replace(/[^a-zA-Z0-9.-]/g, "")}`,
        file: artworkFile,
        assetType: "private_unreleased_artwork",
        setter: (url) => (artworkUrl = url),
      });

    const trackAudioUrls: (string | undefined)[] = new Array(
      tracks.length,
    ).fill(undefined);
    const trackLicenseUrls: (string | undefined)[] = new Array(
      tracks.length,
    ).fill(undefined);

    tracks.forEach((track, i) => {
      if (track.audioFile)
        filesToUpload.push({
          name: `audio-${i}-${Date.now()}-${track.audioFile.name.replace(/[^a-zA-Z0-9.-]/g, "")}`,
          file: track.audioFile,
          assetType: "private_audio_master",
          setter: (url) => (trackAudioUrls[i] = url),
        });
      if (track.coverLicenseFile)
        filesToUpload.push({
          name: `license-${i}-${Date.now()}-${track.coverLicenseFile.name.replace(/[^a-zA-Z0-9.-]/g, "")}`,
          file: track.coverLicenseFile,
          assetType: "private_cover_licence",
          setter: (url) => (trackLicenseUrls[i] = url),
        });
    });

    if (filesToUpload.length === 0) {
      setUploadProgress(100);
      return { releaseId: draftReleaseId ?? initialRelease?.id ?? null, artworkUrl, trackAudioUrls, trackLicenseUrls };
    }

    const uploadReleaseId = await ensureUploadDraft();
    const totalBytes = filesToUpload.reduce((sum, item) => sum + item.file.size, 0);
    let completedBytes = 0;
    for (const item of filesToUpload) {
      const reportProgress = (loaded: number) => setUploadProgress(Math.min(99, Math.round(((completedBytes + Math.min(loaded, item.file.size)) / totalBytes) * 100)));
      const downloadPath = item.assetType === "private_audio_master"
        ? await uploadPrivateAudio(item.file, { releaseId: uploadReleaseId, onProgress: reportProgress })
        : await uploadPrivateAsset(item.file, item.assetType, { releaseId: uploadReleaseId, onProgress: reportProgress });
      item.setter(downloadPath);
      completedBytes += item.file.size;
      setUploadProgress(Math.min(99, Math.round((completedBytes / totalBytes) * 100)));
    }
    setUploadProgress(100);
    return { releaseId: uploadReleaseId, artworkUrl, trackAudioUrls, trackLicenseUrls };
  }

  async function verifyAndUpdateRelease(payload: any) {
    const { distributionEditSchema } = await import("@/lib/validation");
    const checked = distributionEditSchema.safeParse(payload);
    if (!checked.success) throw new Error(checked.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("\n"));
    const formData = new FormData();
    formData.append("payload", JSON.stringify(checked.data));
    if (amendmentMode) {
      formData.append("sourceUpdatedAt", initialRelease?.draftVersion ?? "");
      if (amendmentSourceRevision) formData.append("sourceRevision", amendmentSourceRevision);
    }
    if (!amendmentMode) return submitCorrectionPackage(checked.data.metadata, formData);
    const response = await fetch(amendmentMode ? "/api/distribution/amend-release" : "/api/distribution/update-release", {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(90_000),
    });
    const data = await response.json();
    if (!response.ok && amendmentMode && data.code === "AMENDMENT_ALREADY_ACTIVE" && data.request) return { ...data, existingAmendment: true };
    if (!response.ok) throw new Error(data.error || "Update failed.");
    return data;
  }

  async function submitEditedRelease() {
    setStatus("Uploading files...");
    const uploaded = await uploadFilesDirectly();
    setStatus("Submitting changes...");

    const payload = {
      metadata: {
        editReleaseId: initialRelease?.id ?? draftReleaseId ?? 0,
        artistName: primaryArtistName,
        releaseTitle: displayedReleaseTitle,
        releaseType,
        releasePreviouslyReleased: release.releasePreviouslyReleased,
        upcCode: release.releasePreviouslyReleased
          ? release.upcCode.trim()
          : undefined,
        releaseDate: selectedReleaseDate,
        originalReleaseDate: release.releasePreviouslyReleased ? release.originalReleaseDate : undefined,
        recordLabelName: release.recordLabelName,
        labelName: release.recordLabelName,
        primaryGenre: release.primaryGenre,
        secondaryGenre: release.secondaryGenre,
        mood: release.mood,
        language: release.language,
        contentType: release.contentType, sunoReceiptUrl: release.sunoReceiptUrl, sunoLink: release.sunoLink, licenseReceiptUrl: release.licenseReceiptUrl,
        territory: territoryValue,
        releaseTiming: release.releaseTiming,
        platforms,
        copyrightOwner: release.copyrightOwner,
        publishingRights: release.publishingRights,
        youtubeContentIdEnabled,
        youtubeContentIdChannelUrl,
        monetisationAccepted: socialConsentAccepted,
        monetisationClauses,
        legal,
        paymentModel: selectedPlan === "one_time" ? "one_time" : "subscription",
        plan: selectedPlan,
        artworkFileKey: "artwork",
        existingArtworkUrl: persistedArtworkUrl ?? initialRelease?.artworkUrl ?? undefined,
        uploadedArtworkUrl: uploaded.artworkUrl,
        tracks: tracks.map((track, index) => ({
          trackTitle: track.trackTitle,
          isrc: release.releasePreviouslyReleased
            ? track.existingIsrcCode.trim()
            : undefined,
          version:
            track.versionPreset === "Other"
              ? track.customVersion
              : track.versionPreset,
          trackNumber: index + 1,
          primaryArtist:
            namesFor(track.primaryArtistIds),
          featuredArtists: track.featuredArtists.trim() || undefined,
          additionalPrimaryArtists: track.remixers.trim() || undefined,
          songwriters: contributorNames(track.songwriters),
          composers: contributorNames(track.composers),
          producers: producerNames(track.producers),
          contributors: [
            ...contributorCredits("songwriter", track.songwriters),
            ...contributorCredits("composer", track.composers),
            ...contributorCredits("producer", track.producers),
          ],
          isCover: track.isCover,
          originalArtist: track.originalArtist,
          originalTrackLink: track.originalTrackLink,
          coverLicenseConfirmed: track.coverLicenseFile
            ? true
            : track.existingCoverLicenseConfirmed,
          coverLicenseFileKey: track.coverLicenseFile
            ? `cover-license-${index}`
            : undefined,
          existingCoverLicenseConfirmed: track.existingCoverLicenseConfirmed,
           existingAudioUrl: track.existingAudioUrl || undefined,
           audioAssetId: track.audioAssetId,
          audioFileKey: `audio-${index}`,
          duration: track.duration,
          explicitContent: track.explicitContent,
          dolbyAtmos: track.dolbyAtmos,
          language: readTrackLanguage({ language: track.titleLanguage, version: track.versionPreset === "Other" ? track.customVersion : track.versionPreset }),
          lyrics: track.lyrics,
          artistProfileIds: track.primaryArtistIds,
          featuredArtistProfileIds: track.featuredArtistIds,
          remixerProfileIds: track.remixerIds,
          metadata: { clientTrackId: track.id },
          uploadedAudioUrl: uploaded.trackAudioUrls[index],
          uploadedCoverLicenseUrl: uploaded.trackLicenseUrls[index],
        })),
      },
    };

    if (amendmentMode && initialRelease) {
      payload.metadata.upcCode = initialRelease.upcCode ?? undefined;
      payload.metadata.tracks = payload.metadata.tracks.map((track, index) => ({ ...track, isrc: initialRelease.tracks?.[index]?.isrc ?? undefined }));
    }
    return await verifyAndUpdateRelease(payload);
  }
  async function verifyAndSubmitRelease(payload: any) {
    const { distributionSubmitSchema } = await import("@/lib/validation");
    const checked = distributionSubmitSchema.safeParse(payload);
    if (!checked.success) throw new Error(checked.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("\n"));
    setStatus("Verifying payment and submitting release...");
    const formData = new FormData();
    formData.append("payload", JSON.stringify(checked.data));
    try {
    const controller = new AbortController();
    const requestTimeout = window.setTimeout(() => controller.abort(), 90_000);
    try {
      const response = await fetch("/api/distribution/payment/verify-submit", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        if (Array.isArray(data.errors) && data.errors.length) setMissingDetails(data.errors.map(serverRequiredDetail));
        throw new Error(data.error || "Submission failed.");
      }
      if (data.reviewEligibility) window.dispatchEvent(new CustomEvent("hymn:purchase-review-eligible", { detail: data.reviewEligibility }));
      return data;
    } finally { window.clearTimeout(requestTimeout); }
    } catch (error) {
      // A lost response is not proof of a failed submission. Read the owned
      // release before presenting a retry; never manufacture payment success.
      try {
        const response = await fetch(`/api/distribution/payment/status?releaseId=${checked.data.draftReleaseId}`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
        const recovered = await response.json();
        if (response.ok && recovered.submitted && recovered.release) return { release: recovered.release, recovered: true };
      } catch { /* Keep the original actionable error and the resumable URL. */ }
      if (error instanceof DOMException && error.name === "AbortError") throw new Error("Payment confirmation is taking longer than expected. Your payment is being checked; open Your Releases and resume this draft. Do not pay again until its payment status is confirmed.");
      throw error;
    }
  }

  async function persistDraftRelease(forSubmission = false) {
    if (!artistProfilesLoaded) { const message = "Artist profiles are still loading. Refresh and try again before saving."; if (forSubmission) throw new Error(message); setStatus(message); return; }
    if (draftConflict) { setStatus("This draft changed in another tab. Open the latest version before saving."); return; }
    if (savingReleaseRef.current && !forSubmission) return;
    savingReleaseRef.current = true;
    setSubmissionComplete(false);
    setSubmitting(true);
    setUploadProgress(0);
    setStatus("Saving draft...");
    try {
      await autosavePendingRef.current;
      const uploaded = await uploadFilesDirectly();
      if (forSubmission) preparedSubmissionRef.current = uploaded;
      setStatus("Saving draft...");

      const payload = {
        draftReleaseId: uploaded.releaseId ?? draftReleaseId,
        ...(correctionDraft ? { saveMode: "correction" } : {}),
        expectedUpdatedAt: draftVersionRef.current,
        metadata: {
          artistName: primaryArtistName,
          trackName: tracks[0]?.trackTitle.trim() || displayedReleaseTitle,
          releaseTitle: displayedReleaseTitle,
          releaseType,
          wizardFormatIntent: formatIntent ?? undefined,
          releasePreviouslyReleased: release.releasePreviouslyReleased,
          upcCode: release.releasePreviouslyReleased
            ? release.upcCode.trim()
            : undefined,
          releaseDate: selectedReleaseDate,
          originalReleaseDate: release.releasePreviouslyReleased ? release.originalReleaseDate : undefined,
          recordLabelName: release.recordLabelName,
          labelName: release.recordLabelName,
          labelDisplayName: release.recordLabelName,
          primaryGenre: release.primaryGenre,
          secondaryGenre: release.secondaryGenre,
          genre: release.primaryGenre,
          mood: release.mood,
          language: release.language,
          contentType: release.contentType, sunoReceiptUrl: release.sunoReceiptUrl, sunoLink: release.sunoLink, licenseReceiptUrl: release.licenseReceiptUrl,
          territory: territoryValue,
          releaseTiming: release.releaseTiming,
          platforms,
          copyrightOwner: release.copyrightOwner,
          publishingRights: release.publishingRights,
          youtubeContentIdEnabled,
          youtubeContentIdChannelUrl,
          monetisationAccepted: socialConsentAccepted,
          monetisationClauses,
          legal,
          paymentModel:
            selectedPlan === "one_time" ? "one_time" : "subscription",
          plan: selectedPlan,
          ...(firstReleaseOffer ? { promotionCode: "FIRST_RELEASE_FREE", attribution: campaignAttribution } : {}),
          artworkFileKey: "artwork",
          existingArtworkUrl: persistedArtworkUrl ?? initialRelease?.artworkUrl ?? undefined,
          uploadedArtworkUrl: uploaded.artworkUrl,
          tracks: tracks.map((track, index) => ({
            trackTitle: track.trackTitle,
            metadata: { clientTrackId: track.id, audioFileName: track.audioFileName, suggestedTitleUnconfirmed: track.suggestedTitleUnconfirmed },
            isrc: release.releasePreviouslyReleased
              ? track.existingIsrcCode.trim()
              : undefined,
            version:
              track.versionPreset === "Other"
                ? track.customVersion
                : track.versionPreset,
            trackNumber: index + 1,
            primaryArtist:
              namesFor(track.primaryArtistIds),
            featuredArtists: track.featuredArtists.trim() || undefined,
            additionalPrimaryArtists: track.remixers.trim() || undefined,
            songwriters: contributorNames(track.songwriters),
            composers: contributorNames(track.composers),
            producers: producerNames(track.producers),
            contributors: [
              ...contributorCredits("songwriter", track.songwriters),
              ...contributorCredits("composer", track.composers),
              ...contributorCredits("producer", track.producers),
            ],
            isCover: track.isCover,
            originalArtist: track.originalArtist,
            originalTrackLink: track.originalTrackLink,
            coverLicenseConfirmed: Boolean(
              track.coverLicenseFile || track.existingCoverLicenseConfirmed,
            ),
            coverLicenseFileKey: track.coverLicenseFile
              ? `cover-license-${index}`
              : undefined,
            existingCoverLicenseConfirmed: track.existingCoverLicenseConfirmed,
             existingAudioUrl: track.existingAudioUrl || undefined,
             audioAssetId: track.audioAssetId,
            audioFileKey: `audio-${index}`,
            duration: track.duration,
            explicitContent: track.explicitContent,
            dolbyAtmos: track.dolbyAtmos,
            language: readTrackLanguage({ language: track.titleLanguage, version: track.versionPreset === "Other" ? track.customVersion : track.versionPreset }),
            lyrics: track.lyrics,
            artistProfileIds: track.primaryArtistIds,
          featuredArtistProfileIds: track.featuredArtistIds,
          remixerProfileIds: track.remixerIds,
            uploadedAudioUrl: uploaded.trackAudioUrls[index],
            uploadedCoverLicenseUrl: uploaded.trackLicenseUrls[index],
          })),
        },
      };

      const formData = new FormData();
      formData.append("payload", JSON.stringify(payload));

      const response = await fetch("/api/distribution/save-draft", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (data.code === "DRAFT_VERSION_CONFLICT") setDraftConflict(true);
      if (!response.ok) throw new Error(data.error || "Unable to save draft.");
      const savedId = Number(data.release?.id ?? draftReleaseId ?? 0);
      if (savedId > 0) {
        setDraftReleaseId(savedId);
      }
      draftVersionRef.current = typeof data.release?.draftVersion === "string" ? data.release.draftVersion : draftVersionRef.current;
      lastSavedFingerprintRef.current = reviewMetadataFingerprint;
      setAutosaveStatus("saved");
      if (forSubmission && firstReleaseOffer && data.firstReleaseOffer === false) {
        setReviewOpen(false);
        setReviewConfirmed(false);
        router.refresh();
        throw new Error("The first-release offer is not available for this release. Your draft is saved. Review the standard charges before continuing to checkout.");
      }
      if (!forSubmission) {
        setStatus(correctionDraft ? "Correction draft saved. Your release has not been resubmitted." : "Draft saved. Opening Your Drafts...");
        router.push(correctionDraft ? `/dashboard/releases/${savedId}` : "/dashboard/releases?view=drafts");
        router.refresh();
      }
      return savedId;
    } catch (error) {
      if (forSubmission) throw error;
      setAutosaveError(error instanceof Error ? error.message : "Could not save draft.");
      setAutosaveStatus("error");
      setStatus(
        error instanceof Error ? error.message : "Could not save draft.",
      );
    } finally {
      if (!forSubmission) {
        savingReleaseRef.current = false;
        setSubmitting(false);
      }
    }
  }
  async function saveDraftRelease() {
    if (replacingAudioRef.current.size) { setStatus("Finish or cancel the audio replacement before saving."); return; }
    if (!canSaveWorkingDraft) return;
    await persistDraftRelease();
  }

  async function submitRelease(
    orderId: string,
    paymentId: string,
    signature: string,
    submissionPlan: DistributionPlanOption = selectedPlan,
  ) {
    setStatus("Uploading files...");
    const uploaded = preparedSubmissionRef.current ?? await uploadFilesDirectly();
    setStatus("Preparing secure submission...");

    const payload = {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      ...(firstReleaseOffer && submissionPlan === "one_time" ? { promotionCode: "FIRST_RELEASE_FREE", attribution: campaignAttribution } : {}),
      ...((uploaded.releaseId ?? draftReleaseId ?? (["draft", "awaiting_payment"].includes(initialRelease?.status ?? "") ? initialRelease?.id : undefined))
        ? { draftReleaseId: uploaded.releaseId ?? draftReleaseId ?? initialRelease?.id }
        : {}),
      metadata: {
        artistName: primaryArtistName,
        releaseTitle: displayedReleaseTitle,
        releaseType,
        releasePreviouslyReleased: release.releasePreviouslyReleased,
        originalReleaseDate: release.releasePreviouslyReleased ? release.originalReleaseDate : undefined,
        upcCode: release.releasePreviouslyReleased
          ? release.upcCode.trim()
          : undefined,
        releaseDate: selectedReleaseDate,
        recordLabelName: release.recordLabelName,
        primaryGenre: release.primaryGenre,
        secondaryGenre: release.secondaryGenre,
        mood: release.mood,
        language: release.language,
        contentType: release.contentType, sunoReceiptUrl: release.sunoReceiptUrl, sunoLink: release.sunoLink, licenseReceiptUrl: release.licenseReceiptUrl,
        territory: territoryValue,
        releaseTiming: release.releaseTiming,
        platforms,
        copyrightOwner: release.copyrightOwner,
        publishingRights: release.publishingRights,
        youtubeContentIdEnabled,
        youtubeContentIdChannelUrl,
        monetisationAccepted: socialConsentAccepted,
        monetisationClauses,
        legal,
        paymentModel: submissionPlan === "one_time" ? "one_time" : "subscription",
        plan: submissionPlan,
        artworkFileKey: "artwork",
        existingArtworkUrl: persistedArtworkUrl ?? initialRelease?.artworkUrl ?? undefined,
        uploadedArtworkUrl: uploaded.artworkUrl,
        tracks: tracks.map((track, index) => ({
          trackTitle: track.trackTitle,
          isrc: release.releasePreviouslyReleased
            ? track.existingIsrcCode.trim()
            : undefined,
          version:
            track.versionPreset === "Other"
              ? track.customVersion
              : track.versionPreset,
          trackNumber: index + 1,
          primaryArtist:
            namesFor(track.primaryArtistIds),
          featuredArtists: track.featuredArtists.trim() || undefined,
          additionalPrimaryArtists: track.remixers.trim() || undefined,
          songwriters: contributorNames(track.songwriters),
          composers: contributorNames(track.composers),
          producers: producerNames(track.producers),
          contributors: [
            ...contributorCredits("songwriter", track.songwriters),
            ...contributorCredits("composer", track.composers),
            ...contributorCredits("producer", track.producers),
          ],
          isCover: track.isCover,
          originalArtist: track.originalArtist,
          originalTrackLink: track.originalTrackLink,
          coverLicenseConfirmed: Boolean(track.coverLicenseFile),
          coverLicenseFileKey: track.coverLicenseFile
            ? `cover-license-${index}`
            : undefined,
          audioFileKey: `audio-${index}`,
          existingAudioUrl: track.existingAudioUrl || undefined,
          audioAssetId: track.audioAssetId,
          existingCoverLicenseConfirmed: track.existingCoverLicenseConfirmed,
          duration: track.duration,
          explicitContent: track.explicitContent,
          dolbyAtmos: track.dolbyAtmos,
          language: readTrackLanguage({ language: track.titleLanguage, version: track.versionPreset === "Other" ? track.customVersion : track.versionPreset }),
          lyrics: track.lyrics,
          artistProfileIds: track.primaryArtistIds,
          featuredArtistProfileIds: track.featuredArtistIds,
          remixerProfileIds: track.remixerIds,
          uploadedAudioUrl: uploaded.trackAudioUrls[index],
          uploadedCoverLicenseUrl: uploaded.trackLicenseUrls[index],
        })),
      },
    };

    const result = await verifyAndSubmitRelease(payload);
    if (firstReleaseOffer && submissionPlan === "one_time") {
      trackCampaignEvent("first_release_submitted", { releaseId: result.release?.id });
    }
    return result;
  }

  async function finishSubmissionFeedback() {
    setSubmissionComplete(true);
    await new Promise(resolve => window.setTimeout(resolve, 350));
  }

  async function completeSubmission(value: Release) {
    if (!value?.id) throw new Error("Submission confirmation unavailable. Your draft is saved; check Your Releases before paying again.");
    await finishSubmissionFeedback();
    allowReloadRef.current = true;
    window.history.replaceState(window.history.state, "", distributionSubmittedUrl(value.id));
    setSubmittedRelease(value);
    router.replace(distributionSubmittedUrl(value.id), { scroll: false });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  async function confirmArtistProfilesForSubmission(releaseId: number) {
    const ids = [...new Set(tracks.flatMap(track => [...track.primaryArtistIds, ...track.featuredArtistIds]))];
    if (!(await artistProfileVerification.verify(releaseId, ids))) throw new Error("Submission paused. Confirm the artist profiles when you are ready to continue.");
    // Refresh corrected card defaults without changing release audio or metadata.
    try {
      const response = await fetch('/api/artists', { signal: AbortSignal.timeout(8_000) });
      if (response.ok) { const data = await response.json(); setKnownProfiles(current => ({ ...current, ...Object.fromEntries(((data.artists ?? []) as ArtistProfile[]).map(profile => [profile.id, profile])) })); }
    } catch { /* The server-owned approval remains authoritative. */ }
  }

  async function handleFinalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draftConflict) { setStatus("This draft changed in another tab. Open the latest version before submitting."); return; }
    if (savingReleaseRef.current) return;
    if (validationIssues.length > 0) {
      const issue = validationIssues[0];
      setValidationErrorKeys(new Set(validationIssues.map((item) => item.key)));
      setAttemptedStep(issue.step);
      setStatus(null);
      setMissingDetails(validationIssues);
      return;
    }

    confirmationFingerprintRef.current = reviewMetadataFingerprint;
    setFinalConfirmationOpen(true);
  }

  async function submitConfirmedRelease() {
    const fingerprint = confirmationFingerprintRef.current;
    setFinalConfirmationOpen(false);
    if (savingReleaseRef.current) return;
    if (!fingerprint || fingerprint !== reviewMetadataFingerprint || draftConflict || validationIssues.length > 0 || !legalComplete) {
      setStatus("Release details changed. Review the latest details before agreeing again."); return;
    }
    confirmationFingerprintRef.current = null;
    confirmedReviewFingerprintRef.current = fingerprint;
    setReviewConfirmed(true);
    savingReleaseRef.current = true;
    preparedSubmissionRef.current = null;
    setSubmissionComplete(false);
    setSubmitting(true);
    setUploadProgress(0);
    setStatus(null);
    let submissionPhase = "save";
    setServerArtistCorrectionName(null);
    recordJourneyEvent(draftReleaseId, "submission_started", 7, formatIntent, tracks.length, submissionPhase);
    try {
      await autosavePendingRef.current;
      if (isPaidReleaseResubmission) {
        if (!amendmentMode) await confirmArtistProfilesForSubmission(initialRelease?.id ?? draftReleaseId ?? 0);
        const data = await submitEditedRelease();
        if (amendmentMode) { await finishSubmissionFeedback(); setAmendmentReceipt({ ...data.request, existing: data.existingAmendment === true }); setSubmitting(false); setUploadProgress(100); return; }
        if (data.release?.status === "changes_requested" && data.release?.direNoteStatus) {
          await finishSubmissionFeedback();
          router.push(`/dashboard/releases/${data.release.id}?tab=corrections`);
          router.refresh();
          return;
        }
        await completeSubmission(data.release);
        setUploadProgress(100);
        return;
      }

      if (fingerprint !== reviewMetadataFingerprint) throw new Error("Confirm the reviewed release information before continuing.");
      const reviewReleaseId = await persistDraftRelease(true);
      if (!reviewReleaseId) throw new Error("Could not save the latest release details. Please retry before submitting.");
      submissionPhase = "artist";
      await confirmArtistProfilesForSubmission(reviewReleaseId);
      const resumeUrl = new URL(window.location.href);
      resumeUrl.searchParams.delete("edit");
      resumeUrl.searchParams.set("resume", String(reviewReleaseId));
      resumeUrl.searchParams.set("stage", "7");
      window.history.replaceState(window.history.state, "", resumeUrl);
      submissionPhase = "review";
      const confirmationResponse = await fetch("/api/distribution/review-confirm", { signal: AbortSignal.timeout(45_000), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ releaseId: reviewReleaseId, metadataSnapshot: autosaveSnapshot }) });
      const confirmation = await confirmationResponse.json().catch(() => ({}));
      if (!confirmationResponse.ok) {
        if (Array.isArray(confirmation.errors) && confirmation.errors.length) setMissingDetails(confirmation.errors.map(serverRequiredDetail));
        const artistIssue = Array.isArray(confirmation.errors) ? confirmation.errors.find((item: { field?: string; artistName?: unknown }) => item.field?.endsWith('.instagram_url') && typeof item.artistName === 'string') : null;
        if (artistIssue) setServerArtistCorrectionName(artistIssue.artistName);
        const details = Array.isArray(confirmation.errors) ? confirmation.errors.map((item: { message?: unknown }) => String(item?.message || "")).filter(Boolean) : [];
        throw new Error(details.length ? [...new Set(details)].join(" · ") : confirmation.error || "Could not save review confirmation.");
      }

      if (typeof confirmation.updatedAt === "string") draftVersionRef.current = confirmation.updatedAt;

      const orderRequestPayload = {
        plan: selectedPlan,
        paymentModel: selectedPlan === "one_time" ? "one_time" : "subscription",
        trackCount: tracks.length,
        releaseType,
        platforms,
        youtubeContentIdEnabled,
        draftReleaseId: reviewReleaseId,
        useHymnCredits,
        ...(firstReleaseOffer ? { promotionCode: "FIRST_RELEASE_FREE" } : {}),
      };
      submissionPhase = "checkout";
      const orderResponse = await fetch(
        "/api/distribution/payment/create-order",
        {
          signal: AbortSignal.timeout(45_000),
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(orderRequestPayload),
        },
      );
      const orderData = await orderResponse.json();
      if (!orderResponse.ok) {
        if (Array.isArray(orderData.errors) && orderData.errors.length) setMissingDetails(orderData.errors.map(serverRequiredDetail));
        if (["promotion_inactive", "promotion_exhausted", "promotion_excluded", "reserved", "release_already_submitted", "already_redeemed", "FIRST_RELEASE_OFFER_CHANGED"].includes(orderData.code)) {
          setReviewOpen(false);
          setReviewConfirmed(false);
          router.refresh();
        }
        throw new Error(orderData.error || "Unable to create payment order.");
      }

      submissionPhase = "submission";
      if (orderData.paidReleaseReusable === true) {
        const data = await submitEditedRelease();
        await completeSubmission(data.release);
        setUploadProgress(100);
        return;
      }

      if (orderData.requiresPayment === false) {
        if (orderData.paidOrderReusable === true) {
          if (!orderData.paymentId) throw new Error("The captured payment reference is unavailable. Contact HYMN support; do not pay again.");
          setStatus("Resuming your paid release submission...");
          const data = await submitRelease(orderData.orderId, orderData.paymentId, `stored-payment:${orderData.orderId}`, checkoutPlan(orderData, selectedPlan));
          await completeSubmission(data.release);
          setUploadProgress(100);
          return;
        }
        const coveredBySubscription = orderData.subscriptionCovered === true;
        const data = await submitRelease(
          orderData.orderId,
          coveredBySubscription ? `subscription_${Date.now()}` : `free_first_release_${Date.now()}`,
          coveredBySubscription ? "subscription:active" : "free:first-release",
          checkoutPlan(orderData, selectedPlan),
        );
        await completeSubmission(data.release);
        setUploadProgress(100);
        return;
      }

      if (orderData.quote && orderData.quote.currency === "INR") {
        const quote = orderData.quote as {
          basePrice: number; bulkDiscount: number; ugcAddon: number; youtubeContentIdAddon: number;
          firstReleaseDiscount: number; creditsUsed: number; payable: number;
        };
        const money = (value: number) => `₹${Number(value || 0).toLocaleString("en-IN")}`;
        const lines = [
          `Release fee: ${money(quote.basePrice)}`,
          ...(quote.bulkDiscount > 0 ? [`Track discount: −${money(quote.bulkDiscount)}`] : []),
          ...(quote.firstReleaseDiscount > 0 ? [`First-release base-fee discount: −${money(quote.firstReleaseDiscount)}`] : []),
          ...(quote.ugcAddon > 0 ? [`UGC add-on: ${money(quote.ugcAddon)}`] : []),
          ...(quote.youtubeContentIdAddon > 0 ? [`Content ID access request: ${money(quote.youtubeContentIdAddon)}`] : []),
          ...(quote.creditsUsed > 0 ? [`HYMN credits: −${money(quote.creditsUsed)}`] : []),
          `Total to pay: ${money(quote.payable)}`
        ];
        if (!window.confirm(`Confirm your server-calculated checkout\n\n${lines.join("\n")}\n\nContinue to Razorpay?`)) {
          setStatus("Checkout is ready. Review the saved price breakdown and continue when you’re ready.");
          return;
        }
      }

      if (!orderData.key) throw new Error("Razorpay key is not configured on the server.");
      setStatus("Opening Razorpay...");
      await loadRazorpayCheckout();
      const RazorpayCheckout = window.Razorpay;
      if (!RazorpayCheckout) throw new Error("Razorpay checkout is unavailable. Please refresh and try again.");

      await new Promise<void>((resolve, reject) => {
          let paymentReceived = false;
          const razorpay = measurePaymentFailures('distribution', new RazorpayCheckout(measuredPaymentOptions('distribution', {
            key: orderData.key,
            amount: orderData.amount,
            currency: orderData.currency,
            ...(orderData.billingType === "subscription" ? { subscription_id: orderData.subscriptionId } : { order_id: orderData.orderId }),
          name: "HYMN Distribution",
          description: `Distribution checkout - Rs ${orderData.displayAmount}`,
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_signature: string;
            razorpay_subscription_id?: string;
          }) => {
            paymentReceived = true;
            try {
              setStatus("Verifying payment...");
              if (orderData.billingType === "subscription") {
                let authorization: any = null;
                for (let attempt = 0; attempt < 8; attempt += 1) {
                  const authorizationResponse = await fetch("/api/subscriptions/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(response) });
                  authorization = await authorizationResponse.json();
                  if (!authorizationResponse.ok) throw new Error(authorization.error || "Subscription authorization failed.");
                  if (authorization.active) break;
                  await new Promise((wait) => window.setTimeout(wait, 1500));
                }
                if (!authorization?.active) throw new Error("Subscription authorised. Razorpay activation is still processing; your release data is retained, so submit again shortly.");
                const entitlementResponse = await fetch("/api/distribution/payment/create-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(orderRequestPayload) });
                const entitlement = await entitlementResponse.json();
                if (!entitlementResponse.ok || entitlement.requiresPayment !== false || !entitlement.subscriptionCovered) throw new Error(entitlement.error || "Could not create the subscription release entitlement.");
                const data = await submitRelease(entitlement.orderId, `subscription_${Date.now()}`, "subscription:active", checkoutPlan(entitlement, selectedPlan));
                await completeSubmission(data.release);
                setUploadProgress(100);
                resolve();
                return;
              }
              const data = await submitRelease(
                orderData.orderId,
                response.razorpay_payment_id,
                response.razorpay_signature,
                checkoutPlan(orderData, selectedPlan),
              );
              await completeSubmission(data.release);
              setUploadProgress(100);
              resolve();
            } catch (error) {
              reject(new Error(`Payment confirmation needs attention. Your draft is saved; do not pay again. ${error instanceof Error ? error.message : "Resume this release from Your Releases."}`));
            }
          },
          modal: { ondismiss: () => { if (!paymentReceived) reject(new Error("Checkout closed. Your draft is saved; resume checkout to check payment status before paying again.")); } },
          theme: { color: "#7db7ff" },
        })));
        razorpay.on("payment.failed", (response) => {
          const reason = subscriptionPaymentFailureMessage(response.error?.description);
          setStatus(`${reason} Your draft is saved. Check payment status before retrying.`);
          reject(new Error(`${reason} Your draft is saved. Check payment status before retrying.`));
          razorpay.close();
        });
        razorpay.open();
      });
    } catch (error) {
      recordJourneyEvent(draftReleaseId, "submission_failed", 7, formatIntent, tracks.length, submissionPhase);
      if (error instanceof MissingArtistInstagramError) setMissingDetails([{ key: 'artist-instagram', step: 1, message: error.message, artistName: error.artistName }]);
      setStatus(
        error instanceof DOMException && ["TimeoutError", "AbortError"].includes(error.name)
          ? "Submission confirmation timed out. Your saved release is safe. Check Your Releases before retrying; do not pay again."
          : error instanceof Error ? error.message : "Something went wrong.",
      );
    } finally {
      savingReleaseRef.current = false;
      setSubmitting(false);
    }
  }


  const startReleaseJourney = useCallback(() => {
    if (journeyExiting) return;
    setJourneyExiting(true);
    if (journeyTransitionTimerRef.current != null) window.clearTimeout(journeyTransitionTimerRef.current);
    journeyTransitionTimerRef.current = window.setTimeout(() => {
      setStep(1);
      setJourneyIntro(null);
      setJourneyExiting(false);
      setHasStartedEditing(true);
      journeyTransitionTimerRef.current = null;
    }, 340);
  }, [journeyExiting]);

  useEffect(() => {
    if (!journeyIntro || journeyExiting || submittedRelease) return;
    const timer = window.setTimeout(startReleaseJourney, RELEASE_WELCOME_MS);
    return () => window.clearTimeout(timer);
  }, [journeyIntro, journeyExiting, submittedRelease, startReleaseJourney]);

  const [entryStage, setEntryStage] = useState<1 | 0 | null>(() => initialRelease && initialRelease.artistName?.trim() ? (initialStage === 0 ? 0 : null) : 1);
  const [reviewOpen, setReviewOpen] = useState(false);
  const lastSheetStage = useRef(3);
  const sheetNavigation = useReleaseSheetNavigation({
    enabled: entryStage === null && !journeyIntro && !submittedRelease && !amendmentReceipt,
    paused: reviewOpen,
    initialStage: correctionTrackIndex !== null ? 3 : initialStage != null && [2,4,3,5].includes(initialStage) ? initialStage : 3,
    onActive: stage => { lastSheetStage.current = stage; setStep(stage); },
  });


  useEffect(() => {
    if (artistRemovingId === null) return;
    const timer = window.setTimeout(() => {
      updatePrimaryArtistsForAllTracks(releaseArtistIds.filter(id => id !== artistRemovingId));
      setArtistRemovalCandidateId(null);
      setArtistRemovingId(null);
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180);
    return () => window.clearTimeout(timer);
  }, [artistRemovingId, releaseArtistIds]);

  useEffect(() => {
    if (!journeyIntro && entryStage === null) return;
    const frame = document.querySelector<HTMLElement>(journeyIntro ? ".release-journey-intro-body" : ".release-workflow-content");
    if (!frame) return;
    const measure = () => {
      const top = frame.getBoundingClientRect().top + window.scrollY;
      let bottom = 24;
      for (let parent = frame.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        bottom += (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0) + (parseFloat(style.marginBottom) || 0);
      }
      frame.style.setProperty("--release-entry-space", `${Math.max(0, window.innerHeight - top - bottom)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    const header = document.querySelector(".release-navigation-header");
    if (header) observer.observe(header);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); frame.style.removeProperty("--release-entry-space"); };
  }, [journeyIntro, entryStage]);

  const entryAvatarSize = Math.max(56, 112 - Math.max(0, releaseArtistIds.length - 1) * 12);

  if (amendmentReceipt && initialRelease) return <ReleaseAmendmentConfirmation releaseId={initialRelease.id} title={initialRelease.releaseTitle || initialRelease.trackName} request={amendmentReceipt} />;
  if (submittedRelease) {
    return (
      <><SuccessState
        release={submittedRelease}
        onReset={firstReleaseOffer ? () => router.push(`/dashboard/releases?releaseId=${submittedRelease.id}`) : isPaidReleaseResubmission ? () => router.push("/distribution") : () => router.push("/distribution/start")}
        isResubmission={isPaidReleaseResubmission}
        resetLabel={firstReleaseOffer ? "Track my release" : isPaidReleaseResubmission ? "Back to catalogue" : undefined}
      /><AdjacentServices purchased="distribution"/></>
    );
  }
  if (journeyIntro) return (
    <section className={clsx("release-journey-intro", journeyExiting && "is-exiting-to-music")} aria-labelledby="release-journey-heading">
      <header className="release-journey-intro-header">
        <button type="button" onClick={() => router.push("/distribution")}>Quit</button>
        <NextImage src="/assets/hymn-music-logo-white.png" alt="HYMN Music" width={116} height={38} priority style={{ filter: "var(--logo-filter)" }} />
      </header>
      <div className="release-journey-intro-body">
        <p className="release-journey-eyebrow">YOUR RELEASE JOURNEY</p>
          <h1 id="release-journey-heading">Hello{userName?.trim() ? `, ${userName.trim().split(/\s+/)[0]}` : ""}.</h1>
          <p>Let’s get your music ready for listeners. We’ll guide you through each part and save your work as you go.</p>
          <div className="release-welcome-progress" role="status" aria-label="Artist setup opens automatically">
            <span className="release-welcome-track" aria-hidden="true"><span style={{ animationDuration: `${RELEASE_WELCOME_MS}ms` }} /></span>
            <ArrowRight size={16} aria-hidden="true" />
          </div>
      </div>
    </section>
  );
  return (
    <>
      <FinalReleaseConfirmation open={finalConfirmationOpen} onClose={() => { setFinalConfirmationOpen(false); confirmationFingerprintRef.current = null; }} onAgree={() => void submitConfirmedRelease()} />
      {artistProfileVerification.dialog}
      {amendmentMode && initialRelease ? <aside className="mb-5 px-2 py-4" aria-label="Amendment identifiers"><h1 className="text-xl font-semibold">Amend your release</h1><p className="mt-2 text-sm">Your previous release is pre-filled. Changes go to HYMN review; the live release stays unchanged until approved and delivered. Keep the same recording when restoring a missing master.</p><p className="mt-3 text-sm">Locked UPC: <strong>{initialRelease.upcCode}</strong></p>{initialRelease.tracks?.map(track => <p key={track.id} className="mt-1 text-sm">{track.trackTitle} | Locked ISRC: <strong>{track.isrc}</strong></p>)}</aside> : null}
      {submitting && !artistProfileVerification.open && status !== "Opening Razorpay..." ? (
        <CustomerOverlay lockScroll={false}><div className="fixed inset-0 z-[170] flex items-center justify-center bg-[var(--overlay)] p-5 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="release-upload-title" aria-describedby="release-upload-status">
          <section ref={submissionDialogRef} tabIndex={-1} className="w-full max-w-sm rounded-[2rem] border p-6 text-center shadow-[0_30px_100px_rgba(0,0,0,.55)] sm:p-8" style={{ borderColor: "var(--border)", background: "color-mix(in srgb, var(--card) 94%, transparent)", color: "var(--text)" }}>
            <div className="relative mx-auto flex h-40 w-40 items-center justify-center rounded-full p-2 transition-[background] duration-300" style={{ background: `conic-gradient(var(--accent) ${Math.max(0, Math.min(100, submissionFeedback.value))}%, rgba(255,255,255,0.09) 0)` }} aria-label={submissionFeedback.indeterminate ? "Waiting for submission confirmation" : `${submissionFeedback.value}% submission progress`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={submissionFeedback.indeterminate ? undefined : submissionFeedback.value} aria-valuetext={submissionFeedback.indeterminate ? "Initialising... Still waiting for confirmation." : `${submissionFeedback.value}%`}>
              <div className="flex h-full w-full flex-col items-center justify-center rounded-full border" style={{ borderColor: "var(--border)", background: "var(--card)" }}><strong className="text-4xl font-semibold tabular-nums">{submissionFeedback.indeterminate ? "..." : `${submissionFeedback.value}%`}</strong><span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: "var(--text-soft)" }}>Submission progress</span></div>
            </div>
            <h2 id="release-upload-title" className="mt-6 text-xl font-semibold">{submissionFeedback.indeterminate ? "Initialising..." : submissionComplete ? "Submission confirmed" : uploadProgress >= 100 ? "Finalising submission..." : "Preparing your release..."}</h2>
            <p id="release-upload-status" className="mt-2 text-sm leading-6" style={{ color: "var(--text-muted)" }} aria-live="polite">{submissionFeedback.indeterminate ? "This is taking longer than expected. We are still waiting for confirmation; keep this window open and do not submit again." : status || "Preparing your secure release submission..."}</p>
            <div className="mt-5 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--bg-soft)" }}><span className="shimmer-track block h-full rounded-full transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, submissionFeedback.value))}%` }} /></div>
            <p className="mt-4 text-xs" style={{ color: "var(--text-soft)" }}>Keep this window open. Large audio masters can take a few minutes.</p>
          </section>
        </div></CustomerOverlay>
      ) : null}
      {step === 2 ? <DistributionReferenceBrowser/> : null}
      <form
        id="release-distribution-form"
        onSubmit={handleFinalSubmit}
        onChangeCapture={() => setHasStartedEditing(true)}
        onInputCapture={() => setHasStartedEditing(true)}
        onBlurCapture={event=>{
          const target=event.target as HTMLElement,related=event.relatedTarget as Node|null;
          const touched=Object.entries(fieldRefs.current).filter(([,node])=>node?.contains(target)&&(!related||!node.contains(related))).map(([key])=>key);
          const invalid=touched.filter(key=>validationIssues.some(issue=>issue.key===key));
          if(invalid.length)setValidationErrorKeys(current=>new Set([...current,...invalid]));
        }}
        onClickCapture={(event) => {
          if ((event.target as HTMLElement).closest("button")) setHasStartedEditing(true);
        }}
        onDropCapture={() => setHasStartedEditing(true)}
        data-editor-stage={entryStage ?? "sheet"}
        ref={sheetNavigation.formRef}
        className={clsx(layoutStyles.workflow, layoutStyles.singleSheet, entryStage !== null && layoutStyles.entrySheet, "release-workflow distribution-workflow release-premium-editor release-single-sheet") }
        style={{ borderColor: "var(--border)", background: "var(--card)" }}
      >
        {draftConflict ? <div className="release-draft-conflict" role="alert"><span>This draft changed in another tab. Your edits here have not replaced the latest version.</span><button type="button" onClick={() => { if (window.confirm("Open the latest draft? Unsaved changes in this tab will be lost.")) { allowReloadRef.current = true; window.location.reload(); } }}>Open latest draft</button></div> : null}
        {firstReleaseOffer ? <div className="release-free-offer-banner flex items-center justify-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-emerald-500">🎁 First release on us</div> : null}
        {entryStage === null ? (
          <div className="release-editor-status" role="status">
            <div className="release-editor-status-main">
              <span className="release-editor-status-dot" aria-hidden="true" />
              <span><strong>{completion}% ready</strong><span className="release-editor-status-separator" aria-hidden="true">·</span>{validationIssueCount === 0 ? "Ready to review" : `${validationIssueCount} item${validationIssueCount === 1 ? "" : "s"} to finish`}</span>
            </div>
            {validationIssueCount > 0 ? <button type="button" onClick={() => triggerFieldFocus(validationIssues[0])}>Go to next item <span aria-hidden="true">→</span></button> : <button type="button" onClick={enterReviewMode}>Review release <span aria-hidden="true">→</span></button>}
          </div>
        ) : null}
        <div
          className="release-mobile-step-menu md:hidden rounded-[1.3rem] border p-3 md:p-4"
          style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}
        >
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 rounded-xl border px-3 md:px-4 py-2.5 md:py-3 text-left transition-all"
            style={{ borderColor: "var(--border)", background: "var(--card)" }}
            onClick={() => setMobileStepMenuOpen((current) => !current)}
            aria-expanded={mobileStepMenuOpen}
          >
            <div>
              <p
                className="text-[10px] md:text-xs uppercase tracking-[0.18em]"
                style={{ color: "var(--text-soft)" }}
              >
                Step {menuStepIndexes.indexOf(step as (typeof menuStepIndexes)[number]) + 1} of {menuStepIndexes.length}
              </p>
              <p
                className="mt-1 text-sm md:text-base font-semibold"
                style={{ color: "var(--text)" }}
              >
                {stepMenuLabels[step] ?? steps[step]}
              </p>
            </div>
            <ChevronDown
              className={clsx(
                "h-4 w-4 md:h-5 md:w-5 transition-transform flex-shrink-0",
                mobileStepMenuOpen ? "rotate-180" : "",
              )}
              style={{ color: "var(--text-soft)" }}
            />
          </button>

          <div
            className={clsx(
              "grid transition-[grid-template-rows,opacity,transform] duration-300 ease-out",
              mobileStepMenuOpen
                ? "mt-3 grid-rows-[1fr] opacity-100 translate-y-0"
                : "mt-0 grid-rows-[0fr] opacity-0 -translate-y-1",
            )}
            aria-hidden={!mobileStepMenuOpen}
          >
            <div
              className={clsx(
                "overflow-hidden border-t",
                mobileStepMenuOpen ? "pt-3" : "pt-0",
              )}
              style={{ borderColor: "var(--border)" }}
            >
              <div className="grid gap-2">
                {menuStepIndexes.filter((index) => index !== 0 && index !== 1).map((index) => {
                  const label = stepMenuLabels[index] ?? steps[index];
                  const buttonState = stepButtonStyles(index);
                  return (
                    <button
                      key={`mobile-${label}`}
                      type="button"
                      onClick={() => jumpToStep(index)}
                      aria-current={buttonState.isCurrent ? "step" : undefined}
                      className={clsx(
                        buttonState.className,
                        "text-left py-2.5 md:py-3 px-3 md:px-4",
                      )}
                      style={buttonState.style}
                    >
                      <span className="flex items-center gap-2">
                        {buttonState.hasCorrection || buttonState.validity === "invalid" ? (
                          <AlertCircle
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                        ) : null}
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <ReleaseNavigationSlot><div className="release-stage-menu release-toolbar">
          <button type="button" onClick={quitReleaseJourney} disabled={submitting} className="release-workspace-quit">Quit</button>

        <ReleaseStageCarousel sections={menuStepIndexes.filter(index => entryStage === null ? index !== 0 && index !== 1 : index === entryStage).map(index => {
          const state = stepButtonStyles(index);
          return { id: index, label: stepMenuLabels[index] ?? steps[index], current: index === 7 ? reviewOpen : index === (entryStage ?? step), attention: state.hasCorrection || state.validity === "invalid" };
        })} onSelect={jumpToStep} disabled={submitting}/>
          <div className="release-workspace-state">
            {canSaveWorkingDraft ? <button type="button" onClick={saveDraftRelease} disabled={submitting} className="release-workspace-review">Save draft</button> : null}
            {entryStage === null ? <button type="button" onClick={enterReviewMode} className="release-workspace-review">Review</button> : null}
          </div>


          <div className="release-journey-progress-track" role="progressbar" aria-label="Journey stages reached" aria-valuemin={0} aria-valuemax={menuStepIndexes.length} aria-valuenow={menuStepIndexes.indexOf(step as (typeof menuStepIndexes)[number]) + 1}><span style={{ width: `${((menuStepIndexes.indexOf(step as (typeof menuStepIndexes)[number]) + 1) / menuStepIndexes.length) * 100}%` }} /></div>
        </div></ReleaseNavigationSlot>
        {autosaveEligible && (!initialRelease || initialRelease.status === "draft") && !submittedRelease && !submitting ? <SaveIndicator state={autosaveStatus} error={autosaveError} conflict={draftConflict} onRetry={() => void retryAutosave()} /> : null}
        <aside className="release-workflow-summary hidden lg:block" aria-label="Release summary">
          <div className="release-summary-card rounded-2xl border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}>
            <div className="release-live-preview" aria-label="Release preview">
              <div className="release-live-preview-art">
                {artworkPreview ? <NextImage src={artworkPreview} alt="" fill unoptimized sizes="70px" /> : <Disc3 aria-hidden="true" />}
              </div>
              <div className="min-w-0">
                <span>Release preview</span>
                <strong>{displayedReleaseTitle || "Untitled release"}</strong>
                <p>{namesFor(releaseArtistIds) || releaseArtistQuery || "Artist not added"}</p>
              </div>
            </div>
            <p className="mt-5 text-sm font-semibold">Your release</p>
            <div className="mt-4 flex items-center justify-between text-sm"><span style={{ color: "var(--text-muted)" }}>Completion</span><strong>{completion}%</strong></div>
            <div className="release-summary-progress mt-2 h-2 overflow-hidden rounded-full" style={{ background: "var(--border)" }}><span className="block h-full rounded-full" style={{ width: `${completion}%`, background: completion === 100 ? "var(--success)" : "var(--info)" }} /></div>
            <dl className="release-summary-stats mt-5 grid grid-cols-2 gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt style={{ color: "var(--text-muted)" }}>Missing required</dt><dd>{validationIssueCount}</dd></div>
              <div className="flex justify-between gap-3"><dt style={{ color: "var(--text-muted)" }}>Plan</dt><dd className="text-right">{currentPlan.title}</dd></div>
              <div className="flex justify-between gap-3"><dt style={{ color: "var(--text-muted)" }}>Artists</dt><dd>{artistCount}</dd></div>
              <div className="flex justify-between gap-3"><dt style={{ color: "var(--text-muted)" }}>Tracks</dt><dd>{tracks.length}</dd></div>
              <div className="release-due-today flex justify-between gap-3"><dt style={{ color: "var(--text-muted)" }}>Due today</dt><dd className="text-right">{isPaidReleaseResubmission || distributionCheckoutAmount === 0 ? "₹0" : `₹${distributionCheckoutAmount.toLocaleString("en-IN")}`}</dd></div>
              <div className="flex justify-between gap-3"><dt style={{ color: "var(--text-muted)" }}>Save state</dt><dd aria-live="polite" style={{ color: autosaveEligible && autosaveStatus === "error" ? "var(--danger)" : autosaveEligible && autosaveStatus === "saved" ? "var(--success)" : "var(--text-muted)" }}>{autosaveLabel}</dd></div>
            </dl>
            {validationIssueCount > 0 ? <div className="release-summary-tasks mt-5 border-t pt-4" style={{ borderColor: "var(--border)" }}><p className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--text-soft)" }}>Next up</p><ul className="mt-3 grid gap-1">{validationIssues.slice(0, 5).map((issue) => <li key={`${issue.key}-${issue.trackIndex ?? "release"}`}><button type="button" onClick={() => triggerFieldFocus(issue)} className="group flex w-full items-start justify-between gap-3 py-2 text-left text-xs leading-5 transition" style={{ color: "var(--text-muted)" }}><span>{customerMessage(issue.message)}</span><span className="shrink-0 text-[var(--text-soft)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" aria-hidden="true">→</span></button></li>)}</ul></div> : null}
          </div>
        </aside>
        <div className="release-workflow-content grid min-w-0 gap-6">
        <div className="release-editor-panels">{entryStage === 1 ? (<section className={clsx("release-artist-stage", stepMotion)}>
            <div className="release-focused-intro">
              <h2>Who are the primary artists on this release?</h2>
            </div>
            <div ref={registerField("release-primary-artists")} className="release-focused-card">
              <div className="release-artist-avatar-picker">
              {releaseArtistIds.length > 0 ? <div className="release-selected-artists" aria-label="Selected primary artists" style={{ gridTemplateColumns: `repeat(${releaseArtistIds.length}, minmax(0, ${entryAvatarSize}px))`, width: `${releaseArtistIds.length * entryAvatarSize + Math.max(0, releaseArtistIds.length - 1) * 12}px` }}>
                {releaseArtistIds.map((profileId, artistIndex) => {
                  const profile = knownProfiles[profileId];
                  if (!profile) return null;
                  const removalArmed = artistRemovalCandidateId === profileId;
                  return <div key={profileId} className={clsx("release-primary-artist-sort-item", artistRemovingId === profileId && "is-removing")}>
                    <button type="button" className={clsx("release-selected-artist", removalArmed && "is-removal-armed")} title={removalArmed ? `Remove ${profile.name}` : profile.name} aria-label={removalArmed ? `Confirm removal of ${profile.name}` : `${profile.name}, primary artist ${artistIndex + 1}. Click to remove.`} onClick={() => { if (removalArmed) { setArtistRemovingId(profileId); } else setArtistRemovalCandidateId(profileId); }}>
                      {profile.imageUrl ? <img src={profile.imageUrl} alt="" /> : <span className="release-selected-artist-avatar">{profile.name.slice(0, 1).toUpperCase()}</span>}
                      <span className="release-selected-artist-remove" aria-hidden="true"><X /></span>
                    </button>
                  </div>;
                })}
              </div> : null}
              <ArtistPicker
                label="Add artist"
                helper="Album/release artists only. Add featured artists and other collaborators to their individual tracks."
                valueIds={profilesFor(releaseArtistIds)}
                query={releaseArtistQuery}
                showRecentQuickAdd
                hideSelectionChips
                focused
                required={showErrors && !primaryArtistComplete}
                onQueryChange={setReleaseArtistQuery}
                onSelect={(profile) => { upsertKnownProfile(profile); selectPrimaryArtistForAllTracks(profile); }}
                onRemove={() => undefined}
              />
              </div>
            </div>
            <p className="mt-3 text-sm" style={{ color: 'var(--text-muted)' }}>Each artist needs a valid Instagram profile link before you continue.</p>
            {primaryArtistIssue && (releaseArtistIds.length ?? 0) > 0 ? <p role="alert" className="mt-3 text-sm" style={{ color: "var(--danger)" }}>{primaryArtistIssue.message}</p> : null}
            {artistSaveError ? <p id="artist-save-error" className="release-artist-save-error" role="alert">{customerMessage(artistSaveError)}</p> : null}
            {primaryArtistComplete ? <button type="button" onClick={continueFromArtists} disabled={stepTransitioning} aria-busy={stepTransitioning} aria-describedby={artistSaveError ? "artist-save-error" : undefined} aria-label="Continue to upload music" className="release-artist-next">{stepTransitioning ? <><LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> Saving artists...</> : <>Continue <ArrowRight size={20} aria-hidden="true" /></>}</button> : null}
          </section>) : null}
{entryStage === 0 ? (<section ref={registerField("audio-upload") as (node: HTMLElement | null) => void} className={clsx("release-audio-stage", stepMotion)}>

            <div className="release-focused-intro release-music-heading">
              <h2>Add your music</h2>
              <p className="release-music-summary"><span>{releaseType === "ep" ? "EP" : releaseType === "album" ? "Album" : "Single"}</span><span aria-hidden="true"> · </span><span>{musicQueueVisible ? `${tracks.length} track${tracks.length === 1 ? "" : "s"}${batchUploading ? " uploading" : " added"}` : "Start with your audio masters"}</span></p>
            </div>
            <div className="release-onboarding-assets">
            <div className="release-onboarding-audio">
              {!musicQueueVisible && canAddMusic ? <AudioBatchDrop compact={false} disabled={musicUploadBusy} onFiles={files => void handleAudioBatch(files)} /> : null}
              {pendingAudioUploads.length ? <div className="release-resume-uploads" role="status"><strong>Continue an interrupted upload</strong><p>Choose the original file. Uploaded chunks will be reused where possible.</p>{pendingAudioUploads.map((session) => <label key={session.id}><span>{session.originalFilename} · {Math.round(session.bytesUploaded / Math.max(session.totalSize, 1) * 100)}% received</span><span className="release-resume-file">Choose file<input type="file" accept="audio/wav,audio/x-wav,audio/mpeg,.wav,.mp3" onChange={(event) => { const file = event.target.files?.[0]; if (file) void resumeAudioUpload(session, file); event.target.value = ""; }} /></span></label>)}</div> : null}
            {musicQueueVisible && <div className="release-master-toolbar"><div><strong>Track sequence</strong><p>{amendmentMode ? "Original track order and ISRCs are locked." : "Drag to reorder, or choose a track’s position."}</p></div></div>}
            {trackListNotice && <p className="release-master-notice sr-only" role="status">{trackListNotice}</p>}
            {musicQueueVisible ? <div className="release-audio-queue" onDragOver={event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={event => { if (event.dataTransfer.files.length) { event.preventDefault(); void handleAudioBatch(event.dataTransfer.files); } }}>
              {tracks.map((track, index) => {
                const hasAudio = Boolean((track.audioPreviewUrl || track.existingAudioUrl) && track.audioUploadStatus === "uploaded");
                const isUploading = track.audioUploadStatus === "uploading";
                return (
                  <article key={track.id} className={clsx("release-audio-queue-item release-managed-master", hasAudio && "is-ready", isUploading && "is-uploading", draggedTrackIndex === index && "is-dragging")} data-drop-edge={draggedTrackIndex !== null && trackDropTarget?.index === index ? trackDropTarget.edge : undefined}
                    onDragOver={event => { if (!amendmentMode && !batchUploading && !replacingAudioCount && event.dataTransfer.types.includes("application/x-hymn-track")) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; const box = event.currentTarget.getBoundingClientRect(); setTrackDropTarget({ index, edge: event.clientY < box.top + box.height / 2 ? "before" : "after" }); } }}
                    onDrop={event => { const id = event.dataTransfer.getData("application/x-hymn-track"); if (!id) return; event.preventDefault(); const from = tracks.findIndex(item => item.id === id); const insertion = index + (trackDropTarget?.edge === "after" ? 1 : 0); reorderTrack(from, insertion - (from < insertion ? 1 : 0)); setDraggedTrackIndex(null); setTrackDropTarget(null); }}>
                    {!amendmentMode && tracks.length > 1 && <button type="button" className="release-master-grip" draggable={!batchUploading && !replacingAudioCount && !tracks.some(item => item.audioUploadStatus === "uploading")} disabled={batchUploading || replacingAudioCount > 0 || tracks.some(item => item.audioUploadStatus === "uploading")} onDragStart={event => { event.dataTransfer.setData("application/x-hymn-track", track.id); event.dataTransfer.effectAllowed = "move"; setDraggedTrackIndex(index); }} onDragEnd={() => { setDraggedTrackIndex(null); setTrackDropTarget(null); }} onKeyDown={event => { const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : event.key === "Home" ? 0 : event.key === "End" ? tracks.length - 1 : null; if (to !== null) { event.preventDefault(); reorderTrack(index, to); } }} aria-label={`Drag to reorder ${track.trackTitle || `track ${index + 1}`}`} title="Drag to reorder; use arrow keys, Home or End when focused"><GripVertical size={18}/></button>}
                    {isUploading ? <span className="release-audio-queue-progress" style={{ width: `${track.audioUploadProgress}%` }} aria-hidden="true" /> : null}
                    {!amendmentMode && tracks.length > 1 ? <span className="release-position-control"><select className="release-audio-position" aria-label={`Position of ${track.trackTitle || track.audioFileName || `track ${index + 1}`}`} value={index} disabled={musicUploadBusy} onChange={event => reorderTrack(index, Number(event.target.value))}>{tracks.map((item, position) => <option key={item.id} value={position}>{String(position + 1).padStart(2, "0")}</option>)}</select><ChevronDown size={10} aria-hidden="true" /></span> : <span className="release-audio-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>}
                    <div className="release-audio-queue-main">
                      {isUploading ? (
                        <div className="release-audio-uploading-copy" role="status" aria-live="polite">
                          <span className="truncate">{track.audioFileName || `Track ${index + 1}`}</span>
                          <strong>{track.audioUploadProgress}%</strong>
                        </div>
                      ) : hasAudio ? (
                        <div className="release-audio-inline-details">
                          <AudioWaveform
                            src={track.existingAudioUrl || track.audioPreviewUrl}
                            title={track.trackTitle || track.audioFileName || `Track ${index + 1}`}
                            subtitle={[track.duration, fileFormat(track.audioFile, track.audioFileName)].filter(Boolean).join(" · ")}
                            compact
                          />
                        </div>
                      ) : (<>
                        {track.audioUploadStatus === "failed" ? <p className="release-audio-failure" role="alert">Upload failed. Choose the file again to retry.</p> : null}
                        <UploadDropzone accept="audio/wav,audio/x-wav,audio/mpeg,.wav,.mp3" iconOnly compact ctaLabel="Add track" title={`Track ${index + 1} audio`} description="Choose a WAV or MP3 master" helperLines={[]} fileName={track.audioFile?.name || track.audioFileName} fileFormat={fileFormat(track.audioFile, track.audioFileName)} onSelect={async (file, controls) => handleAudioFile(index, file, controls)} />
                      </>)}
                    </div>
                    {hasAudio ? <ReleaseTrackActions compact name={track.trackTitle || track.audioFileName || `track ${index + 1}`} index={index} count={tracks.length} disabled={batchUploading || replacingAudioCount > 0 || tracks.some(item => item.audioUploadStatus === "uploading")} orderLocked={amendmentMode} replace={(file, signal, progress) => replaceTrackAudio(track.id, file, signal, progress)} move={direction => moveTrack(index, direction)} remove={() => tracks.length > 1 ? removeTrack(index) : clearTrackAudio(index)}/> : tracks.length > 1 ? <button type="button" disabled={batchUploading || replacingAudioCount > 0 || isUploading} className="release-audio-remove" onClick={() => removeTrack(index)} aria-label={`Remove empty track ${index + 1}`}><X /></button> : null}
                  </article>
                );
              })}
              {canAddMusic ? <AudioBatchDrop compact disabled={musicUploadBusy} onFiles={files => void handleAudioBatch(files)} /> : null}
            </div> : null}
            </div>
            </div>
          </section>) : null}
{entryStage === null ? (<section className={layoutStyles.sheetSection} data-release-section="3" id="release-section-3" aria-label="Tracks and credits">
<header className="release-tracklist-heading">
              <div>
                <h2>Track list</h2>
                <p>{tracks.length} track{tracks.length === 1 ? "" : "s"} · Audio, artists and credits. Open a track to finish its details.</p>
              </div>
              <div>
                <button type="button" onClick={() => setExpandedTrack(-1)} disabled={expandedTrack === -1}><ChevronUp /> Collapse all</button>
                <span><GripVertical /> Drag rows to reorder</span>
              </div>
            </header>
<TrackMetadataOverview rows={tracks.map((track,index)=>({id:track.id,title:track.trackTitle,language:track.titleLanguage,isrc:track.existingIsrcCode,audio:Boolean(track.existingAudioUrl||(track.audioPreviewUrl&&track.audioUploadStatus==='uploaded')),writers:track.songwriters.length,composers:track.composers.length,producers:track.producers.length,explicit:track.explicitContent,issue:trackIssue(track,index)?.message||null}))} onOpen={index=>{const issue=trackIssue(tracks[index],index);triggerFieldFocus(issue||{key:`track-${index}-title`,step:3,message:'Track details',trackIndex:index});}}/>
{!amendmentMode ? (<div className="card-base release-existing-identifiers mb-5">
            <p className="text-sm font-semibold">Already released?</p>
            <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
              Use this if the release was previously distributed and already has
              official UPC/ISRC identifiers.
            </p>
            <div className="mt-4 flex gap-3">
              {[true, false].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={release.releasePreviouslyReleased === value}
                  className={
                    release.releasePreviouslyReleased === value
                      ? "btn-primary"
                      : "btn-outline"
                  }
                  onClick={() => {
                    setRelease((current) => ({
                      ...current,
                      releasePreviouslyReleased: value,
                      ...(!value ? { upcCode: "", existingIsrcCode: "" } : {}),
                    }));
                    if (!value)
                      setTracks((current) =>
                        current.map((track) => ({
                          ...track,
                          existingIsrcCode: "",
                        })),
                      );
                  }}
                >
                  {value ? "Yes" : "No"}
                </button>
              ))}
            </div>
            {release.releasePreviouslyReleased ? (
              <div className="mt-5 grid gap-4">
                <label className="grid gap-2 text-sm">
                  <span>Release UPC Code <ContextualHelp faqId="upc" label="UPC">Use the official UPC only when this exact release was distributed before.</ContextualHelp></span>
                  <input
                    ref={registerField("existing-upc")}
                    className={fieldClass(
                      "existing-upc",
                      Boolean(
                        showErrors &&
                          releaseInfoIssue()?.key === "existing-upc",
                      ),
                    )}
                    inputMode="numeric"
                    value={release.upcCode}
                    onChange={(e) =>
                      setRelease((c) => ({
                        ...c,
                        upcCode: e.target.value.replace(/\D/g, ""),
                      }))
                    }
                    placeholder="12–13 digits"
                  />
                </label>
                <div
                  ref={registerField("existing-isrc")}
                  className="grid gap-3"
                >
                  {tracks.map((track, index) => (
                    <label
                      key={`${track.id}-isrc`}
                      className="grid gap-2 text-sm"
                    >
                      <span>{`Track ${index + 1} — ${track.trackTitle || "Untitled track"}`}</span>
                      <input
                        ref={registerField(`track-${index}-isrc`)}
                        className={fieldClass(
                          `track-${index}-isrc`,
                          Boolean(
                            showErrors &&
                              releaseInfoIssue()?.key === "existing-isrc" &&
                              !track.existingIsrcCode.trim(),
                          ),
                        )}
                        value={track.existingIsrcCode}
                        onChange={(e) =>
                          updateTrack(index, {
                            existingIsrcCode: e.target.value.toUpperCase(),
                          })
                        }
                        placeholder="Existing ISRC Code"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>) : null}

          <section className={clsx("release-tracklist-stage grid gap-3", stepMotion)}>

            {tracks.map((track, index) => {
              const expanded = expandedTrack === index;
              const issue = showErrors ? trackIssue(track, index) : null;
              const metadataIssues = trackIssues(track, index).filter(item => item.key !== `track-${index}-audio`);
              const metadataReady = metadataIssues.length === 0;
              const audioReady = Boolean(track.existingAudioUrl || (track.audioPreviewUrl && track.audioUploadStatus === "uploaded"));
              const trackReady = metadataReady && audioReady;
              const audioStatusLabel = track.audioUploadStatus === "uploading"
                ? <OperationProgressLabel active measured={track.audioUploadProgress} />
                : track.audioUploadStatus === "failed"
                  ? "Upload paused"
                  : audioReady
                    ? "Audio ready"
                    : "Audio required";
              return (
                <div
                  key={track.id}
                  data-track-index={index}
                  className={clsx("release-track-panel rounded-[1.7rem] border p-4 transition-all duration-300 md:p-5", draggedTrackIndex === index && "is-dragging")}
                  onDragOver={(event) => { if (draggedTrackIndex != null) event.preventDefault(); }}
                  onDrop={(event) => { event.preventDefault(); if (draggedTrackIndex != null) reorderTrack(draggedTrackIndex, index); setDraggedTrackIndex(null); }}
                  style={{
                    borderColor: trackReady
                      ? "rgba(34,197,94,0.48)"
                      : "rgba(248,113,113,0.48)",
                    background: "var(--card)",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
                  }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    className={clsx(
                      "release-track-trigger group pressable accordion-trigger flex w-full items-center justify-between gap-3 md:gap-4 rounded-[1.25rem] border px-3 md:px-4 py-3 md:py-4 text-left transition-all",
                      expanded ? "is-open" : "",
                    )}
                    onClick={() => setExpandedTrack((current) => current === index ? -1 : index)}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedTrack((current) => current === index ? -1 : index); } }}
                    aria-expanded={expanded}
                    style={{
                      borderColor: trackReady
                        ? "rgba(34,197,94,0.42)"
                        : "rgba(248,113,113,0.42)",
                      background: expanded
                        ? trackReady
                          ? "linear-gradient(135deg, rgba(34,197,94,0.075), rgba(34,197,94,0.018))"
                          : "linear-gradient(135deg, rgba(248,113,113,0.07), rgba(248,113,113,0.016))"
                        : "transparent",
                    }}
                  >
                    <div className="min-w-0">
                      <h3
                        className="truncate text-xl font-bold tracking-[-0.025em] md:text-2xl"
                        style={{ color: "var(--text)" }}
                      >
                        {!isPlaceholderTrackTitle(track.trackTitle) && track.trackTitle.trim()
                          ? track.trackTitle
                          : track.audioFileName || `Track ${index + 1}`}
                      </h3>
                      <p
                        className="mt-1 md:mt-2 truncate text-xs md:text-sm"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {[fileFormat(track.audioFile, track.audioFileName), namesFor(track.primaryArtistIds) || track.primaryArtistQuery || "Primary artist required"].filter(Boolean).join(" • ")}
                      </p>
                      <div className="release-track-status mt-2 flex flex-wrap gap-2 text-[11px] font-medium"><span style={{ color: audioReady ? "var(--success)" : track.audioUploadStatus === "uploading" ? "var(--accent)" : "var(--danger)" }}>{audioStatusLabel}</span><span aria-hidden="true" style={{ color: trackReady ? "var(--success)" : "var(--danger)", opacity: .45 }}>·</span><span style={{ color: metadataReady ? "var(--success)" : "var(--danger)" }}>{metadataReady ? "Metadata ready" : "Metadata required"}</span>{issue ? <><span aria-hidden="true" style={{ color: "var(--danger)", opacity: .45 }}>·</span><span style={{ color: "var(--danger)" }}>Action required</span></> : null}</div>
                      {metadataIssues[0] ? <p className="mt-2 text-xs" style={{ color: "var(--danger)" }}>{metadataIssues[0].message}</p> : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={clsx(
                        "inline-flex flex-shrink-0 items-center gap-1 py-1 text-[10px] uppercase tracking-[0.18em] transition duration-300 md:gap-2 md:text-xs",
                      )}
                      style={{
                        color: expanded ? "var(--text)" : "var(--text-soft)",
                      }}
                    >
                      {expanded ? "Collapse" : "Edit"}
                      <ChevronDown
                        className={clsx(
                          "h-3 w-3 md:h-3.5 md:w-3.5 transition-transform duration-300",
                          expanded ? "rotate-180" : "",
                        )}
                      />
                    </span>
                    <button type="button" onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); setDraggedTrackIndex(index); }} onPointerUp={(event) => { event.stopPropagation(); const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-track-index]"); const targetIndex = Number(target?.dataset.trackIndex); if (Number.isInteger(targetIndex)) reorderTrack(index, targetIndex); setDraggedTrackIndex(null); event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => setDraggedTrackIndex(null)} onClick={(event) => event.stopPropagation()} className="track-header-action touch-none cursor-grab select-none active:cursor-grabbing" aria-label={`Drag to reorder ${track.trackTitle || `track ${index + 1}`}`} title="Drag to reorder"><GripVertical className="h-4 w-4" /></button>
                    {tracks.length > 1 ? <button type="button" onClick={(event) => { event.stopPropagation(); removeTrack(index); }} className="track-header-action hover:text-red-500" aria-label={`Remove ${track.trackTitle || `track ${index + 1}`}`} title="Remove track"><X className="h-4 w-4" /></button> : null}
                    </div>
                  </div>
                  <div
                    className={clsx(
                      "grid transition-[grid-template-rows,opacity,transform] duration-300 ease-out",
                      expanded
                        ? "grid-rows-[1fr] opacity-100 translate-y-0"
                        : "grid-rows-[0fr] opacity-0 -translate-y-1",
                    )}
                    aria-hidden={!expanded}
                  >
                    <div className="overflow-hidden">
                      <div className="track-editor-fields mt-4 md:mt-6 grid gap-5 md:gap-7">
                        <div className="grid gap-3 md:gap-4 md:grid-cols-2">
                          <div>
                            <label
                              className="mb-2 block text-xs md:text-sm font-medium"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Track title
                            </label>
                            <input
                              ref={registerField(`track-${index}-title`)}
                              className={fieldClass(
                                `track-${index}-title`,
                                Boolean(
                                  showErrors &&
                                    issue?.key === `track-${index}-title`,
                                ),
                              )}
                              value={track.trackTitle}
                              onChange={(event) =>
                                updateTrack(index, {
                                  trackTitle: event.target.value,
                                  suggestedTitleUnconfirmed: false,
                                })
                              }
                              placeholder="Track title"
                            />
                            {track.suggestedTitleUnconfirmed ? <button type="button" className="mt-2 text-xs font-semibold underline underline-offset-4" style={{ color: "var(--text-muted)" }} onClick={() => updateTrack(index, { suggestedTitleUnconfirmed: false })}>Use this title</button> : null}
                          </div>
                          <div>
                            <label
                              className="mb-2 block text-xs md:text-sm font-medium"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Version
                            </label>
                            <button
                              type="button"
                              className={fieldClass(
                                `track-${index}-version`,
                                Boolean(
                                  showErrors &&
                                    issue?.key === `track-${index}-version`,
                                ),
                              )}
                              onClick={() => setVersionPickerTrack(index)}
                            >
                              <span className="flex w-full items-center justify-between gap-3 text-left"><span>{track.versionPreset || "Choose version"}</span><ChevronDown className="h-4 w-4 text-[var(--text-soft)]" /></span>
                            </button>
                            {versionPickerTrack === index ? <CustomerOverlay>
                              <div className="genre-picker-backdrop fixed inset-0 z-[120] flex items-end justify-center bg-[var(--overlay)] p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setVersionPickerTrack(null); }}>
                                <section role="dialog" aria-modal="true" aria-label="Choose track version" className="genre-picker-modal w-full overflow-hidden rounded-t-[1.5rem] border shadow-2xl sm:max-w-md sm:rounded-[1.5rem]" style={{ borderColor: "var(--border)", background: "var(--bg-elevated)" }}>
                                  <header className="flex items-center justify-between gap-4 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}><h3 className="font-semibold" style={{ color: "var(--text)" }}>Track version</h3><button type="button" onClick={() => setVersionPickerTrack(null)} aria-label="Close version picker" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--bg-soft)]"><X className="h-4 w-4" /></button></header>
                                  <div className="grid gap-1 p-3">{versionOptions.filter((option) => option !== "Explicit").map((option) => { const selected = track.versionPreset === option; return <button key={option} type="button" className="flex min-h-11 items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-[var(--bg-soft)]" style={{ color: "var(--text)" }} onClick={() => { updateTrack(index, { versionPreset: option, customVersion: option === "Other" ? track.customVersion : "" }); setVersionPickerTrack(null); }}><span>{option}</span>{selected ? <Check className="h-4 w-4 text-[var(--accent)]" /> : null}</button>; })}</div>
                                </section>
                              </div></CustomerOverlay> : null}
                            {track.versionPreset === "Other" ? (
                              <input
                                className={clsx(
                                  "field mt-3",
                                  showErrors &&
                                    issue?.key === `track-${index}-version`
                                    ? "field-invalid"
                                    : "",
                                  shakingField === `track-${index}-version`
                                    ? "field-shake"
                                    : "",
                                )}
                                value={track.customVersion}
                                placeholder="Custom version label"
                                onChange={(event) =>
                                  updateTrack(index, {
                                    customVersion: event.target.value,
                                  })
                                }
                              />
                            ) : null}
                          </div>
                        </div>
                        <div
                          ref={registerField(`track-${index}-artists`)}
                          className={clsx(
                            showErrors &&
                              issue?.key === `track-${index}-artists`
                              ? "field-shake"
                              : "",
                          )}
                        >
                          <div className="grid gap-3 md:gap-4 lg:grid-cols-3">
                            <div className="release-track-artist-field">
                              <span className="release-track-artist-label">Artist(s)<ArtistRoleHelp /></span>
                              <div className="release-track-artist-avatar-picker">
                                {track.primaryArtistIds.map((profileId, artistIndex) => {
                                  const profile = knownProfiles[profileId];
                                  if (!profile || profile.archivedAt) return <div key={profileId} className="release-primary-artist-sort-item is-track-artist">
                                    <button type="button" className="button-secondary" aria-label={`Remove unavailable primary artist ${profile?.name || `profile ${profileId}`} from track ${index + 1}`} onClick={() => { updateTrack(index, { primaryArtistIds: track.primaryArtistIds.filter(id => id !== profileId) }); setTrackArtistRemovalCandidate(null); }}>
                                      {profile?.name || "Unavailable artist"} — Remove <X aria-hidden="true" />
                                    </button>
                                  </div>;
                                  const removalKey = `${track.id}:${profileId}`;
                                  const removalArmed = trackArtistRemovalCandidate === removalKey;
                                  return <div key={profileId} className="release-primary-artist-sort-item is-track-artist">
                                    <button type="button" className={clsx("release-track-selected-artist", removalArmed && "is-removal-armed")} title={removalArmed ? `Remove ${profile.name}` : profile.name} aria-label={removalArmed ? `Confirm removal of ${profile.name}` : `${profile.name}, primary artist ${artistIndex + 1}. Click twice to remove.`} onClick={() => { if (removalArmed) { updateTrack(index, { primaryArtistIds: track.primaryArtistIds.filter((id) => id !== profileId) }); setTrackArtistRemovalCandidate(null); } else setTrackArtistRemovalCandidate(removalKey); }}>
                                      {profile.imageUrl ? <img src={profile.imageUrl} alt="" /> : <span className="release-selected-artist-avatar">{profile.name.slice(0, 1).toUpperCase()}</span>}
                                      <span className="release-selected-artist-remove" aria-hidden="true"><X /></span>
                                    </button>
                                  </div>;
                                })}
                                <ArtistPicker
                                  label="Add primary artist"
                                  helper="Select the primary artists credited on this track"
                                  valueIds={profilesFor(track.primaryArtistIds)}
                                  query={track.primaryArtistQuery}
                                  hideSelectionChips
                                  focused
                                  required={showErrors && issue?.key === `track-${index}-artists`}
                                  onQueryChange={(value) => updateTrack(index, { primaryArtistQuery: value })}
                                  onSelect={(profile) => {
                                    upsertKnownProfile(profile);
                                    updateTrack(index, {
                                      primaryArtistIds: selectPrimaryArtistProfile(track.primaryArtistIds, knownProfiles, profile),
                                      primaryArtistQuery: "",
                                      producers: withProfileProducerCredit(track.producers, profile),
                                    });
                                  }}
                                  onRemove={() => undefined}
                                />
                              </div>
                            </div>
                            {(["featured", "remixer"] as const).map(role => {
                              const ids = role === "featured" ? track.featuredArtistIds : track.remixerIds;
                              const names = role === "featured" ? track.featuredArtists : track.remixers;
                              const unlinked = artistCreditNames(names).filter(name => !profilesFor(ids).some(profile => profile.name.toLowerCase() === name.toLowerCase()));
                              const credits = [...profilesFor(ids).map(profile => ({ name:profile.name, imageUrl:profile.imageUrl, id:profile.id })), ...unlinked.map(name => ({name,imageUrl:null,id:null}))];
                              return <div key={role} ref={registerField(`track-${index}-${role}`)} className="release-track-artist-field">
                                <span className="release-track-artist-label">{role === "featured" ? <>Featured artists<ArtistRoleHelp featured /></> : "Remixer"}</span>
                                <div className="release-track-artist-avatar-picker">
                                  {credits.map(credit => {
                                    const key = `${track.id}:${role}:${credit.id ?? credit.name}`;
                                    const armed = trackArtistRemovalCandidate === key;
                                    return <div key={key} className="release-primary-artist-sort-item is-track-artist"><button type="button" className={clsx("release-track-selected-artist",armed && "is-removal-armed")} title={armed ? `Remove ${credit.name}` : credit.name} aria-label={armed ? `Confirm removal of ${credit.name}` : `${credit.name}, ${role} artist. Click twice to remove.`} onClick={() => {
                                      if (!armed) { setTrackArtistRemovalCandidate(key); return; }
                                      if (credit.id != null) removeTrackCredit(index,role,credit.id);
                                      else updateTrack(index,role === "featured" ? {featuredArtists:artistCreditNames(names).filter(name=>name!==credit.name).join(", ")} : {remixers:artistCreditNames(names).filter(name=>name!==credit.name).join(", ")});
                                      setTrackArtistRemovalCandidate(null);
                                    }}>{credit.imageUrl ? <img src={credit.imageUrl} alt=""/> : <span className="release-selected-artist-avatar">{credit.name.slice(0,1).toUpperCase()}</span>}<span className="release-selected-artist-remove" aria-hidden="true"><X/></span></button></div>;
                                  })}
                                  <ArtistPicker label={role === "featured" ? "Add featured artist" : "Add remixer"} addLabel={role === "featured" ? "Add featured artist" : "Add remixer"} focused hideSelectionChips
                                    helper={role === "featured" ? "Optional. Use a matching artist name, or add a profile. New artists need Instagram." : "Optional. Saved for HYMN review only; remixer credits are not currently sent for distribution."}
                                    valueIds={profilesFor(ids)} query={role === "featured" ? track.featuredArtistQuery : track.remixerQuery}
                                    onQueryChange={value => updateTrack(index,role === "featured" ? {featuredArtistQuery:value} : {remixerQuery:value})}
                                    onSelect={profile => selectTrackCredit(index,role,profile)} onRemove={id=>removeTrackCredit(index,role,id)}
                                    onSelectName={role === "featured" ? name=>updateTrack(index,{featuredArtists:[...artistCreditNames(names).filter(existing=>existing.toLowerCase()!==name.toLowerCase()),name].join(", "),featuredArtistQuery:""}) : undefined}
                                    required={showErrors && issue?.key === `track-${index}-${role}`}/>
                                </div>
                              </div>;
                            })}
                          </div>
                        </div>
                        <div
                          ref={registerField(`track-${index}-contributors`)}
                          className={clsx(
                            "contributors-card rounded-[1.25rem] border p-3 md:p-4",
                            showErrors &&
                              issue?.key === `track-${index}-contributors`
                              ? "field-shake"
                              : "",
                          )}
                          style={{
                            borderColor:
                              contributorsValid(track.songwriters) &&
                              contributorsValid(track.composers) &&
                              producersValid(track.producers)
                                ? "color-mix(in srgb, var(--accent) 24%, var(--border))"
                                : "rgba(250,204,21,0.38)",
                            background:
                              "linear-gradient(135deg, color-mix(in srgb, var(--accent) 5%, var(--bg-soft)), var(--bg-soft))",
                          }}
                        >
                          <div className="contributors-content">
                            <div className="contributors-heading flex items-center justify-between gap-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <p
                                  className="text-sm font-semibold"
                                  style={{ color: "var(--text)" }}
                                >
                                  Contributors
                                </p>
                              </div>
                              <button
                                type="button"
                                className="contributors-edit pressable text-xs font-semibold md:text-sm"
                                onClick={() => openContributors(index)}
                              >
                                Edit credits
                              </button>
                            </div>
                            <div className="contributors-grid grid md:grid-cols-3">
                                {[
                                  {
                                    label: "Songwriters",
                                    short: "S",
                                    entries: track.songwriters,
                                  },
                                  {
                                    label: "Composers",
                                    short: "C",
                                    entries: track.composers,
                                  },
                                  {
                                    label: "Producers",
                                    short: "P",
                                    entries: track.producers,
                                  },
                                ].map(({ label, short, entries }) => {
                                  const isProducer = label === "Producers";
                                  const names = isProducer ? producerNames(entries) : contributorNames(entries);
                                  const complete = isProducer ? producersValid(entries) : contributorsValid(entries);
                                  return (
                                    <button
                                      type="button"
                                      aria-label={`Edit ${label.toLowerCase()} credits`}
                                      onClick={() => openContributors(index, label === "Songwriters" ? "songwriters" : label === "Composers" ? "composers" : "producers")}
                                      key={label}
                                      className="contributor-role text-left"
                                      style={{
                                        borderColor: complete
                                          ? "var(--border)"
                                          : "rgba(250,204,21,0.38)",
                                        background: "var(--card)",
                                      }}
                                    >
                                      <div className="contributor-role-head flex items-center justify-between gap-2">
                                        <span
                                          className="contributor-role-label text-[10px] uppercase tracking-[0.16em]"
                                          style={{ color: "var(--text-soft)" }}
                                        >
                                          {label}
                                        </span>
                                        <span
                                          className="contributor-role-badge inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-semibold"
                                          style={{
                                            background: complete
                                              ? "rgba(34,197,94,0.14)"
                                              : "rgba(250,204,21,0.14)",
                                            color: complete
                                              ? "#86efac"
                                              : "#fde68a",
                                          }}
                                        >
                                          {complete ? <Check className="h-3 w-3" aria-label="Complete" /> : short}
                                        </span>
                                      </div>
                                      <p
                                        className="contributor-role-value truncate text-sm font-medium"
                                        style={{
                                          color: names
                                            ? "var(--text)"
                                            : "var(--text-soft)",
                                        }}
                                      >
                                        {names || (isProducer ? "Pending artist name" : "Pending legal name")}
                                      </p>
                                    </button>
                                  );
                                })}
                            </div>
                          </div>
                        </div>
                        <div
                          ref={registerField(`track-${index}-audio`)}
                          className={clsx("audio-upload-stage release-track-library-audio grid gap-3 rounded-[1.3rem] border p-3", track.audioPreviewUrl && track.audioUploadStatus === "uploaded" && "is-ready")}
                          style={{
                            borderColor: "var(--border)",
                            background: "var(--bg-soft)",
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><div className="min-w-0"><strong className="block truncate">{audioReady ? (track.trackTitle || track.audioFileName || `Track ${index + 1}`) : track.audioUploadStatus === "uploading" ? "Audio uploading" : "Audio needed"}</strong>{audioReady ? <span className="block text-[var(--text-muted)]">Audio ready</span> : null}</div>{audioReady ? <ReleaseTrackActions name={track.trackTitle || track.audioFileName || `track ${index + 1}`} index={index} count={tracks.length} disabled={batchUploading || replacingAudioCount > 0 || tracks.some(item => item.audioUploadStatus === "uploading")} orderLocked={amendmentMode} replace={(file, signal, progress) => replaceTrackAudio(track.id, file, signal, progress)} move={direction => moveTrack(index, direction)} remove={() => tracks.length > 1 ? removeTrack(index) : clearTrackAudio(index)}/> : null}</div>
                          {!audioReady ? <UploadDropzone accept="audio/wav,audio/x-wav,audio/mpeg,.wav,.mp3" iconOnly compact ctaLabel="Add track" title={`Track ${index + 1} audio`} description="Choose a WAV or MP3 master" helperLines={[]} fileName={track.audioFile?.name || track.audioFileName} fileFormat={fileFormat(track.audioFile, track.audioFileName)} onSelect={async (file, controls) => handleAudioFile(index, file, controls)} /> : null}

                          {track.audioUploadStatus === "uploading" || track.audioUploadStatus === "failed" ? (
                            <div className="grid gap-2 rounded-[1rem] border px-3 py-3" style={{ borderColor: track.audioUploadStatus === "failed" ? "color-mix(in srgb,var(--danger) 38%,var(--border))" : "var(--border)", background: "var(--card)" }} aria-live="polite">
                              <div className="flex min-w-0 items-center justify-between gap-3 text-xs font-semibold">
                                <span className="truncate">{track.audioUploadStatus === "failed" ? "Upload paused" : "Uploading"} {track.audioFileName}</span>
                                <strong>{track.audioUploadProgress}%</strong>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "var(--border)" }}>
                                <span className="block h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${track.audioUploadProgress}%` }} />
                              </div>
                              <span className="text-[11px]" style={{ color: track.audioUploadStatus === "failed" ? "var(--danger)" : "var(--text-soft)" }}>
                                {track.audioUploadStatus === "failed"
                                  ? "Select the same file to resume from the uploaded chunks."
                                  : `${(track.audioBytesUploaded / 1048576).toFixed(1)} MB / ${(track.audioTotalBytes / 1048576).toFixed(1)} MB uploaded`}
                              </span>
                            </div>
                          ) : null}
                          {track.audioPreviewUrl && track.audioUploadStatus === "uploaded" ? <div
                            className="audio-preview-reveal release-track-library-preview rounded-[1.1rem] border p-3"
                            style={{
                              borderColor: "var(--border)",
                              background: "var(--card)",
                            }}
                          >
                            <AudioWaveform
                              src={track.existingAudioUrl || track.audioPreviewUrl}
                              title={
                                track.trackTitle || `Track ${index + 1} preview`
                              }
                              subtitle={
                                [
                                  track.duration,
                                  fileFormat(
                                    track.audioFile,
                                    track.audioFileName,
                                  ),
                                  formatFileSize(track.audioFile?.size),
                                ]
                                  .filter(Boolean)
                                  .join(" • ") || "Upload audio to preview"
                              }
                              compact
                              compactMinimal
                            />
                          </div> : null}
                        </div>
                        <div className="grid gap-3 md:gap-4 md:grid-cols-3">
                          {track.versionPreset !== "Instrumental" ? <div
                            ref={registerField(`track-${index}-title-language`)}
                          >
                            <SearchableSelect
                              label="Track Language"
                              help={<LanguageFieldHelp track />}
                              correctionRequired={correctionFieldActive(`tracks.${index}.trackLanguage`)}
                              invalid={correctionFieldActive(`tracks.${index}.trackLanguage`) || validationErrorKeys.has(`track-${index}-title-language`)}
                              value={track.titleLanguage}
                              options={languageOptions}
                              placeholder="Select track language"
                              onChange={(value) => {
                                clearCorrectionField(`tracks.${index}.trackLanguage`);
                                updateTrack(index, { titleLanguage: value });
                              }}
                            />
                          </div> : null}
                          <label
                            className="track-attribute-toggle"
                          >
                            <span>Explicit content</span>
                            <input
                              className="sr-only"
                              type="checkbox"
                              checked={track.explicitContent}
                              onChange={(event) =>
                                updateTrack(index, {
                                  explicitContent: event.target.checked,
                                })
                              }
                            />
                            <span className="track-attribute-switch" aria-hidden="true" />
                          </label>
                          <label
                            className="track-attribute-toggle"
                          >
                            <span>Dolby Atmos</span>
                            <input
                              className="sr-only"
                              type="checkbox"
                              checked={track.dolbyAtmos}
                              onChange={(event) =>
                                updateTrack(index, {
                                  dolbyAtmos: event.target.checked,
                                })
                              }
                            />
                            <span className="track-attribute-switch" aria-hidden="true" />
                          </label>
                        </div>
                        <label className="block text-sm" ref={registerField(`track-${index}-lyrics`)}>
                          Lyrics (optional)
                          <textarea className="field mt-2 min-h-28" value={track.lyrics} onChange={event => updateTrack(index, { lyrics: event.target.value })} aria-label={`Track ${index + 1} lyrics`} />
                        </label>
                        <label
                          className="track-attribute-toggle cover-song-toggle"
                        >
                          <span>This is a cover song</span>
                          <input
                            className="sr-only"
                            type="checkbox"
                            checked={track.isCover}
                            onChange={(event) =>
                              updateTrack(index, {
                                isCover: event.target.checked,
                                originalArtist: event.target.checked
                                  ? track.originalArtist
                                  : "",
                                originalTrackLink: event.target.checked
                                  ? track.originalTrackLink
                                  : "",
                                coverLicenseFile: event.target.checked
                                  ? track.coverLicenseFile
                                  : null,
                                coverLicenseFileName: event.target.checked
                                  ? track.coverLicenseFileName
                                  : "",
                              })
                            }
                          />
                          <span className="track-attribute-switch" aria-hidden="true" />
                        </label>
                        {track.isCover ? (
                          <div className="grid gap-3 md:gap-4 md:grid-cols-2">
                            <div>
                              <label
                                className="mb-2 block text-xs md:text-sm font-medium"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Original artist name
                              </label>
                              <input
                                ref={registerField(
                                  `track-${index}-original-artist`,
                                )}
                                className={fieldClass(
                                  `track-${index}-original-artist`,
                                  Boolean(
                                    showErrors &&
                                      issue?.key ===
                                        `track-${index}-original-artist`,
                                  ),
                                )}
                                value={track.originalArtist}
                                onChange={(event) =>
                                  updateTrack(index, {
                                    originalArtist: event.target.value,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label
                                className="mb-2 block text-xs md:text-sm font-medium"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Original track link
                              </label>
                              <input
                                ref={registerField(
                                  `track-${index}-original-link`,
                                )}
                                className={fieldClass(
                                  `track-${index}-original-link`,
                                  Boolean(
                                    showErrors &&
                                      issue?.key ===
                                        `track-${index}-original-link`,
                                  ),
                                )}
                                value={track.originalTrackLink}
                                onChange={(event) =>
                                  updateTrack(index, {
                                    originalTrackLink: event.target.value,
                                  })
                                }
                                placeholder="Spotify, YouTube, or store link"
                              />
                            </div>
                            <div
                              className="md:col-span-2"
                              ref={registerField(
                                `track-${index}-cover-license`,
                              )}
                            >
                              <UploadDropzone
                                accept="application/pdf"
                                splitLayout
                                title="License proof"
                                description="Upload the PDF rights or license document"
                                helperLines={[
                                  "PDF only",
                                  "Required for cover songs",
                                ]}
                                fileName={track.coverLicenseFileName}
                                error={
                                  showErrors &&
                                  issue?.key === `track-${index}-cover-license`
                                    ? issue.message
                                    : null
                                }
                                onSelect={async (file) => {
                                  handleCoverLicense(index, file);
                                }}
                              />
                            </div>
                          </div>
                        ) : null}
                        {tracks.length > 1 ? <div className="flex flex-wrap gap-2"><button type="button" disabled={index === 0} className="btn-outline pressable inline-flex min-h-11 items-center gap-2 px-3 py-2 text-xs disabled:opacity-40" onClick={() => moveTrack(index, -1)}><ChevronUp className="h-4 w-4" /> Move up</button><button type="button" disabled={index === tracks.length - 1} className="btn-outline pressable inline-flex min-h-11 items-center gap-2 px-3 py-2 text-xs disabled:opacity-40" onClick={() => moveTrack(index, 1)}><ChevronDown className="h-4 w-4" /> Move down</button><button type="button" className="btn-outline pressable min-h-11 px-3 py-2 text-xs" onClick={() => removeTrack(index)}>Remove track</button></div> : null}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {singleReleaseGift ? <div className="group relative inline-flex max-w-max pb-7">
              <button
                type="button"
                aria-disabled="true"
                aria-describedby="free-release-track-lock"
                title="Locked for this FREE Single release"
                onClick={addTrack}
                className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold grayscale transition focus:outline-none focus:ring-2"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)", color: "var(--text-soft)", boxShadow: "inset 0 1px 0 var(--glass-highlight)" }}
              >
                <span aria-hidden="true">🔒</span> Add another track
              </button>
              <span id="free-release-track-lock" role="tooltip" className="pointer-events-none absolute bottom-0 left-0 whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-semibold opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100" style={{ background: "var(--text)", color: "var(--bg)" }}>Locked for this FREE Single release</span>
            </div> : <button
                type="button"
                className="btn-outline pressable hover-lift max-w-max text-xs md:text-sm py-2 md:py-2.5 px-3 md:px-4"
                onClick={tracks.length >= 30 ? () => goToStep(0) : addTrack}
              >
                {tracks.length >= 30 ? "Maximum 30 tracks" : "+ Add another track"}
              </button>}
          </section>
        </section>) : null}
{entryStage === null ? (<section className={layoutStyles.sheetSection} data-release-section="4" id="release-section-4" aria-labelledby="release-section-4-title">
          <header className={layoutStyles.sheetHeading}><h2 id="release-section-4-title">Cover art</h2><p>The first impression of your release. Upload your artwork and check the requirements below.</p></header>
          <section
            className={clsx(
              "release-artwork-stage grid items-start gap-5 lg:grid-cols-[minmax(300px,0.85fr),minmax(0,1.15fr)]",
              stepMotion,
            )}
          >
            <div
              ref={
                registerField("artwork-upload") as (
                  node: HTMLDivElement | null,
                ) => void
              }
            >
              <ArtworkSquareDropzone
                minimalFeedback
                previewUrl={artworkPreview}
                fileName={artworkFile?.name}
                fileType={fileFormat(artworkFile)}
                dimensions={artworkDimensions}
                error={
                  showErrors && artworkIssue()
                    ? (artworkIssue()?.message ?? null)
                    : artworkError
                }
                onSelect={async (file) => {
                  await handleArtwork(file);
                }}
              />
              <ArtworkTextCheck
                source={artworkFile || artworkPreview}
                language={release.language}
                allowedNames={artworkAllowedNames}
                deferPopup={reviewOpen || finalConfirmationOpen || submitting || artistProfileVerification.open}
              />
            </div>
            <div
              className="artwork-requirements overflow-hidden"
              style={{
                borderColor: "var(--border)",
                background: "var(--card)",
                boxShadow: "0 18px 50px rgba(0,0,0,0.09)",
              }}
            >
              <div
                className="artwork-requirements-header flex items-start justify-between gap-4 border-b pb-5"
                style={{
                  borderColor: "var(--border)",
                  background:
                    "linear-gradient(135deg, color-mix(in srgb, var(--accent) 7%, var(--card)), var(--card))",
                }}
              >
                <div>
                  <h3
                    className="text-xl font-semibold"
                    style={{ color: "var(--text)" }}
                  >
                    Artwork requirements
                  </h3>
                </div>
                {artworkPreview && !artworkError ? (
                  <span
                    className="rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]"
                    style={{
                      borderColor: "rgba(34,197,94,0.38)",
                      background: "var(--success-soft)",
                      color: "var(--success)",
                    }}
                  >
                    Ready
                  </span>
                ) : null}
              </div>
              <div className="artwork-requirements-body pt-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ["Resolution", "Minimum 3000 × 3000 px"],
                    ["File format", "JPG / JPEG only"],
                    ["Aspect ratio", "Perfect square · 1:1"],
                    ["Content", "Clear, original, and store-safe"],
                  ].map(([label, detail]) => (
                    <div
                      key={label}
                      className="artwork-requirement-item border-b py-4"
                      style={{
                        borderColor: "var(--border)",
                        background: "var(--bg-soft)",
                      }}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                          style={{
                            background:
                              artworkPreview && !artworkError
                                ? "rgba(34,197,94,0.12)"
                                : "var(--card)",
                            color:
                              artworkPreview && !artworkError
                                ? "#22c55e"
                                : "var(--text-soft)",
                          }}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </span>
                        <div>
                          <p
                            className="text-xs font-semibold"
                            style={{ color: "var(--text)" }}
                          >
                            {label}
                          </p>
                          <p
                            className="mt-1 text-[11px] leading-5"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {detail}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  className={clsx("artwork-validation mt-5 border-t pt-5", !(artworkPreview && !artworkError) && "is-pending")}
                  style={{
                    borderColor:
                      artworkPreview && !artworkError
                        ? "rgba(34,197,94,0.35)"
                        : "color-mix(in srgb, var(--money) 40%, var(--border))",
                    background:
                      artworkPreview && !artworkError
                        ? "rgba(34,197,94,0.08)"
                        : "color-mix(in srgb, var(--money) 8%, var(--card))",
                  }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p
                        className="text-xs font-semibold"
                        style={{ color: "var(--text)" }}
                      >
                        {artworkPreview && !artworkError
                          ? "Artwork validation passed"
                          : "Upload artwork to validate"}
                      </p>
                      <p
                        className="mt-1 text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {artworkPreview && !artworkError
                          ? [artworkDimensions, fileFormat(artworkFile)]
                              .filter(Boolean)
                              .join(" · ") || "Existing artwork is ready"
                          : "We’ll check dimensions, format, aspect ratio, and excessive text."}
                      </p>
                    </div>
                    {artworkPreview && !artworkError ? (
                      <CheckCircle2
                        className="h-5 w-5 shrink-0"
                        style={{ color: "var(--success)" }}
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </section>) : null}
{entryStage === null ? (<section className={layoutStyles.sheetSection} data-release-section="2" id="release-section-2" aria-labelledby="release-section-2-title">
          <header className={layoutStyles.sheetHeading}><h2 id="release-section-2-title">Release information</h2><p>Give your release its identity, then choose when listeners can discover it.</p></header>

<section
            className={clsx(
              "release-metadata-stage grid gap-5 md:grid-cols-[1.1fr,0.9fr]",
              stepMotion,
            )}
          >
            {pendingPrefills.size > 0 ? <div ref={registerField("prefill-review")} className="md:col-span-2"><ReleasePrefillPanel suggestions={prefillSuggestions} pending={pendingPrefills} current={release} customLabelAllowed={customLabelAllowed} onResolve={resolvePrefill} onConfirmMatching={approveSafePrefills} hasError={validationErrorKeys.has("prefill-review")} /></div> : null}
            <div className="release-details-fields grid gap-5">
              {requiresReleaseTitle ? (
                <div>
                  <label
                    className="mb-2 block text-sm font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {correctionLabel(releaseType === "ep" ? "EP Name" : "Album Name", "release-title")}
                  </label>
                  <input
                    ref={registerField("release-title")}
                    className={fieldClass(
                      "release-title",
                      Boolean(
                        showErrors &&
                          releaseInfoIssue()?.key === "release-title",
                      ),
                    )}
                    value={release.releaseTitle}
                    onChange={(event) => {
                      clearCorrectionField("release-title");
                      setRelease((current) => ({
                        ...current,
                        releaseTitle: event.target.value,
                      }));
                    }}
                    placeholder={
                      releaseType === "ep"
                        ? "Enter EP name"
                        : "Enter album name"
                    }
                  />
                </div>
              ) : (
                <div className="border-b pb-5" style={{ borderColor: "var(--border)" }}>
                  <p className="text-base font-semibold" style={{ color: "var(--text)" }}>Single release</p>
                </div>
              )}
              <div>
                <label
                  className="mb-2 flex items-center gap-2 text-sm font-medium"
                  style={{ color: "var(--text-muted)" }}
                >
                  {correctionLabel("Label", "record-label")}
                  {!customLabelAllowed ? (
                    <button
                      type="button"
                      className="group relative inline-flex"
                      onClick={openSubscriptions}
                      aria-label="View subscription plans to unlock custom label names"
                      aria-haspopup="dialog"
                      title="Only available for Yearly+ Plan. Upgrade to use a custom label name."
                    >
                      <Crown className="h-4 w-4" style={{ color: "var(--warning)" }} />
                      <span
                        className="pointer-events-none absolute left-0 top-6 z-20 hidden w-64 rounded-xl border p-3 text-xs shadow-xl group-hover:block"
                        style={{
                          borderColor: "var(--border)",
                          background: "var(--bg-elevated)",
                          color: "var(--text-muted)",
                        }}
                      >
                        Only available for Yearly+ Plan. Upgrade to use a custom
                        label name.
                      </span>
                    </button>
                  ) : null}
                </label>
                <input
                  ref={registerField("record-label")}
                  disabled={!customLabelAllowed}
                  aria-describedby={!customLabelAllowed ? "record-label-plan-note" : undefined}
                  style={!customLabelAllowed ? { color: "color-mix(in srgb, var(--text) 64%, var(--bg))", WebkitTextFillColor: "color-mix(in srgb, var(--text) 64%, var(--bg))", opacity: 1, cursor: "not-allowed" } : undefined}
                  className={fieldClass(
                    "record-label",
                    Boolean(
                      showErrors && releaseInfoIssue()?.key === "record-label",
                    ),
                  )}
                  value={release.recordLabelName}
                  onChange={(event) => {
                    clearCorrectionField("record-label");
                    setRelease((current) => ({
                      ...current,
                      recordLabelName: event.target.value,
                    }));
                  }}
                  placeholder="HYMN Music or your imprint"
                />
                {!customLabelAllowed ? <p id="record-label-plan-note" className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>Custom label editing is available with Yearly+. <button type="button" onClick={openSubscriptions} aria-haspopup="dialog" className="underline underline-offset-4">View plans</button></p> : null}
              </div>
              <div
                ref={
                  registerField("genre-picker") as (
                    node: HTMLDivElement | null,
                  ) => void
                }
                className={clsx(showErrors && releaseInfoIssue()?.key === "genre-picker" ? "field-shake" : "")}
              >
                <label
                  className="mb-2 block text-sm font-medium"
                  style={{ color: "var(--text-muted)" }}
                >
                  {correctionLabel("Genre + subgenre", "genre-picker")}
                </label>
                <GenreSelector
                  genre={release.primaryGenre}
                  subgenre={release.secondaryGenre}
                  onChange={(genre, subgenre) => {
                    clearCorrectionField("genre-picker");
                    setRelease((current) => ({
                      ...current,
                      primaryGenre: genre,
                      secondaryGenre: subgenre,
                    }));
                  }}
                  error={Boolean(
                    showErrors && releaseInfoIssue()?.key === "genre-picker",
                  )}
                />
              </div>
              <div
                ref={
                  registerField("mood") as (node: HTMLDivElement | null) => void
                }
              >
                <label
                  className="mb-2 block text-sm font-medium"
                  style={{ color: "var(--text-muted)" }}
                >
                  {correctionLabel("Mood (optional)", "mood")}
                </label>
                <MoodSelector
                  value={release.mood}
                  error={Boolean(showErrors && releaseInfoIssue()?.key === "mood")}
                  onChange={(mood) => {
                    clearCorrectionField("mood");
                    setRelease((current) => ({ ...current, mood }));
                  }}
                />
              </div>
              <div
                ref={
                  registerField("language") as (
                    node: HTMLDivElement | null,
                  ) => void
                }
              >
                <SearchableSelect
                  label="Release language"
                  help={<LanguageFieldHelp />}
                  correctionRequired={correctionFieldActive("language")}
                  value={release.language}
                  options={languageOptions}
                  placeholder="Select release language"
                  invalid={Boolean(showErrors && releaseInfoIssue()?.key === "language")}
                  onChange={(value) => {
                    clearCorrectionField("language");
                    setRelease((current) => ({ ...current, language: value }));
                  }}
                />
              </div>
            </div>
            <div className="grid gap-5">
              <div className="border-t pt-5" style={{ borderColor: "var(--border)" }}>
                <div className="mb-4"><h3 className="text-lg font-semibold" style={{ color: "var(--text)" }}>Release timing</h3></div>
                {release.releasePreviouslyReleased ? <label className="mb-4 block text-sm" ref={registerField("original-release-date")}>
                  Original release date
                  <input type="date" className="field mt-2" value={release.originalReleaseDate} max={toDateInputValue(addDays(today, -1))} onChange={event => setRelease(current => ({ ...current, originalReleaseDate: event.target.value }))} />
                </label> : null}
                <div>
                <div className="release-timing-selector grid sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={release.releaseTiming === "quick_release"}
                    className="release-timing-option relative min-w-0 px-3 py-4 text-left"
                    onClick={() => {
                      clearCorrectionField("release-date");
                      setRelease((current) => ({
                        ...current,
                        releaseTiming: "quick_release",
                      }));
                    }}
                  >
                    <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold" style={{ color: "var(--text)" }}>As soon as possible</p><span className="release-timing-indicator" aria-hidden="true">{release.releaseTiming === "quick_release" ? <Check className="h-3.5 w-3.5" /> : null}</span></div>
                    <p
                      className="mt-2 text-xs leading-5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Your release will go live as soon as possible after approval. Availability varies by store.
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-pressed={release.releaseTiming === "schedule_release"}
                    className="release-timing-option relative min-w-0 px-3 py-4 text-left"
                    onClick={() => {
                      clearCorrectionField("release-date");
                      setRelease((current) => ({
                        ...current,
                        releaseTiming: "schedule_release",
                      }));
                    }}
                  >
                    <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold" style={{ color: "var(--text)" }}>Schedule a date</p><span className="release-timing-indicator" aria-hidden="true">{release.releaseTiming === "schedule_release" ? <Check className="h-3.5 w-3.5" /> : null}</span></div>
                    <p
                      className="mt-2 text-xs leading-5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Earliest available<br /><strong style={{ color: "var(--text)" }}>{minimumScheduledDate ? new Date(`${minimumScheduledDate}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Awaiting calendar update"}</strong>
                    </p>
                  </button>
                </div>
                {release.releaseTiming === "schedule_release" ? (
                  <div className="release-date-field mt-4">
                    {scheduledDateWasMoved ? <div className="mb-4 flex items-start gap-2 rounded-lg border p-3 text-sm leading-5" role="alert" style={{ borderColor: "var(--warning)", background: "var(--warning-soft)", color: "var(--text-muted)" }}><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--warning)" }} /><p>Your previous release date is now too close for delivery. We moved it to the earliest available date, <strong style={{ color: "var(--text)" }}>{minimumScheduledDate}</strong>. Choose a later date if that works better.</p></div> : null}
                    <label
                      className="mb-2 block text-sm font-medium"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {correctionLabel("Scheduled release date", "release-date")}
                    </label>
                    <ReleaseDateCalendar
                      inputRef={registerField("release-date")}
                      min={minimumScheduledDate}
                      value={release.scheduledReleaseDate}
                      preservedDate={amendmentMode ? initialRelease?.releaseDate?.slice(0,10) : undefined}
                      invalid={Boolean(showErrors && releaseInfoIssue()?.key === "release-date")}
                      onChange={(value) => {
                        clearCorrectionField("release-date");
                        setRelease((current) => ({ ...current, scheduledReleaseDate: value }));
                      }}
                    />
                  </div>
                ) : null}
                <p className="mt-4 text-xs leading-5" style={{ color: "var(--text-muted)" }}>
                  Estimated HYMN review: {queue?.averageApprovalTime && !/not available|n\/a/i.test(queue.averageApprovalTime) ? queue.averageApprovalTime : "24–48 hours"}. Delivery begins after approval. ASAP release dates also skip holiday breaks.
                </p>
                </div>
              </div>
            </div>
            <div className="release-save-defaults md:col-span-2">
              <div><p>Make the next release faster</p><span>Save artist, language, genre, label, and rights values as editable distribution defaults.</span></div>
              <span className="release-save-default-actions"><button type="button" onClick={saveCurrentReleaseDefaults} disabled={preferencesStatus === "saving"}>{preferencesStatus === "saving" ? "Saving…" : preferencesStatus === "saved" ? "Defaults saved ✓" : preferencesStatus === "error" ? "Try again" : "Use these for future releases"}</button><button type="button" onClick={clearReleaseDefaults} className="is-clear">Clear saved defaults</button></span>
            </div>
          </section>
        </section>) : null}
{entryStage === null ? (<section className={layoutStyles.sheetSection} data-release-section="5" id="release-section-5" aria-label="Rights and delivery">
<section className={clsx("release-rights-stage grid gap-5", stepMotion)}>
            <div id="release-content-ownership" className={layoutStyles.ownershipSection} ref={registerField("content-type")}>
              <ContentOwnershipChoice value={release.contentType} invalid={Boolean(showErrors && destinationsIssue()?.key === "content-type")} label={correctionLabel("Content Ownership", "content-type")} onChange={value => {
                clearCorrectionField("content-type", "ownership-rights");
                setRightsUploadError(null);
                setRelease(current => ({ ...current, contentType: value }));
              }} />
              {release.contentType ? <p className={layoutStyles.ownershipEligibility} role="status">{contentIdEligibility.reason}</p> : null}
            </div>
            {release.contentType ? <div className="release-ownership-support">
            <div className="rounded-xl border p-4 sm:p-5" style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: "var(--text-soft)" }}>Rights &amp; permissions</p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="grid gap-2 text-sm font-semibold">{correctionLabel("C-Line", "copyright-owner")}<input ref={registerField("copyright-owner")} className={fieldClass("copyright-owner", Boolean(showErrors && destinationsIssue()?.key === "copyright-owner"))} value={release.copyrightOwner} onChange={(event) => { clearCorrectionField("copyright-owner", "ownership-rights"); setRelease((current) => ({ ...current, copyrightOwner: event.target.value })); }} /><span className="text-xs font-normal" style={{ color: "var(--text-soft)" }}>Composition and release-metadata copyright owner.</span></label>
                <label className="grid gap-2 text-sm font-semibold">{correctionLabel("P-Line", "publishing-rights")}<input ref={registerField("publishing-rights")} className={fieldClass("publishing-rights", Boolean(showErrors && destinationsIssue()?.key === "publishing-rights"))} value={release.publishingRights} onChange={(event) => { clearCorrectionField("publishing-rights", "ownership-rights"); setRelease((current) => ({ ...current, publishingRights: event.target.value })); }} /><span className="text-xs font-normal" style={{ color: "var(--text-soft)" }}>Owner of the master sound recording.</span></label>
              </div>
              {false ? <details className="group mt-4 border-t pt-4" style={{ borderColor: "var(--border)" }} open={rightsDocumentationOpen} onToggle={(event) => setRightsDocumentationOpen(event.currentTarget.open)}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs font-semibold uppercase tracking-[0.14em] [&::-webkit-details-marker]:hidden" style={{ color: "var(--text-soft)" }}><span>Rights documentation <span className="normal-case font-normal">· Optional</span></span><ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
                <div className="pt-3"><p className="text-xs leading-5" style={{ color: "var(--text-muted)" }}>{release.contentType === "AI Generated" ? "Recommended: Attach your generation receipt, licence or supporting link to help reduce rights-review delays." : release.contentType === "Non-Exclusive Licensed" ? "Recommended: Attach your licence or agreement to help us verify your distribution rights faster." : "Optional: Attach an agreement or ownership document to help speed up review."}</p><label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed px-3 py-3 text-xs" style={{ borderColor: "var(--border)" }}><span className="flex items-center gap-2"><FileUp className="h-4 w-4" style={{ color: "var(--accent)" }} />{rightsUploadProgress != null ? <OperationProgressLabel active measured={rightsUploadProgress ?? undefined} /> : "Choose a PDF up to 10 MB"}</span><input className="sr-only" type="file" accept="application/pdf,.pdf" onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; try { setRightsUploadProgress(0); const releaseId = await ensureUploadDraft(); const url = await uploadPrivateAsset(file, "private_ownership_proof", { releaseId, onProgress: (loaded, total) => setRightsUploadProgress(Math.round((loaded / total) * 100)) }); setRelease((current) => ({ ...current, licenseReceiptUrl: url })); } catch (error) { setRightsUploadError(error instanceof Error ? error.message : "Could not upload rights document."); } finally { setRightsUploadProgress(null); event.target.value = ""; } }} /></label><AgreementCloudPicker disabled={rightsUploadProgress != null} onSelect={uploadCloudAgreement}/><label className="mt-3 block text-xs" style={{ color: "var(--text-muted)" }}>Document link<input type="url" maxLength={2048} placeholder="https://..." className="field mt-1" value={release.licenseReceiptUrl.startsWith("http") ? release.licenseReceiptUrl : ""} onChange={event => setRelease(current => ({ ...current, licenseReceiptUrl: event.target.value }))} /></label>{release.licenseReceiptUrl && !release.licenseReceiptUrl.startsWith("http") ? <p className="mt-2 text-xs" style={{ color: "var(--success)" }}>Rights document attached · <button type="button" onClick={() => setRelease(current => ({ ...current, licenseReceiptUrl: "" }))}>Remove</button></p> : null}{rightsUploadError ? <p className="mt-2 text-xs" style={{ color: "var(--danger)" }}>{rightsUploadError}</p> : null}</div>
              </details> : null}
              <AgreementEvidenceLayout ai={requiresAiProof} hasUpload={requiresAiProof||requiresLicenceProof}>
              {(requiresAiProof || requiresLicenceProof) ? <section ref={registerField("rights-document") as (node: HTMLElement | null) => void} className="mt-4 border-t pt-4" style={{ borderColor: "var(--border)" }}>
                <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--text-soft)" }}>{requiresAiProof ? "AI-generated content" : "Licence agreement"}</p><p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>{requiresAiProof ? "Generation receipt and original track/project link are required for distribution." : "HYMN requires your licence or beat agreement for non-exclusive content."}</p></div><span className="text-[10px] font-semibold uppercase" style={{ color: "var(--danger)" }}>Required</span></div>
                {requiresAiProof ? <p className="mt-3 text-xs font-semibold">AI tool receipt / licence PDF</p> : null}<label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed px-3 py-3 text-xs" style={{ borderColor: "var(--border)" }}><span className="flex items-center gap-2"><FileUp className="h-4 w-4" style={{ color: "var(--accent)" }} />{rightsUploadProgress != null ? <OperationProgressLabel active measured={rightsUploadProgress ?? undefined} /> : requiresAiProof ? "Drop generation receipt PDF or browse" : "Drop licence agreement PDF or browse"}</span><span style={{ color: "var(--text-soft)" }}>PDF · Max 10 MB</span><input className="sr-only" type="file" accept="application/pdf" onChange={async (event) => { const file = event.target.files?.[0]; if (file) await uploadRequiredRightsProof(file); event.target.value = ""; }} /></label>
                <AgreementCloudPicker disabled={rightsUploadProgress != null} onSelect={uploadCloudAgreement}/>
                {requiresAiProof ? <p className="mt-2 text-xs" style={{color:"var(--text-muted)"}}>Cloud agreements are supporting evidence; your original AI tool receipt remains required.{release.licenseReceiptUrl ? <> Supporting agreement attached. <button type="button" onClick={()=>setRelease(current=>({...current,licenseReceiptUrl:""}))}>Remove supporting agreement</button></> : null}</p> : null}
                {(requiresAiProof ? release.sunoReceiptUrl : release.licenseReceiptUrl) ? <div className="mt-2 flex items-center justify-between text-xs" style={{ color: "var(--success)" }}><span>PDF attached and ready for HYMN.</span><button type="button" onClick={() => setRelease((current) => requiresAiProof ? { ...current, sunoReceiptUrl: "" } : { ...current, licenseReceiptUrl: "" })}>Remove</button></div> : null}
                {requiresAiProof ? <label className="mt-3 block text-xs font-semibold" style={{ color: "var(--text-muted)" }}>Track / project link<input ref={registerField("ai-generation-link")} type="url" placeholder="https://..." className="field mt-1" value={release.sunoLink} onChange={(event) => setRelease((current) => ({ ...current, sunoLink: event.target.value }))} /></label> : null}
                {rightsUploadError ? <p className="mt-2 text-xs" style={{ color: "var(--danger)" }}>{rightsUploadError}</p> : null}
              </section> : null}
              </AgreementEvidenceLayout>
              <div ref={registerField("legal-checks")} className="mt-5 border-t pt-5" style={{ borderColor: "var(--border)" }}>
                <p className="font-semibold">Release rights and permissions</p>
                <p className="mt-3 text-sm leading-6" style={{ color: "var(--text-muted)" }}>I own or control the rights to this recording and artwork, have permission from all contributors, and have supplied accurate metadata that complies with destination rules. Infringing or fraudulent submissions may lead to removal and account restrictions.</p>
                <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm font-semibold"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={legalComplete} onChange={event => setReleaseRightsConfirmed(event.target.checked)} /><span>I confirm the rights, permissions and accuracy of this release.</span></label>
              </div>
            </div>
            </div> : null}
          </section>
          <section className={clsx("release-delivery-stage grid gap-6", stepMotion)}>
            <StepIntro title="Delivery & stores" />
            <div className={layoutStyles.deliveryGrid}>
              <div className={layoutStyles.deliveryStores}><div
                  ref={
                    registerField("store-selection") as (
                      node: HTMLDivElement | null,
                    ) => void
                  }
                  className={clsx(
                    "rounded-[1.5rem] border p-5",
                    showErrors && destinationsIssue()?.key === "store-selection"
                      ? "field-shake"
                      : "",
                  )}
                  style={{
                    borderColor: "var(--border)",
                    background: "var(--bg-soft)",
                  }}
                >
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: "var(--border)" }}>
                    <div>
                      <h3
                        className="mt-1 text-xl font-semibold tracking-[-.025em]"
                        style={{ color: "var(--text)" }}
                      >
                        Music store preferences
                      </h3>
                    </div>
                  </div>
                  <IncludedStores selected={platforms} onChange={(next) => {
                    setPlatforms(next);
                    if (!next.includes("YouTube Music")) {
                      setYoutubeContentIdEnabled(false);
                      setYoutubeContentIdChannelUrl("");
                    }
                  }} />
                </div></div>
              <div className={layoutStyles.deliveryOptions}><div
                  ref={
                    registerField("social-confirmation") as (
                      node: HTMLDivElement | null,
                    ) => void
                  }
                  className={clsx(
                    "rounded-[1.5rem] border p-5",
                    showErrors &&
                      destinationsIssue()?.key === "social-confirmation"
                      ? "field-shake"
                      : "",
                  )}
                  style={{
                    borderColor: "var(--border)",
                    background: "var(--bg-soft)",
                  }}
                >
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: "var(--border)" }}>
                    <div>
                      <h3
                        className="mt-1 text-xl font-semibold tracking-[-.025em]"
                        style={{ color: "var(--text)" }}
                      >
                        Social platforms & fingerprinting
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={socialCorrectionLocked || !contentIdEligibility.eligible}
                      className="group inline-flex min-h-10 items-center gap-3 border-0 bg-transparent px-0 py-2 text-left text-xs font-semibold transition"
                      style={{ color: socialConsentAccepted && contentIdEligibility.eligible ? "var(--text)" : "var(--text-muted)" }}
                      onClick={() => {
                        if (socialConsentAccepted) {
                          setSocialConsentAccepted(false);
                          setPlatforms((current) =>
                            current.filter(
                              (item) =>
                                !socialPlatforms.some(
                                  (platform) => platform.name === item,
                                ),
                            ),
                          );
                          setYoutubeContentIdEnabled(false);
                          setYoutubeContentIdChannelUrl("");
                          setMonetisationClauses(
                            createMonetisationClauseState(),
                          );
                        } else {
                          setMonetisationModalOpen(true);
                        }
                      }}
                      aria-pressed={socialConsentAccepted}
                      aria-describedby={!contentIdEligibility.eligible ? "ugc-ownership-eligibility" : undefined}
                    >
                      <span>Monetisation</span>
                      <span
                        className="relative inline-flex h-5 w-9 items-center rounded-full border transition duration-200 group-hover:border-[var(--text-soft)]"
                        style={
                          socialConsentAccepted
                            ? {
                                borderColor: "#16a34a",
                                background: "var(--bg-soft)",
                                boxShadow: "0 0 0 1px rgba(34,197,94,0.08)",
                              }
                            : {
                                borderColor: "var(--border)",
                                background: "var(--bg-soft)",
                              }
                        }
                      >
                        <span
                          className="inline-block h-3.5 w-3.5 rounded-full shadow-sm transition-transform duration-200"
                          style={{
                            background: socialConsentAccepted
                              ? "#ffffff"
                              : "var(--text-muted)",
                            transform: socialConsentAccepted
                              ? "translateX(17px)"
                              : "translateX(3px)",
                          }}
                        />
                      </span>
                    </button>
                  </div>

                  {!contentIdEligibility.eligible ? <aside id="ugc-ownership-eligibility" className={layoutStyles.ugcEligibility}>
                    <strong>{release.contentType ? `${release.contentType === "AI Generated" ? "AI-generated" : "Non-exclusively licensed"} recordings are not eligible` : "Choose content ownership first"}</strong>
                    <p>{release.contentType ? `Your release is marked as ${release.contentType === "AI Generated" ? "AI-generated" : "non-exclusively licensed"}, so these social stores and fingerprinting options are unavailable through HYMN. These delivery options require original or exclusively licensed recordings to meet rights and fingerprinting eligibility requirements.` : "Select your recording’s ownership above to check eligibility for social stores and fingerprinting."}</p>
                    <a href="#release-content-ownership">Review content ownership</a>
                  </aside> : null}
                  <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Social platform selection" aria-describedby={!contentIdEligibility.eligible ? "ugc-ownership-eligibility" : undefined}>
                    {socialPlatforms.map((platform) => (
                      <StoreChoice key={platform.name} name={platform.name}
                        checked={platforms.includes(platform.name)}
                        disabled={socialCorrectionLocked || !socialConsentAccepted || !contentIdEligibility.eligible}
                        onChange={() => togglePlatform(platform.name, "social")} />
                    ))}
                  </div>
                </div>
                  {socialCorrectionLocked && initialRelease ? <CorrectionStoreNotice releaseId={initialRelease.id}/> : null}
                  <div className={layoutStyles.deliveryTerritories}><div>
                  <div
                    ref={
                      registerField("country-selector") as (
                        node: HTMLDivElement | null,
                      ) => void
                    }
                    className="rounded-[1.5rem] border p-5"
                    style={{
                      borderColor: "var(--border)",
                      background: "var(--bg-soft)",
                    }}
                  >
                    <label
                      className="mb-2 block text-sm font-medium"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Delivery territories
                    </label>
                    <CountrySelector
                      selected={release.selectedCountries}
                      onChange={(countries) =>
                        setRelease((current) => ({
                          ...current,
                          selectedCountries: countries,
                        }))
                      }
                      showError={Boolean(
                        showErrors &&
                          destinationsIssue()?.key === "country-selector",
                      )}
                      registerField={
                        registerField("country-selector-button") as (
                          node: HTMLButtonElement | null,
                        ) => void
                      }
                      shaking={
                        shakingField === "country-selector" ||
                        shakingField === "country-selector-button"
                      }
                    />
                  </div>
                  </div></div>
                </div>
            </div>
          </section>
        </section>) : null}</div>
        {entryStage === 0 ? <div className={layoutStyles.entryActions}><button type="button" onClick={continueFromMusic} aria-label={audioComplete ? "Continue to release information" : "Skip for now"} disabled={tracks.some(track => track.audioUploadStatus === "uploading") || replacingAudioCount > 0}>{audioComplete ? "Continue" : "Skip for now"}<ArrowRight size={16}/></button></div> : null}
            <div className={layoutStyles.sheetDraftAction}>
          {entryStage === null ? <button type="button" onClick={enterReviewMode} disabled={submitting} className={layoutStyles.sheetReviewAction}>Review release <ArrowRight size={16} aria-hidden="true" /></button> : null}
        </div>
        <ReleaseFieldErrors issues={validationIssues} shown={validationErrorKeys} fields={fieldRefs}/>
        {status ? (
          <p
            className="text-xs md:text-sm"
            style={{ color: "var(--text-muted)" }}
            role="alert"
            aria-live="assertive"
            tabIndex={-1}
          >
            {customerMessage(status)}
          </p>
        ) : null}
        </div>
      </form>
      <MissingReleaseDetailsDialog details={missingDetails} onClose={() => setMissingDetails([])} onFix={detail => { setMissingDetails([]); setReviewOpen(false); if (detail.artistName) { setServerArtistCorrectionName(detail.artistName); setArtistCorrectionOpen(true); } else { triggerFieldFocus(detail); } }} />
      {artistCorrectionOpen && serverArtistCorrectionName ? <ArtistCardCorrectionDialog creditedArtist={serverArtistCorrectionName} onClose={() => { setArtistCorrectionOpen(false); setReviewOpen(entryStage === null); }} onSaved={profile => { setKnownProfiles(current => ({ ...current, [profile.id]: profile })); setArtistCorrectionOpen(false); setServerArtistCorrectionName(null); setStatus(null); setReviewConfirmed(false); setReviewOpen(entryStage === null); }} /> : null}
      <ReleaseReviewDialog open={reviewOpen && !finalConfirmationOpen && !submitting && !artistCorrectionOpen && missingDetails.length === 0} onClose={() => { setReviewOpen(false); setStep(lastSheetStage.current); }} actions={
            <div
              className="review-submit-bar sticky bottom-3 z-20 grid gap-3 py-3 backdrop-blur-xl sm:grid-cols-[auto,1fr,auto]"
              style={{
                borderColor: "var(--border)",
                background: "color-mix(in srgb, var(--card) 90%, transparent)",
              }}
            >
              <button
                type="button"
                disabled={submitting}
                onClick={() => goToStep(5)}
                className="release-footer-action is-muted w-full sm:w-auto"
              >
                ← Back to release
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={saveDraftRelease}
                hidden={!canSaveWorkingDraft}
                style={!canSaveWorkingDraft ? { display: "none" } : undefined}
                className="release-footer-action is-draft w-full sm:ml-auto sm:w-auto"
              >
                Save draft
              </button>
              <button data-conversion-checkout="distribution"
                type="submit" form="release-distribution-form"
                disabled={submitting || draftConflict || !legalComplete || validationIssues.length > 0}
                className={clsx("release-footer-action is-primary w-full disabled:opacity-60 sm:w-auto", distributionCheckoutAmount === 0 && "is-free-release")}
              >
                {submitting
                  ? "Processing…"
                  : isPaidReleaseResubmission
                    ? amendmentMode ? "Submit amendment" : "Submit corrections →"
                  : subscriptionCovered && youtubeContentIdAddOnAmount === 0
                    ? "Confirm & Submit Release →"
                    : distributionCheckoutAmount === 0
                      ? "Submit your release →"
                      : `Continue to Checkout · Rs ${distributionCheckoutAmount.toLocaleString("en-IN")} →`}
              </button>
            </div>
      }>
        <section className="release-review-stage release-record-review">
            {status ? <div role="alert" className="mb-4 rounded-xl border p-4" style={{ borderColor: 'var(--danger)', color: 'var(--text)' }}><p>{customerMessage(status)}</p>{serverArtistCorrectionName ? <button type="button" className="btn-outline mt-3" onClick={() => { setReviewOpen(false); setArtistCorrectionOpen(true); }}>Edit artist profiles</button> : null}</div> : null}
            <header className="record-review-heading"><div><p>YOUR NEXT RELEASE</p><h2>Check your release</h2><p className="record-review-intro">Your artwork, music and details, together in one final look.</p></div><span>{validationIssues.length === 0 ? "Ready for review" : `${validationIssues.length} items to finish`}</span></header>
            <article className="record-review-card">
              <div className="record-review-cover">{artworkPreview ? <img src={artworkPreview} alt={`${displayedReleaseTitle} artwork`} /> : <Disc3 aria-label="Artwork missing" />}</div>
              <div className="record-review-identity"><p>{releaseType.toUpperCase()} · {tracks.length} {tracks.length === 1 ? "TRACK" : "TRACKS"}</p><h3>{displayedReleaseTitle}</h3><span>{primaryArtistName || "Primary artist missing"}</span><dl><div><dt>{releaseDateSummaryTitle}</dt><dd>{releaseDateSummaryValue}</dd></div><div><dt>Label</dt><dd>{release.recordLabelName || "Not provided"}</dd></div></dl><button type="button" onClick={() => goToStep(4)}>Edit artwork →</button></div>
            </article>
            <section className="record-review-ownership" aria-label="Content ownership summary">
              <header><h3>Content Ownership</h3><button type="button" onClick={() => { goToStep(5); window.setTimeout(() => fieldRefs.current["content-type"]?.scrollIntoView({ behavior: "smooth", block: "center" }), 0); }}>Edit ownership</button></header>
              <strong>{release.contentType || "Not selected"}</strong>
              <p>{contentIdEligibility.reason}</p>
            </section>
            <section className="record-review-tracks"><header><h3>The music</h3><button type="button" onClick={() => goToStep(3)}>Edit tracks & credits →</button></header>{tracks.map((track,index) => <div className="record-review-track" key={track.id}><span className="record-track-number">{String(index+1).padStart(2,"0")}</span><div><AudioWaveform src={track.existingAudioUrl || track.audioPreviewUrl} title={track.trackTitle || "Untitled track"} subtitle={[namesFor(track.primaryArtistIds) || track.primaryArtistQuery,track.duration,track.explicitContent ? "Explicit" : "Clean"].filter(Boolean).join(" · ")} compact /><div className="record-track-credits"><span><b>Songwriters</b> {track.songwriters.map(entry => entry.legalName || entry.artistName).filter(Boolean).join(", ") || "Not provided"}</span><span><b>Composers</b> {track.composers.map(entry => entry.legalName || entry.artistName).filter(Boolean).join(", ") || "Not provided"}</span><span><b>Producers</b> {track.producers.map(entry => entry.artistName || entry.legalName).filter(Boolean).join(", ") || "Not provided"}</span></div></div></div>)}</section>
            <div className="record-review-details">{[
              {title:"Release details",stage:2,rows:[["Genre",release.primaryGenre],["Subgenre",release.secondaryGenre],["Language",release.language],["Mood",release.mood]]},
              {title:"Rights & ownership",stage:5,rows:[["Copyright",release.copyrightOwner],["Recording rights",release.publishingRights],["Rights proof",(requiresAiProof ? release.sunoReceiptUrl : release.licenseReceiptUrl) ? "Attached" : "Not attached"]]},
              {title:"Delivery",stage:5,rows:[["Platforms",storeSelections.join(", ")],["Territories",territoryValue],...(contentIdAccessStatus === "approved" && youtubeContentIdEnabled ? [["Existing Content ID access","Enabled"]] : []),["Social monetisation",socialConsentAccepted ? "Enabled" : "Off"]]}
            ].map(group => <section key={group.title}><header><h3>{group.title}</h3><button type="button" onClick={() => goToStep(group.stage)}>Edit →</button></header><dl>{group.rows.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value || "Not provided"}</dd></div>)}</dl></section>)}</div>
            {validationIssues.length > 0 ? <section className="record-review-issues"><h3>A few details need your attention</h3>{validationIssues.map(issue => <button type="button" key={`${issue.key}-${issue.trackIndex}`} onClick={() => triggerFieldFocus(issue)}><span>{customerMessage(issue.message)}</span><span aria-hidden="true">→</span></button>)}</section> : <p className="record-review-ready"><CheckCircle2 size={18} /> All required release details are complete.</p>}
                  {isPaidReleaseResubmission ? <section className="payment-summary p-5 md:p-7"><h3 className="text-lg font-semibold">No additional payment</h3><p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Your existing release entitlement covers these corrections. Submit the updated release for review.</p></section> : subscriptionCovered && youtubeContentIdAddOnAmount > 0 ? <section className="payment-summary p-5 md:p-7"><h3 className="text-lg font-semibold">Content ID access request</h3><p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>Your plan covers the release distribution. Pay ₹{youtubeContentIdAddOnAmount.toLocaleString("en-IN")} once for account-wide Content ID access; it remains off during HYMN’s review.</p><div className="payment-total mt-4 flex items-end justify-between border-t pt-4" style={{ borderColor: "var(--border)" }}><span className="font-semibold">Due today</span><span className="text-2xl font-semibold" style={{ color: "var(--accent)" }}>₹{distributionCheckoutAmount.toLocaleString("en-IN")}</span></div></section> : !subscriptionCovered ? <section className="payment-summary p-5 md:p-7">
                    <div className="flex items-end justify-between gap-4 border-b pb-4" style={{ borderColor: "var(--border)" }}>
                      <h3 className="text-lg font-semibold">Payment summary</h3>
                      <span className="text-[10px] uppercase tracking-[0.16em]" style={{ color: "var(--text-soft)" }}>Invoice</span>
                    </div>
                    <div className="payment-lines text-sm">
                      {[
                        ["Plan", currentPlan.title],
                        [
                          "Release fee",
                          `Rs ${distributionBaseAmount.toLocaleString("en-IN")}`,
                        ],
                        ...(trackPricingQuote.discountAmount > 0
                          ? [
                              [
                                "Discount",
                                `-Rs ${trackPricingQuote.discountAmount.toLocaleString("en-IN")}`,
                              ],
                            ]
                          : []),
                        ...(firstReleaseDiscount > 0
                          ? [["First Release Offer", `-Rs ${firstReleaseDiscount.toLocaleString("en-IN")}`]]
                          : []),
                        ...(ugcAddOnAmount > 0
                          ? [
                              [
                                "UGC add-on",
                                `Rs ${ugcAddOnAmount.toLocaleString("en-IN")}`,
                              ],
                            ]
                          : []),
                        ...(youtubeContentIdAddOnAmount > 0
                          ? [["Content ID access request", `Rs ${youtubeContentIdAddOnAmount.toLocaleString("en-IN")}`]]
                          : []),
                        ...(hymnCreditsApplied > 0 ? [["HYMN credits", `-Rs ${hymnCreditsApplied.toLocaleString("en-IN")}`]] : []),
                        ["Payment status", distributionCheckoutAmount === 0 ? "No Razorpay payment required" : "Pending"],
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          className={clsx("payment-line flex items-center justify-between gap-4", label === "Discount" && "is-discount", label === "Payment status" && "is-status")}
                        >
                          <span className="review-label" style={{ color: "var(--text-muted)" }}>
                            {label}
                          </span>
                          <span className="review-value">{value}</span>
                        </div>
                      ))}
                    </div>
                    {selectedPlan === "one_time" && finalDistributionAmount > 0 && hymnCreditBalance > 0 ? (
                      <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 rounded-xl border px-4 py-3" style={{ borderColor: useHymnCredits ? "var(--accent)" : "var(--border)", background: useHymnCredits ? "color-mix(in srgb,var(--accent) 8%,var(--card))" : "var(--bg-soft)" }}>
                        <span className="grid gap-1"><strong className="text-sm">Use HYMN credits</strong><span className="text-xs" style={{ color: "var(--text-muted)" }}>Available balance: Rs {hymnCreditBalance.toLocaleString("en-IN")}</span></span>
                        <input type="checkbox" checked={useHymnCredits} onChange={(event) => setUseHymnCredits(event.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
                      </label>
                    ) : null}
                    <div
                      className="payment-total flex items-end justify-between border-t pt-5"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <span className="font-semibold">Total payable</span>
                      <span
                        className="text-2xl font-semibold"
                        style={{ color: "var(--accent)" }}
                      >
                        {distributionCheckoutAmount === 0 ? (firstReleaseDiscount > 0 ? "FREE" : "CREDITS") : `Rs ${distributionCheckoutAmount.toLocaleString("en-IN")}`}
                      </span>
                    </div>
                  </section> : null}


            <div className="record-review-payment"><span>{isPaidReleaseResubmission ? "Corrections to your existing release" : subscriptionCovered && youtubeContentIdAddOnAmount === 0 ? "Covered by your plan" : subscriptionCovered ? "Content ID access request" : "Total payable"}</span><strong>{isPaidReleaseResubmission || (subscriptionCovered && youtubeContentIdAddOnAmount === 0) ? "No additional payment" : distributionCheckoutAmount === 0 ? "₹0" : `₹${distributionCheckoutAmount.toLocaleString("en-IN")}`}</strong></div>

          </section>
      </ReleaseReviewDialog>
      <MonetisationConsentModal
        open={monetisationModalOpen}
        onClose={() => setMonetisationModalOpen(false)}
        onConfirm={() => {
          setSocialConsentAccepted(true);
          setMonetisationModalOpen(false);
        }}
        value={monetisationClauses}
        onChange={setMonetisationClauses}
      />
      <ContributorsModal
        state={contributorsModal}
        onClose={closeContributors}
        onSave={(value) => {
          if (contributorsModal.trackIndex == null) return;
          if (value.applyToAllTracks) {
            setTracks((current) => current.map((track) => ({ ...track, songwriters: value.songwriters.map((entry) => ({ ...entry })), composers: value.composers.map((entry) => ({ ...entry })), producers: value.producers.map((entry) => ({ ...entry })) })));
          } else updateTrack(contributorsModal.trackIndex, value);
          closeContributors();
        }}
        createContributor={createContributor}
        contributorsValid={contributorsValid}
        producersValid={producersValid}
      />
    </>
  );
}

// vercel trigger

// vercel trigger
// vercel trigger 4
// vercel trigger 6
// vercel trigger 7
// vercel trigger 9

// vercel trigger 11

// vercel trigger 12

// vercel trigger 14
