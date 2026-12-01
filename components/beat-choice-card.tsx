'use client';
import { useEffect, useState } from 'react';
import { Disc3, Check } from 'lucide-react';
import { DetailPeek } from './detail-peek';
import { artworkPreviewUrl } from '@/lib/artwork-preview';
import type { WizardBeat } from '@/lib/bundle-wizard';
import s from './quick-view.module.css';
type Format='mp3'|'wav'|'stems';
export function BeatChoiceCard({beat,selected,onToggle,onFormat}:{beat:WizardBeat;selected?:{licenseType:Format};onToggle:(format:Format)=>void;onFormat:(format:Format)=>void}){
 const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[beat.artwork]);
 const formats=Object.entries(beat.prices).filter(([,price])=>Number.isFinite(price)&&price>0) as [Format,number][];
 const format=selected?.licenseType||formats[0]?.[0]||'mp3',price=beat.prices[format];
 const cover=beat.artwork&&!failed?<img src={artworkPreviewUrl(beat.artwork,320)} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<Disc3 size={32} strokeWidth={1}/>;
 return <article className={s.profileCard} data-selected={Boolean(selected)||undefined}><div className={s.beatIdentity}><span className={s.beatArt}>{cover}</span><div><h3>{beat.title}</h3><p>{beat.producer}</p><small>{beat.bpm} BPM · {beat.genre}</small></div></div><audio className={s.preview} controls preload="none" src={beat.previewUrl} aria-label={`Preview ${beat.title}`}/><div className={s.priceLine}><div><strong>Rs {price.toLocaleString('en-IN')}</strong><small>{format.toUpperCase()} licence</small></div></div><div className={s.actions}><DetailPeek title={beat.title} eyebrow="FIND YOUR SOUND" actionLabel={selected?'Keep this beat':'Choose beat'} onAction={()=>{if(!selected)onToggle(format);}}><div className={s.detailIdentity}><span className={s.beatArt}>{cover}</span><div><strong>{beat.title}</strong><p>{beat.producer}</p></div></div><dl className={s.facts}><div><dt>Tempo</dt><dd>{beat.bpm} BPM</dd></div><div><dt>Genre</dt><dd>{beat.genre}</dd></div>{beat.keySignature&&<div><dt>Key</dt><dd>{beat.keySignature}</dd></div>}</dl><label className={s.formatLabel}>Licence format<select aria-label={`Licence for ${beat.title}`} value={format} onChange={event=>onFormat(event.target.value as Format)}>{formats.map(([key,amount])=><option key={key} value={key}>{key.toUpperCase()} · Rs {amount.toLocaleString('en-IN')}</option>)}</select></label><p>Compare usage limits at checkout. Non-exclusive licences do not include Content ID. Exclusive rights are available separately in the beat store.</p></DetailPeek><button type="button" className={selected?s.chosen:s.choose} onClick={()=>onToggle(format)} aria-pressed={Boolean(selected)}>{selected?<><Check size={15}/>Remove beat</>:'Choose beat'}</button></div></article>;
}
