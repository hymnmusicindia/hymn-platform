'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { conversionService, conversionServices, type ConversionService } from '@/lib/conversion-domain';
import { trackConversion } from '@/lib/conversion-client';

export function ConversionTracker(){
  const pathname=usePathname();
  useEffect(()=>{
    const service=conversionService(pathname,new URLSearchParams(location.search).get('product'));
    if(service)trackConversion(service,'service_viewed');
    const click=(event:MouseEvent)=>{
      const element=event.target instanceof Element?event.target.closest<HTMLElement>('[data-conversion-service],a'):null;
      if(!element)return;
      const explicit=element.dataset.conversionService as ConversionService|undefined;
      if(explicit&&conversionServices.includes(explicit)){trackConversion(explicit,'action_clicked');return;}
      const href=element.getAttribute('href');if(!href)return;
      try{const url=new URL(href,location.origin);if(url.origin!==location.origin)return;
        if(url.pathname==='/checkout'&&service)trackConversion(service,'action_clicked');
        else if(service&&(url.pathname==='/login'||url.pathname==='/distribution/start'||/^\/studio\/(?:start|book)/.test(url.pathname)))trackConversion(service,'action_clicked');
      }catch{/* Invalid or external destinations are ignored. */}
    };
    document.addEventListener('click',click);
    const observed=new WeakSet<Element>();
    const quotes=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;const node=entry.target as HTMLElement;const value=node.dataset.conversionCheckout as ConversionService;if(conversionServices.includes(value)){trackConversion(value,'service_viewed');trackConversion(value,'action_clicked');trackConversion(value,'checkout_started');}quotes.unobserve(node);}}, {threshold:.25});
    const scan=()=>document.querySelectorAll('[data-conversion-checkout]').forEach(node=>{if(!observed.has(node)){observed.add(node);quotes.observe(node);}});
    let frame=0;scan();const mutations=new MutationObserver(()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;scan();});});mutations.observe(document.body,{childList:true,subtree:true});
    return()=>{document.removeEventListener('click',click);quotes.disconnect();mutations.disconnect();cancelAnimationFrame(frame);};
  },[pathname]);
  return null;
}
