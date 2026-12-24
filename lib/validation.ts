import { beatBuyerDetailsSchema } from "./beat-buyer-details";
import { z } from "zod";
import { beatSpecialTermsSchema } from "./beat-special-terms";
import { BEAT_KEYS, normalizeBeatKey, normalizeBeatMoods, splitBeatMoods } from '@/lib/beat-metadata';
import { getContentIdEligibility } from "@/lib/content-id-eligibility";
import { normalizeReleaseText, safeReleaseText, parseReleaseDate, validIsrc, validReleaseBarcode } from "@/lib/release-input-rules";
import { isDistributionChannel } from "@/lib/distribution-capabilities";
import { releaseDateRestriction } from "@/lib/release-holidays";

const releaseText = z.string().transform(normalizeReleaseText).pipe(z.string().min(1).max(300).refine(safeReleaseText, "Use plain text without control characters or HTML."));

export const googleAuthSchema = z.object({
  credential: z.string().min(1),
  referralCode: z.string().optional(),
  expectedRole: z.enum(["customer", "producer"]).optional(),
  loginContext: z.enum(["admin"]).optional()
});

export const mockLoginSchema = z.object({
  role: z.enum(["customer", "producer"])
});

export const contactSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  serviceInterest: z.string().optional(),
  message: z.string().min(10)
});

export const partnershipLeadSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  company: z.string().optional(),
  collaborationType: z.string().min(2),
  message: z.string().min(10)
});

export const producerApplicationSchema = z.object({
  artistName: z.string().min(2),
  genreFocus: z.string().min(2),
  beatCatalogSize: z.coerce.number().int().min(1),
  experience: z.string().min(10),
  links: z.string().min(3),
  message: z.string().min(10),
  instagram: z.string().optional(),
  youtube: z.string().optional(),
  soundcloud: z.string().optional(),
  spotify: z.string().optional(),
  pricing: z.string().optional(),
  sampleBeats: z.array(z.string()).optional(),
  yearsExperience: z.coerce.number().int().min(0).optional(),
  bio: z.string().optional()
});

export const producerApplicationReviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  reviewNote: z.string().optional()
});

export const userRoleUpdateSchema = z.object({
  role: z.enum(["customer", "producer"])
});

