import 'server-only';
import {z} from 'zod';
import {prisma} from './prisma';
export const operationsCaseSchema=z.object({
 id:z.number().int().positive().optional(),updatedAt:z.string().datetime().optional(),requestKey:z.string().uuid(),
 title:z.string().trim().min(5).max(160),summary:z.string().trim().min(10).max(3000),priority:z.enum(['low','normal','high','critical']),
 stage:z.enum(['investigating','monitoring','resolved']),affected:z.string().trim().max(2000),rootCause:z.string().trim().max(3000),followUp:z.string().trim().max(2000),
 assignToMe:z.boolean().default(false),
}).superRefine((v,c)=>{if(v.id&&!v.updatedAt)c.addIssue({code:'custom',message:'Reload this incident before updating.'});if(v.stage==='resolved'&&v.rootCause.length<5)c.addIssue({code:'custom',path:['rootCause'],message:'Record the outcome or root cause before resolving.'});});
export type OperationsCaseInput=z.infer<typeof operationsCaseSchema>;
export class OperationsCaseError extends Error{constructor(message:string,public status=409){super(message);}}
export function caseDetails(body:string){try{const value=JSON.parse(body);if(!value||typeof value!=='object'||Array.isArray(value))return {summary:body};return value as {summary?:string;stage?:string;affected?:string;rootCause?:string;followUp?:string};}catch{return {summary:body};}}
export async function saveOperationsCase(actorId:number|null,value:unknown){
 const input=operationsCaseSchema.parse(value);
 return prisma.$transaction(async tx=>{
  const body=JSON.stringify({summary:input.summary,stage:input.stage,affected:input.affected,rootCause:input.rootCause,followUp:input.followUp});
  if(input.id){
   const current=await tx.adminTask.findFirst({where:{id:input.id,type:'Operations incident'}});
   if(!current)throw new OperationsCaseError('Incident not found.',404);
   const result=await tx.adminTask.updateMany({where:{id:input.id,type:'Operations incident',updatedAt:new Date(input.updatedAt!)},data:{updatedAt:new Date(Math.max(Date.now(),current.updatedAt.getTime()+1)),title:input.title,body,priority:input.priority,status:input.stage==='resolved'?'resolved':'open',...(input.assignToMe&&actorId?{assignedTo:actorId}:{}),resolvedAt:input.stage==='resolved'?new Date():null,resolutionNote:input.rootCause||null}});
   if(!result.count)throw new OperationsCaseError('This incident changed. Reload it before saving your update.');
   await tx.adminTaskHistory.create({data:{taskId:input.id,actorId,action:input.stage==='resolved'?'resolved':'incident.updated',note:input.followUp||input.summary,metadata:{previous:caseDetails(current.body),current:caseDetails(body),priority:input.priority}}});
   return tx.adminTask.findUniqueOrThrow({where:{id:input.id}});
  }
  const eventKey=`incident:${actorId||'system'}:${input.requestKey}`,existing=await tx.adminTask.findUnique({where:{eventKey}});
  if(existing){if(existing.title!==input.title||existing.body!==body)throw new OperationsCaseError('This request key was already used for another incident.');return existing;}
  const incident=await tx.adminTask.create({data:{eventKey,type:'Operations incident',title:input.title,body,priority:input.priority,status:input.stage==='resolved'?'resolved':'open',href:'/admin/incidents',entityType:'operations_incident',entityId:input.requestKey,assignedTo:input.assignToMe?actorId:null,resolvedAt:input.stage==='resolved'?new Date():null,resolutionNote:input.rootCause||null}});
  await tx.adminTaskHistory.create({data:{taskId:incident.id,actorId,action:'incident.created',note:input.summary,metadata:{priority:input.priority,stage:input.stage}}});
  return incident;
 });
}
