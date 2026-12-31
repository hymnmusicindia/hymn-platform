'use client';
import { measuredPaymentOptions, measurePaymentFailures } from '@/lib/conversion-payment-options';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { loadBioRazorpay } from '@/lib/client-razorpay';
import { studioBulkQuote } from '@/lib/commerce-offers';
import type { WizardEngineer } from '@/lib/bundle-wizard';
import styles from './bundle-builder.module.css';

async function post(url:string, body:unknown) {
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const value=await response.json();if(!response.ok)throw Error(value.error||'Checkout is unavailable. Please retry.');return value;
}
export function BundleStudioCheckout({engineer,quantity,onBusyChange,onCompleted,purchases=[]}:{engineer:WizardEngineer;quantity:number;onBusyChange?:(busy:boolean)=>void;onCompleted?:(orderId:string)=>void;purchases?:{id:number;title:string;ready:boolean}[]}) {
  const [title,setTitle]=useState(''),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[paid,setPaid]=useState(false);
  const [linkedBeat,setLinkedBeat]=useState('');
  const order=useRef<string|null>(null),requestKey=useRef<string|null>(null),lockedScope=useRef<string|null>(null);
  useEffect(()=>{onBusyChange?.(busy);},[busy,onBusyChange]);
  const beatOfferAvailable=quantity===1&&engineer.beatPrice!==null&&engineer.beatPrice>0&&engineer.beatPrice<engineer.price;
  const offer=studioBulkQuote(linkedBeat&&beatOfferAvailable?engineer.beatPrice!:engineer.price,quantity);
  async function pay(event:React.FormEvent) {
    event.preventDefault();if(busy||!accepted||!title.trim())return;setBusy(true);setError('');
    try {
      const scope=JSON.stringify([engineer.id,quantity,title.trim(),linkedBeat]);
      if(lockedScope.current&&lockedScope.current!==scope)throw Error('This checkout already has a saved project. Resume it below before starting a different scope.');
      lockedScope.current=scope;requestKey.current??=crypto.randomUUID();
      const created=order.current?null:await post('/api/studio/orders',{listingPublicId:engineer.id,projectTitle:title,trackCount:quantity,beatPurchaseId:linkedBeat?Number(linkedBeat):undefined,expectedAmountMinor:offer.payableMinor,idempotencyKey:requestKey.current,termsAccepted:true});
      order.current??=created.order.publicId;
      const payment=await post(`/api/studio/orders/${order.current}/payment`,{idempotencyKey:`${requestKey.current}-payment`});
      if(payment.amount!==offer.payableMinor)throw Error('The saved project price differs from this plan. Open the saved project to review its bill before paying.');
      await loadBioRazorpay();if(!window.Razorpay)throw Error('Secure payment could not load. Retry this saved project.');
      const checkout=measurePaymentFailures('studio', new window.Razorpay(measuredPaymentOptions('studio', {key:payment.key,amount:payment.amount,currency:payment.currency,order_id:payment.orderId,name:'HYMN Studio',description:`${quantity} track${quantity===1?'':'s'} · ${engineer.name}`,modal:{ondismiss:()=>setBusy(false)},handler:async(result:{razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string})=>{try{await post('/api/studio/payments/verify',result);setPaid(true);onBusyChange?.(false);onCompleted?.(order.current!);}catch(cause){setError(cause instanceof Error?cause.message:'Payment verification is pending. Open your saved project before paying again.');}finally{setBusy(false);}}})));
      checkout.on('payment.failed',value=>{setError(value.error?.description||'Payment failed. Retry this saved order.');setBusy(false);});checkout.open();
    }catch(cause){setError(cause instanceof Error?cause.message:'Could not start payment.');setBusy(false);}
  }
  if(paid)return <div role="status"><h3>Your Studio payment is confirmed</h3><p>Upload the source files and keep all {quantity} tracks in the agreed project scope.</p><Link className={styles.primary} href={`/studio/orders/${order.current}`}>Open project workspace</Link></div>;
  return <form className={styles.checkoutForm} onSubmit={event=>void pay(event)}><h3>{engineer.name} · {quantity} track{quantity===1?'':'s'}</h3><p>{engineer.days*quantity} day estimated delivery · {engineer.revisions*quantity} included revisions across this project.</p><p><strong>₹{(offer.payableMinor/100).toLocaleString('en-IN')}</strong>{offer.discountMinor>0&&<> · You save ₹{(offer.discountMinor/100).toLocaleString('en-IN')} ({offer.rate}%)</>}</p>{beatOfferAvailable&&purchases.some(p=>p.ready)&&<label>Use your beat-customer offer<select disabled={busy||Boolean(order.current)} value={linkedBeat} onChange={event=>setLinkedBeat(event.target.value)}><option value="">Standard project price</option>{purchases.filter(p=>p.ready).map(p=><option key={p.id} value={p.id}>{p.title} - eligible beat price</option>)}</select><span>One linked beat, one track. The server checks your licence before applying this price.</span></label>}<label>Project title<input required maxLength={160} value={title} disabled={Boolean(order.current)||busy} onChange={event=>setTitle(event.target.value)} /></label>{quantity>1&&<p>One project covering {quantity} tracks. Supply a separate, clearly named set of stems for each track. All tracks must be included in the final delivery.</p>}<label className={styles.consent}><input type="checkbox" checked={accepted} onChange={event=>setAccepted(event.target.checked)} /><span>I accept the <Link href="/policies/studio-services-terms" target="_blank">Studio Services Terms</Link> and have the rights to provide these files.</span></label><p className={styles.small}>Bulk and beat-customer prices are separate offers. Studio does not accept checkout coupons or HYMN checkout credits. Source files are supplied after payment.</p>{error&&<p role="alert">{error}</p>}<button data-conversion-checkout="studio" className={styles.primary} disabled={busy||!accepted||!title.trim()}>{busy?'Opening secure payment…':`Pay ₹${(offer.payableMinor/100).toLocaleString('en-IN')}`}</button>{order.current&&<Link href={`/studio/orders/${order.current}`}>Resume saved project</Link>}</form>;
}