const spotifyArtistUrlPattern = /^(?:https?:\/\/)?open\.spotify\.com\/artist\/[A-Za-z0-9]+(?:[/?#].*)?$|^spotify:artist:[A-Za-z0-9]+$/i;
export const instagramProfilePattern = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/[A-Za-z0-9._]+\/?(?:[?#].*)?$|^@[A-Za-z0-9._]+$/i;
const appleArtistUrlPattern = /^(?:https?:\/\/)?music\.apple\.com\/[a-z]{2}\/artist\/[^/]+\/\d+(?:[/?#].*)?$/i;

const artistProfileFields = z.object({
  name: z.string().trim().min(1).max(150),
  hasLiveMusic: z.boolean().optional().default(true),
  spotifyUrl: z.string().trim().optional().or(z.literal("")).refine((value) => !value || spotifyArtistUrlPattern.test(value.trim()), { message: "Please paste a valid Spotify artist profile link." }),
  appleUrl: z.string().trim().optional().or(z.literal("")).refine((value) => !value || appleArtistUrlPattern.test(value.trim()), { message: "Please paste a valid Apple Music artist profile link." }),
  instagramUrl: z.string().trim().optional().refine((value) => !value || instagramProfilePattern.test(value), { message: "Please enter a valid Instagram profile link." }),
  youtubeUrl: z.string().url().optional().or(z.literal("")),
  spotifyArtistId: z.string().optional(),
  appleArtistId: z.string().optional(),
  imageUrl: z.string().optional(),
  followers: z.number().int().nonnegative().nullable().optional(),
  confirmedSpotifyName: z.string().optional(),
  isProducer: z.boolean().optional().default(false),
  producerArtistName: z.string().trim().max(150).optional(),
  producerLegalName: z.string().trim().max(150).optional()
});

function requireExistingArtistStoreLink(value: { hasLiveMusic?: boolean; spotifyUrl?: string; appleUrl?: string; instagramUrl?: string }, context: z.RefinementCtx) {
  if (value.hasLiveMusic !== false) {
    const spotifyValue = value.spotifyUrl?.trim() ?? "";
    const appleValue = value.appleUrl?.trim() ?? "";
    if (!spotifyValue && !appleValue) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["spotifyUrl"], message: "Add at least one store link for an artist that already has music live in stores." });
    }
  }
}

function requireProducerArtistName(value: { isProducer?: boolean; producerArtistName?: string; name?: string }, context: z.RefinementCtx) {
  const artistName = value.producerArtistName === undefined ? value.name?.trim() : value.producerArtistName.trim();
  if (value.isProducer && !artistName) context.addIssue({ code: z.ZodIssueCode.custom, path: ["producerArtistName"], message: "Producer artist name is required." });
}

export const artistProfileCreateSchema = artistProfileFields.superRefine(requireExistingArtistStoreLink).superRefine(requireProducerArtistName);

export const spotifySearchSchema = z.object({ q: z.string().min(1) });
export const spotifyResolveSchema = z.object({ spotifyUrl: z.string().min(1) });

export const orderItemSchema = z.object({
  beatId: z.number().int().positive(),
  licenseType: z.enum(["mp3", "wav", "stems", "exclusive", "general", "basic", "premium"]),
  price: z.number().positive()
});

export const paymentCreateSchema = z.object({ items: z.array(orderItemSchema).min(1), buyerDetails:beatBuyerDetailsSchema });
export const paymentVerifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
  items: z.array(orderItemSchema).min(1)
});

// PATCH must preserve omitted flags. Zod 4 applies nested defaults even when
// fields are optional, so the creation defaults must not enter this schema.
export const artistProfileUpdateSchema = artistProfileFields.partial().extend({ hasLiveMusic: z.boolean().optional(), isProducer: z.boolean().optional() }).superRefine(requireProducerArtistName);

export function normalizeInstagramUrl(value: string) {
  const normalized = value.trim();
  if (!normalized) return "";
  if (normalized.startsWith("@")) return `https://instagram.com/${normalized.slice(1)}`;
  if (!/^https?:\/\//i.test(normalized)) return `https://${normalized}`;
  return normalized;
}

export const checkoutItemSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("beat"),
    beatId: z.number().int().positive(),
    licenseType: z.enum(["mp3", "wav", "stems", "exclusive", "general", "basic", "premium"])
  }),
  z.object({
    type: z.literal("distribution"),
    plan: z.enum(["one_time", "half_yearly", "yearly", "yearly_plus"]),
    trackCount: z.number().int().min(1).max(100).default(1),
    platforms: z.array(z.string().min(1).refine(isDistributionChannel, "Choose a supported distribution channel.")).default(["Spotify", "Apple Music"]),
    youtubeContentIdEnabled: z.boolean().optional(),
    extraArtistSlots: z.number().int().min(0).max(500).default(0)
  })
]);

export const checkoutQuoteSchema = z.object({
  items: z.array(checkoutItemSchema).min(1),
  couponCode: z.string().trim().max(64).optional(),
  useReferralCredits: z.boolean().default(false)
});

export const checkoutCreateOrderSchema = checkoutQuoteSchema.extend({buyerDetails:beatBuyerDetailsSchema.optional()}).refine(value=>!value.items.some(item=>item.type==="beat")||Boolean(value.buyerDetails),{message:"Complete your licence details before payment.",path:["buyerDetails"]});

export const checkoutVerifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1)
});

export const referralTrackSchema = z.object({
  referralCode: z.string().trim().min(2).max(64)
});

const contributorSchema = z.object({
  role: z.enum(["songwriter", "composer", "producer"]),
  partyId: z.number().int().positive().optional(),
  clientReference: z.string().trim().min(1).max(100).optional(),
  legalName: z.string().default(""),
  artistName: z.string().optional(),
  ipi: z.string().optional(),
  iprsMember: z.boolean().optional(),
  instagramUrl: z.string().optional(),
  xUrl: z.string().optional()
}).superRefine((contributor, context) => {
  if (contributor.role === "producer") {
    if (!contributor.artistName?.trim()) context.addIssue({ code: z.ZodIssueCode.custom, path: ["artistName"], message: "Producer artist name is required." });
    return;
  }
  if (!contributor.legalName.trim()) context.addIssue({ code: z.ZodIssueCode.custom, path: ["legalName"], message: "Contributor legal name is required." });
});

