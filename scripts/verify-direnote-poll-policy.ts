import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { direNotePollDueWhere } from '../lib/direnote-poll-policy';
assert.match(process.env.DATABASE_URL ?? '', /^postgresql:\/\/fixture:fixture@127\.0\.0\.1:554(?:39|4[0-9])\/direnote_virtual/);
async function main() {
  const key = randomUUID(), now = Date.now();
  const user = await prisma.user.create({data:{email:`${key}@example.test`,googleId:key,name:'Poll policy fixture'}});
  const cases: Array<{status:'LIVE'|'DISTRIBUTOR_PROCESSING'|'CHANGES_REQUESTED';provider:string|null;age:number|null;upc?:null;due:boolean}> = [
    {status:'LIVE',provider:'live',age:359.999,due:false}, {status:'LIVE',provider:'live',age:360,due:true},
    {status:'CHANGES_REQUESTED',provider:'live',age:15,due:true},
    {status:'CHANGES_REQUESTED',provider:'changes_required',age:59.999,due:false}, {status:'CHANGES_REQUESTED',provider:'changes_required',age:60,due:true},
    {status:'DISTRIBUTOR_PROCESSING',provider:'processing',age:14.999,due:false}, {status:'DISTRIBUTOR_PROCESSING',provider:'processing',age:15,due:true},
    {status:'DISTRIBUTOR_PROCESSING',provider:'processing',upc:null,age:15,due:false}, {status:'DISTRIBUTOR_PROCESSING',provider:'processing',upc:null,age:60,due:true},
    {status:'DISTRIBUTOR_PROCESSING',provider:null,age:15,due:true}, {status:'LIVE',provider:'live',age:null,due:true},
    {status:'DISTRIBUTOR_PROCESSING',provider:'partially_live',age:15,due:true}, {status:'DISTRIBUTOR_PROCESSING',provider:'processing',age:-1,due:false}
  ];
  const ids:number[] = [], expected:number[] = [];
  for (const [i,c] of cases.entries()) {
    const release = await prisma.release.create({data:{userId:user.id,title:`Poll ${i}`,artistName:'Fixture',genre:'Pop',releaseDate:new Date(),status:c.status}});
    const attempt = await prisma.distributionSubmissionAttempt.create({data:{releaseId:release.id,provider:'direnote',state:'submitted',isCurrent:true,idempotencyKey:`${key}:${i}`,payloadHash:key,providerStatus:c.provider,upc:c.upc===null?null:'3473620325063',lastCheckedAt:c.age===null?null:new Date(now-c.age*60_000)}});
    ids.push(attempt.id); if(c.due)expected.push(attempt.id);
  }
  const actual=await prisma.distributionSubmissionAttempt.findMany({where:{id:{in:ids},...direNotePollDueWhere(now)},select:{id:true},orderBy:{id:'asc'}});
  assert.deepEqual(actual.map(a=>a.id),expected);
  console.log('PASS real PostgreSQL polling policy: 15-minute/one-hour/six-hour boundaries, null statuses, first checks, missing identifiers, stale local live projection, partial availability and future timestamps.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
