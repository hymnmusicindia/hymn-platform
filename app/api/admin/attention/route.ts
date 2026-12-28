import {getAdminAccessForPage} from '@/lib/access';
import {adminAttention} from '@/lib/admin-attention';
export const dynamic='force-dynamic';
export async function GET(){
 const access=await getAdminAccessForPage();
 if(!access?.permissions.length)return Response.json({error:'Administrator access required.'},{status:403});
 return Response.json(await adminAttention(access.permissions),{headers:{'Cache-Control':'private, no-store'}});
}
