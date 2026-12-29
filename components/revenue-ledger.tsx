'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, Check, ChevronLeft, ChevronRight, CreditCard, Search, Users } from 'lucide-react';
import { customerRevenueSummary, revenueFunding, revenueFundingLabels, revenuePaymentLabel, type RevenueEntry } from '@/lib/revenue-report';
import { csvCell } from '@/lib/workspace-record-policy';
import { RecordDrawer } from './record-drawer';
import styles from './revenue-ledger.module.css';

export const revenueMoney = (amount: number, currency = 'INR') => {
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount); }
  catch { return `${amount.toFixed(2)} ${currency}`; }
};
const date = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const title = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const name = (row: RevenueEntry) => row.customerName || row.customer;

function Avatar({ src, label, large = false }: { src?: string | null; label: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const allowed = src && (/^https?:\/\//i.test(src) || src.startsWith('/'));
  return <span className={`${styles.avatar} ${large ? styles.avatarLarge : ''}`} aria-hidden="true">{allowed && !failed ? <Image src={src} alt="" unoptimized width={large ? 64 : 40} height={large ? 64 : 40} onError={() => setFailed(true)}/> : label.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || <Users size={18}/>}</span>;
}

type CustomerContext = {
  user: { id: number; name: string; email: string; avatar: string | null; status: string; role: string; createdAt: string };
  subscription: null | { plan: string; planName: string | null; status: string; entitled: boolean; expiryDate: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; releasesUsed: number; releaseLimit: number | null };
  catalogue: null | { total: number; live: number; drafts: number; inReview: number; changesRequested: number; rejected: number; releases: { id: number; title: string; artistName: string; artworkUrl: string | null; status: string; updatedAt: string }[] };
  openSupport: number | null; studioProjects: number | null; links: { user: string | null }; generatedAt: string;
};

function CustomerOverview({ row, entries }: { row: RevenueEntry; entries: RevenueEntry[] }) {
  const [view, setView] = useState<'transaction' | 'customer'>('transaction');
  const [context, setContext] = useState<CustomerContext | null>(null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(Boolean(row.userId));
  useEffect(() => {
    if (!row.userId) return;
    const controller = new AbortController();
    setLoading(true); setError(''); setContext(null);
    fetch(`/api/admin/revenue/customers/${row.userId}`, { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Customer overview unavailable.');
      if (!controller.signal.aborted) setContext(data);
    }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Customer overview unavailable.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [row.userId, attempt]);
  const summary = useMemo(() => row.userId ? customerRevenueSummary(entries, row.userId) : null, [entries, row.userId]);
  const customer = context?.user;
  const [copied, setCopied] = useState(false);
  async function copy() { try { await navigator.clipboard.writeText(row.reference); setCopied(true); } catch { setCopied(false); } }
  return <div className={styles.details}>
    <div className={styles.profile}><Avatar key={customer?.avatar || row.customerAvatar || 'fallback'} src={customer?.avatar || row.customerAvatar} label={customer?.name || name(row)} large/><div><h3>{customer?.name || name(row)}</h3><p>{customer?.email || row.customerEmail || (row.customer.includes('@') ? row.customer : `Account ${row.userId ? '#' + row.userId : 'not linked'}`)}</p>{customer && <span className={styles.accountStatus} data-active={customer.status === 'ACTIVE'}>{title(customer.status)} account <span>· Joined {date(customer.createdAt)}</span></span>}</div></div>
    <div className={styles.quickStats} aria-label="Customer at a glance"><div><span>Recorded lifetime paid</span><strong>{summary?.currencies.length === 1 ? revenueMoney(summary.currencies[0].amount, summary.currencies[0].currency) : summary && summary.currencies.length > 1 ? `${summary.currencies.length} currencies` : '—'}</strong></div><div><span>Live releases</span><strong>{context?.catalogue?.live ?? (loading ? '…' : '—')}</strong></div><div><span>Drafts</span><strong>{context?.catalogue?.drafts ?? (loading ? '…' : '—')}</strong></div></div>
    <nav className={styles.detailTabs} aria-label="Payment detail sections"><button type="button" aria-pressed={view === 'transaction'} onClick={() => setView('transaction')}>Transaction</button><button type="button" aria-pressed={view === 'customer'} onClick={() => setView('customer')}>Customer overview</button></nav>
    {view === 'transaction' && <section className={styles.transaction}><div className={styles.sectionTitle}><span>This transaction</span><span className={styles.badge} data-tone={row.receipt > 0 ? 'paid' : 'neutral'}>{row.receipt > 0 && <Check size={12}/>} {revenuePaymentLabel(row)}</span></div><strong className={styles.transactionAmount}>{revenueMoney(row.receipt, row.currency)}</strong><p>{row.receipt === 0 ? 'No new payment collected for this entry.' : row.evidence === 'merchant_confirmation' ? 'Merchant-confirmed receipt · gateway verification pending.' : 'Recorded collection · bank settlement is tracked separately.'}</p>
      <dl className={styles.facts}>{[['Service', row.channel], ['Purchase / project', row.service ? title(row.service) : row.channel], ['Recorded', date(row.date)], ['HYMN share', row.hymn === null ? 'Pending allocation' : revenueMoney(row.hymn, row.currency)], ...(row.channel === 'Playlist reviews' && row.hymn !== null ? [['Curator share', revenueMoney(row.receipt - row.hymn, row.currency)]] : []), ['Funding', revenueFundingLabels[revenueFunding(row)]], ['Credits redeemed', row.creditsUsed !== undefined ? revenueMoney(row.creditsUsed) : 'Not recorded']].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className={styles.reference}><span>Payment / ledger reference<strong>{row.reference}</strong></span><button type="button" onClick={() => void copy()} aria-label="Copy transaction reference">{copied ? 'Copied' : 'Copy'}</button></div>
      {row.sourceHref && <a className={styles.textLink} href={row.sourceHref}>Open related record <ArrowUpRight size={14}/></a>}
    </section>}

    {view === 'customer' && <section className={styles.customerSection}><div className={styles.sectionTitle}><h3>Customer overview</h3><span>All recorded history</span></div>
      {summary ? <><div className={styles.lifetime}><span>Lifetime recorded payments</span>{summary.currencies.length ? summary.currencies.map(total => <strong key={total.currency}>{revenueMoney(total.amount, total.currency)}</strong>) : <strong>No recorded payments</strong>}<small>{summary.paymentCount} paid {summary.paymentCount === 1 ? 'transaction' : 'transactions'} · independent of current filters</small></div><p className={styles.note}>Total of receipts in this workspace’s ledger, including manual confirmations. Credits and commission-only entries add no cash. Refunds are reflected only where recorded; this is not a net customer balance.</p>
      <div className={styles.paymentDates}><span>First payment<strong>{summary.firstPayment ? date(summary.firstPayment) : 'No payment recorded'}</strong></span><span>Latest payment<strong>{summary.lastPayment ? date(summary.lastPayment) : 'No payment recorded'}</strong></span></div>
      {summary.services.length > 0 && <div className={styles.spend}><h4>Payments by service <small>INR</small></h4>{summary.services.map(service => <div key={service.channel}><span>{service.channel}</span><strong>{revenueMoney(service.amount)}</strong></div>)}</div>}</> : <p className={styles.note}>This entry has no linked account ID. Customer totals are unavailable; no account has been inferred from a name or email.</p>}
      {loading && <div className={styles.loading} role="status">Loading current account and catalogue…</div>}
      {error && <div className={styles.error} role="alert"><p>{error}</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Retry customer overview</button></div>}
      {context && <><div className={styles.plan}><CreditCard size={18}/><div><strong>{context.subscription?.planName || (context.subscription ? title(context.subscription.plan) : 'No subscription')}</strong><span>{context.subscription ? `${context.subscription.entitled ? 'Access active' : 'No current access'} · ${title(context.subscription.status)} · term ends ${date(context.subscription.currentPeriodEnd || context.subscription.expiryDate)}` : 'Pay per release and other services may still be available.'}</span>{context.subscription && <small>{context.subscription.releasesUsed} releases used{context.subscription.releaseLimit !== null ? ` of ${context.subscription.releaseLimit}` : ''}{context.subscription.cancelAtPeriodEnd ? ' · Cancels at term end' : ''}</small>}</div></div>
      {context.catalogue ? <><div className={styles.catalogueStats} aria-label="Current release counts">{[['Live', context.catalogue.live], ['Drafts', context.catalogue.drafts], ['In review', context.catalogue.inReview], ['Changes needed', context.catalogue.changesRequested], ['Rejected', context.catalogue.rejected], ['Total releases', context.catalogue.total]].map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div><p className={styles.note}>Current owned catalogue, excluding archived releases. Live counts confirmed LIVE releases.</p>
        <div className={styles.recent}><h4>Recently updated releases</h4>{context.catalogue.releases.length ? context.catalogue.releases.map(release => <a key={release.id} href={`/admin?tab=releases&releaseId=${release.id}`}><span className={styles.releaseArt}>{release.artworkUrl ? <Image unoptimized src={release.artworkUrl} alt="" width={40} height={40}/> : <CreditCard size={16}/>}</span><span><strong>{release.title}</strong><small>{release.artistName} · {title(release.status)}</small></span><ArrowUpRight size={15}/></a>) : <p className={styles.note}>No current releases.</p>}</div></> : <p className={styles.note}>Catalogue counts require release-read access.</p>}
      {(context.openSupport !== null || context.studioProjects !== null) && <div className={styles.paymentDates}>{context.openSupport !== null && <span>Open support<strong>{context.openSupport} tickets</strong></span>}{context.studioProjects !== null && <span>Studio history<strong>{context.studioProjects} projects</strong></span>}</div>}
      {context.links.user && <a className={styles.profileLink} href={context.links.user}>Open customer workspace <ArrowUpRight size={15}/></a>}
      <p className={styles.note}>Account snapshot checked {new Date(context.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST.</p></>}
    </section>}
  </div>;
}

export function RevenueLedger({ rows, entries }: { rows: RevenueEntry[]; entries: RevenueEntry[] }) {
  const [query, setQuery] = useState(''), [view, setView] = useState('all'), [sort, setSort] = useState('newest'), [page, setPage] = useState(0), [size, setSize] = useState(10), [selected, setSelected] = useState<RevenueEntry | null>(null);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(row => (!q || `${name(row)} ${row.customerEmail || ''} ${row.customer} ${row.channel} ${row.service || ''} ${row.reference}`.toLowerCase().includes(q)) && (view === 'all' || (view === 'payments' ? row.receipt > 0 : row.receipt === 0))).sort((a, b) => sort === 'highest' ? b.receipt - a.receipt : sort === 'customer' ? name(a).localeCompare(name(b)) : Date.parse(b.date) - Date.parse(a.date));
  }, [rows, query, view, sort]);
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1));
  const visible = filtered.slice(current * size, (current + 1) * size);
  function download() {
    const data = [['Customer', 'Email', 'Account ID', 'Paid', 'Currency', 'Service', 'Purchase / project', 'Status', 'Funding', 'HYMN share', 'Reference', 'Date'], ...filtered.map(row => [name(row), row.customerEmail || '', row.userId || '', row.receipt, row.currency, row.channel, row.service || '', revenuePaymentLabel(row), revenueFundingLabels[revenueFunding(row)], row.hymn ?? 'Pending allocation', row.reference, row.date])];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + data.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'hymn-revenue-ledger.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className={styles.ledger} aria-label="Revenue ledger">
    <header className={styles.ledgerHeader}><div><span className={styles.eyebrow}>TRANSACTIONS</span><h3>Revenue ledger <span>{filtered.length}</span></h3><p>Every customer. Every service. One clear record.</p></div><button className={styles.export} onClick={download} disabled={!filtered.length}><ArrowDownToLine size={15}/>Export CSV</button></header>
    <div className={styles.tools}><label className={styles.search}><Search size={17}/><input aria-label="Search revenue ledger" placeholder="Search customer, service or payment…" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}/>{query && <button aria-label="Clear ledger search" onClick={() => { setQuery(''); setPage(0); }}>×</button>}</label><select aria-label="Ledger entry type" value={view} onChange={event => { setView(event.target.value); setPage(0); }}><option value="all">All entries</option><option value="payments">Payments only</option><option value="non-cash">Covered & commission</option></select><select aria-label="Sort revenue ledger" value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}><option value="newest">Newest first</option><option value="highest">Highest paid</option><option value="customer">Customer A–Z</option></select></div>
    <div className={styles.columnHead} aria-hidden="true"><span>Customer</span><span>Paid</span><span>Service</span><span>Status</span><span>Date</span><span/></div>
    <ul className={styles.rows}>{visible.map(row => <li key={row.id}><button className={styles.row} onClick={() => setSelected(row)} aria-label={`View ${row.channel} entry for ${name(row)}`}><span className={styles.identity}><Avatar key={row.customerAvatar || row.id} src={row.customerAvatar} label={name(row)}/><span><strong>{name(row)}</strong><small>{row.customerEmail || (row.customer !== name(row) ? row.customer : row.userId ? `Customer #${row.userId}` : 'Account not linked')}</small></span></span><span className={styles.paid}><strong>{revenueMoney(row.receipt, row.currency)}</strong><small>{row.receipt === 0 ? 'No new payment' : row.currency}</small></span><span className={styles.service}><strong>{row.channel}</strong><small>{row.service ? title(row.service) : revenueFundingLabels[revenueFunding(row)]}</small></span><span className={styles.badge} data-tone={row.receipt > 0 && row.evidence !== 'merchant_confirmation' ? 'paid' : row.evidence === 'merchant_confirmation' ? 'manual' : 'neutral'}>{row.receipt > 0 && row.evidence !== 'merchant_confirmation' && <Check size={12}/>} {revenuePaymentLabel(row)}</span><span className={styles.rowDate}>{date(row.date)}</span><ChevronRight className={styles.chevron} size={17}/></button></li>)}</ul>
    {!filtered.length && <div className={styles.empty}><Search size={24}/><h4>{rows.length ? 'No matching transactions' : 'No transactions in this period'}</h4><p>Try another customer, service or date range.</p>{(query || view !== 'all') && <button onClick={() => { setQuery(''); setView('all'); }}>Clear ledger filters</button>}</div>}
    <footer className={styles.pagination}><span>{filtered.length ? `${current * size + 1}–${Math.min((current + 1) * size, filtered.length)} of ${filtered.length}` : '0 records'}</span><label>Rows<select aria-label="Ledger rows per page" value={size} onChange={event => { setSize(Number(event.target.value)); setPage(0); }}>{[10, 25, 50].map(n => <option key={n}>{n}</option>)}</select></label><button aria-label="Previous ledger page" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></button><button aria-label="Next ledger page" disabled={(current + 1) * size >= filtered.length} onClick={() => setPage(current + 1)}><ChevronRight size={16}/></button></footer>
    {selected && <RecordDrawer title="Payment & customer" description={`${selected.channel} · ${date(selected.date)}`} onClose={() => setSelected(null)}><CustomerOverview key={selected.id} row={selected} entries={entries}/></RecordDrawer>}
  </section>;
}