export const distributionTrackSchema = z.object({
  trackTitle: z.string().trim().min(1, "Enter a title for every track.").max(300).refine(safeReleaseText, "Use plain text without control characters or HTML.").refine(
    (value) => !/^(?:track\s*\d+|untitled(?:\s+(?:track|single|release))?)$/i.test(value),
    "Replace the placeholder with the actual track title.",
  ),
  version: z.string().optional(),
  language: z.string().trim().optional(),
  lyrics: z.string().optional(),
  trackNumber: z.number().int().min(1),
  primaryArtist: releaseText,
  featuredArtists: z.string().optional(),
  additionalPrimaryArtists: z.string().optional(),
  songwriters: z.string().min(1),
  composers: z.string().min(1),
  producers: z.string().min(1),
  contributors: z.array(contributorSchema).optional(),
  isrc: z.string().trim().toUpperCase().refine(value => !value || validIsrc(value), "Enter a 12-character ISRC without spaces or hyphens.").optional(),
  isCover: z.boolean(),
  originalArtist: z.string().optional(),
  originalTrackLink: z.string().optional(),
  coverLicenseConfirmed: z.boolean(),
  coverLicenseFileKey: z.string().optional(),
  existingCoverLicenseConfirmed: z.boolean().optional(),
  uploadedCoverLicenseUrl: z.string().optional(),
  audioFileKey: z.string().min(1),
  existingAudioUrl: z.string().optional(),
  audioAssetId: z.number().int().positive().optional(),
  uploadedAudioUrl: z.string().optional(),
  duration: z.string().min(1),
  bpm: z.number().nullable().optional(),
  musicalKey: z.string().optional(),
  explicitContent: z.boolean(),
  dolbyAtmos: z.boolean(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  artistProfileIds: z.array(z.number().int().positive()).min(1, "Select at least one saved primary artist card."),
  featuredArtistProfileIds: z.array(z.number().int().positive()).optional(),
  remixerProfileIds: z.array(z.number().int().positive()).optional()
});

const distributionMetadataBaseSchema = z.object({
  contentType: z.string().trim().optional(),
  sunoReceiptUrl: z.string().trim().optional(),
  sunoLink: z.string().trim().optional(),
  licenseReceiptUrl: z.string().trim().optional(),
  artistName: releaseText,
  releaseTitle: releaseText.optional(),
  releaseType: z.enum(["single", "ep", "album"]),
  wizardFormatIntent: z.enum(["single", "ep", "album"]).optional(),
  releaseDate: z.string().refine(value => Boolean(parseReleaseDate(value)), "Enter a valid release date (YYYY-MM-DD)."),
  originalReleaseDate: z.string().refine(value => !value || Boolean(parseReleaseDate(value)), "Enter a valid original release date.").optional(),
  recordLabelName: z.string().min(1),
  primaryGenre: z.string().min(1),
  secondaryGenre: z.string().min(1),
  language: z.string().min(1),
  mood: z.string().trim().optional(),
  territory: z.string().min(1),
  upcCode: z.string().trim().refine(value => !value || validReleaseBarcode(value), "Enter a valid UPC/EAN with its check digit.").nullable().optional(),
  releasePreviouslyReleased: z.boolean().optional(),
  releaseTiming: z.string().min(1),
  platforms: z.array(z.string().refine(isDistributionChannel, "Choose a supported distribution channel.")).min(1),
  youtubeContentIdEnabled: z.boolean().optional(),
  youtubeContentIdChannelUrl: z.string().nullable().optional(),
  monetisationAccepted: z.boolean().optional(),
  monetisationClauses: z.record(z.string(), z.boolean()).optional(),
  copyrightOwner: z.string().min(1),
  labelName: z.string().nullable().optional(),
  publishingRights: z.string().trim().min(1, "P-Line is required."),
  legal: z.object({
    ownershipConfirmation: z.literal(true),
    noInfringement: z.literal(true),
    collaboratorsCredited: z.literal(true),
    platformGuidelines: z.literal(true),
    hymnNotLiable: z.literal(true),
    termsAccepted: z.literal(true),
    falseMetadataAcknowledged: z.literal(true),
    fraudWarningAccepted: z.literal(true)
  }),
  paymentModel: z.enum(["one_time", "subscription"]),
  plan: z.enum(["one_time", "half_yearly", "yearly", "yearly_plus"]),
  artworkFileKey: z.string().min(1),
  existingArtworkUrl: z.string().optional(),
  uploadedArtworkUrl: z.string().optional(),
  tracks: z.array(distributionTrackSchema).min(1).max(100)
});

function validateContentIdOwnership(value: z.infer<typeof distributionMetadataBaseSchema>, context: z.RefinementCtx) {
  const add = (path: (string | number)[], message: string) => context.addIssue({ code: z.ZodIssueCode.custom, path, message });
  if (value.releaseType === "single" && value.tracks.length !== 1) add(["tracks"], "A Single must contain exactly one track.");
  if (value.releaseType !== "single" && value.tracks.length < 2) add(["tracks"], "An EP or Album must contain at least two tracks.");
  const numbers = new Set<number>();
  const isrcs = new Set<string>();
  if (new Set(value.platforms).size !== value.platforms.length) add(["platforms"], "Choose each distribution channel only once.");
  value.tracks.forEach((track, index) => {
    if (numbers.has(track.trackNumber) || track.trackNumber !== index + 1) add(["tracks", index, "trackNumber"], "Track numbering must be unique and sequential.");
    numbers.add(track.trackNumber);
    if (track.isrc && isrcs.has(track.isrc)) add(["tracks", index, "isrc"], "Each recording in this release needs a distinct ISRC.");
    if (track.isrc) isrcs.add(track.isrc);
    if (track.isCover && (!track.originalArtist?.trim() || !track.coverLicenseConfirmed)) add(["tracks", index, "coverLicenseConfirmed"], "Provide the original artist and confirm the cover licence.");
  });
  if (value.youtubeContentIdEnabled && !getContentIdEligibility(value.contentType).eligible) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["youtubeContentIdEnabled"], message: "Content ID is available only for original or exclusively licensed content." });
  }
}

