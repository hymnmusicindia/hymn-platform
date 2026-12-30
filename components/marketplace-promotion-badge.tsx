'use client';
import { useEffect,useRef,useState } from 'react';
import { Zap } from 'lucide-react';
import s from './marketplace-promotions.module.css';
export function marketplaceEvent(surface:'BEAT'|'ENGINEER_GIG',kind:'visit'|'impression'|'click',campaignId?:string){void fetch('/api/marketplace/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({surface,kind,campaignId}),keepalive:true}).catch(()=>{});}
export function MarketplaceVisit({surface}:{surface:'BEAT'|'ENGINEER_GIG'}){useEffect(()=>marketplaceEvent(surface,'visit'),[surface]);return null;}
export function useLivePromotion<T extends {id:string;endsAt:string}>(promotion?:T){
 const [expired,setExpired]=useState(false);
 useEffect(()=>{setExpired(false);if(!promotion)return;let timer:ReturnType<typeof setTimeout>;const check=()=>{const remaining=new Date(promotion.endsAt).getTime()-Date.now();if(remaining<=0)setExpired(true);else timer=setTimeout(check,Math.min(remaining,2147483647));};check();return()=>clearTimeout(timer);},[promotion?.id,promotion?.endsAt]);
 return promotion&&!expired&&new Date(promotion.endsAt)>new Date()?promotion:null;
}
export function PromotionBadge({id,surface,label='Sponsored'}:{id:string;surface:'BEAT'|'ENGINEER_GIG';label?:string}){
 const ref=useRef<HTMLSpanElement>(null);
 useEffect(()=>{const element=ref.current;if(!element)return;let timer:ReturnType<typeof setTimeout>|undefined,recorded=false;const observer=new IntersectionObserver(entries=>{if(entries[0]?.isIntersecting&&!recorded){timer=setTimeout(()=>{recorded=true;marketplaceEvent(surface,'impression',id);observer.disconnect();},1000);}else if(timer)clearTimeout(timer);},{threshold:.5});observer.observe(element);return()=>{observer.disconnect();if(timer)clearTimeout(timer);};},[id,surface]);
 return <span ref={ref} className={s.badge} title="Paid promotion" aria-label="Paid promotion"><Zap size={12} fill="currentColor"/>{label}</span>;
}
