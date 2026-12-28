import {NextResponse} from 'next/server';
import {requireAdminPermission} from '@/lib/access';
export async function PATCH(){
 const access=await requireAdminPermission('services.manage');
 if('error'in access)return access.error;
 return NextResponse.json({error:'Manual creator approval has been retired. Creators complete self-service enrollment; manage active profiles in the creator directory.',href:'/admin?tab=operations'},{status:410});
}
