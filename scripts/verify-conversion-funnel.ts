import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { conversionService } from '../lib/conversion-domain';
import { conversionEventSchema } from '../lib/conversion-schema';
import { conversionReport,recordConversionPayment } from '../lib/conversion';

async function main(){
  assert.match(process.env.DATABASE_URL||'',/@127\.0\.0\.1:55479\//,'Only run against the disposable conversion fixture.');
  await prisma.growthEvent.deleteMany();
  assert.equal(conversionService('/checkout','subscription-yearly_plus'),'subscriptions');
  assert.equal(conversionService('/agreements/sign/private-token'),null);
  assert.equal(conversionService('/dashboard/playlists'),'playlists');
  assert.equal(conversionService('/admin/revenue'),null);
  const valid={id:randomUUID(),session:randomUUID(),service:'beats',stage:'service_viewed',device:'mobile'};
  assert(conversionEventSchema.safeParse(valid).success);
  assert(!conversionEventSchema.safeParse({...valid,stage:'payment_confirmed',amountMinor:1}).success,'Browser cannot forge a payment.');
  assert(!conversionEventSchema.safeParse({...valid,url:'https://example.com/private?token=secret'}).success,'Full URLs cannot enter telemetry.');
  const user=await prisma.user.create({data:{name:'Conversion fixture',email:`conversion-${randomUUID()}@example.invalid`,googleId:randomUUID(),role:'CUSTOMER'}});
  const now=Date.now(),session=randomUUID(),cancel=randomUUID(),direct=randomUUID();
  async function event(stage:string,at:number,sid=session,service='beats',device='mobile'){
    await prisma.growthEvent.create({data:{key:randomUUID(),event:`conversion_${stage}`,source:'client',userId:user.id,createdAt:new Date(now+at),properties:{session:sid,service,device}}});
  }
  // An earlier cross-service CTA must not disqualify a later valid ordered journey.
  await event('action_clicked',-10000);await event('service_viewed',-9000);await event('action_clicked',-8000);await event('checkout_started',-7000);await event('payment_attempted',-6000);
  await recordConversionPayment({service:'beats',paymentKey:'fixture-paid',userId:user.id,amountMinor:9999});
  await recordConversionPayment({service:'beats',paymentKey:'fixture-paid',userId:user.id,amountMinor:9999});
  await event('service_viewed',-9000,cancel);await event('action_clicked',-8000,cancel);await event('checkout_started',-7000,cancel);await event('payment_failed',-6000,cancel);await event('payment_cancelled',-5000,cancel);
  await event('checkout_started',-7000,direct,'studio','desktop'); // No invented prior steps.
  await recordConversionPayment({service:'agreements',paymentKey:'fixture-unmatched',userId:user.id,amountMinor:10000});
  const report=await conversionReport(new Date(now-60000),'all');
  const beats=report.find(r=>r.service==='beats'&&r.device==='mobile')!;
  assert.deepEqual([beats.views,beats.actions,beats.checkouts,beats.attempts,beats.paid,beats.confirmed,beats.amount],[2,2,2,1,1,1,9999]);
  assert.equal(beats.failures,1);assert.equal(beats.cancellations,1);
  const studio=report.find(r=>r.service==='studio')!;assert.equal(studio.views,0);assert.equal(studio.checkouts,0);
  const unmatched=report.find(r=>r.service==='agreements')!;assert.equal(unmatched.confirmed,1);assert.equal(unmatched.paid,0);assert.equal(unmatched.device,'unknown');
  const mobile=await conversionReport(new Date(now-60000),'mobile');assert(mobile.every(r=>r.device==='mobile'));
  const future=await conversionReport(new Date(now+60000),'all');assert.equal(future.length,0);
  console.log('PASS conversion funnel: schema privacy, payment spoof rejection, ordered retries, deduplication, matched/unmatched verified payments, gross INR totals, device and date filters.');
}
main().finally(()=>prisma.$disconnect());