function validateReleaseSchedule(value: z.infer<typeof distributionMetadataBaseSchema>, context: z.RefinementCtx) {
  validateContentIdOwnership(value, context);
  const reason = releaseDateRestriction(value.releaseDate);
  if (reason) context.addIssue({code:"custom",path:["releaseDate"],message:reason});
}
export const distributionMetadataSchema = distributionMetadataBaseSchema.superRefine(validateReleaseSchedule);

export const distributionEditMetadataSchema = distributionMetadataBaseSchema.extend({
  editReleaseId: z.number().int().positive()
}).superRefine(validateReleaseSchedule);

// Existing release dates may be retained during an amendment. The amendment
// route applies the holiday policy only when a new date is requested.
export const distributionAmendmentSchema = z.object({ metadata: distributionMetadataBaseSchema.extend({
  editReleaseId: z.number().int().positive()
}).superRefine(validateContentIdOwnership) });

export const distributionOrderCreateSchema = z.object({
  plan: z.enum(["one_time", "half_yearly", "yearly", "yearly_plus"]),
  paymentModel: z.enum(["one_time", "subscription"]),
  trackCount: z.number().int().min(1),
  releaseType: z.enum(["single", "ep", "album"]),
  platforms: z.array(z.string().min(1).refine(isDistributionChannel, "Choose a supported distribution channel.")).min(1),
  youtubeContentIdEnabled: z.boolean().optional(),
  promotionCode: z.literal("FIRST_RELEASE_FREE").optional(),
  draftReleaseId: z.number().int().positive().optional(),
  useHymnCredits: z.boolean().optional()
});

export const distributionSubmitSchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
  promotionCode: z.literal("FIRST_RELEASE_FREE").optional(),
  attribution: z.record(z.string(), z.string().max(200)).optional(),
  draftReleaseId: z.number().int().positive().optional(),
  metadata: distributionMetadataSchema
});

export const distributionEditSchema = z.object({
  metadata: distributionEditMetadataSchema
});

export const adminStatusSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  status: z.enum(["draft", "submitted", "in_queue", "in_qc_queue", "under_review", "changes_requested", "approved", "queued_for_distribution", "sent_to_distributor", "scheduled", "processing", "awaiting_live_confirmation", "partially_live", "delivered", "rejected", "sent", "live", "failed"]),
  note: z.string().optional(),
  reason: z.string().trim().optional(),
  issueType: z.enum(["metadata", "artwork", "audio", "rights_ownership", "contributor_credits", "release_date", "genre_language", "artist_profile", "license_ai_proof", "platform_destination", "other"]).optional(),
  severity: z.enum(["minor_correction", "required_correction", "critical_issue"]).optional(),
  fields: z.array(z.object({ field: z.string().min(1), label: z.string().min(1), note: z.string().optional() })).optional(),
  adminInternalNote: z.string().trim().optional()
}).superRefine((payload, context) => {
  if (payload.status !== "rejected" && payload.status !== "changes_requested") return;
  if (!payload.reason) context.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "A user-facing reason is required." });
  if (!payload.issueType) context.addIssue({ code: z.ZodIssueCode.custom, path: ["issueType"], message: "An issue type is required." });
  if (payload.issueType === "metadata" && !payload.fields?.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["fields"], message: "Select at least one metadata field." });
});

