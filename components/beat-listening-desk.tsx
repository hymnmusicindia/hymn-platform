"use client";
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, SkipForward, ShoppingBag, UserPlus } from 'lucide-react';
import { useBeatPreviewPlayer } from './beat-preview-player';
import { relatedBeats, replayPeak } from '@/lib/beat-listening';
import type { StorefrontBeat } from '@/lib/beat-store';
import { artworkPreviewUrl } from '@/lib/artwork-preview';
import s from './beat-listening-desk.module.css';
const time=(seconds:number)=>`${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
export function BeatListeningDesk({beats}:{beats:StorefrontBeat[]}) {
 const player=useBeatPreviewPlayer(),active=player.activeBeat;
 const suggestions=useMemo(()=>active?relatedBeats(active,beats):[],[active,beats]);
 const producerId=active?.producer.id;
 const currentProducer=useRef(producerId);currentProducer.current=producerId;
 const [following,setFollowing]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{setFollowing(null);setNotice('');if(!producerId)return;const controller=new AbortController();fetch(`/api/producer-follows?ids=${producerId}`,{signal:controller.signal}).then(async r=>{if(!r.ok)return;const data=await r.json();if(!controller.signal.aborted)setFollowing(data.producers?.find((row:{id:number})=>row.id===producerId)?.following??null);}).catch(()=>{});return()=>controller.abort();},[producerId]);
 if(!active)return <section className={s.intro}><span>YOUR LISTENING DESK</span><h2>Find the one you can hear yourself on.</h2><p>Play a beat to build your queue, compare similar sounds and revisit your favourite moments.</p></section>;
 const record=player.listening[active.id],peak=replayPeak(record),index=player.queue.findIndex(beat=>beat.id===active.id),upNext=player.shuffle?player.queue.filter(beat=>beat.id!==active.id).slice(0,3):player.queue.slice(index+1,index+4);
 const sectionSize=Math.max(1,Math.ceil(player.duration/5/48));
 const follow=async()=>{if(!producerId||busy)return;setBusy(true);setNotice('');try{const response=await fetch('/api/producer-follows',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({producerId,following:!following})});const data=await response.json();if(currentProducer.current!==producerId)return;if(response.status===401){setNotice('Sign in to follow this producer.');return;}if(!response.ok)throw Error(data.error||'Could not follow. Try again.');setFollowing(data.producer.following);setNotice(data.producer.following?'Producer followed.':'Producer unfollowed.');}catch(error){setNotice(error instanceof Error?error.message:'Please retry.');}finally{setBusy(false);}};
 return <section className={s.desk} aria-label="Your listening desk">
  <header><div><span>YOUR LISTENING DESK</span><h2>{active.title}</h2><p>{active.producer.name} &middot; {active.bpm} BPM &middot; {active.keySignature||active.genre}</p></div><label className={s.auto}><input type="checkbox" checked={player.autoNext} onChange={event=>player.setAutoNext(event.target.checked)}/>Auto-next</label></header>
  <div className={s.columns}><div className={s.insights}><div className={s.summary}><strong>{time(record?.seconds??0)}</strong><span>listened this session</span></div>
   <div className={s.heat} aria-label="Your listening intensity across the preview">{Array.from({length:Math.min(48,Math.max(1,Math.ceil(player.duration/(5*sectionSize))))},(_,i)=>{const start=i*5*sectionSize;const heard=(record?.bins.slice(i*sectionSize,(i+1)*sectionSize)??[]).reduce((sum,value)=>sum+(value??0),0);return <button key={i} type="button" disabled={!player.duration} onClick={()=>player.seek(start)} style={{opacity:.22+Math.min(1,heard/(10*sectionSize))*.78}} aria-label={`Seek to ${time(start)}; ${Math.round(heard)} seconds listened in this section`} title={`${time(start)} - ${Math.round(heard)}s listened`}/>;})}</div>
   <p className={s.hint}>{peak?<button type="button" onClick={()=>player.seek(peak.start)}>Your most replayed: {time(peak.start)}&ndash;{time(peak.end)} <Play size={12}/></button>:'Replay a favourite moment to highlight it here. Brighter sections mean more listening.'}</p>
   <div className={s.actions}><button type="button" onClick={()=>player.openLicensing(active)}><ShoppingBag size={15}/>Compare licences</button>{producerId&&<button type="button" disabled={busy} onClick={()=>void follow()}><UserPlus size={15}/>{busy?'Saving...':following?'Following':'Follow producer'}</button>}{active.producer.slug&&<Link href={`/beat-store/producers/${encodeURIComponent(active.producer.slug)}`}>Visit producer store</Link>}</div>
   {notice&&<p role="status">{notice}{notice.startsWith('Sign in')&&<> <Link href="/login?next=%2Fbeat-store">Sign in</Link></>}</p>}
   <small>Listening details stay in this session. They are your activity, not audience popularity.</small>
  </div><div className={s.next}><h3>{player.shuffle?'In your queue (shuffle)':'Up next'} <span>{player.autoNext?'Plays automatically':'Manual playback'}</span></h3>{upNext.length?upNext.map(beat=><button type="button" key={beat.id} onClick={()=>player.playBeat(beat,player.queue)}><span><strong>{beat.title}</strong><small>{beat.producer.name}</small></span><SkipForward size={15}/></button>):<p>End of this queue. Explore a suggestion below to keep listening.</p>}</div></div>
  {suggestions.length>0&&<div className={s.suggestions}><h3>Keep exploring <span>Based on the sound of this beat</span></h3><div className={s.rail}>{suggestions.map(({beat,reason})=><button type="button" key={beat.id} onClick={()=>player.playBeat(beat,[beat,...relatedBeats(beat,beats).map(item=>item.beat)])}><img src={artworkPreviewUrl(beat.coverImage,160)} alt="" loading="lazy"/><span><small>{reason}</small><strong>{beat.title}</strong><span>{beat.bpm} BPM &middot; {beat.producer.name}</span></span><Play size={16}/></button>)}</div></div>}
 </section>;
}
