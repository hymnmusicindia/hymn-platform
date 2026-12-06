import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { syncDireNoteRelease } from '../lib/direnote-service';
assert.match(process.env.DATABASE_URL ?? '', /^postgresql:\/\/fixture:fixture@127\.0\.0\.1:554(?:39|4[0-9])\/direnote_virtual/);
async function main() {
 const key=randomUUID();
 const user=await prisma.user.create({data:{email:`${key}@example.test`,googleId:key,name:'Remark fixture',status:'ACTIVE'}});
 const remark='We have resubmitted the release. Kindly note that, due to the previous rejection, the release may take additional time to process and might not go live on the originally scheduled release date.';
 const release=await prisma.release.create({data:{userId:user.id,title:'Remark fixture',artistName:'Fixture',genre:'Pop',releaseDate:new Date('2099-01-01'),status:'CHANGES_REQUESTED',upc:'3473620325063',correctionReason:remark,metadata:{releaseTiming:'quick_release'},tracks:{create:{title:'Remark fixture',isrc:'INDN22603851',trackNumber:1}}},include:{tracks:true}});
 const attempt=await prisma.distributionSubmissionAttempt.create({data:{releaseId:release.id,provider:'direnote',state:'submitted',isCurrent:true,idempotencyKey:key,payloadHash:key,upc:release.upc,trackIdentifiers:release.tracks.map(t=>({id:t.id,isrc:t.isrc,title:t.title})),corrections:{status:'customer_action_required'}}});
 const original=globalThis.fetch;
 let status='Approved',note=remark;
 globalThis.fetch=async input=>{
   assert(String(input).endsWith('/check_release_status'),'An informational update must not trigger a QC-report or ingest call');
   return Response.json({success:true,release:{upc_code:release.upc,album_name:release.title,track_release_date:'2099-01-01'},tracks:[{track_name:release.title,isrc:release.tracks[0].isrc,status,remarks:note}]});
 };
 try {
  await syncDireNoteRelease(release.id);
  assert.equal((await prisma.release.findUniqueOrThrow({where:{id:release.id}})).status,'DISTRIBUTOR_PROCESSING');
  assert.equal((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({where:{id:attempt.id}})).corrections && ((await prisma.distributionSubmissionAttempt.findUniqueOrThrow({where:{id:attempt.id}})).corrections as any).status,'closed');
  assert.equal(await prisma.emailLog.count({where:{entityId:String(release.id),template:'release_changes_requested'}}),0);
  assert.equal(await prisma.emailLog.count({where:{entityId:String(release.id),template:'release_partner_approved',status:'pending'}}),1);
  await syncDireNoteRelease(release.id);
  assert.equal(await prisma.emailLog.count({where:{entityId:String(release.id),template:'release_partner_approved'}}),1,'Repeated approval must not duplicate mail');
  status='Rejected';note=remark;
  await syncDireNoteRelease(release.id);
  assert.equal((await prisma.release.findUniqueOrThrow({where:{id:release.id}})).status,'REJECTED','A real rejection status remains authoritative despite an informational note');
  console.log('PASS informational remark end to end: false correction repaired, current attempt closed, approval queued once, no QC/ingest calls, genuine rejection retained.');
 }finally{globalThis.fetch=original}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
