'use client';
import type { ConversionEvent, ConversionService } from './conversion-domain';
let pending:Promise<unknown>=Promise.resolve();

export function trackConversion(service:ConversionService,stage:ConversionEvent['stage'],reason?:ConversionEvent['reason']) {
  if(typeof window==='undefined'||navigator.doNotTrack==='1'||(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl)return;
  try {
    if(localStorage.getItem('hymn-measurement-opt-out')==='true')return;
    let session=sessionStorage.getItem('hymn-conversion-session');
    if(!session){session=crypto.randomUUID();sessionStorage.setItem('hymn-conversion-session',session);}
    const device=innerWidth<768?'mobile':innerWidth<1024?'tablet':'desktop';
    const body=JSON.stringify({id:crypto.randomUUID(),session,service,stage,device,...(reason?{reason}:{})});
    pending=pending.catch(()=>undefined).then(()=>{
      if(localStorage.getItem('hymn-measurement-opt-out')==='true'||sessionStorage.getItem('hymn-conversion-session')!==session)return;
      return fetch('/api/conversion/events',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,signal:AbortSignal.timeout(5000),body});
    }).catch(()=>undefined);
  }catch{/* Measurement never interrupts a customer action. */}
}
