import {teamActor} from '@/lib/team/access';
import {readAssignedReleaseQc} from '@/lib/team/release-qc';
import {TeamError} from '@/lib/team/policy';
import {releaseReviewContextResponse} from '@/lib/release-review-context';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 try{
  const query=new URL(request.url).searchParams,task=query.get('task');
  if(!task)return Response.json({error:'Assigned task required.'},{status:400});
  const actor=await teamActor(query.get('workspace')||undefined);
  const detail=await readAssignedReleaseQc(actor,task);
  if(!('release'in detail)||!detail.release)return Response.json({error:'Assigned release unavailable.'},{status:404});
  return releaseReviewContextResponse(detail.release.id,query);
 }catch(e){return Response.json({error:e instanceof TeamError?e.message:'Review history unavailable.'},{status:e instanceof TeamError?e.status:503,headers:{'Cache-Control':'private, no-store'}});}
}
