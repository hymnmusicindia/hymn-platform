import { getAdminAccessForPage } from '@/lib/access';
import { adminRecordContext, RecordContextError } from '@/lib/admin-record-context';
const headers={'Cache-Control':'private, no-store'};
export async function GET(request:Request){
  const access=await getAdminAccessForPage();if(!access?.permissions.length)return Response.json({error:'Administrator access required.'},{status:403,headers});
  const query=new URL(request.url).searchParams,kind=query.get('kind'),id=query.get('id')||'';
  if(!['release','project','user'].includes(kind||'')||(kind==='project'?!/^[a-zA-Z0-9-]{1,80}$/.test(id):!/^[1-9]\d*$/.test(id)||Number(id)>2147483647))return Response.json({error:'Choose a valid record.'},{status:400,headers});
  try{return Response.json(await adminRecordContext(kind as 'release'|'project'|'user',id,access.permissions),{headers});}
  catch(error){return Response.json({error:error instanceof RecordContextError?error.message:'Related records are temporarily unavailable. Retry in a moment.'},{status:error instanceof RecordContextError?error.status:503,headers});}
}
