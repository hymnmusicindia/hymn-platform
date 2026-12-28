import { getAdminAccessForPage } from '@/lib/access';
import { revenueCustomerContext } from '@/lib/revenue-customer-context';

export const dynamic = 'force-dynamic';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAdminAccessForPage();
  if (!access?.permissions.some(permission => permission === 'payouts.review' || permission === 'royalties.reconcile')) return Response.json({ error: 'Revenue access required.' }, { status: 403 });
  const raw = (await params).id;
  const userId = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(userId) || userId < 1 || userId > 2147483647) return Response.json({ error: 'Invalid customer.' }, { status: 400 });
  try {
    const context = await revenueCustomerContext(userId, access.permissions);
    return context ? Response.json(context, { headers: { 'Cache-Control': 'private, no-store' } }) : Response.json({ error: 'Customer account no longer available.' }, { status: 404 });
  } catch { return Response.json({ error: 'Customer overview is temporarily unavailable. Please retry.' }, { status: 503 }); }
}
