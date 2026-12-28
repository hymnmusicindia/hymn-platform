import {NextResponse} from 'next/server';
import {getAdminAccessForPage} from '@/lib/access';
import {releaseReviewContextResponse} from '@/lib/release-review-context';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const access=await getAdminAccessForPage();
 if(!access?.permissions.some(p=>['releases.read','releases.review','distribution.submit','distribution.retry'].includes(p)))return NextResponse.json({error:'Release review access required.'},{status:403});
 return releaseReviewContextResponse(Number((await params).id),new URL(request.url).searchParams);
}
