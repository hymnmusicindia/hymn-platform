"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Disc3, Headphones, MessageCircle, Plus } from 'lucide-react';
import type { Release } from '@/lib/types';
import { studioHighlight, arConsultationHref } from '@/lib/studio-overview';
import { getReleasePortalStage } from '@/lib/release-portal';
import { playlistCoverUrl } from '@/lib/home-playlists';
import { artworkPreviewUrl } from '@/lib/artwork-preview';
import styles from './studio-overview.module.css';
import { AR_RATE_LABEL } from '@/lib/ar-consultation-pricing';

const title = (release:Release) => release.releaseTitle?.trim() || release.trackName?.trim() || 'Untitled release';
type Pick = {id:number;name:string;image:string|null;reason:string;feeMinor:number};

export function StudioReleaseSpotlight({releases}:{releases:Release[]}) {
  const highlight=studioHighlight(releases),release=highlight?.release;
  return <section className={styles.spotlight} aria-label="Release spotlight">
    <div className={styles.heroCopy}>
      <p className={styles.eyebrow}>{release ? highlight.kind==='review'?'YOUR NEXT CHAPTER':'YOUR LATEST RELEASE':'IT STARTS WITH AN IDEA'}</p>
      <span className={styles.status} data-review={highlight?.kind==='review'}><i/>{release ? highlight.kind==='review'?'In review':'Live now':'Ready when you are'}</span>
      <h2>{release ? title(release) : 'Your next release.\nYour next beginning.'}</h2>
      {release && <p className={styles.artist}>{release.artistName}</p>}
      <p className={styles.heroDescription}>{release ? highlight.kind==='review'?'Your music is with the HYMN review team. Keep an eye on its progress while you plan what comes next.':'Your music is out in the world. Give it a little more room to grow.':'Bring your sound, your artwork and your ambition. We’ll help you take the next step.'}</p>
      <div className={styles.heroActions}><Link href={release?`/dashboard/releases/${release.id}`:'/distribution/start'} className={styles.primary}>{release?highlight.kind==='review'?'View release progress':'Open release':'Start a release'}<ArrowRight size={16}/></Link><Link className={styles.textLink} href={release?'/dashboard/releases':'/studio?view=engineers'}>{release?'Your catalogue':'Find an engineer'}<ArrowUpRight size={15}/></Link></div>
    </div>
    <div className={styles.heroArt}>{release?.artworkUrl ? <img src={artworkPreviewUrl(release.artworkUrl,640)} alt={`${title(release)} artwork`} width={480} height={480}/> : <div className={styles.record} aria-label={release?'Artwork not added':'Your music starts here'}><div/><Disc3 size={60} strokeWidth={.65}/></div>}<span className={styles.artCaption}>{release?release.artistName:'MADE BY YOU. RELEASED WITH HYMN.'}</span></div>
  </section>;
}

export function StudioDiscovery({releases}:{releases:Release[]}) {
  const candidates=releases.filter(release=>['review','released','partially_live'].includes(getReleasePortalStage(release)));
  const initial=studioHighlight(releases)?.release.id;
  const [selection,setSelection]=useState<number|null>(initial??candidates[0]?.id??null),[revision,setRevision]=useState(0);
  const selected=candidates.find(release=>release.id===selection)||candidates.find(release=>release.id===initial)||candidates[0];
  const id=selected?.id;
  const [result,setResult]=useState<{id:number;status:'ready'|'error';picks:Pick[]}|null>(null);
  useEffect(()=>{
    if(!id)return;
    const controller=new AbortController();setResult(null);
    fetch(`/api/playlist-reviews?view=recommendations&matched=1&releaseId=${id}`,{cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error();const data=await response.json();if(!Array.isArray(data.recommendations))throw Error();if(!controller.signal.aborted)setResult({id,status:'ready',picks:data.recommendations});}).catch(()=>{if(!controller.signal.aborted)setResult({id,status:'error',picks:[]});});
    return()=>controller.abort();
  },[id,revision]);
  const state=result?.id===id?result:null;
  return <div className={styles.discovery}>
    <section className={styles.playlists} aria-labelledby="studio-playlists-title">
      <header className={styles.sectionHeading}><div><p className={styles.eyebrow}>FIND YOUR NEXT LISTENERS</p><h2 id="studio-playlists-title">A place for your sound.</h2></div><Headphones size={21} strokeWidth={1.3}/></header>
      {selected ? <><label className={styles.trackSelect}>Playlist suggestions for<select aria-label="Choose a track for playlist suggestions" value={id} onChange={event=>setSelection(Number(event.target.value))}>{candidates.map(release=><option value={release.id} key={release.id}>{title(release)}</option>)}</select></label>
        {!state?<p className={styles.quiet} role="status">Finding playlist matches…</p>:state.status==='error'?<p className={styles.quiet} role="status">Playlist suggestions couldn’t load. <button type="button" onClick={()=>setRevision(value=>value+1)}>Try again</button></p>:state.picks.length?<div className={styles.picks}>{state.picks.map(pick=><Link key={pick.id} className={styles.pick} href={`/dashboard/playlists?releaseId=${id}&playlistId=${pick.id}`}>
          {pick.image?<img src={playlistCoverUrl(pick.image)} alt="" width={88} height={88}/>:<span className={styles.pickPlaceholder}><Headphones size={22}/></span>}<span><strong>{pick.name}</strong><small>{pick.reason}</small><em>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(pick.feeMinor/100)} / review</em></span><ArrowUpRight size={15}/></Link>)}</div>:<p className={styles.quiet}>No close matches for this track yet. Browse the curator catalogue to explore your options.</p>}
        <Link className={styles.textLink} href={`/dashboard/playlists?releaseId=${id}`}>Explore playlist reviews<ArrowRight size={15}/></Link><p className={styles.fine}>Suggestions use release tags. Curator review doesn’t guarantee playlist placement.</p>
      </>:<div className={styles.noTrack}><Headphones size={28} strokeWidth={1}/><p>Release something that’s yours.<br/>We’ll help you find where it fits.</p><Link className={styles.textLink} href="/dashboard/playlists">Explore curators<ArrowRight size={15}/></Link></div>}
    </section>
    <section className={styles.consultation} aria-labelledby="studio-ar-title"><div className={styles.callMark} aria-hidden="true"><MessageCircle size={27} strokeWidth={1}/><span/><span/></div><p className={styles.eyebrow}>A&R / ARTIST DEVELOPMENT</p><h2 id="studio-ar-title">A second ear.<br/>A clearer next step.</h2><p>Talk through your music with HYMN. Get perspective on your sound, release ideas and a practical plan for what comes next.</p><p><strong>{AR_RATE_LABEL}</strong> · One-hour session</p><ul><li>Feedback on your music</li><li>Release and audience strategy</li><li>Your next steps, made clear</li></ul><Link className={styles.primary} href={arConsultationHref(selected||studioHighlight(releases)?.release)}>Request an A&R call<ArrowRight size={16}/></Link><small className={styles.fine}>Request a callback to arrange your session and payment with HYMN.</small></section>
  </div>;
}
