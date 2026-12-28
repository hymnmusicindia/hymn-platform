import {teamActor} from '@/lib/team/access';
import {can,TeamError} from '@/lib/team/policy';
import {prisma} from '@/lib/prisma';
import {attentionOrder,type AttentionItem} from '@/lib/operations-attention';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 try{
  const a=await teamActor(new URL(request.url).searchParams.get('workspace')||undefined);
  const tasks=await prisma.teamTask.findMany({where:{workspaceId:a.workspaceId,archivedAt:null,status:{notIn:['COMPLETED','CANCELLED']},...(can(a,'tasks.all')?{}:{ownerId:a.id})},select:{id:true,title:true,status:true,priority:true,dueAt:true,createdAt:true,updatedAt:true,blocker:true,owner:{select:{user:{select:{name:true}}}},recordType:true},orderBy:[{dueAt:'asc'},{createdAt:'asc'}],take:150});
  const items:AttentionItem[]=tasks.map(t=>({id:t.id,title:t.title,lane:t.recordType||'Team work',status:t.status,owner:t.owner.user.name,createdAt:t.createdAt.toISOString(),updatedAt:t.updatedAt.toISOString(),dueAt:t.dueAt?.toISOString()||null,waitingOn:'HYMN',nextAction:t.blocker||'Open assignment and record the next action',href:`/team?workspace=${encodeURIComponent(a.workspaceId)}&module=work-station&task=${encodeURIComponent(t.id)}`,priority:t.priority==='URGENT'?4:t.priority==='HIGH'?3:1}));
  return Response.json({items:attentionOrder(items),unavailable:[],generatedAt:new Date().toISOString(),bounded:true},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return Response.json({error:e instanceof TeamError?e.message:'Work queue unavailable.'},{status:e instanceof TeamError?e.status:503});}
}
