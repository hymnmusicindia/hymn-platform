import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from 'next';
import { getCurrentUserForPage } from '@/lib/access';
import { AgreementStudio } from '@/components/agreement-studio';
export const dynamic='force-dynamic';
export const metadata: Metadata = { ...publicPageMetadata('Agreement Studio', 'Create music agreements with guided details, a document preview and rights evidence.', '/agreements'), ...{title:'Agreement Studio — music agreements from ₹100 | HYMN',description:'Create music-specific agreements with a live preview and source-rights evidence. Standard templates ₹100; custom drafting ₹500 with one revision. Start as a guest.'} };
export default async function AgreementStudioPage({searchParams}:{searchParams:Promise<{id?:string;access?:string;source?:string}>}){
 const [user,params]=await Promise.all([getCurrentUserForPage(),searchParams]);
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const part=(type:string)=>parts.find(p=>p.type===type)?.value;
 const id=params.id&&/^[a-f0-9-]{36}$/i.test(params.id)?params.id:null;
 return <AgreementStudio user={user?{name:user.name,email:user.email}:null} today={`${part('year')}-${part('month')}-${part('day')}`} initialId={id} accessExpired={params.access==='expired'} initialSource={params.source==='ai'?'ai':'original'}/>;
}
