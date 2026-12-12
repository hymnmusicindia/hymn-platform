import { getFirstReleaseEligibility } from '@/lib/first-release-promotion';
import { BundleBuilder } from '@/components/bundle-builder';
import { publicPageMetadata } from '@/lib/seo';
import { listBeats, getSubscriptionByUserId } from '@/lib/db';
import { listStudioEngineers } from '@/lib/studio-services';
import { beatLicensePrice } from '@/lib/beat-store';
import { getCurrentUserForPage } from '@/lib/access';
import { getDetailedReleaseByUserId } from '@/lib/distribution-db';
import { subscriptionHasEntitlement, subscriptionHasReleaseAllowance } from '@/lib/subscription-billing';
import { checkoutPlan } from '@/lib/distribution-checkout-plan';
import { ReleaseForm } from '@/components/release-form';
import { prisma } from '@/lib/prisma';
import type { WizardCatalog } from '@/lib/bundle-wizard';

export const dynamic = 'force-dynamic';
export const metadata = publicPageMetadata('Release Planner', 'Build a release timeline, download calendar reminders, compare music services and review your costs before purchasing with HYMN.', '/bundles');
export default async function BundlesPage({searchParams}:{searchParams:Promise<{resume?:string;service?:string}>}) {
  const [query,user,beatResult,engineerResult]=await Promise.all([searchParams,getCurrentUserForPage(),listBeats().then(value=>({value,error:false})).catch(()=>({value:[],error:true})),listStudioEngineers().then(value=>({value,error:false})).catch(()=>({value:[],error:true}))]);
  const catalog:WizardCatalog={unavailable:beatResult.error||engineerResult.error,
    beats:beatResult.value.filter(beat=>beat.enabled&&beat.producerId!==user?.id&&beat.status==='PUBLISHED'&&beat.sampleDeclaration!=='CONTAINS_UNCONTROLLED_SAMPLES').map(beat=>({id:beat.id,title:beat.title,artwork:beat.artworkUrl,keySignature:beat.keySignature,producer:beat.producerName||'HYMN producer',genre:beat.genre,bpm:beat.bpm,previewUrl:`/api/beats/${beat.id}/audio`,prices:{mp3:beatLicensePrice(beat,'mp3'),wav:beatLicensePrice(beat,'wav'),stems:beatLicensePrice(beat,'stems')}})).filter(beat=>Object.values(beat.prices).some(price=>Number.isFinite(price)&&price>0)),
    engineers:engineerResult.value.filter(engineer=>engineer.contributorParty.claimedByUserId!==user?.id).flatMap(engineer=>engineer.listings.map(listing=>({id:listing.publicId,slug:engineer.slug,name:engineer.professionalName,photo:engineer.profilePhotoUrl??engineer.contributorParty.claimedBy?.avatar,verified:engineer.verificationState==='VERIFIED',bio:engineer.bio,description:listing.description,deliverables:Array.isArray(listing.deliverables)?listing.deliverables.filter((v):v is string=>typeof v==='string'):[],title:listing.title,price:Number(listing.standardPrice),beatPrice:listing.beatCustomerPrice?Number(listing.beatCustomerPrice):null,days:listing.turnaroundDays,revisions:listing.includedRevisions,genres:listing.acceptedGenres}))).filter(engineer=>Number.isFinite(engineer.price)&&engineer.price>0),
  };
  const [subscription,contentId,purchases,release]=user?await Promise.all([
    getSubscriptionByUserId(user.id),prisma.contentIdAccess.findUnique({where:{userId:user.id},select:{status:true,channelUrl:true}}),
    prisma.beatPurchase.findMany({where:{userId:user.id,hasAccess:true},select:{id:true,releaseId:true,licenseUrl:true,beat:{select:{title:true}}},orderBy:{purchasedAt:'desc'},take:100}),
    Number.isSafeInteger(Number(query.resume))&&Number(query.resume)>0?getDetailedReleaseByUserId(user.id,Number(query.resume)):Promise.resolve(null),
  ]):[null,null,[],null];
  const covered=subscriptionHasEntitlement(subscription)&&subscriptionHasReleaseAllowance(subscription);
  const firstReleaseOffer = Boolean(release?.metadata&&typeof release.metadata==='object'&&(release.metadata as Record<string,unknown>).promotionCode==='FIRST_RELEASE_FREE'&&!covered) && Boolean(user && (await getFirstReleaseEligibility(user.id, release?.id)).eligible);
  return <BundleBuilder catalog={catalog} signedIn={Boolean(user)} creditBalance={Number(user?.referralCredits||0)} resume={Boolean(release)} distributionCovered={Boolean(covered)} resumedBasePrice={release?.paymentStatus==='paid'||firstReleaseOffer?0:release?.metadata&&typeof release.metadata==='object'&&(release.metadata as Record<string,unknown>).beatSinglePackage==='BEAT_SINGLE_120_V1'?120:99} initialService={query.service} purchases={purchases.map(p=>({id:p.id,title:p.beat.title,releaseId:p.releaseId,ready:Boolean(p.licenseUrl)}))} releaseFlow={user?<ReleaseForm key={release?.id??'new'} userName={user.name} selectedPlan={covered&&subscription?checkoutPlan(subscription,'one_time'):'one_time'} hasActiveSubscription={Boolean(covered)} hasYearlyPlusEntitlement={Boolean(covered&&subscription?.plan==='yearly_plus')} hymnCreditBalance={Number(user.referralCredits||0)} firstReleaseOffer={firstReleaseOffer} initialRelease={release} contentIdAccessStatus={contentId?.status==='approved'?'approved':contentId?.status==='pending'?'pending':'none'} contentIdChannelUrl={contentId?.channelUrl}/>:null}/>;
}