export const beatMutationSchema = z.object({
  specialTerms: beatSpecialTermsSchema.nullable().optional(),
  generalMaxCommercialReleases: z.coerce.number().int().min(1).max(2147483647).optional(),
  generalStreamingLimit: z.coerce.number().int().min(1).max(2147483647).nullable().optional(),
  generalVideoLimit: z.coerce.number().int().min(0).max(2147483647).nullable().optional(),
  generalTermDurationMonths: z.coerce.number().int().min(1).max(1200).nullable().optional(),
  generalTerritory: z.string().trim().min(1).max(160).optional(),
  generalPerformanceRights: z.boolean().optional(),
  generalMonetizationAllowed: z.boolean().optional(),
  generalCreditRequired: z.boolean().optional(),
  title: z.string().min(2).optional(),
  bpm: z.coerce.number().int().positive().optional(),
  genre: z.string().min(2).optional(),
  mood: z.string().trim().min(2).max(150).transform(normalizeBeatMoods).refine(value=>splitBeatMoods(value).length>=1 && splitBeatMoods(value).length<=3, 'Choose one to three moods.').optional(),
  keySignature: z.string().transform(normalizeBeatKey).refine(value=>BEAT_KEYS.includes(value), 'Choose a valid key and scale.').optional(),
  price: z.coerce.number().finite().positive().max(21000000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001, "Use at most two decimal places.").optional(),
  generalPrice: z.coerce.number().finite().nonnegative().max(21000000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001, "Use at most two decimal places.").optional(),
  stemPrice: z.coerce.number().finite().nonnegative().max(21000000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001, "Use at most two decimal places.").optional(),
  exclusivePrice: z.coerce.number().finite().nonnegative().max(21000000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001, "Use at most two decimal places.").optional(),
  description: z.string().max(2000).optional(),
  subgenre: z.string().max(80).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  sampleDeclaration: z.enum(["NO_UNCONTROLLED_SAMPLES", "LICENSED_SAMPLES", "CONTAINS_UNCONTROLLED_SAMPLES"]).optional(),
  sampleDisclosure: z.string().max(4000).nullable().optional(),
  enabled: z.boolean().optional()
}).superRefine((value, context) => {
  if (value.exclusivePrice && value.exclusivePrice <= Math.max(value.generalPrice ?? 0, value.stemPrice ?? 0)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["exclusivePrice"], message: "Stems Exclusive price must be higher than WAV and Stem Files prices." });
  if (value.sampleDeclaration && value.sampleDeclaration !== "NO_UNCONTROLLED_SAMPLES" && !value.sampleDisclosure?.trim()) context.addIssue({ code: z.ZodIssueCode.custom, path: ["sampleDisclosure"], message: "Sample source and licence/clearance details are required." });
});



export const userLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  role: z.enum(["customer", "producer"]).optional()
});

export const userSignupSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["customer", "producer"]),
  referralCode: z.string().optional()
});

export const workspaceRoleSwitchSchema = z.object({
  role: z.enum(["customer", "producer"])
});

export const adminLoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1)
});

const spotifyPlaylistUrlPattern = /^https?:\/\/(?:open\.)?spotify\.com\/playlist\/[A-Za-z0-9]+(?:[/?#].*)?$/i;

export const timedPlaylistCreateSchema = z.object({
  spotifyUrl: z.string().min(1),
  playlistName: z.string().min(2),
  playlistUrl: z.string().min(1).refine((value) => spotifyPlaylistUrlPattern.test(value.trim()), {
    message: 'Choose a valid Spotify playlist link.'
  }),
  startAt: z.string().min(1),
  endAt: z.string().min(1)
});

export const timedPlaylistMutationSchema = z.object({
  id: z.coerce.number().int().positive(),
  action: z.enum(["extend", "remove"]),
  endAt: z.string().min(1).optional()
});

// vercel trigger

// vercel trigger 3

// vercel trigger
// vercel trigger 4

// vercel trigger 14
