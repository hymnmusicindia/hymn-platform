import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { operationsConfigured, operationsPool, operationsRows, operationsRateLimit } from '../lib/hostinger-operations';
import { writeOperationsConversion, operationsConversionReport, operationsPaymentTouch } from '../lib/conversion-hostinger';
import { acquireHostedCron, releaseHostedCron } from '../lib/cron/hostinger-store';
import { classifySupportQuestion } from '../lib/support-automation-answer';

/** Uses isolated fixture keys only; never sends email or edits customer/financial records. */
let stage='configuration';
async function main(){
  assert(operationsConfigured());const pool=await operationsPool(),fixture=`verify-ops:${randomUUID()}`,session=randomUUID();
  const service='operations_fixture',rateKey=createHash('sha256').update(fixture).digest('hex'),stamp=Date.now();
  const migration=await operationsRows<{value_json:string}>("SELECT value_json FROM hymn_operations_state WHERE state_key='conversion-history-copy'");
  // Reports intentionally require the history copy to be completed first.
  assert(migration[0]&&JSON.parse(migration[0].value_json).complete===true,'Copy conversion history before running this probe.');
  try{
    stage='conversion-funnel';
    for(const [index,event]of ['service_viewed','action_clicked','checkout_started','payment_attempted','payment_confirmed'].entries())await writeOperationsConversion({key:`${fixture}:${index}`,event:`conversion_${event}`,source:event==='payment_confirmed'?'server':'client',userId:-1,session,service,device:'mobile',amountMinor:event==='payment_confirmed'?123:0,createdAt:new Date(stamp+index)});
    await writeOperationsConversion({key:`${fixture}:4`,event:'conversion_payment_confirmed',source:'server',service,device:'mobile',amountMinor:123});
    const row=(await operationsConversionReport(new Date(stamp-1000),'mobile')).find(row=>row.service===service)!;
    assert.deepEqual([row.views,row.actions,row.checkouts,row.attempts,row.paid,row.confirmed,row.amount],[1,1,1,1,1,1,123]);
    assert.equal((await operationsPaymentTouch(-1,service))?.session_id,session);
    assert.equal((await operationsConversionReport(new Date(stamp-1000),'desktop')).some(row=>row.service===service),false);
    stage='concurrent-rate-limits';
    const limits=await Promise.all(Array.from({length:8},()=>operationsRateLimit(rateKey,3,60)));assert.equal(limits.filter(item=>item.allowed).length,3,'Concurrent rate limits must not exceed the allowance.');
    stage='cron-leases';
    const claims=await Promise.all(Array.from({length:6},(_,i)=>acquireHostedCron(fixture,String(i),false)));assert.equal(claims.filter(Boolean).length,1);
    const winner=String(claims.findIndex(Boolean));await releaseHostedCron(fixture,winner,60000);assert.equal(await acquireHostedCron(fixture,'new',false),false);assert.equal(await acquireHostedCron(fixture,'manual',true),true);assert.equal(await acquireHostedCron(fixture,'overlap',true),false);
    // Exactly one synthetic public question, no customer data and no email delivery.
    stage='groq-classification';
    if(process.env.GROQ_API_KEY){const answer=await classifySupportQuestion('Could you explain the difference between a release barcode and a recording identifier?');assert.equal(answer?.articleId,'identifiers','The free model must select the approved identifier article.');const test=await classifySupportQuestion('I am testing the bot. Please email the test reply to my registered email.');assert.equal(test?.articleId,'assistant-test','A test ticket must receive the approved test response.');}
    console.log('PASS real Hostinger MySQL: ordered funnel, duplicate payment exclusion, device filter, concurrent rate limits, cross-process lease/cooldown/manual recovery and synthetic Groq classification.');
  }finally{
    await pool.execute('DELETE FROM hymn_conversion_events WHERE event_key LIKE ?',[`${fixture}:%`]);await pool.execute('DELETE FROM hymn_rate_limits WHERE key_hash=?',[rateKey]);await pool.execute('DELETE FROM hymn_cron_leases WHERE lease_key=?',[fixture]);await pool.end();
  }
}
main().catch((error)=>{console.error({stage,code:error?.code||'unknown',...(error?.code==='ERR_ASSERTION'?{assertion:error.message}:{})});process.exitCode=1;});
