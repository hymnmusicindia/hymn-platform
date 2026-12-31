'use client';
import { trackConversion } from './conversion-client';
import type { ConversionService } from './conversion-domain';

export function measurePaymentFailures<T extends object>(service:ConversionService,checkout:T):T{
  const observed=checkout as T & {on?:(event:string,callback:()=>void)=>unknown};
  observed.on?.('payment.failed',()=>trackConversion(service,'payment_failed','provider'));
  return checkout;
}

/** Instruments existing payment callbacks without changing payment decisions or their return values. */
export function measuredPaymentOptions<T extends Record<string,unknown>>(service:ConversionService,options:T):T{
  trackConversion(service,'action_clicked');
  trackConversion(service,'checkout_started');
  trackConversion(service,'payment_attempted');
  let returned=false;
  const handler=options.handler as ((...args:unknown[])=>unknown)|undefined;
  const modal=(options.modal||{}) as Record<string,unknown>;
  const dismiss=modal.ondismiss as (()=>unknown)|undefined;
  return {...options,handler:(...args:unknown[])=>{
    returned=true;
    try{const result=handler?.(...args);if(result instanceof Promise)return result.catch(error=>{trackConversion(service,'payment_failed','verification');throw error;});return result;}
    catch(error){trackConversion(service,'payment_failed','verification');throw error;}
  },modal:{...modal,ondismiss:()=>{if(!returned)trackConversion(service,'payment_cancelled');return dismiss?.();}}} as T;
}
