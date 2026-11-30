'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Headphones, MessageSquare, RefreshCw } from 'lucide-react';
import { claimAudio, releaseAudio } from '@/lib/audio-focus';
import type { StudioWorkspaceView } from '@/lib/studio-workspace-view';
import styles from './studio-audio-review.module.css';
import {studioAudioReferences} from '@/lib/studio-audio-references';

const time = (seconds:number) => `${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
export function StudioAudioReview({ workspace, onTimestamp, seekRequest }: { workspace: StudioWorkspaceView; onTimestamp: (value:string) => void; seekRequest?:{assetId:string;seconds:number;sequence:number} }) {
  const files = useMemo(()=>studioAudioReferences({deliveries:workspace.deliveries,files:workspace.files}),[workspace.deliveries,workspace.files]);
  const [a,setA]=useState(''),[b,setB]=useState(''),[side,setSide]=useState<'A'|'B'>('A'),[position,setPosition]=useState(0),[error,setError]=useState('');
  const handledSeek=useRef(-1);
  const audio=useRef<HTMLAudioElement>(null),resume=useRef<{at:number;playing:boolean}|null>(null),current=files.find(file=>file.id===(side==='A'?a:b))||files[0];
  useEffect(()=>{setA(value=>files.some(file=>file.id===value)?value:files[0]?.id||'');setB(value=>files.some(file=>file.id===value)?value:files[1]?.id||files[0]?.id||'');},[files]); // Selection survives new deliveries.
  useEffect(()=>{const element=audio.current;return()=>{if(element){element.pause();releaseAudio(element);element.removeAttribute('src');element.load();}};},[]);
  useEffect(()=>{const element=audio.current;if(element&&resume.current){element.preload='metadata';element.load();}},[current?.id]);
  useEffect(()=>{
    if(!seekRequest||handledSeek.current===seekRequest.sequence)return;
    handledSeek.current=seekRequest.sequence;
    const file=files.find(item=>item.id===seekRequest.assetId),element=audio.current;
    if(!file||!element||!Number.isFinite(seekRequest.seconds)||seekRequest.seconds<0){setError('This audio reference is not available in the current project.');return;}
    element.pause();setError('');resume.current={at:seekRequest.seconds,playing:false};
    if(current?.id===file.id&&Number.isFinite(element.duration)){element.currentTime=Math.min(seekRequest.seconds,Math.max(0,element.duration-.05));setPosition(element.currentTime);resume.current=null;}
    else{setA(file.id);setSide('A');element.preload='metadata';if(current?.id===file.id)element.load();}
  },[seekRequest,files,current?.id]);
  function switchTo(next:'A'|'B',id?:string){const nextId=id??(next==='A'?a:b);if(nextId===current?.id){setSide(next);if(id!==undefined){if(next==='A')setA(id);else setB(id);}return;}const element=audio.current;resume.current={at:element?.currentTime||0,playing:!!element&&!element.paused};element?.pause();setError('');if(id!==undefined){if(next==='A')setA(id);else setB(id);}setSide(next);}
  if(!files.length)return null;
  return <section id="studio-audio-review" className={styles.review} aria-label="Versioned audio review"><header><Headphones size={18}/><div><h2>Listen across versions</h2><p>Compare source audio and delivered files. Switching keeps the same timestamp when possible.</p></div></header>
    <div className={styles.compare}>{(['A','B'] as const).map(label=><div key={label}><button type="button" aria-pressed={side===label} onClick={()=>switchTo(label)}>{label}</button><label>{label==='A'?'First version':'Compare with'}<select value={label==='A'?a:b} onChange={event=>switchTo(label,event.target.value)}>{files.map(file=><option value={file.id} key={file.id}>{file.name}</option>)}</select></label></div>)}</div>
    <strong className={styles.current}>{side} / {current?.name}</strong>
    <audio ref={audio} controls preload="none" src={current?`/api/assets/${current.id}/download`:undefined} onPlay={event=>claimAudio(event.currentTarget)} onTimeUpdate={event=>setPosition(event.currentTarget.currentTime)} onError={()=>setError('Audio could not load. Check your connection and project access, then retry.')} onLoadedMetadata={event=>{const element=event.currentTarget;const requested=resume.current;if(!requested)return;resume.current=null;element.currentTime=Math.min(requested.at,Number.isFinite(element.duration)?Math.max(0,element.duration-.05):requested.at);setPosition(element.currentTime);if(requested.playing)void element.play().catch(()=>setError('Tap play to continue this version.'));}}/>
    {error&&<p role="alert">{error} <button type="button" onClick={()=>{setError('');audio.current?.load();}}><RefreshCw size={14}/>Retry audio</button></p>}
    <button className={styles.timestamp} type="button" onClick={()=>onTimestamp(`[${current?.name} at ${time(position)}] `)}><MessageSquare size={15}/>Add {time(position)} to your feedback</button>
    <small>This adds a reference to your composer. Review and send it yourself; it does not request a revision or approve delivery. Files remain behind existing project access checks.</small>
  </section>;
}
