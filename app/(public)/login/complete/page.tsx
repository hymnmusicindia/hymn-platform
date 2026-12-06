import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { signInDestination } from '@/lib/sign-in-transition';
import { privateRobots } from '@/lib/seo';

export const metadata = { title: 'Signing you in', robots: privateRobots };
export const dynamic = 'force-dynamic';
export default async function CompleteSignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const destination = signInDestination(params.next);
  const session = await getSession().catch(() => null);
  if (!session) redirect(`/login?signInError=session${destination === '/' ? '' : `&next=${encodeURIComponent(destination)}`}`);
  redirect(destination);
}
