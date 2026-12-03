import Link from 'next/link';
import { EngineerQuickCard } from './engineer-quick-card';
import { ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { listStudioEngineers } from '@/lib/studio-services';
import { ENGINEER_GENRES } from '@/lib/engineer-applications';
import { StudioBeatJourney } from '@/components/studio-beat-journey';
import s from './hymn-studio.module.css';
import { WorkspaceEmptyState } from './workspace-empty-state';

export type StudioQuery = { view?: string; genre?: string; maxPrice?: string; turnaround?: string; beatPurchaseId?: string; tab?: string; producerAccess?: string };
export async function HymnStudioEngineers({ query }: { query: StudioQuery }) {
  let engineers: Awaited<ReturnType<typeof listStudioEngineers>> = [];
  let unavailable = false;
  try { engineers = await listStudioEngineers({ genre: query.genre, maxPrice: Number(query.maxPrice) || undefined, maxTurnaround: Number(query.turnaround) || undefined }); } catch { unavailable = true; }
  const purchaseParam = query.beatPurchaseId ? `&beatPurchaseId=${encodeURIComponent(query.beatPurchaseId)}` : '';
  return <div id="engineers">
    <header className={s.heading}><div><p className={s.eyebrow}>Finish your sound</p><h1>Find your sound partner.</h1><p>Professional mixing, clear delivery dates and a private project workspace.</p></div><Link prefetch={false} href="/studio/readiness" className={s.primary}><SlidersHorizontal size={15}/>Check mix-readiness</Link></header>
    {query.beatPurchaseId && <StudioBeatJourney purchaseId={Number(query.beatPurchaseId)}/>}
    <div className={s.notice}><ShieldCheck size={14} style={{display:'inline',marginRight:7}}/>Secure source files · Revisions included with your service · Track every delivery<Link prefetch={false} href="/studio/apply">Become an engineer ↗</Link></div>
    <form className={s.filters} action="/studio" aria-label="Studio engineer filters"><input type="hidden" name="view" value="engineers"/>{query.beatPurchaseId && <input type="hidden" name="beatPurchaseId" value={query.beatPurchaseId}/>}
      <label>Genre<select name="genre" defaultValue={query.genre || ''}><option value="">All genres</option>{ENGINEER_GENRES.map(genre => <option key={genre}>{genre}</option>)}</select></label>
      <label>Turnaround<select name="turnaround" defaultValue={query.turnaround || ''}><option value="">Any turnaround</option><option value="3">Up to 3 days</option><option value="5">Up to 5 days</option><option value="7">Up to 7 days</option></select></label>
      <label>Maximum price (₹)<input type="number" min="0" name="maxPrice" placeholder="Any budget" defaultValue={query.maxPrice}/></label><button type="submit" className={s.primary}>Apply filters</button>
    </form>
    <div className={s.genreLinks}>{ENGINEER_GENRES.map(genre => <Link prefetch={false} key={genre} href={`/studio?view=engineers&genre=${encodeURIComponent(genre)}${purchaseParam}`}>{genre}</Link>)}<Link prefetch={false} href={`/studio?view=engineers${purchaseParam}`}>Reset filters</Link></div>
    <div className={s.engineerGrid}>{engineers.flatMap(engineer => engineer.listings.slice(0,1).map(listing => {
      return <EngineerQuickCard key={listing.id} engineer={{id:listing.publicId,slug:engineer.slug,name:engineer.professionalName,photo:engineer.profilePhotoUrl??engineer.contributorParty.claimedBy?.avatar,verified:engineer.verificationState==='VERIFIED',bio:engineer.bio,description:listing.description,deliverables:Array.isArray(listing.deliverables)?listing.deliverables.filter((v):v is string=>typeof v==='string'):[],title:listing.title,price:Number(listing.standardPrice),beatPrice:listing.beatCustomerPrice?Number(listing.beatCustomerPrice):null,days:listing.turnaroundDays,revisions:listing.includedRevisions,genres:listing.acceptedGenres}} profileHref={'/studio/engineers/'+engineer.slug+(query.beatPurchaseId ? '?beatPurchaseId='+encodeURIComponent(query.beatPurchaseId) : '')}/>;
    }))}</div>
    {!engineers.length && <WorkspaceEmptyState kind={unavailable ? 'studio' : query.genre || query.maxPrice || query.turnaround ? 'search' : 'studio'} title={unavailable ? 'Engineers are temporarily unavailable' : query.genre || query.maxPrice || query.turnaround ? 'No engineers match your sound yet.' : 'The next sound partnership starts here.'} description={unavailable ? 'Your existing projects are safe. Reload to try again.' : query.genre || query.maxPrice || query.turnaround ? 'Try another genre, budget or turnaround.' : 'New engineers will appear here as their profiles become available.'} actions={<><Link className={s.primary} href={`/studio?view=engineers${purchaseParam}`}>{unavailable ? 'Retry' : query.genre || query.maxPrice || query.turnaround ? 'Clear filters' : 'Refresh engineers'}</Link><Link href="/studio?view=projects">Your projects</Link></>}/>}
  </div>;
}
