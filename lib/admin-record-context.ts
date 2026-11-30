import 'server-only';
import { prisma } from './prisma';
import { teamActor } from './team/access';
import { can, TeamError } from './team/policy';
import { taskScope } from './team/service';
import { sharedWorkScope } from './team/shared-work';
import type { AdminPermissionKey } from './access';

export type RecordRelation = { id:string; label:string; detail?:string; href?:string; children?:RecordRelation[] };
export class RecordContextError extends Error { constructor(message:string,public status:number){super(message);} }

async function teamRelationships(recordType:'release'|'studio'|'user',recordId:number):Promise<{state:string;nodes:RecordRelation[]}> {
  try {
    const actor=await teamActor();
    const contact=recordType==='user'&&can(actor,'clients.view')?await prisma.teamClient.findFirst({where:{workspaceId:actor.workspaceId,userId:recordId,mergedIntoId:null},select:{id:true,name:true,status:true,owner:{select:{user:{select:{name:true}}}}}}):null;
    const tasks=await prisma.teamTask.findMany({where:{AND:[taskScope(actor),sharedWorkScope(actor),recordType==='user'?{clientId:contact?.id||'__no_linked_contact__'}:{recordType,recordId}]},orderBy:{updatedAt:'desc'},take:26,select:{id:true,title:true,status:true,dueAt:true,owner:{select:{user:{select:{name:true}}}}}});
    const nodes:RecordRelation[]=tasks.slice(0,25).map(task=>({id:'task-'+task.id,label:task.title,detail:`${task.status.replaceAll('_',' ')} / ${task.owner.user.name}${task.dueAt?' / due '+task.dueAt.toISOString():''}`,href:`/team?workspace=${encodeURIComponent(actor.workspaceId)}&module=work&task=${encodeURIComponent(task.id)}`}));
    if(contact)nodes.unshift({id:'contact-'+contact.id,label:contact.name,detail:`Assigned to ${contact.owner.user.name} / ${contact.status}`,href:`/team?workspace=${encodeURIComponent(actor.workspaceId)}&module=contacts&client=${encodeURIComponent(contact.id)}`});
    return {state:tasks.length>25?'limited':'available',nodes};
  }catch(error){return {state:error instanceof TeamError?'restricted':'unavailable',nodes:[]};}
}

