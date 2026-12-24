"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { StatementReport } from "@/lib/statement-analytics";

export function StatementAnalytics({ reports }: { reports: StatementReport[] }) {
  const [currentReports, setCurrentReports] = useState(reports);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setCurrentReports(reports); }, [reports]);
  async function refresh() {
    setRefreshing(true); setError("");
    try {
      const response = await fetch("/api/analytics", { cache: "no-store" });
      if (!response.ok) throw new Error("Analytics could not be refreshed. Your last report is still shown.");
      const data = await response.json();
      if (!data.summary?.statementReports?.length) { window.location.reload(); return; }
      setCurrentReports(data.summary.statementReports);
    } catch { setError("Analytics could not be refreshed. Your last report is still shown."); }
    finally { setRefreshing(false); }
  }
  const [currency, setCurrency] = useState(reports[0]?.currency);
  const [releaseId, setReleaseId] = useState("all");
  const [search, setSearch] = useState("");
  const report = currentReports.find(row => row.currency === currency) ?? currentReports[0];
  const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: report.currency, minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(value);
  const number = (value: number) => new Intl.NumberFormat("en-IN").format(value);
  const releases = [...new Map(report.details.map(row => [String(row.releaseId), row.releaseTitle ?? row.title])).entries()];
  const details = report.details.filter(row => (releaseId === "all" || String(row.releaseId) === releaseId) && `${row.title} ${row.isrc ?? ""} ${row.platform} ${row.country} ${row.month}`.toLowerCase().includes(search.toLowerCase()));
  const maxStreams = Math.max(1, ...report.months.map(row => row.streams));
  return <div className="grid gap-6">
    <section className="surface-card p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div><p className="text-xs uppercase tracking-[0.22em] text-[var(--text-muted)]">HYMN • Verified statements</p><h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Your music, in perspective.</h1><p className="mt-4 max-w-2xl text-sm leading-7 text-[var(--text-muted)]">Historical performance from imported royalty statements. Reports arrive monthly and can be revised; missing months and unreported releases are not treated as zero activity.</p><p className="mt-2 text-xs text-[var(--text-muted)]">Latest import: {report.importedAt ? new Date(report.importedAt).toLocaleString() : "Not recorded"} · {report.months.length} reported month(s)</p></div>
        <div className="flex items-center gap-3"><label className="text-sm">Currency <select aria-label="Report currency" className="ml-2 rounded-xl border border-[var(--border)] bg-[var(--bg-soft)] p-2" value={report.currency} onChange={event => { setCurrency(event.target.value); setReleaseId("all"); }}>{currentReports.map(row => <option key={row.currency}>{row.currency}</option>)}</select></label><button type="button" aria-label="Refresh analytics" className="rounded-xl border border-[var(--border)] p-3" disabled={refreshing} onClick={refresh}><RefreshCw size={16} /></button></div>
      </div>
      {error && <p role="alert" className="mt-4 text-sm">{error}</p>}<div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[["Reported streams", number(report.streams)], ["Reported revenue", money(report.revenue)], ["Your allocated earnings", money(report.earnings)], ["Your held earnings", money(report.held)]].map(([label,value]) => <div key={label} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-soft)] p-5"><p className="text-xs text-[var(--text-muted)]">{label}</p><p className="mt-3 break-words text-2xl font-semibold tracking-tight">{value}</p></div>)}</div>
      <p className="mt-4 text-xs leading-6 text-[var(--text-muted)]">{number(report.downloads)} reported downloads. Revenue is the amount reported by stores; your earnings reflect your ownership or split allocation and the distribution partner’s share. HYMN adds zero additional royalty commission. Currencies are shown separately.</p>
    </section>
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="surface-card p-6"><h2 className="text-xl font-semibold">Monthly performance</h2><p className="mt-2 text-sm text-[var(--text-muted)]">Reporting month · streams and reported revenue</p><div className="mt-6 max-h-[420px] space-y-5 overflow-y-auto">{report.months.map(row => <div key={row.month}><div className="flex flex-wrap justify-between gap-2 text-sm"><time>{row.month}</time><span>{number(row.streams)} streams · {money(row.revenue)}</span></div><div className="mt-2 h-2 rounded-full bg-[var(--bg-soft)]"><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.max(0, row.streams / maxStreams * 100)}%` }} /></div></div>)}</div></section>
      <section className="surface-card p-6"><h2 className="text-xl font-semibold">Performance by platform</h2><div className="mt-5 max-h-[420px] divide-y divide-[var(--border)] overflow-y-auto">{report.platforms.map(row => <div key={row.platform} className="flex justify-between gap-4 py-4"><div><p className="font-medium">{row.platform}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{number(row.streams)} streams</p></div><p className="text-sm tabular-nums">{money(row.revenue)}</p></div>)}</div></section>
    </div>
    <section className="surface-card p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-semibold">Your earnings, explained</h2><p className="mt-2 text-sm text-[var(--text-muted)]">Your gross share {money(report.grossShare)} · distribution partner’s share {money(report.partnerShare)}. Allocated earnings are historical credits, not your current withdrawable balance.</p></div><Link href="/payout" className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-3 text-sm">View balance & payouts <ArrowUpRight size={16} /></Link></div>
      <div className="mt-6 flex flex-wrap gap-3"><input aria-label="Search statement details" placeholder="Search track, ISRC, store or country" value={search} onChange={event => setSearch(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-soft)] px-4 py-3 text-sm" /><select aria-label="Filter release" value={releaseId} onChange={event => setReleaseId(event.target.value)} className="max-w-full rounded-xl border border-[var(--border)] bg-[var(--bg-soft)] p-3 text-sm"><option value="all">All reported releases</option>{releases.map(([id,title]) => <option key={id} value={id}>{title}</option>)}</select></div>
      <p className="mt-4 text-xs text-[var(--text-muted)]">{details.length} statement lines · amounts in {report.currency} · adjustments retain their original sign</p>
      <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[var(--border)]"><table className="w-full min-w-[1150px] text-left text-sm"><thead className="sticky top-0 bg-[var(--bg-soft)] text-xs text-[var(--text-muted)]"><tr>{["Recording", "Reporting / sales month", "Platform / territory", "Usage", "Reported revenue", "Your gross share", "Partner share", "Allocated", "Held"].map(label => <th key={label} className="p-4 font-medium">{label}</th>)}</tr></thead><tbody>{details.map(row => <tr key={row.id} className="border-t border-[var(--border)] align-top"><td className="p-4"><p className="font-medium">{row.title}</p><p className="mt-1 text-xs text-[var(--text-muted)]">ISRC {row.isrc ?? "Not reported"}<br />UPC {row.upc ?? "Not reported"}</p></td><td className="p-4">{row.month}<br /><span className="text-xs text-[var(--text-muted)]">{row.salesMonth ?? "Sales month not reported"}</span></td><td className="p-4">{row.platform}<br /><span className="text-xs text-[var(--text-muted)]">{row.country}</span></td><td className="p-4">{row.salesType}<br />{number(row.quantity)} units<br /><span className="text-xs text-[var(--text-muted)]">{row.streams === null ? "Streams not reported" : `${number(row.streams)} streams`}</span></td>{[row.revenue,row.grossShare,row.partnerShare,row.earnings,row.held].map((value,index) => <td key={index} className="p-4 tabular-nums">{money(value)}</td>)}</tr>)}</tbody></table>{!details.length && <p className="p-6 text-sm">No statement lines match your filters.</p>}</div>
    </section>
  </div>;
}
