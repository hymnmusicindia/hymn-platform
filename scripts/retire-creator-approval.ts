import {mkdir,writeFile} from 'node:fs/promises';
import {prisma} from '../lib/prisma';
import {engineerApplicationSchema} from '../lib/engineer-applications';
import {enrollStudioEngineer} from '../lib/creator-enrollment';
import {producerSetup} from '../lib/producer-setup';

async function main(){
 const apply=process.argv.includes('--apply');
 if(!process.env.DATABASE_URL?.startsWith('postgres'))throw Error('A configured Postgres workspace is required.');
 const [stores,applications,tasks]=await Promise.all([
  prisma.producerProfile.findMany({where:{status:'pending_review',active:true,user:{status:'ACTIVE',role:'PRODUCER'}}}),
  prisma.engineerApplication.findMany({where:{status:'PENDING',user:{status:'ACTIVE'}},include:{user:{select:{claimedContributorParty:{select:{engineerProfile:{select:{id:true}}}}}}}}),
  prisma.teamTask.findMany({where:{status:{notIn:['COMPLETED','CANCELLED']},OR:[{eventKey:{startsWith:'auto-source:producer:'}},{eventKey:{startsWith:'auto-source:engineer:'}}]},select:{id:true,workspaceId:true,status:true,version:true}}),
 ]);
 const ready=stores.filter(store=>producerSetup(store,[]).storefrontReady);
 const inputs=applications.map(application=>({application,parsed:engineerApplicationSchema.safeParse({...application,startingPrice:Number(application.startingPrice),instagramUrl:application.instagramUrl||'',profileExtras:application.profileExtras||undefined})}));
 console.log(JSON.stringify({mode:apply?'apply':'dry-run',completeStorefronts:ready.length,pendingEngineerEnrollments:inputs.filter(v=>v.parsed.success).length,incompleteEngineerProfiles:inputs.filter(v=>!v.parsed.success).length,retiredApprovalTasks:tasks.length}));
 if(!apply)return;
 await mkdir('.codex-tmp',{recursive:true});
 const backup=`.codex-tmp/creator-enrollment-backup-${Date.now()}.json`;
 await writeFile(backup,JSON.stringify({createdAt:new Date().toISOString(),stores:ready,applications:applications.map(({user,...application})=>application),tasks},null,2));
 let activated=0,enrolled=0,skipped=0;
 for(const store of ready)await prisma.$transaction(async tx=>{
  const changed=await tx.producerProfile.updateMany({where:{id:store.id,updatedAt:store.updatedAt,status:'pending_review',active:true,user:{status:'ACTIVE',role:'PRODUCER'}},data:{status:'active'}});
  if(!changed.count){skipped++;return;}activated++;
  await tx.auditLog.create({data:{actorType:'system',action:'PRODUCER_STOREFRONT_SELF_SERVICE_ACTIVATED',entity:'producer_profile',entityId:String(store.id),metadata:{previousStatus:'pending_review',beatReviewRequired:true}}});
  await tx.adminTask.updateMany({where:{eventKey:`producer:${store.userId}:store:review`,status:{not:'resolved'}},data:{status:'resolved',resolvedAt:new Date(),resolutionNote:'Manual storefront approval retired. Complete eligible storefront activated.'}});
 });
 for(const {application,parsed} of inputs){if(!parsed.success){skipped++;continue;}try{const result=await enrollStudioEngineer(application.userId,parsed.data);if(result.created)enrolled++;}catch{skipped++;}}
 for(const task of tasks)await prisma.$transaction(async tx=>{
  const changed=await tx.teamTask.updateMany({where:{id:task.id,version:task.version,status:{notIn:['COMPLETED','CANCELLED']}},data:{status:'CANCELLED',blocker:'Manual creator approval retired; enrollment is self-service.',version:{increment:1}}});
  if(!changed.count)return;
  await tx.teamCalendarEvent.updateMany({where:{followUpTaskId:task.id,status:'SCHEDULED'},data:{status:'CANCELLED',version:{increment:1}}});
  await tx.teamAudit.create({data:{workspaceId:task.workspaceId,action:'automation.creator_approval_retired',entityId:task.id,detail:{previousStatus:task.status}}});
 });
 console.log(JSON.stringify({activatedStorefronts:activated,enrolledEngineers:enrolled,skipped,backup}));
}
main().catch(()=>{console.error('Creator enrollment rollout failed; inspect the saved backup and retry safely.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
