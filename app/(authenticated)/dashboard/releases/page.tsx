import { redirect } from "next/navigation";
import { ReleasePortal } from "@/components/release-portal";
import { getCurrentUserForPage } from "@/lib/access";
import { listDetailedReleasesByUser } from "@/lib/distribution-db";
import { customerRelease } from "@/lib/release-status-presentation";
import { getSubscriptionStatus, formatPlanName } from '@/lib/subscription-helpers';
import { getTrackPricingQuote } from '@/lib/distribution-pricing';

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ReleasePortalPage({ searchParams }: { searchParams?: Promise<{ releaseId?: string; panel?: string; tab?: string; view?: string }> }) {
  const user = await getCurrentUserForPage();

  if (!user) {
    redirect("/login?next=%2Fdashboard%2Freleases");
  }

  const params = (await searchParams) ?? {};
  const [records, subscription] = await Promise.all([listDetailedReleasesByUser(user.id), getSubscriptionStatus(user.id)]);
  const releases = records.map(customerRelease);
  const selectedReleaseId = params.releaseId ? Number(params.releaseId) : null;

  return (
    <main className="shell py-10 sm:py-12 lg:py-14">
      <ReleasePortal releases={releases} hasActiveSubscription={subscription.hasActiveSubscription} subscriptionName={subscription.hasActiveSubscription && subscription.plan ? formatPlanName(subscription.plan) : null} singleReleasePrice={getTrackPricingQuote(1).finalPrice} selectedReleaseId={Number.isInteger(selectedReleaseId) ? selectedReleaseId : null} initialPanel={params.panel ?? null} initialTab={params.tab ?? null} initialView={params.view ?? null} />
    </main>
  );
}

// vercel trigger
// vercel trigger 7
