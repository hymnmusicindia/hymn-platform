import 'server-only';
import { prisma } from './prisma';
import { mayReview } from './playlist-review-domain';
import { z } from 'zod';
export class ReviewDraftError extends Error { constructor(message:string,public status:number){super(message);} }
export const reviewDraftInput=z.object({version:z.number().int().nonnegative(),decision:z.enum(['SHORTLISTED','NOT_A_FIT']),remark:z.string().max(2000),nextStep:z.string().max(600)}).strict();
export async function reviewDraft(actorId:number,reviewId:number,admin=false,input?:unknown){
 const value=input===undefined?undefined:reviewDraftInput.parse(input);
 return prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(81422061, ${reviewId}::integer)`;
  const [actor,row]=await Promise.all([tx.user.findUnique({where:{id:actorId},select:{status:true}}),tx.playlistReviewRequest.findUnique({where:{id:reviewId},include:{listing:true}})]);
  if(!actor||actor.status!=='ACTIVE'||!row||(!admin&&row.listing.ownerId!==actorId))throw new ReviewDraftError('Review unavailable for this account.',404);
  if(admin){const member=await tx.adminMembership.findUnique({where:{userId:actorId},include:{role:{include:{permissions:{include:{permission:true}}}}}});if(!member?.active||member.revokedAt||!member.role.permissions.some(p=>p.permission.key==='services.manage'))throw new ReviewDraftError('Active service-management permission is required.',403);}
  const where={reviewId_actorId:{reviewId,actorId}};
  const current=await tx.playlistReviewDraft.findUnique({where});
  if(!value)return current?{version:current.version,decision:current.decision,remark:current.remark,nextStep:current.nextStep,updatedAt:current.updatedAt}:null;
  if(!mayReview(row))throw new ReviewDraftError('This review is closed or its deadline has passed. Refresh the queue.',409);
  if((current?.version??0)!==value.version)throw new ReviewDraftError('Another tab saved a newer draft. Reload it before saving again.',409);
  const data={decision:value.decision,remark:value.remark,nextStep:value.nextStep};
  const draft=current?await tx.playlistReviewDraft.update({where,data:{...data,version:{increment:1}}}):await tx.playlistReviewDraft.create({data:{...data,reviewId,actorId}});
  return {version:draft.version,decision:draft.decision,remark:draft.remark,nextStep:draft.nextStep,updatedAt:draft.updatedAt};
 },{timeout:15000});
}
