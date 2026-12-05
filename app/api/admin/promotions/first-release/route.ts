import {NextResponse} from 'next/server';
import {z} from 'zod';
import {requireAdminPermission} from '@/lib/access';
import {isSameAppOrigin} from '@/lib/request-origin';
import {setFirstReleaseOfferActive} from '@/lib/first-release-admin';

export async function PATCH(request:Request) {
  const admin=await requireAdminPermission('system.manage');
  if('error' in admin)return admin.error;
  if(!isSameAppOrigin(request))return NextResponse.json({error:'Invalid request origin.'},{status:403});
  const input=z.object({active:z.boolean()}).strict().safeParse(await request.json().catch(()=>null));
  if(!input.success)return NextResponse.json({error:'Choose enabled or paused.'},{status:400});
  try {
    return NextResponse.json(await setFirstReleaseOfferActive(input.data.active,'sub' in admin?Number(admin.sub):null),{headers:{'Cache-Control':'private, no-store'}});
  }catch{return NextResponse.json({error:'Could not change the offer. Refresh its status and try again.'},{status:409});}
}
