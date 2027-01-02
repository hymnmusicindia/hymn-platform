import { prisma } from '@/lib/prisma';
import type { ConversionService } from './conversion-domain';
import { operationsConfigured } from './hostinger-operations';
import { operationsConversionReport, operationsPaymentTouch, writeOperationsConversion } from './conversion-hostinger';

/** Call only after persisted payment confirmation. Browser reports cannot create this event. */
export async function recordConversionPayment(input:{service:ConversionService;paymentKey:string;userId:number;amountMinor:number;currency?:string}){
  try{
    if(operationsConfigured()){
      const touch=await operationsPaymentTouch(input.userId,input.service);
      await writeOperationsConversion({key:`conversion-paid:${input.service}:${input.paymentKey}`,event:'conversion_payment_confirmed',source:'server',userId:input.userId,service:input.service,amountMinor:input.amountMinor,currency:input.currency||'INR',session:touch?.session_id,device:touch?.device});
      return;
    }
    const touch=await prisma.growthEvent.findFirst({where:{userId:input.userId,source:'client',event:'conversion_payment_attempted',createdAt:{gte:new Date(Date.now()-30*60_000)},properties:{path:['service'],equals:input.service}},orderBy:{createdAt:'desc'},select:{properties:true}});
    const properties=touch?.properties as {session?:string;device?:string}|null;
    await prisma.growthEvent.createMany({data:[{key:`conversion-paid:${input.service}:${input.paymentKey}`,event:'conversion_payment_confirmed',source:'server',userId:input.userId,properties:{service:input.service,amountMinor:input.amountMinor,currency:input.currency||'INR',...(properties?.session?{session:properties.session,device:properties.device||'unknown'}:{})}}],skipDuplicates:true});
  }catch{console.warn('Conversion payment observation unavailable; payment remains confirmed.');}
}

export type ConversionRow={service:string;device:string;views:number;actions:number;checkouts:number;attempts:number;paid:number;failures:number;cancellations:number;confirmed:number;amount:number};
export async function conversionReport(since:Date,device:string){
  if(operationsConfigured()) return operationsConversionReport(since,device);
  return prisma.$queryRaw<ConversionRow[]>`
    WITH activity AS (
      SELECT event,source,created_at,properties->>'session' AS session,properties->>'service' AS service,
        COALESCE(properties->>'device','unknown') AS device,properties
      FROM growth_events WHERE created_at >= (${since.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND event LIKE 'conversion_%'
      AND (${device}='all' OR properties->>'device'=${device})
    ), viewed AS (
      SELECT *,MIN(created_at) FILTER(WHERE event='conversion_service_viewed' AND source='client') OVER(PARTITION BY service,device,session) AS view_time FROM activity
    ), selected AS (
      SELECT *,MIN(created_at) FILTER(WHERE event='conversion_action_clicked' AND source='client' AND created_at>=view_time) OVER(PARTITION BY service,device,session) AS action_time FROM viewed
    ), checking AS (
      SELECT *,MIN(created_at) FILTER(WHERE event='conversion_checkout_started' AND source='client' AND created_at>=action_time) OVER(PARTITION BY service,device,session) AS checkout_time FROM selected
    ), attempting AS (
      SELECT *,MIN(created_at) FILTER(WHERE event='conversion_payment_attempted' AND source='client' AND created_at>=checkout_time) OVER(PARTITION BY service,device,session) AS attempt_time FROM checking
    ), journeys AS (
      SELECT service,device,session,
        MIN(view_time) AS viewed,MIN(action_time) AS action,MIN(checkout_time) AS checkout,MIN(attempt_time) AS attempt,
        MAX(created_at) FILTER(WHERE event='conversion_payment_confirmed' AND source='server' AND created_at>=attempt_time) AS paid,
        BOOL_OR(event='conversion_payment_failed') AS failed,BOOL_OR(event='conversion_payment_cancelled') AS cancelled
      FROM attempting WHERE session IS NOT NULL GROUP BY service,device,session
    ), funnel AS (
      SELECT service,device,
        COUNT(*) FILTER(WHERE viewed IS NOT NULL)::int AS views,
        COUNT(*) FILTER(WHERE action >= viewed)::int AS actions,
        COUNT(*) FILTER(WHERE action >= viewed AND checkout >= action)::int AS checkouts,
        COUNT(*) FILTER(WHERE action >= viewed AND checkout >= action AND attempt >= checkout)::int AS attempts,
        COUNT(*) FILTER(WHERE action >= viewed AND checkout >= action AND attempt >= checkout AND paid >= attempt)::int AS paid,
        COUNT(*) FILTER(WHERE failed)::int AS failures,COUNT(*) FILTER(WHERE cancelled)::int AS cancellations
      FROM journeys GROUP BY service,device
    ), payments AS (
      SELECT service,device,COUNT(*)::int AS confirmed,
        COALESCE(SUM(CASE WHEN properties->>'currency'='INR' THEN (properties->>'amountMinor')::numeric ELSE 0 END),0)::float AS amount
      FROM activity WHERE event='conversion_payment_confirmed' AND source='server' GROUP BY service,device
    ) SELECT COALESCE(f.service,p.service) AS service,COALESCE(f.device,p.device) AS device,
      COALESCE(views,0)::int AS views,COALESCE(actions,0)::int AS actions,COALESCE(checkouts,0)::int AS checkouts,
      COALESCE(attempts,0)::int AS attempts,COALESCE(paid,0)::int AS paid,COALESCE(failures,0)::int AS failures,
      COALESCE(cancellations,0)::int AS cancellations,COALESCE(confirmed,0)::int AS confirmed,COALESCE(amount,0)::float AS amount
    FROM funnel f FULL OUTER JOIN payments p ON f.service=p.service AND f.device=p.device ORDER BY service,device`;
}
