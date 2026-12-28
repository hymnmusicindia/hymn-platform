import {requireAdminPermission} from '@/lib/access';
import {prisma} from '@/lib/prisma';
import {caseDetails,OperationsCaseError,saveOperationsCase} from '@/lib/operations-cases';
import {isSameAppOrigin} from '@/lib/request-origin';
import {ZodError} from 'zod';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
 const access=await requireAdminPermission('system.manage');if('error'in access)return access.error;
 const id=new URL(request.url).searchParams.get('id');
 if(id&&(!Number.isSafeInteger(Number(id))||Number(id)<1))return Response.json({error:'Invalid incident.'},{status:400,headers});
 const items=await prisma.adminTask.findMany({where:{type:'Operations incident',...(id?{id:Number(id)}:{})},orderBy:{updatedAt:'desc'},take:100});
 const history=id&&items.length?await prisma.adminTaskHistory.findMany({where:{taskId:Number(id)},orderBy:{createdAt:'desc'},take:100}):[];
 return Response.json({items:items.map(item=>({...item,details:caseDetails(item.body)})),history},{headers});
}
export async function POST(request:Request){
 if(!isSameAppOrigin(request))return Response.json({error:'Same-origin request required.'},{status:403});
 const access=await requireAdminPermission('system.manage');if('error'in access)return access.error;
 try{const raw=await request.text();if(raw.length>16000)return Response.json({error:'Incident details are too large.'},{status:413});const item=await saveOperationsCase('sub'in access?Number(access.sub):null,JSON.parse(raw));return Response.json({item},{headers});}
 catch(e){return Response.json({error:e instanceof ZodError?e.issues.map(i=>i.message).join(' '):e instanceof OperationsCaseError?e.message:'Incident could not save. Reload and retry.'},{status:e instanceof ZodError?400:e instanceof OperationsCaseError?e.status:409,headers});}
}