/** A read-only dependency list. Every edge comes from an FK or an explicit scoped task link. */
export async function adminRecordContext(kind:'release'|'project'|'user',id:string,permissions:AdminPermissionKey[]) {
  const can=(permission:AdminPermissionKey)=>permissions.includes(permission),nodes:RecordRelation[]=[];
  let title='',recordId=Number(id),href='';
  if(kind==='release'){
    if(!can('releases.read'))throw new RecordContextError('Release access required.',403);
    const release=await prisma.release.findUnique({where:{id:recordId},select:{id:true,title:true,status:true,ownerUserId:true,userId:true,releaseSource:true,artistProfile:{select:{id:true,artistName:true}},tracks:{orderBy:{trackNumber:'asc'},take:101,select:{id:true,title:true,isrc:true,distributorStatus:true}},studioReleaseHandoff:{select:{order:{select:{publicId:true,projectTitle:true}}}}}});
    if(!release)throw new RecordContextError('Release not found.',404);
    title=release.title||'Untitled release';href=`/admin?tab=releases&releaseId=${release.id}`;
    nodes.push({id:'tracks',label:`Tracks${release.tracks.length>100?' / first 100':''}`,children:release.tracks.slice(0,100).map(track=>({id:'track-'+track.id,label:track.title,detail:`${track.isrc||'ISRC not assigned'} / ${track.distributorStatus||'No external status recorded'}`}))});
    if(release.artistProfile)nodes.push({id:'artist-'+release.artistProfile.id,label:release.artistProfile.artistName,detail:'Linked artist identity',...(can('users.read')?{href:'/admin?tab=artists'}:{})});
    const owner=release.ownerUserId??(release.releaseSource==='ADMIN_MANUAL'?null:release.userId);
    if(owner&&can('users.read'))nodes.push({id:'customer-'+owner,label:`Customer #${owner}`,detail:'Current release owner',href:`/admin?tab=users&userId=${owner}`});
    if(can('services.manage')&&release.studioReleaseHandoff)nodes.push({id:'studio-handoff',label:release.studioReleaseHandoff.order.projectTitle,detail:'Verified Studio-to-release handoff',href:`/admin/studio/orders/${release.studioReleaseHandoff.order.publicId}`});
    if(can('services.manage')||can('system.manage')){const tickets=await prisma.supportTicket.findMany({where:{relatedReleaseId:recordId},orderBy:{updatedAt:'desc'},take:25,select:{id:true,subject:true,status:true}});nodes.push({id:'support',label:'Linked support tickets / latest 25',children:tickets.map(ticket=>({id:'ticket-'+ticket.id,label:ticket.subject,detail:ticket.status,href:`/admin?tab=support&ticketId=${ticket.id}`}))});}
  }else if(kind==='project'){
    if(!can('services.manage'))throw new RecordContextError('Studio service access required.',403);
    const order=await prisma.studioServiceOrder.findUnique({where:{publicId:id},select:{id:true,publicId:true,projectTitle:true,status:true,customerId:true,engineerProfile:{select:{professionalName:true}},sourceBeat:{select:{id:true,title:true}},releaseHandoff:{select:{releaseId:true}},deliveries:{orderBy:{version:'desc'},take:25,select:{id:true,version:true,deliveredAt:true}},_count:{select:{revisions:true,files:true}}}});
    if(!order)throw new RecordContextError('Project not found.',404);
    recordId=order.id;title=order.projectTitle;href=`/admin/studio/orders/${order.publicId}`;
    nodes.push({id:'engineer',label:order.engineerProfile.professionalName,detail:'Assigned engineer'},{id:'assets',label:`${order._count.files} project files / ${order._count.revisions} revision tickets`,detail:'Files and revision requirements remain in the full project workspace'},{id:'deliveries',label:'Delivery versions / latest 25',children:order.deliveries.map(delivery=>({id:'delivery-'+delivery.id,label:'Version '+delivery.version,detail:delivery.deliveredAt.toISOString()}))});
    if(can('users.read'))nodes.push({id:'customer-'+order.customerId,label:'Customer #'+order.customerId,href:`/admin?tab=users&userId=${order.customerId}`});
    if(order.sourceBeat)nodes.push({id:'beat-'+order.sourceBeat.id,label:order.sourceBeat.title,detail:'Linked source beat',href:`/admin?tab=operations&beatId=${order.sourceBeat.id}`});
    if(can('releases.read')&&order.releaseHandoff)nodes.push({id:'release-'+order.releaseHandoff.releaseId,label:'Release #'+order.releaseHandoff.releaseId,detail:'Verified distribution handoff',href:`/admin?tab=releases&releaseId=${order.releaseHandoff.releaseId}`});
  }else{
    if(!can('users.read'))throw new RecordContextError('Customer access required.',403);
    const user=await prisma.user.findUnique({where:{id:recordId},select:{id:true,name:true}});if(!user)throw new RecordContextError('Customer not found.',404);title=user.name;href=`/admin?tab=users&userId=${user.id}`;
  }
  const team=await teamRelationships(kind==='project'?'studio':kind,recordId);
  nodes.push({id:'team',label:'Your authorized Team workspace',detail:team.state==='restricted'?'An active Team membership is required; Admin access does not grant Team access.':team.state==='unavailable'?'Team relationships could not load. Refresh to retry.':team.state==='limited'?'Showing the latest 25 accessible tasks.':'Only tasks and contacts permitted by your Team membership are shown.',children:team.nodes});
  return {title,href,nodes,teamState:team.state};
}
