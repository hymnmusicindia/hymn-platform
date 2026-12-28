import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { appointStudioEngineer } from './admin-studio-engineers';
import { engineerApplicationSchema, engineerSlug, type EngineerApplicationInput } from './engineer-applications';
import { portfolioDaws } from './engineer-daws';

/** Enrolment grants workspace access, never an earned verification badge or payout clearance. */
export async function enrollStudioEngineer(userId:number, value:EngineerApplicationInput) {
  const input=engineerApplicationSchema.parse(value);
  for(let attempt=0;attempt<3;attempt++)try{return await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`);
    const user=await tx.user.findUnique({where:{id:userId},select:{id:true,name:true,email:true,status:true,avatar:true}});
    if(!user||user.status!=='ACTIVE')throw Error('Your account must be active to open an engineer workspace.');
    const existing=await tx.engineerProfile.findFirst({where:{contributorParty:{claimedByUserId:userId}},select:{id:true}});
    if(existing)return {profileId:existing.id,user,created:false};
    const extras=input.profileExtras;
    const profile=await appointStudioEngineer({
      userId,professionalName:input.professionalName,slug:engineerSlug(input.professionalName,userId),profilePhotoUrl:extras?.photo||user.avatar,bio:input.bio,specialties:input.specialties,genres:input.genres,
      socialLinks:{instagram:input.instagramUrl||null,youtube:null},portfolioItems:extras?.works?.length?extras.works:[{title:'Featured work',url:input.portfolioUrl}],
      availability:'AVAILABLE',maxActiveOrders:3,verificationState:'UNVERIFIED',sellerState:'ACTIVE',payoutState:'NOT_CONFIGURED',
      listing:{title:`${input.professionalName} · Mix & Master`,description:input.bio,standardPrice:input.startingPrice,beatCustomerPrice:null,includedRevisions:2,additionalRevisionPrice:399,turnaroundDays:input.turnaroundDays,sourceRequirements:['Consolidated stems or multitracks','Rough reference mix','Tempo and sample rate'],deliverables:['24-bit WAV master','320 kbps MP3'],instantAccept:false,active:true,paused:false},
    },null,`engineer:self-enrollment:${userId}`,tx);
    await tx.engineerProfile.update({where:{id:profile.id},data:{portfolio:{socials:{instagram:input.instagramUrl||''},works:extras?.works?.length?extras.works:[{title:'Featured work',url:input.portfolioUrl}],banner:extras?.banner||'',daws:portfolioDaws(extras)}}});
    await tx.engineerApplication.upsert({where:{userId},create:{userId,...input,profileExtras:extras??undefined,instagramUrl:input.instagramUrl||null,status:'APPROVED',reviewNote:'Self-service enrollment; no manual approval required.'},update:{...input,profileExtras:extras??undefined,instagramUrl:input.instagramUrl||null,status:'APPROVED',reviewNote:'Self-service enrollment; no manual approval required.',reviewedAt:null,reviewedById:null}});
    await tx.auditLog.create({data:{actorId:userId,actorType:'user',action:'STUDIO_ENGINEER_SELF_ENROLLED',entity:'engineer_profile',entityId:String(profile.id),metadata:{verificationState:'UNVERIFIED',payoutState:'NOT_CONFIGURED'}}});
    return {profileId:profile.id,user,created:true};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000});
  }catch(error){if(!(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2034')||attempt===2)throw error;}
  throw Error('Enrollment could not finish. Please retry.');
}
