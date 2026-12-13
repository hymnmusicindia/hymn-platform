import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getCurrentUserForPage } from "@/lib/access";
import { getDetailedReleaseByUserId } from "@/lib/distribution-db";
import { ReleaseForm } from "@/components/release-form";
import { ReleaseOnboardingGate } from "@/components/release-onboarding-gate";
import { getFirstReleaseEligibility } from "@/lib/first-release-promotion";
import { getReleasePrefill } from "@/lib/release-prefill";
import { getSubscriptionByUserId } from "@/lib/db";
import { subscriptionHasEntitlement, subscriptionHasReleaseAllowance } from "@/lib/subscription-billing";
import { prisma } from "@/lib/prisma";
import { checkoutPlan } from "@/lib/distribution-checkout-plan";
import { firstReleaseAttribution } from "@/lib/first-release-flow";
import { amendmentSourceRevision } from '@/lib/release-amendment-revision';
import { normalizeContentIdAccessStatus } from "@/lib/content-id-access";
import { redirect } from 'next/navigation';
import { loginForTask } from '@/lib/routes';
import { listArtistProfilesByUser } from '@/lib/db';
import { mapDraftArtistProfile } from '@/lib/release-artist-validation';

function firstValue(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function DistributionStartPage({ searchParams }: { searchParams?: Promise<{ amend?: string | string[]; draft?: string | string[]; submitted?: string | string[]; edit?: string | string[]; audioAssetId?: string | string[]; correctionField?: string | string[]; resume?: string | string[]; manage?: string | string[]; onboarding?: string | string[]; stage?: string | string[]; campaign?: string | string[]; utm_source?: string | string[]; utm_medium?: string | string[]; utm_campaign?: string | string[]; utm_content?: string | string[]; utm_term?: string | string[] }> }) {
  const user = await getCurrentUserForPage();
  const params = (await searchParams) ?? {};
  const returnQuery = new URLSearchParams(Object.entries(params).flatMap(([key, value]) => { const first = firstValue(value); return first === undefined ? [] : [[key, first]]; })).toString();
  const signInHref = loginForTask('/distribution/start' + (returnQuery ? '?' + returnQuery : ''));
  const contentIdAccess = user ? await prisma.contentIdAccess.findUnique({ where: { userId: user.id }, select: { status: true, channelUrl: true } }) : null;
  const legacyAmendmentId = Number(firstValue(params.amend));
  if (Number.isSafeInteger(legacyAmendmentId) && legacyAmendmentId > 0) redirect(`/dashboard/releases/${legacyAmendmentId}?tab=requests`);
  const requestedId = Number(firstValue(params.amend) ?? firstValue(params.edit) ?? firstValue(params.resume) ?? firstValue(params.manage) ?? firstValue(params.draft) ?? "");
  let editingRelease = user && Number.isSafeInteger(requestedId) && requestedId > 0 ? await getDetailedReleaseByUserId(user.id, requestedId) : null;
  if (editingRelease?.status === "draft" && user) {
    const profileIds = [...new Set((editingRelease.tracks ?? []).flatMap(track => [
      ...(Array.isArray(track.artistProfileIds) ? track.artistProfileIds : []),
      ...(Array.isArray(track.featuredArtistProfileIds) ? track.featuredArtistProfileIds : []),
      ...(Array.isArray(track.remixerProfileIds) ? track.remixerProfileIds : []),
    ]).map(Number).filter(id => Number.isInteger(id) && id > 0))];
    if (profileIds.length) {
      const archived = await prisma.artistCard.findMany({ where: { id: { in: profileIds }, userId: user.id, archivedAt: { not: null } } });
      if (archived.length) {
        const active = await listArtistProfilesByUser(user.id);
        editingRelease = { ...editingRelease, draftArtistProfiles: [...active, ...archived.map(mapDraftArtistProfile)] };
      }
    }
  }
  const amendmentMode = Boolean(firstValue(params.amend));
  if (amendmentMode && (!editingRelease || !['live', 'partially_live', 'scheduled', 'awaiting_live_confirmation', 'sent_to_distributor', 'distributor_processing'].includes(editingRelease.status))) return <main className="shell py-10"><p>This release is not available for amendment.</p><Link href="/dashboard/releases">Back to releases</Link></main>;
  const audioAssetId = Number(firstValue(params.audioAssetId) ?? "");
  const audioAsset = user && Number.isInteger(audioAssetId) && audioAssetId > 0 ? await (prisma.storedAsset.findFirst({ where: { id: audioAssetId, ownerUserId: user.id, assetType: "private_audio_master", uploadStatus: "ready", deletedAt: null }, select: { id: true, safeFilename: true, originalFilename: true, mimeType: true, byteSize: true, checksum: true, release: { select: { id: true, title: true, artistName: true, genre: true, metadata: true, releaseDate: true, status: true } }, track: { select: { title: true, trackNumber: true, duration: true, isrc: true, primaryArtist: true, metadata: true } }, releaseAssetLinks: { where: { release: { status: { in: ["LIVE", "DISTRIBUTED"] } } }, orderBy: { createdAt: "desc" }, take: 1, select: { release: { select: { id: true, title: true, artistName: true, genre: true, metadata: true, releaseDate: true } }, track: { select: { title: true, trackNumber: true, duration: true, isrc: true, primaryArtist: true, metadata: true } } } } } }) as any) : null;
  const legacyPrior = audioAsset?.release && ["LIVE", "DISTRIBUTED"].includes(audioAsset.release.status) ? { release: audioAsset.release, track: audioAsset.track } : null;
  const audioLibraryPrefill = audioAsset ? { assetId: audioAsset.id, audioUrl: `/api/assets/${audioAsset.id}/download?filename=${encodeURIComponent(audioAsset.safeFilename)}`, fileName: audioAsset.originalFilename, checksum: audioAsset.checksum, prior: audioAsset.releaseAssetLinks[0] ?? legacyPrior } : undefined;
  const subscription = user ? await getSubscriptionByUserId(user.id) : null;
  const hasActiveSubscription = subscriptionHasEntitlement(subscription);
  const hasReleaseAllowance = hasActiveSubscription && subscriptionHasReleaseAllowance(subscription);
  let selectedPlan = hasReleaseAllowance ? checkoutPlan(subscription!, "one_time") : "one_time";
  if (!hasActiveSubscription && editingRelease?.paymentStatus === "paid" && editingRelease.distributionPlan) {
    if (editingRelease.distributionPlan === "yearly_plus") selectedPlan = "yearly_plus";
    else if (editingRelease.distributionPlan === "yearly" || editingRelease.distributionPlan === "pro") selectedPlan = "yearly";
    else if (editingRelease.distributionPlan === "half_yearly" || editingRelease.distributionPlan === "basic") selectedPlan = "half_yearly";
  }
  const attachedOrder = editingRelease ? await prisma.distributionOrder.findUnique({ where: { releaseId: editingRelease.id } }) : null;
  if (attachedOrder?.userId === user?.id && attachedOrder?.paymentStatus === "paid" && (!attachedOrder.razorpayOrderId.startsWith("sub_entitlement_") || hasReleaseAllowance)) selectedPlan = checkoutPlan(attachedOrder, selectedPlan);
  const hasRequestedRelease = Boolean(firstValue(params.amend) || firstValue(params.edit) || firstValue(params.resume) || firstValue(params.manage) || firstValue(params.draft));
  const isEditing = Boolean(editingRelease);
  const editingMetadata = editingRelease?.metadata && typeof editingRelease.metadata === "object" ? editingRelease.metadata as Record<string, unknown> : {};
  const campaignDraftEligible = !editingRelease || (
    ["draft", "awaiting_payment"].includes(editingRelease.status) &&
    editingRelease.releaseType === "single" &&
    (editingRelease.tracks?.length ?? 0) <= 1
  );
  const campaignEligibility = user && campaignDraftEligible ? await getFirstReleaseEligibility(user.id, editingRelease?.id) : null;
  const explicitCampaign = firstValue(params.campaign) === "first-release" || editingMetadata.promotionCode === "FIRST_RELEASE_FREE";
  // The acquisition gift is only for non-subscribers; active plans take precedence.
  if (campaignEligibility?.eligible && campaignDraftEligible && attachedOrder?.paymentStatus !== "paid") selectedPlan = "one_time";
  const firstReleaseOffer = Boolean(selectedPlan === "one_time" && campaignEligibility?.eligible && campaignDraftEligible);
  const savedAttribution = editingMetadata.campaignAttribution && typeof editingMetadata.campaignAttribution === "object" ? editingMetadata.campaignAttribution as Record<string, unknown> : {};
  const attribution = { ...firstReleaseAttribution(savedAttribution), ...firstReleaseAttribution(Object.fromEntries(Object.entries(params).map(([key, value]) => [key, firstValue(value)]))) };
  const releasePrefill = user && !editingRelease ? await getReleasePrefill(user.id) : { suggestions: [], preferences: {} };

  return (
    <main className="distribution-start-page pb-20">
      <section className="shell py-8 sm:py-10 lg:py-12">
        <div className="mx-auto grid gap-6">
          {!user ? <div className="distribution-start-header surface-card p-4 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-semibold sm:text-4xl" style={{ color: "var(--text)" }}>
                  {isEditing ? "Edit your release." : "Start your distribution submission."}
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 sm:text-base sm:leading-7" style={{ color: "var(--text-muted)" }}>
                  {isEditing
                    ? "Update the metadata, artwork, or audio for this release and send it back into review."
                    : "Fill in metadata, upload artwork and audio, then review your package before submission."}
                </p>
                {isEditing && editingRelease ? (
                  <p className="mt-3 text-sm" style={{ color: "var(--text-soft)" }}>
                    Editing <strong style={{ color: "var(--text)" }}>{editingRelease.releaseTitle || editingRelease.trackName}</strong>
                  </p>
                ) : user && hasRequestedRelease && !editingRelease ? (
                  <p className="mt-3 text-sm" style={{ color: "var(--danger)" }}>
                    We could not find that release in your catalogue.
                  </p>
                ) : null}
              </div>
              <Link href="/music-distribution" className="btn-outline pressable">
                <ArrowLeft className="h-4 w-4" />
                About distribution
              </Link>
            </div>
          </div> : null}

          {user ? (
            <div className="mx-auto w-full max-w-[1440px]">
              {explicitCampaign && campaignDraftEligible && editingRelease?.paymentStatus !== "paid" && campaignEligibility && !campaignEligibility.eligible ? <p role="status" className="mb-4 rounded-xl border p-4 text-sm" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>The first-release offer is not currently available for this account. Your draft is saved. Check your existing releases or review the displayed price before continuing.</p> : null}
              {hasActiveSubscription && !hasReleaseAllowance && selectedPlan === "one_time" ? <p role="status" className="mb-4 rounded-xl border p-4 text-sm" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>Your subscription release allowance is used up. You can submit this release with a one-time payment and apply any available HYMN credits at checkout.</p> : null}
              <ReleaseForm amendmentSourceRevision={amendmentMode && editingRelease ? amendmentSourceRevision(editingRelease) : undefined} amendmentMode={amendmentMode} contentIdAccessStatus={normalizeContentIdAccessStatus(contentIdAccess?.status)} contentIdChannelUrl={contentIdAccess?.channelUrl} key={editingRelease?.id ?? "new-release"} returnedFromSubmission={firstValue(params.submitted) === "1"} userName={user.name} initialStage={firstValue(params.stage) ? Number(firstValue(params.stage)) : amendmentMode ? 3 : undefined} selectedPlan={selectedPlan} hasActiveSubscription={hasActiveSubscription} hasYearlyPlusEntitlement={hasActiveSubscription && subscription?.plan === "yearly_plus"} hymnCreditBalance={Number(user.referralCredits || 0)} initialRelease={editingRelease} audioLibraryPrefill={audioLibraryPrefill} initialCorrectionField={firstValue(params.correctionField)} firstReleaseOffer={firstReleaseOffer} campaignAttribution={attribution} prefillSuggestions={releasePrefill.suggestions} />
            </div>
          ) : firstValue(params.onboarding) === "release" ? <ReleaseOnboardingGate /> : (
            <div className="surface-card p-6 text-center sm:p-8">
              <h2 className="text-2xl font-semibold sm:text-3xl" style={{ color: "var(--text)" }}>Sign in to continue into the release flow.</h2>
              <p className="mx-auto mt-3 max-w-2xl text-sm sm:text-base" style={{ color: "var(--text-muted)" }}>
                The portal keeps your release, queue, and payment data connected to your account.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link href={signInHref} className="btn-primary pressable">
                  Go to login
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/pricing" className="btn-outline pressable">
                  Compare pricing
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

// vercel trigger 2

// vercel trigger 12
