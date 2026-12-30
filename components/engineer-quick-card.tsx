'use client';
import { PromotionBadge, marketplaceEvent, useLivePromotion } from './marketplace-promotion-badge';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Check, Clock3, Headphones, RotateCcw, ArrowUpRight } from 'lucide-react';
import { DetailPeek } from './detail-peek';
import type { WizardEngineer } from '@/lib/bundle-wizard';
import { studioBulkQuote } from '@/lib/commerce-offers';
import s from './quick-view.module.css';

const money=(n:number)=>`Rs ${n.toLocaleString('en-IN',{maximumFractionDigits:2})}`;
export function EngineerPortrait({name,photo}:{name:string;photo?:string|null}) {
 const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[photo]);
 return <span className={s.portrait}>{photo&&!failed?<img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span aria-hidden="true">{name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase()||<Headphones size={24}/>}</span>}</span>;
}
export function EngineerQuickCard({engineer,quantity=1,selected=false,onSelect,profileHref}:{engineer:WizardEngineer;quantity?:number;selected?:boolean;onSelect?:()=>void;profileHref?:string}) {
 const promotion=useLivePromotion(engineer.promotion);
 const offer=studioBulkQuote(engineer.price,quantity),profile=profileHref||`/studio/engineers/${engineer.slug}`;
 const label=selected?'Engineer selected':'Choose this engineer';
 return <article onClickCapture={()=>{if(promotion)marketplaceEvent('ENGINEER_GIG','click',promotion.id);}} className={s.profileCard} data-selected={selected||undefined}>
  <div className={s.identity}><EngineerPortrait name={engineer.name} photo={engineer.photo}/><div><h3>{engineer.name}{promotion&&<PromotionBadge id={promotion.id} surface="ENGINEER_GIG"/>}{engineer.verified&&<BadgeCheck size={16} aria-label="Verified engineer"/>}</h3><p>Mixing & mastering</p></div>{selected&&<span className={s.selectedMark} aria-label="Selected"><Check size={15}/></span>}</div>
  <div className={s.quickFacts}><span><Clock3 size={14}/>{engineer.days*quantity} day estimate</span><span><RotateCcw size={14}/>{engineer.revisions*quantity} revisions</span></div>
  <div className={s.priceLine}><div><strong>{money(offer.payableMinor/100)}</strong><small>/ {quantity} {quantity===1?'track':'tracks'}</small></div>{offer.rate>0&&<span className={s.saving}>{offer.rate}% bulk saving</span>}</div>
  <div className={s.actions}><DetailPeek title={engineer.name} eyebrow="YOUR SOUND PARTNER" actionLabel={onSelect?label:'Open profile'} actionHref={onSelect?undefined:profile} onAction={onSelect}>
    <div className={s.detailIdentity}><EngineerPortrait name={engineer.name} photo={engineer.photo}/><div><strong>{engineer.title}</strong><p>{engineer.verified?'Verified engineer':'Independent sound engineer'}</p></div></div>
    {(engineer.bio||engineer.description)&&<p>{engineer.bio||engineer.description}</p>}
    <dl className={s.facts}><div><dt>Your project</dt><dd>{quantity} {quantity===1?'track':'tracks'}</dd></div><div><dt>Estimated delivery</dt><dd>{engineer.days*quantity} days</dd></div><div><dt>Included revisions</dt><dd>{engineer.revisions*quantity} across the project</dd></div><div><dt>Project price</dt><dd>{money(offer.payableMinor/100)}</dd></div>{offer.discountMinor>0&&<div><dt>Bulk saving</dt><dd>{money(offer.discountMinor/100)} ({offer.rate}%)</dd></div>}</dl>
    {!!engineer.genres.length&&<><h3>Sounds they work with</h3><div className={s.tags}>{engineer.genres.map(genre=><span key={genre}>{genre}</span>)}</div></>}
    {!!engineer.deliverables?.length&&<><h3>What you receive</h3><ul>{engineer.deliverables.map(item=><li key={item}>{item}</li>)}</ul></>}
    {engineer.beatPrice!==null&&engineer.beatPrice<engineer.price&&<p className={s.note}>Own an eligible HYMN beat? Single-track projects may qualify for {money(engineer.beatPrice)}. This price does not stack with bulk offers.</p>}
    {quantity>1&&<p className={s.note}>One project covering {quantity} tracks. Delivery and revisions shown above cover the full project.</p>}
    <Link className={s.profileLink} href={profile}>Hear work & view profile <ArrowUpRight size={15}/></Link>
  </DetailPeek>{onSelect?<button type="button" className={selected?s.chosen:s.choose} aria-label={label} aria-pressed={selected} onClick={onSelect}>{selected?<><Check size={15}/>Selected</>:'Choose engineer'}</button>:<Link className={s.choose} href={profile}>View profile<ArrowUpRight size={15}/></Link>}</div>
 </article>;
}
