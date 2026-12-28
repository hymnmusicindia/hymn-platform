import {requireAdminPermission} from '@/lib/access';
import {prisma} from '@/lib/prisma';
import {reviewPerformance} from '@/lib/operations-performance';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const access=await requireAdminPermission('audit.read');if('error'in access)return access.error;
 const days=Number(new URL(request.url).searchParams.get('days')||30);if(![7,30,90].includes(days))return Response.json({error:'Choose 7, 30 or 90 days.'},{status:400});
 const until=new Date(),since=new Date(until.getTime()-days*86400000);
 try{
  const rows=await prisma.releaseStatusTransition.findMany({where:{createdAt:{gte:since,lte:until}},select:{releaseId:true,newStatus:true,createdAt:true},orderBy:[{createdAt:'asc'},{id:'asc'}],take:10001});
  const limited=rows.length>10000,events=rows.slice(0,10000);
  const result=reviewPerformance(events),byDay=new Map(result.daily.map(day=>[day.date,day])),daily=[];
  for(let date=new Date(since.toISOString().slice(0,10)+'T00:00:00Z');date<=until;date=new Date(date.getTime()+86400000)){const key=date.toISOString().slice(0,10);daily.push(byDay.get(key)||{date:key,approved:0,corrections:0,rejected:0});}
  return Response.json({...result,daily,since:since.toISOString(),until:until.toISOString(),eventCount:events.length,limited},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return Response.json({error:'Operational measurements are unavailable. Please retry.'},{status:503});}
}
