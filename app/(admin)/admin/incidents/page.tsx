import {redirect} from 'next/navigation';
import {getAdminAccessForPage} from '@/lib/access';
import {OperationsIncidents} from '@/components/operations-incidents';
export default async function Page(){const access=await getAdminAccessForPage();if(!access?.permissions.includes('system.manage'))redirect('/admin');return <OperationsIncidents/>;}
