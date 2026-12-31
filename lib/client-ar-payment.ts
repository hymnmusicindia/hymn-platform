'use client';
import { measuredPaymentOptions, measurePaymentFailures } from '@/lib/conversion-payment-options';
import { loadBioRazorpay } from './client-razorpay';

async function paymentRequest(body:unknown) {
  const response=await fetch('/api/consultation/payment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error||'Payment could not be confirmed. Retry to check your existing payment.');
  return result;
}

export async function payForArConsultation(draft:{idempotencyKey:string;[key:string]:unknown}) {
  // Always check the existing order first, including after a refresh or interrupted verification.
  const recovered=await paymentRequest({action:'recover',requestKey:draft.idempotencyKey});
  if(recovered.confirmation) return recovered.confirmation;
  await loadBioRazorpay();
  if(!window.Razorpay) throw new Error('Secure checkout is unavailable. Please try again.');
  const RazorpayCheckout=window.Razorpay;
  const order=await paymentRequest({action:'create',draft});
  return new Promise((resolve,reject)=>{
    let verifying=false;
    const checkout=measurePaymentFailures('consultation', new RazorpayCheckout(measuredPaymentOptions('consultation', {key:order.key,order_id:order.orderId,amount:order.amount,currency:order.currency,name:'HYMN Music',description:`A&R consultation · ${order.quote.hours} hour(s)`,prefill:{name:order.customer.name,email:order.customer.email},
      handler:(payment:{razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string})=>{
        verifying=true;
        void paymentRequest({action:'verify',...payment}).then(result=>resolve(result.confirmation),reject);
      },modal:{ondismiss:()=>{if(!verifying) reject(new Error('Checkout closed. Your details are saved; continue when you are ready.'));}}
    })));
    checkout.open();
  });
}
