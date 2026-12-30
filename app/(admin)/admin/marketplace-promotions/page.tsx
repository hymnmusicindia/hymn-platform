import { redirect } from 'next/navigation';
import { requireAdminPermission } from '@/lib/access';
import { MarketplacePromotionManager } from '@/components/marketplace-promotion-manager';
export const dynamic='force-dynamic';
export default async function Page(){const auth=await requireAdminPermission('services.manage');if('error'in auth)redirect('/admin/login');return <MarketplacePromotionManager admin/>;}
