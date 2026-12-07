import { redirect } from 'next/navigation';
import { getAdminAccessForPage } from '@/lib/access';
import { AgreementStudioAdmin } from '@/components/agreement-studio-admin';
export const dynamic='force-dynamic';
export default async function AdminAgreementsPage({searchParams}:{searchParams:Promise<{id?:string}>}){
 const admin=await getAdminAccessForPage();if(!admin?.permissions.includes('services.manage'))redirect('/admin');
 const {id}=await searchParams;
 return <AgreementStudioAdmin initialId={id&&/^[a-f0-9-]{36}$/i.test(id)?id:undefined}/>;
}
