import { after, NextResponse } from 'next/server';
import { z, ZodError } from 'zod';
import { getSession } from '@/lib/session';
import { isSameAppOrigin } from '@/lib/request-origin';
import { consumeRateLimit } from '@/lib/rate-limit';
import { ConsultationPortalError } from '@/lib/consultation-portal';
import { createArPayment, completeArPayment, recoverArPayment } from '@/lib/ar-consultation-payment';
import { verifyRazorpaySignature } from '@/lib/razorpay';

export const runtime='nodejs';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store'};
const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),draft:z.unknown()}).strict(),
  z.object({action:z.literal('recover'),requestKey:z.string().uuid()}).strict(),
  z.object({action:z.literal('verify'),razorpay_order_id:z.string().min(1).max(100),razorpay_payment_id:z.string().min(1).max(100),razorpay_signature:z.string().min(1).max(200)}).strict()
]);
export async function POST(request:Request) {
  try {
    if(!isSameAppOrigin(request)) return NextResponse.json({error:'Same-origin request required.'},{status:403,headers});
    if(!request.headers.get('content-type')?.startsWith('application/json')) return NextResponse.json({error:'JSON content required.'},{status:415,headers});
    if(Number(request.headers.get('content-length')||0)>32000) return NextResponse.json({error:'Request too large.'},{status:413,headers});
    const session=await getSession();
    if(!session) return NextResponse.json({error:'Sign in to continue.'},{status:401,headers});
    const limit=await consumeRateLimit({scope:'ar-payment',identity:String(session.sub),limit:30,windowSeconds:3600});
    if(!limit.allowed) return NextResponse.json({error:'Please wait before retrying checkout.'},{status:429,headers});
    const text=await request.text();
    if(text.length>32000) return NextResponse.json({error:'Request too large.'},{status:413,headers});
    const data=action.parse(JSON.parse(text));
    if(data.action==='create') return NextResponse.json(await createArPayment(session.sub,data.draft),{headers});
    if(data.action==='verify'&&!verifyRazorpaySignature(data.razorpay_order_id,data.razorpay_payment_id,data.razorpay_signature)) return NextResponse.json({error:'Payment signature could not be verified.'},{status:400,headers});
    const result=data.action==='recover'?await recoverArPayment(session.sub,data.requestKey):await completeArPayment(data.razorpay_order_id,data.razorpay_payment_id,session.sub);
    if(result) after(async()=>{
      if(result.appointmentEventId) {await (await import('@/lib/team/google-calendar')).syncGoogleCalendar(undefined,result.appointmentEventId);await (await import('@/lib/team/appointments')).processAppointments(result.appointmentEventId,4);}
    });
    return NextResponse.json({confirmation:result},{headers});
  } catch(error) {
    if(error instanceof ConsultationPortalError) return NextResponse.json({error:error.message},{status:error.status,headers});
    if(error instanceof ZodError||error instanceof SyntaxError) return NextResponse.json({error:'Check your session details and try again.'},{status:400,headers});
    console.error('AR_CHECKOUT_PENDING',{name:error instanceof Error?error.name:'Unknown'});
    return NextResponse.json({error:'We could not finish payment verification. Retry to check your existing payment before paying again.'},{status:503,headers});
  }
}
