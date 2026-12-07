import 'server-only';
import type { Prisma } from '@prisma/client';
import { ensureAccountClientCard } from './team/client-cards';
import type { AgreementActor } from './agreement-studio-server';
export async function saveAgreementCallbackContact(tx:Prisma.TransactionClient,row:{id:string;userId:number|null;contactEmail:string},actor:AgreementActor,phone:string){
  const normalized=phone.replace(/[^+\d]/g,'');
  if(actor.user&&row.userId===actor.user.id){
    await tx.user.updateMany({where:{id:actor.user.id,status:'ACTIVE'},data:{mobile:normalized}});
    await ensureAccountClientCard(actor.user.id,{mobile:normalized,syncMobileToCard:true},tx);
    return (await tx.teamClient.findUnique({where:{userId:actor.user.id},select:{id:true}}))?.id||null;
  }
  // Guest contact details must never overwrite a registered account on the strength of an unverified email.
  const workspace=await tx.teamWorkspace.findFirst({orderBy:{createdAt:'asc'},select:{id:true}});if(!workspace)return null;
  await tx.$queryRaw`SELECT id FROM team_workspaces WHERE id=${workspace.id} FOR UPDATE`;
  const owner=await tx.teamMember.findFirst({where:{workspaceId:workspace.id,status:'ACTIVE',role:{owner:true}},orderBy:{joinedAt:'asc'},select:{id:true}});if(!owner)return null;
  const existing=await tx.teamClient.findFirst({where:{workspaceId:workspace.id,userId:null,mergedIntoId:null,email:{equals:row.contactEmail,mode:'insensitive'},phone:normalized},select:{id:true}});
  if(existing)return existing.id;
  return (await tx.teamClient.create({data:{workspaceId:workspace.id,ownerId:owner.id,name:'Agreement callback contact',phone:normalized,email:row.contactEmail,notes:`Customer-requested agreement callback. Reference ${row.id}. Guest email has not been verified; do not link to an account without verification.`},select:{id:true}})).id;
}
