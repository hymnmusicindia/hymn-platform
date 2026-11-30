import { getAdminAccessForPage } from '@/lib/access';
import { prisma } from '@/lib/prisma';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(request: Request) {
  const access = await getAdminAccessForPage();
  if (!access?.permissions.length) return Response.json({error:'Administrator access required.'},{status:403,headers});
  const query=(new URL(request.url).searchParams.get('q')||'').trim();
  if(query.length<2||query.length>120)return Response.json({items:[]},{headers});
  const id=/^[1-9]\d*$/.test(query)&&Number.isSafeInteger(Number(query))&&Number(query)<=2147483647?Number(query):undefined;
  const contains={contains:query,mode:'insensitive' as const};
  const can=(permission:typeof access.permissions[number])=>access.permissions.includes(permission);
  const jobs=await Promise.allSettled([
    can('users.read')?prisma.user.findMany({where:{OR:[{name:contains},{email:contains},...(id?[{id}]:[])]},orderBy:{id:'desc'},take:8,select:{id:true,name:true,email:true}}).then(rows=>rows.map(row=>({id:'user-'+row.id,title:row.name,detail:'Customer / '+row.email,href:`/admin?tab=users&userId=${row.id}`}))):[],
    can('releases.read')?prisma.release.findMany({where:{archivedAt:null,OR:[{title:contains},{artistName:contains},{upc:contains},...(id?[{id}]:[])]},orderBy:{id:'desc'},take:8,select:{id:true,title:true,artistName:true,status:true}}).then(rows=>rows.map(row=>({id:'release-'+row.id,title:row.title||'Untitled release',detail:`Release / ${row.artistName} / ${row.status}`,href:`/admin?tab=releases&releaseId=${row.id}`}))):[],
    can('services.manage')?prisma.studioServiceOrder.findMany({where:{OR:[{projectTitle:contains},{publicId:contains}]},orderBy:{id:'desc'},take:8,select:{publicId:true,projectTitle:true,status:true}}).then(rows=>rows.map(row=>({id:'project-'+row.publicId,title:row.projectTitle,detail:'Project / '+row.status,href:`/admin/studio/orders/${row.publicId}`}))):[],
    can('services.manage')||can('system.manage')?prisma.supportTicket.findMany({where:{OR:[{subject:contains},...(id?[{id}]:[])]},orderBy:{id:'desc'},take:8,select:{id:true,subject:true,status:true}}).then(rows=>rows.map(row=>({id:'ticket-'+row.id,title:row.subject,detail:'Support / '+row.status,href:`/admin?tab=support&ticketId=${row.id}`}))):[],
  ]);
  return Response.json({items:jobs.flatMap(job=>job.status==='fulfilled'?job.value:[]),partial:jobs.some(job=>job.status==='rejected')},{headers});
}
