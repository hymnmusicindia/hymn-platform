import Link from "next/link";

export function CreatorDiscoveryNote() {
  return <details className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm">
    <summary className="cursor-pointer font-medium">How listeners discover your work</summary>
    <p className="mt-3 max-w-3xl leading-relaxed text-[var(--text-muted)]">For your sound uses listeners’ catalogues, purchases and consented listening. AD and lightning labels identify paid promotion. Filters and explicit sorting stay in listeners’ control.</p>
    <Link className="mt-3 inline-block font-medium underline underline-offset-4" href="/marketplace/promote">Explore paid promotion</Link>
  </details>;
}
