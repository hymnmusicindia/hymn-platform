import { redirect } from 'next/navigation';
import { getCurrentUserForPage } from '@/lib/access';
import { MarketplacePromotionManager } from '@/components/marketplace-promotion-manager';
export const dynamic='force-dynamic';
export default async function Page(){const user=await getCurrentUserForPage();if(!user)redirect('/login?next=%2Fmarketplace%2Fpromote');return <MarketplacePromotionManager/>;}
