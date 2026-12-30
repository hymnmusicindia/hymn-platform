import { MarketplaceJourney } from '@/components/marketplace-journey';
import { getCurrentUserForPage } from '@/lib/access';
import { beatDiscovery } from '@/lib/marketplace-discovery';
import { activePromotions } from '@/lib/marketplace-promotions';
import { publicPageMetadata } from "@/lib/seo";
import { BeatStoreExperience } from "@/components/beat-store-experience";
import { listBeats, listProducerProfiles } from "@/lib/db";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata("License Beats from Independent Producers", "Preview, compare rights, and license curated beats from HYMN producers.", "/beat-store");


export default async function BeatStorePage() {
  const [beats, producerProfiles] = await Promise.all([listBeats(), listProducerProfiles()]);

  const user=await getCurrentUserForPage();
  const [discovery,promotions]=await Promise.all([beatDiscovery(beats,user?.id).catch(()=>({personalized:false,scores:{}})),activePromotions('BEAT',beats.map(beat=>beat.id)).catch(()=>[])]);
  const promoted=beats.map(beat=>{const promotion=promotions.find(row=>row.beatId===beat.id);return promotion?{...beat,promotion:{id:promotion.id,endsAt:promotion.endsAt!.toISOString()}}:beat;});
  return (
    <main className="beat-store-page">
      <BeatStoreExperience beats={promoted} producerProfiles={producerProfiles} discovery={discovery} signedIn={Boolean(user)} />
      <div className="shell"><MarketplaceJourney userId={user?.id} surface="beats"/></div>
    </main>
  );
}

// vercel trigger 3
