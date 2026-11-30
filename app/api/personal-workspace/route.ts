import { requireUser } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { personalWorkspace } from '@/lib/personal-workspace';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(request: Request) {
  const auth = await requireUser();
  if ('error' in auth) { auth.error.headers.set('Cache-Control',headers['Cache-Control']); return auth.error; }
  if (!await prisma.user.findFirst({where:{id:auth.user.id,status:'ACTIVE'},select:{id:true}})) return Response.json({error:'Active account required.'},{status:403,headers});
  const anchor = new URL(request.url).searchParams.get('month') || new Date().toISOString().slice(0,7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(anchor) || Number(anchor.slice(0,4)) < 2000 || Number(anchor.slice(0,4)) > 2100) return Response.json({error:'Choose a valid calendar month.'},{status:400,headers});
  const from = new Date(anchor+'-01T00:00:00Z'); from.setUTCDate(from.getUTCDate()-7);
  const to = new Date(anchor+'-01T00:00:00Z'); to.setUTCMonth(to.getUTCMonth()+1); to.setUTCDate(to.getUTCDate()+7);
  try { return Response.json(await personalWorkspace(auth.user.id,from,to),{headers}); }
  catch { return Response.json({error:'Your activity could not load. Retry in a moment.'},{status:503,headers}); }
}
