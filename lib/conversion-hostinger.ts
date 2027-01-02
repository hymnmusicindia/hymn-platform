import 'server-only';
import { operationsPool, operationsRows } from './hostinger-operations';
import type { ConversionRow } from './conversion';

export type OperationsConversionEvent = { key:string; event:string; source:'client'|'server'; userId?:number|null; session?:string; service:string; device?:string; amountMinor?:number; currency?:string; createdAt?:Date };
export async function writeOperationsConversion(event: OperationsConversionEvent) {
  await (await operationsPool()).execute(`INSERT IGNORE INTO hymn_conversion_events
    (event_key,event,source,user_id,session_id,service,device,amount_minor,currency,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [event.key,event.event,event.source,event.userId??null,event.session??null,event.service,event.device||'unknown',event.amountMinor??0,event.currency||'INR',event.createdAt||new Date()]);
}
export async function operationsPaymentTouch(userId:number,service:string) {
  return (await operationsRows<{session_id:string;device:string}>(`SELECT session_id,device FROM hymn_conversion_events
    WHERE user_id=? AND service=? AND event='conversion_payment_attempted' AND source='client' AND created_at>=?
    ORDER BY created_at DESC LIMIT 1`,[userId,service,new Date(Date.now()-1800000)]))[0];
}
export async function operationsConversionReport(since:Date,device:string):Promise<ConversionRow[]> {
  const migration=await operationsRows<{value_json:string}>("SELECT value_json FROM hymn_operations_state WHERE state_key='conversion-history-copy'");
  if(!migration[0]||JSON.parse(migration[0].value_json).complete!==true)throw Error('Purchase-journey history is being copied to Hostinger. Please try again shortly.');
  const rows = await operationsRows<ConversionRow>(`WITH activity AS (
    SELECT * FROM hymn_conversion_events WHERE created_at>=? AND (?='all' OR device=?)
  ), viewed AS (
    SELECT *,MIN(CASE WHEN event='conversion_service_viewed' AND source='client' THEN created_at END)
      OVER(PARTITION BY service,device,session_id) AS view_time FROM activity
  ), selected AS (
    SELECT *,MIN(CASE WHEN event='conversion_action_clicked' AND source='client' AND created_at>=view_time THEN created_at END)
      OVER(PARTITION BY service,device,session_id) AS action_time FROM viewed
  ), checking AS (
    SELECT *,MIN(CASE WHEN event='conversion_checkout_started' AND source='client' AND created_at>=action_time THEN created_at END)
      OVER(PARTITION BY service,device,session_id) AS checkout_time FROM selected
  ), attempting AS (
    SELECT *,MIN(CASE WHEN event='conversion_payment_attempted' AND source='client' AND created_at>=checkout_time THEN created_at END)
      OVER(PARTITION BY service,device,session_id) AS attempt_time FROM checking
  ), journeys AS (
    SELECT service,device,session_id,MIN(view_time) AS viewed,MIN(action_time) AS action,
      MIN(checkout_time) AS checkout,MIN(attempt_time) AS attempt,
      MAX(CASE WHEN event='conversion_payment_confirmed' AND source='server' AND created_at>=attempt_time THEN created_at END) AS paid,
      MAX(event='conversion_payment_failed') AS failed,MAX(event='conversion_payment_cancelled') AS cancelled
    FROM attempting WHERE session_id IS NOT NULL GROUP BY service,device,session_id
  ), funnel AS (
    SELECT service,device,SUM(viewed IS NOT NULL) AS views,COALESCE(SUM(action>=viewed),0) AS actions,
      COALESCE(SUM(action>=viewed AND checkout>=action),0) AS checkouts,
      COALESCE(SUM(action>=viewed AND checkout>=action AND attempt>=checkout),0) AS attempts,
      COALESCE(SUM(action>=viewed AND checkout>=action AND attempt>=checkout AND paid>=attempt),0) AS paid,
      SUM(failed) AS failures,SUM(cancelled) AS cancellations FROM journeys GROUP BY service,device
  ), payments AS (
    SELECT service,device,COUNT(*) AS confirmed,SUM(CASE WHEN currency='INR' THEN amount_minor ELSE 0 END) AS amount
    FROM activity WHERE event='conversion_payment_confirmed' AND source='server' GROUP BY service,device
  ), dimensions AS (SELECT service,device FROM funnel UNION SELECT service,device FROM payments)
  SELECT d.service,d.device,COALESCE(f.views,0) AS views,COALESCE(f.actions,0) AS actions,
    COALESCE(f.checkouts,0) AS checkouts,COALESCE(f.attempts,0) AS attempts,COALESCE(f.paid,0) AS paid,
    COALESCE(f.failures,0) AS failures,COALESCE(f.cancellations,0) AS cancellations,
    COALESCE(p.confirmed,0) AS confirmed,COALESCE(p.amount,0) AS amount
  FROM dimensions d LEFT JOIN funnel f ON d.service=f.service AND d.device=f.device
  LEFT JOIN payments p ON d.service=p.service AND d.device=p.device ORDER BY d.service,d.device`,[since,device,device]);
  return rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,['service','device'].includes(key)?value:Number(value)])) as ConversionRow);
}
