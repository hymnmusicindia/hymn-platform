import 'server-only';
import {can,TeamError,type Actor} from './policy';
import {teamWrite} from './service';
export async function readCreatorApplications(identity:Actor){
 return teamWrite(identity,async(tx,a)=>{
  const primary=await tx.teamWorkspace.findFirst({orderBy:{createdAt:'asc'},select:{id:true}});
  if(primary?.id!==a.workspaceId)throw new TeamError('Creator management belongs to the primary HYMN workspace.',403);
  if(!can(a,'operations.producers.approve')&&!can(a,'operations.engineers.approve'))throw new TeamError('Creator management permission required.',403);
  const producers=can(a,'operations.producers.approve')?await tx.producerProfile.findMany({select:{id:true,displayName:true,slug:true,status:true,active:true,specialty:true,updatedAt:true,user:{select:{name:true,status:true}}},orderBy:{updatedAt:'desc'},take:250}):[];
  const engineers=can(a,'operations.engineers.approve')?await tx.engineerProfile.findMany({select:{id:true,professionalName:true,slug:true,sellerState:true,availability:true,verificationState:true,payoutState:true,updatedAt:true,specialties:true,_count:{select:{orders:true}}},orderBy:{updatedAt:'desc'},take:250}):[];
  return {producers,engineers};
 });
}
export async function decideCreatorApplication(_identity:Actor,_value:unknown,_requestId:string):Promise<never>{throw new TeamError('Manual creator approval has been retired. Use the creator directory; enrollment is self-service.',410);}
