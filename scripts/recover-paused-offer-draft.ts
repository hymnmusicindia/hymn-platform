import { loadEnvConfig } from '@next/env';
import { assertProductionDatabaseReady } from '../lib/production-database-safety';

// Explicit, scoped support operation. Never imported by application startup.
async function main() {
  loadEnvConfig(process.cwd());
  const releaseId = Number(process.argv.find(value => value.startsWith('--release-id='))?.split('=')[1]);
  if (!Number.isSafeInteger(releaseId) || releaseId < 1) throw Error('Provide --release-id=<id>.');
  await assertProductionDatabaseReady();
  const { prisma } = await import('../lib/prisma');
  const { createDistributionCheckoutQuote } = await import('../lib/distribution-pricing');
  const action = 'RELEASE_FIRST_OFFER_REMOVED_FOR_RETRY';
  try {
    const release = await prisma.release.findUniqueOrThrow({ where: { id: releaseId }, include: { user: true, tracks: true, distributionOrder: true } });
    const metadata = release.metadata && typeof release.metadata === 'object' && !Array.isArray(release.metadata) ? release.metadata as Record<string, unknown> : {};
    const platforms = Array.isArray(metadata.platforms) ? metadata.platforms.filter((value): value is string => typeof value === 'string') : [];
    const quote = createDistributionCheckoutQuote({ releaseId, reviewMetadataHash: 'pending-customer-review', trackCount: release.tracks.length, releaseType: release.releaseType || 'single', platforms, youtubeContentIdEnabled: metadata.youtubeContentIdEnabled === true, firstReleaseOffer: false, useHymnCredits: false, availableCredits: 0 });
    console.log(JSON.stringify({ releaseId, title: release.title, userId: release.userId, status: release.status, paymentStatus: release.paymentStatus, promotionCode: metadata.promotionCode ?? null, standardCharges: { base: quote.basePrice, socialPlatforms: quote.ugcAddon, contentId: quote.youtubeContentIdAddon, total: quote.payable } }));
    if (process.argv.includes('--apply')) {
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(81422028, ${releaseId}::integer)`;
        const current = await tx.release.findUniqueOrThrow({ where: { id: releaseId }, include: { distributionOrder: true } });
        if (current.userId !== release.userId || current.status !== 'DRAFT' || current.paymentStatus === 'paid' || current.distributionOrder) throw Error('Draft has a checkout or payment history; review manually.');
        if (await tx.promotionRedemption.count({ where: { releaseId } })) throw Error('Existing reservation requires manual review.');
        const saved = current.metadata && typeof current.metadata === 'object' && !Array.isArray(current.metadata) ? { ...current.metadata as Record<string, unknown> } : {};
        delete saved.promotionCode;
        delete saved.campaignAttribution;
        saved.firstReleaseOfferExcluded = true;
        await tx.release.update({ where: { id: releaseId }, data: { metadata: saved as any, reviewConfirmedAt: null, reviewConfirmedBy: null, reviewMetadataHash: null } });
        await tx.auditLog.create({ data: { actorType: 'admin', action, entity: 'release', entityId: String(releaseId), metadata: { userId: release.userId, previousPromotionCode: metadata.promotionCode ?? null, reason: 'Requested standard-price retry; no prior HYMN submission asserted', standardTotal: quote.payable } } });
      }, { isolationLevel: 'Serializable' });
      console.log('Draft recovery verified: uploads preserved; offer removed; fresh customer review required.');
    }
    if (process.argv.includes('--send') || process.argv.includes('--queue-email')) {
      if (release.status !== 'DRAFT' || release.paymentStatus === 'paid' || release.distributionOrder || metadata.firstReleaseOfferExcluded !== true) throw Error('Release has progressed or its recovery changed; review the retry message before sending.');
      if (!await prisma.auditLog.findFirst({ where: { action, entity: 'release', entityId: String(releaseId) } })) throw Error('Apply and verify the recovery before emailing.');
      const { renderManualEmail } = await import('../lib/email/manual-email-template');
      const { sendTransactionalEmail } = await import('../lib/email/send-transactional-email');
      const { getPublicAppUrl } = await import('../lib/public-app-url');
      const content = renderManualEmail({ requestId: 'b912bf0b-ecb4-4aad-961f-9cd984868752', to: release.user.email, subject: `Please retry your submission: ${release.title} | HYMN`, title: 'Please try your submission again', greeting: `Hi ${release.artistName || release.user.name},`, blocks: [
        { type: 'paragraph', text: `We're sorry for the trouble you experienced while submitting "${release.title}". We have updated your saved draft so you can review it and try again. Your uploaded music and artwork are still saved.` },
        { type: 'paragraph', text: 'The first-release offer is not redeemable for this submission. Standard distribution charges and any selected add-ons apply. Please review the total shown at checkout before making payment.' },
        ...(process.argv.includes('--needs-instagram') ? [{ type: 'paragraph' as const, text: `Before retrying, add the correct Instagram profile link to your ${release.artistName} artist profile. The release check needs this link to identify your artist profile. If a missing-details popup appears, choose "Fix this detail", save the correct profile link, then review and submit again.` }] : []),
        { type: 'notice', text: `For your currently selected options: INR ${quote.basePrice} distribution + INR ${quote.ugcAddon} social platforms${quote.youtubeContentIdAddon ? ` + INR ${quote.youtubeContentIdAddon} Content ID` : ''} = INR ${quote.payable}. The final total depends on the options you confirm.` },
        { type: 'button', label: 'Review and retry your release', url: `${getPublicAppUrl()}/distribution/start?edit=${releaseId}` },
        { type: 'paragraph', text: 'Open the saved draft, check your release details, confirm the review and continue to checkout. If you still have trouble, reply to this email and the HYMN team will help.\n\nThank you for your patience,\nThe HYMN team' },
      ] });
      if (process.argv.includes('--queue-email')) {
        const { enqueueRenderedEmail } = await import('../lib/email/release-outbox');
        const logId = await enqueueRenderedEmail(prisma, { ...content, to: release.user.email, userId: release.userId, releaseId, template: 'manual_branded_email', eventKey: `release:${releaseId}:standard-price-retry:20261205`, expectedStatus: release.status });
        console.log(JSON.stringify({ queuedEmailLogId: logId }));
        return;
      }
      const result = await sendTransactionalEmail({ ...content, to: release.user.email, userId: release.userId, template: 'manual_branded_email', eventKey: `release:${releaseId}:standard-price-retry:20261205`, entityType: 'release', entityId: releaseId });
      console.log(JSON.stringify({ email: result }));
      if (!['sent', 'duplicate_skipped'].includes(result.status)) throw Error('Email was not sent.');
    }
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Recovery failed.'); process.exitCode = 1; });
