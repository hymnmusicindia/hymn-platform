import {NextResponse} from 'next/server';
import {getAdminAccessForPage} from '@/lib/access';
import {prisma} from '@/lib/prisma';
import {getDetailedReleaseById} from '@/lib/distribution-db';
import {listArtistProfilesByUser} from '@/lib/db';
import {releaseArtistProfiles} from '@/lib/release-artist-verification';
import {buildDireNotePayload,redactDireNoteDiagnostic} from '@/lib/direnote';
import {releaseReviewChanges} from '@/lib/release-review-comparison';

export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const access=await getAdminAccessForPage();
 if(!access?.permissions.some(p=>['releases.read','releases.review','distribution.submit','distribution.retry'].includes(p)))return NextResponse.json({error:'Release review access required.'},{status:403});
 const id=Number((await params).id),query=new URL(request.url).searchParams;
 const baseline=query.has('baseline')?Number(query.get('baseline')):null,page=Number(query.get('page')||0);
 if(!Number.isSafeInteger(id)||id<1||baseline!==null&&(!Number.isSafeInteger(baseline)||baseline<1)||!Number.isInteger(page)||page<0||page>10000)return NextResponse.json({error:'Invalid review selection.'},{status:400});
 try{
  const release=await getDetailedReleaseById(id);
  if(!release)return NextResponse.json({error:'Release not found.'},{status:404});
  const [attempts,transitions,profiles]=await Promise.all([
   prisma.distributionSubmissionAttempt.findMany({where:{releaseId:id,provider:'direnote'},orderBy:{id:'desc'},select:{id:true,state:true,isCurrent:true,providerStatus:true,startedAt:true,completedAt:true,upc:true,corrections:true,payloadRedacted:true}}),
   prisma.releaseStatusTransition.findMany({where:{releaseId:id},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:page*50,take:51,select:{id:true,previousStatus:true,newStatus:true,actorType:true,actorId:true,reason:true,createdAt:true}}),
   listArtistProfilesByUser(release.userId)
  ]);
  const marker=release.metadata?.correctionReview as {receivedAt?:string;status?:string}|undefined;
  const received=Date.parse(marker?.receivedAt||'');
  const chosen=baseline!==null?attempts.find(a=>a.id===baseline):attempts.find(a=>!Number.isFinite(received)||a.startedAt.getTime()<=received)||attempts[0];
  if(baseline!==null&&!chosen)return NextResponse.json({error:'Snapshot not found for this release.'},{status:404});
  let changes:ReturnType<typeof releaseReviewChanges>=[],comparisonError:string|null=null;
  const available=Boolean(chosen?.payloadRedacted&&typeof chosen.payloadRedacted==='object');
  if(available)try{
   const current=buildDireNotePayload(release,{ownerEmail:release.ownerEmail,artistProfiles:await releaseArtistProfiles(id,profiles)});
   changes=releaseReviewChanges(chosen!.payloadRedacted,current);
  }catch{comparisonError='The current package could not be compared. Review its metadata and delivery blockers; the saved history remains available.';}
  return NextResponse.json({releaseId:id,version:release.recordVersion,correctionStatus:marker?.status||null,receivedAt:marker?.receivedAt||null,
   baseline:chosen?{id:chosen.id,submittedAt:chosen.completedAt||chosen.startedAt,upc:chosen.upc,available}:null,comparisonError,changes,
   attempts:attempts.map(({payloadRedacted:_,corrections,...a})=>({...a,corrections:redactDireNoteDiagnostic(corrections)})),
   timeline:transitions.slice(0,50).map(t=>({...t,reason:redactDireNoteDiagnostic(t.reason)})),nextPage:transitions.length>50?page+1:null
  },{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch{console.error('RELEASE_REVIEW_CONTEXT_FAILED',{releaseId:id});return NextResponse.json({error:'Review history is temporarily unavailable. Please retry.'},{status:503});}
}
