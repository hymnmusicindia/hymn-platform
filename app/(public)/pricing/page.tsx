import { publicFirstReleaseOfferAvailable } from '@/lib/first-release-public';
import { DetailPeek } from '@/components/detail-peek';
import { Check, Users } from 'lucide-react';
import ui from '@/components/discovery.module.css';
import Link from "next/link";
import { distributionPlanCards, QUICK_RELEASE_TIMING, YEARLY_PLUS_PITCH_COPY } from "@/lib/distribution-plans";
import { publicPageMetadata, jsonLd } from "@/lib/seo";
import { publicOffers, publicPricingNotes } from "@/lib/public-agent-content";
import { getPublicAppUrl } from "@/lib/public-app-url";

export const metadata = publicPageMetadata("Music Distribution Pricing", "Compare HYMN distribution prices in INR, subscriptions, optional fees and royalty terms. Public pricing with no sign-in required.", "/pricing");
export default async function PricingPage() {
  const firstReleaseEnabled = await publicFirstReleaseOfferAvailable();
  const origin = getPublicAppUrl();
  const schema = { "@context": "https://schema.org", "@graph": [
    { "@type": "Service", "@id": `${origin}/#service-distribution`, name: "HYMN Music distribution", provider: { "@id": `${origin}/#organization` }, offers: publicOffers(origin) },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "HYMN Music", item: origin }, { "@type": "ListItem", position: 2, name: "Pricing", item: `${origin}/pricing` }] },
  ] };
  return <main className={`shell py-12 ${ui.discovery}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }}/>
    <h1 className="text-4xl font-semibold">Music distribution pricing</h1>
    <section className="mt-6 flex flex-wrap items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg-soft)] p-6"><div className="min-w-0 flex-1"><h2 className="text-xl font-semibold">Build your music package</h2><p className="mt-2 text-base leading-7 text-[var(--text-muted)]">Beats, Studio, distribution. One plan built around your next record.</p></div><Link href="/bundles" className="inline-flex min-h-12 items-center rounded-lg border border-[var(--border)] px-5 py-3 text-base font-semibold">Build my music plan</Link></section>
    <p className="mt-4 max-w-3xl text-sm leading-7 text-[var(--text-muted)]">Clear prices in INR. Choose your pace.</p>
    {firstReleaseEnabled && <div className="mt-6 flex flex-wrap items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg-soft)] p-5"><div className="min-w-0 flex-1"><h2 className="text-lg font-semibold">Releasing your first single?</h2><p className="mt-1 text-base leading-7 text-[var(--text-muted)]">Eligible first single: base fee covered. Extras separate.</p></div><Link href="/first-release" className="inline-flex min-h-12 items-center rounded-lg bg-[var(--text)] px-5 py-3 text-base font-semibold text-[var(--surface)]">Check my eligibility</Link></div>}
    <div id="distribution-pricing" className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{distributionPlanCards.map(plan => <article id={plan.key} key={plan.key} className="scroll-mt-24 rounded-xl border border-[var(--border)] p-5">
      <h2 className="text-xl font-semibold">{plan.title}</h2><p className="mt-2 text-base leading-7 text-[var(--text-muted)]">{({one_time:"For one single at a time.",half_yearly:"For your next six months of releases.",yearly:"For a full year of music.",yearly_plus:"For labels managing a larger roster."})[plan.key]}</p><p className="mt-4 text-3xl font-semibold">₹{plan.price.toLocaleString("en-IN")}</p><p className="mt-2 text-sm text-[var(--text-muted)]">{plan.cadence}</p>
      <p className="mt-4 text-sm leading-6">{QUICK_RELEASE_TIMING}</p>{plan.key === 'yearly_plus' && <p className="mt-3 text-sm leading-6">{YEARLY_PLUS_PITCH_COPY}</p>}<div className={ui.planFacts}><span><Users size={16}/>{plan.artistLimit} artist profiles</span><span><Check size={16}/>{plan.key==='one_time'?'One single release':'Release review included'}</span></div>
      <p className="mt-4 rounded-lg bg-[var(--bg-soft)] px-3 py-2 text-sm font-semibold">HYMN royalty share: {plan.royaltyCommissionPercent}% <span className="font-normal text-[var(--text-muted)]">for this release’s lifetime</span></p>
      <DetailPeek title={plan.title} label="See plan details" eyebrow="DISTRIBUTION PLAN"><p>{plan.description}</p><ul>{plan.featureList.map(feature=><li key={feature}>{feature}</li>)}</ul><p><strong>Rs {plan.price.toLocaleString('en-IN')} · {plan.cadence}</strong></p><p>{publicPricingNotes}</p><p>HYMN’s plan-based share is applied to reported Net Royalty Revenue after the distribution partner’s share and contractual deductions, before collaborator splits. The selected rate stays with each release for its lifetime.</p><Link href="/policies/distribution-terms">Read the distribution terms</Link></DetailPeek>
      <Link href={plan.key === "one_time" ? "/distribution/start" : `/distribution/start?subscriptions=1&recommended=${plan.key}`} className="inline-flex min-h-12 items-center rounded-lg border border-[var(--border)] px-4 py-3 text-base font-semibold">{plan.cta}</Link>
    </article>)}</div>
    <div className={ui.infoRail}><span>Optional extras. Clear terms.</span><DetailPeek title="Fees & eligibility" label="How pricing works"><p>{publicPricingNotes}</p><Link href="/first-release">First-release eligibility</Link><p>Check your final bill before payment. No add-on is purchased without your choice.</p></DetailPeek></div>
    <div className={ui.infoRail}><span>Yearly and Yearly+ keep 100% of eligible royalties after partner deductions.</span><DetailPeek title="Royalties & payouts" label="See royalty terms"><p>HYMN’s lifetime royalty share is 10% on one-time releases, 5% on releases submitted with a Half-Yearly plan, and 0% with Yearly or Yearly+. The distribution partner’s share and other contractual deductions still apply.</p><Link href="/policies/distribution-terms">Read the policies</Link></DetailPeek></div>
    <p className="mt-10 text-sm">Beat licences and Studio services have listing-specific prices. Browse the <Link className="underline" href="/beat-store">beat store</Link> or <Link className="underline" href="/studio">engineer services</Link> for current offers.</p>
  </main>;
}
