'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type PointerEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Disc3, Loader2, Plus, Search, SlidersHorizontal, Settings2, Trash2, X } from 'lucide-react';
import type { Release } from '@/lib/types';
import { artworkPreviewUrl } from '@/lib/artwork-preview';
import { canRemoveLibraryRelease, recentlyEditedReleaseFirst, releaseEncouragement, showReleaseSuggestions } from '@/lib/release-gallery';
import { getReleasePortalStage, getReleasePortalStageLabel } from '@/lib/release-portal';
import { distributionPlanCards, QUICK_RELEASE_TIMING, YEARLY_PLUS_PITCH_COPY } from '@/lib/distribution-plans';
import { customerMessage } from '@/lib/customer-message';
import { releaseHaptic } from '@/lib/release-haptics';
import { CustomerDialog } from './customer-dialog';
import { useAccessibleDialog } from './ui/use-accessible-dialog';
import s from './release-gallery.module.css';

export type ReleaseGalleryProps = { releases: Release[]; hasActiveSubscription?: boolean; subscriptionName?: string | null; singleReleasePrice?: number; initialView?: string | null };
type ShelfItem = { kind: 'release'; key: string; release: Release } | { kind: 'invitation'; key: string; message: typeof releaseEncouragement[number] };
const titleOf = (release: Release) => release.releaseTitle?.trim() || release.trackName?.trim() || 'Untitled release';
const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);

function PlanCollection({ singleReleasePrice, empty = false }: { singleReleasePrice: number; empty?: boolean }) {
  const plans = distributionPlanCards.filter(plan => plan.key !== 'one_time');
  return <section id="release-subscriptions" className={s.plans} data-empty={empty} aria-labelledby="release-plans-title">
    <header className={s.planHeading}><div><h2 id="release-plans-title">A plan for your next chapter.</h2><p>One release or a full release schedule. Your choice.</p></div></header>
    <div className={s.planGrid} aria-label="Compare subscription plans">
      {plans.map(plan => <article key={plan.key} className={s.plan} data-featured={plan.featured} aria-label={`${plan.title} subscription`}>
        <div className={s.planName}><h3>{plan.title}</h3>{plan.featured && <span>Popular</span>}</div>
        <p className={s.planPrice}>{money(plan.price)}<span> / {plan.cadence}</span></p>
        <p className={s.planIntro}>{plan.key === 'half_yearly' ? 'Build your release rhythm.' : plan.key === 'yearly' ? 'Make space for a year of music.' : 'Bring your artists together.'}</p>
        <ul><li><Check size={14}/>{QUICK_RELEASE_TIMING}</li>{plan.key === 'yearly_plus' && <li><Check size={14}/>{YEARLY_PLUS_PITCH_COPY}</li>}<li><Check size={14}/>{plan.artistLimit} artist profiles</li><li><Check size={14}/>Distribution to all available stores</li><li><Check size={14}/>Artwork, audio and metadata review</li><li><Check size={14}/>{plan.label_editable ? 'Custom label name' : 'HYMN label name'}</li><li><Check size={14}/>{plan.key === 'yearly_plus' ? 'Priority support' : plan.key === 'yearly' ? 'Faster support response' : 'Standard support'}</li></ul>
        <div className={s.planTerms}><span>{plan.royaltyCommissionPercent}% distribution partner share</span><span>0% additional HYMN royalty commission</span></div>
        <Link href={`/checkout?product=subscription-${plan.key}`} className={s.planAction}>Choose {plan.title}<ArrowRight size={16}/></Link>
      </article>)}
    </div>
    <div className={s.planBottom}><Link href="/pricing">Compare every feature<ArrowRight size={14}/></Link></div>
    <p className={s.pricingNote}>Total subscription prices shown. Payment terms are confirmed at checkout. Prefer a single release? <Link href="/distribution/start">From {money(singleReleasePrice)} per track</Link>; optional add-ons cost extra.</p>
  </section>;
}

export function ReleaseGallery({ releases, hasActiveSubscription = false, subscriptionName, singleReleasePrice = 99, initialView }: ReleaseGalleryProps) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(initialView === 'drafts' ? 'draft' : 'all');
  const [position, setPosition] = useState(0);
  const [removed, setRemoved] = useState<Set<number>>(() => new Set());
  const [busy, setBusy] = useState<'duplicate' | 'delete' | null>(null);
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Release | null>(null);
  const [drag, setDrag] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  const railHovered = useRef(false);
  const gesture = useRef<{ x: number; y: number; id: number; warned: boolean } | null>(null);
  const interactionAt = useRef(0);
  const lastHapticIndex = useRef(0);
  const frame = useRef<number | null>(null);
  const dialogRef = useAccessibleDialog(Boolean(deleteTarget), () => { if (!busy) setDeleteTarget(null); });
  const sorted = useMemo(() => releases.filter(release => !removed.has(release.id)).sort(recentlyEditedReleaseFirst), [releases, removed]);
  const suggestions = useMemo(() => showReleaseSuggestions(sorted), [sorted]);
  const filtered = useMemo(() => sorted.filter(release => {
    const search = query.trim().toLocaleLowerCase();
    const text = [titleOf(release), release.artistName, release.upcCode, ...(release.tracks || []).map(track => track.isrc)].join(' ').toLocaleLowerCase();
    const stage = getReleasePortalStage(release);
    return (!search || text.includes(search)) && (filter === 'all' || stage === filter || filter === 'attention' && ['changes_requested', 'rejected', 'delivery_issue'].includes(stage));
  }), [sorted, query, filter]);
  const items = useMemo<ShelfItem[]>(() => {
    const records: ShelfItem[] = filtered.map(release => ({ kind: 'release', key: `release-${release.id}`, release }));
    if (suggestions && !query.trim() && filter === 'all' && records.length > 0) {
      records.unshift(...releaseEncouragement.slice(0, 3).map((message, index): ShelfItem => ({ kind: 'invitation', key: `leading-${index}`, message })));
      const extras = Math.max(1, 7 - records.length);
      for (let index = 0; index < Math.max(3, extras); index++) records.push({ kind: 'invitation', key: `invitation-${index}`, message: releaseEncouragement[(index + 3) % releaseEncouragement.length] });
    }
    return records;
  }, [filtered, query, filter, suggestions]);
  const selectedIndex = Math.max(0, Math.min(items.length - 1, Math.round(position)));
  const focused = items[selectedIndex];
  const selected = focused?.kind === 'release' ? focused.release : null;
  const firstReleaseKey = items.find(item => item.kind === 'release')?.key;
  useLayoutEffect(() => {
    const element = rail.current;
    const slot = element?.querySelector<HTMLElement>('[data-slot]');
    const index = Math.max(0, items.findIndex(item => item.kind === 'release'));
    if (element && slot) element.scrollTo({ left: index * slot.offsetWidth, behavior: 'instant' });
    setPosition(index);
    lastHapticIndex.current = index;
    // Keep the current card during background refreshes; reset when the collection changes.
  }, [query, filter, removed.size, firstReleaseKey, suggestions]);

  const select = useCallback((index: number) => {
    interactionAt.current = Date.now();
    const element = rail.current;
    if (!element) return;
    const slot = element.querySelector<HTMLElement>('[data-slot]');
    if (!slot) return;
    element.scrollTo({ left: Math.max(0, Math.min(index, items.length - 1)) * slot.offsetWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [items.length]);

  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    let lastStep = 0;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || deleteTarget || busy) return;
      const focusedCover = event.target instanceof Element && event.target.closest('[data-slot][data-active="true"]');
      if (!focusedCover) {
        if (event.deltaX) event.preventDefault();
        return;
      }
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      const slot = element.querySelector<HTMLElement>('[data-slot]');
      if (!slot) return;
      const direction = Math.sign(delta);
      const index = Math.round(element.scrollLeft / slot.offsetWidth);
      const next = Math.max(0, Math.min(items.length - 1, index + direction));
      if (next === index) return;
      event.preventDefault();
      if (Date.now() - lastStep < 90) return;
      lastStep = Date.now();
      select(next);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || deleteTarget || busy || event.altKey || event.ctrlKey || event.metaKey) return;
      if (!railHovered.current && !element.contains(document.activeElement)) return;
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const slot = element.querySelector<HTMLElement>('[data-slot]');
      if (!slot) return;
      event.preventDefault();
      const index = Math.round(element.scrollLeft / slot.offsetWidth);
      select(event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : index + (event.key === 'ArrowRight' ? 1 : -1));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', keyboard);
    return () => { element.removeEventListener('wheel', wheel); window.removeEventListener('keydown', keyboard); };
  }, [items.length, select, deleteTarget, busy]);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') startRefresh(() => router.refresh()); };
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); };
  }, [router]);
  useEffect(() => () => { if (frame.current !== null) window.cancelAnimationFrame(frame.current); }, []);
  function updateScroll() {
    if (frame.current !== null) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = null;
      const element = rail.current;
      const slot = element?.querySelector<HTMLElement>('[data-slot]');
      if (element && slot) {
        const value = element.scrollLeft / slot.offsetWidth;
        const nearest = Math.round(value);
        if (Math.abs(value - nearest) < .08 && nearest !== lastHapticIndex.current) {
          if (Date.now() - interactionAt.current < 3000) releaseHaptic('selection');
          lastHapticIndex.current = nearest;
        }
        setPosition(value);
      }
    });
  }
  function resetSearch(value: string, nextFilter = filter) {
    setQuery(value); setFilter(nextFilter); setPosition(0); setDrag(0);
    rail.current?.scrollTo({ left: 0, behavior: 'instant' });
  }
  function gestureStart(event: PointerEvent<HTMLButtonElement>, release: Release, active: boolean) {
    if (!active || busy || !canRemoveLibraryRelease(release) || (event.pointerType === 'mouse' && event.button !== 0)) return;
    gesture.current = { x: event.clientX, y: event.clientY, id: release.id, warned: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function gestureMove(event: PointerEvent<HTMLButtonElement>) {
    const start = gesture.current;
    if (!start) return;
    const x = event.clientX - start.x, y = event.clientY - start.y;
    if (Math.abs(x) > 45) { gesture.current = null; setDrag(0); return; }
    if (y < -70 && !start.warned) { releaseHaptic('warning'); start.warned = true; }
    setDrag(Math.max(-125, Math.min(0, y)));
  }
  function gestureEnd(event: PointerEvent<HTMLButtonElement>, release: Release) {
    const start = gesture.current;
    if (start && start.id === release.id && event.clientY - start.y < -70 && Math.abs(event.clientX - start.x) < 45) setDeleteTarget(release);
    gesture.current = null; setDrag(0);
  }
  async function duplicate(release: Release) {
    if (busy) return;
    setBusy('duplicate'); setNotice('');
    try {
      const response = await fetch(`/api/releases/${release.id}/duplicate`, { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Number.isInteger(data.releaseId)) throw Error(data.error || 'Could not duplicate this release. Please try again.');
      router.push(`/distribution/start?edit=${data.releaseId}`); router.refresh();
    } catch (error) { setNotice(customerMessage(error instanceof Error ? error.message : 'Could not reach HYMN. Please try again.')); }
    finally { setBusy(null); }
  }
  async function remove() {
    if (!deleteTarget || busy) return;
    const release = deleteTarget;
    setBusy('delete'); setNotice('');
    try {
      const response = await fetch(`/api/releases/${release.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.error || 'Could not delete this release. Please try again.');
      setRemoved(current => new Set([...current, release.id]));
      releaseHaptic('success');
      setDeleteTarget(null); setPosition(0); rail.current?.scrollTo({ left: 0, behavior: 'instant' });
      setNotice('Release removed from your library.'); startRefresh(() => router.refresh());
    } catch (error) { setNotice(customerMessage(error instanceof Error ? error.message : 'Could not reach HYMN. Please try again.')); }
    finally { setBusy(null); }
  }
  const empty = sorted.length === 0;
  return <div className={s.root}>
    <header className={s.topbar}><Link className={s.sectionName} href="/dashboard/releases">Distribution<span>{empty ? 'Your next chapter' : `${sorted.length} release${sorted.length === 1 ? '' : 's'}`}</span></Link><nav aria-label="Distribution shortcuts"><Link href="/dashboard/releases?view=library">Library view</Link><button type="button" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>{refreshing ? 'Refreshing…' : 'Refresh'}</button></nav></header>
    {notice && <div className={s.notice} role="status"><span>{notice}</span><button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {empty ? <div className={s.emptyLayout}><section className={s.emptyCopy}><span className={s.brandMark} aria-hidden="true"><Disc3 size={30} strokeWidth={1}/></span><h1>Release your<br/>song with HYMN.</h1><p>A place for your first single.<br/>And everything that follows.</p><Link className={s.primary} href="/distribution/start">{hasActiveSubscription ? 'Start a release' : 'One-time release'}<ArrowRight size={17}/></Link><small>{hasActiveSubscription ? `${subscriptionName || 'Your subscription'} is active.` : `From ${money(singleReleasePrice)} per track. No subscription required.`}</small><p className={s.emptyFoot}>Bring your audio, artwork and credits.<br/>We’ll guide you through the rest.</p></section>{hasActiveSubscription ? <section className={s.subscribedEmpty}><Disc3 size={80} strokeWidth={.6}/><h2>Your next record belongs here.</h2><p>Your subscription is ready. Start with a draft and finish it at your own pace.</p><Link href="/dashboard?tab=subscription">Manage subscription<ArrowRight size={16}/></Link></section> : <PlanCollection singleReleasePrice={singleReleasePrice} empty/>}</div> : <>
      <section className={s.library} aria-label="Your release collection">
        <div className={s.searchRow}><label className={s.search}><Search size={21} strokeWidth={1.5}/><span className={s.srOnly}>Search songs, artists, UPC or ISRC</span><input data-gallery-control type="search" placeholder="Search your music" value={query} onChange={event => resetSearch(event.target.value)}/>{query && <button type="button" aria-label="Clear search" onClick={() => resetSearch('')}><X size={15}/></button>}</label><label className={s.filter}><SlidersHorizontal size={15} aria-hidden="true"/><span className={s.srOnly}>Filter releases by status</span><select data-gallery-control value={filter} onChange={event => resetSearch(query, event.target.value)}><option value="all">All releases</option><option value="draft">Drafts</option><option value="released">Live</option><option value="attention">Needs attention</option><option value="review">Under review</option><option value="processing">Processing</option><option value="scheduled">Scheduled</option></select><ChevronDown size={13} aria-hidden="true"/></label></div>
        <h1 className={s.srOnly}>Your music, in focus</h1>
        {items.length ? <>
          <div className={s.carousel}>
            <div ref={rail} className={s.rail} role="region" aria-roledescription="carousel" aria-label="Release artwork; scroll horizontally or use the arrow keys" tabIndex={0} onScroll={updateScroll} onPointerEnter={() => { railHovered.current = true; }} onPointerLeave={() => { railHovered.current = false; }} onPointerDown={() => { interactionAt.current = Date.now(); }} onWheel={() => { interactionAt.current = Date.now(); }}>
              {items.map((item, index) => {
                const distance = index - position, active = index === selectedIndex;
                const depth = Math.abs(distance), scale = Math.max(.38, 1 - depth * .16);
                const style = { '--gallery-cover-scale': scale, '--gallery-cover-rotate': `${Math.max(-48, Math.min(48, distance * -14))}deg`, '--gallery-cover-blur': `${active ? 0 : Math.min(10, 3 + depth * 1.5)}px`, '--gallery-cover-fade': Math.max(.18, 1 - depth * .16), '--gallery-cover-lift': `${active ? drag : 0}px`, zIndex: Math.max(0, 100 - Math.round(depth * 10)) } as CSSProperties;
                const release = item.kind === 'release' ? item.release : null;
                const stage = release ? getReleasePortalStage(release) : null;
                return <div className={s.slot} key={item.key} data-slot data-active={active} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${items.length}`} style={style}>
                  <div className={s.cover} data-invitation={!release || undefined}>
                    {release ? <><button type="button" className={s.artworkButton} tabIndex={active ? 0 : -1} aria-label={`Select ${titleOf(release)} by ${release.artistName}`} onClick={() => { if (!deleteTarget) select(index); }} onPointerDown={event => gestureStart(event, release, active)} onPointerMove={gestureMove} onPointerUp={event => gestureEnd(event, release)} onPointerCancel={() => { gesture.current = null; setDrag(0); }}>
                      {release.artworkUrl ? <Image src={artworkPreviewUrl(release.artworkUrl, active ? 640 : 320)} alt={`${titleOf(release)} artwork`} fill sizes="(max-width: 600px) 68vw, 320px" className={s.coverImage} unoptimized loading={index < 7 ? 'eager' : 'lazy'}/> : <span className={s.noArtwork}><Disc3 size={68} strokeWidth={.65}/><span>{titleOf(release)}</span></span>}
                    </button><div className={s.coverTop} data-visible={active}><span className={s.status} data-stage={stage}><i aria-hidden="true"/>{stage === 'released' ? 'Live' : getReleasePortalStageLabel(stage!, release)}</span><div><Link href={`/dashboard/releases/${release.id}`} tabIndex={active ? 0 : -1} aria-label={`Manage ${titleOf(release)}`}><Settings2 size={13}/><span>Manage</span></Link><button type="button" tabIndex={active ? 0 : -1} aria-label={`Duplicate ${titleOf(release)}`} disabled={Boolean(busy)} onClick={() => duplicate(release)}>{busy === 'duplicate' && active ? <Loader2 size={13} className={s.spinner}/> : <Copy size={13}/>}<span>Duplicate</span></button></div></div>{active && canRemoveLibraryRelease(release) && drag < -25 && <span className={s.swipeLabel}><Trash2 size={15}/>Release to review deletion</span>}</> : <button type="button" className={s.invitation} tabIndex={active ? 0 : -1} onClick={() => select(index)} aria-label={`Select encouragement: ${item.kind === 'invitation' ? item.message.title : ''}`}><span className={s.invitationSymbol} aria-hidden="true">✳</span>{item.kind === 'invitation' && <><strong>{item.message.title}</strong><span>{item.message.copy}</span><small>A little room for your next release.</small></>}</button>}
                  </div>
                </div>;
              })}
            </div>
            <div className={s.carouselNav}><button type="button" onClick={() => select(selectedIndex - 1)} disabled={selectedIndex === 0} aria-label="Previous release"><ChevronLeft size={19}/></button><span>{selectedIndex + 1}<i/> {items.length}</span><button type="button" onClick={() => select(selectedIndex + 1)} disabled={selectedIndex === items.length - 1} aria-label="Next release"><ChevronRight size={19}/></button></div>
          </div>
          <div className={s.focusDetails} aria-live="polite" aria-atomic="true">
            <h2>{selected ? titleOf(selected) : 'Leave room for your next release.'}</h2><p className={s.artistName}>{selected ? selected.artistName : 'Every song adds to your story.'}</p>
            {selected && ['changes_requested', 'rejected', 'delivery_issue'].includes(getReleasePortalStage(selected)) && <Link className={s.attention} href={`/dashboard/releases/${selected.id}`}><span>{customerMessage(selected.correctionReason || selected.rejectionReason || 'This release needs your attention. Open it to review the next step.')}</span><ArrowRight size={15}/></Link>}
            <div className={s.mainActions}><Link className={s.primary} href="/distribution/start">{hasActiveSubscription ? 'Start a release' : 'One-time release'}<Plus size={16}/></Link>{selected && <Link className={s.manageLink} href={selected.status === 'draft' ? `/distribution/start?edit=${selected.id}` : `/dashboard/releases/${selected.id}`}>{selected.status === 'draft' ? 'Continue draft' : 'Open release'}<ArrowRight size={15}/></Link>}</div>
            {!hasActiveSubscription ? <><small className={s.oneTimePrice}>From {money(singleReleasePrice)} per track. No subscription required.</small><a href="#release-subscriptions" className={s.subscriptionLink}>Our subscriptions<ArrowDown size={15}/></a></> : <Link href="/dashboard?tab=subscription" className={s.subscriptionLink}>{subscriptionName || 'Subscription'} active<Check size={14}/></Link>}
            {selected && canRemoveLibraryRelease(selected) && <><button type="button" className={s.deleteHint} disabled={Boolean(busy)} onClick={() => { setNotice(''); setDeleteTarget(selected); }}><Trash2 size={14}/><span className={s.deleteWord}>Delete {selected.status === 'draft' ? 'draft' : 'release'}</span></button><p className={s.swipeHelp}><ArrowUp size={12}/>Or drag / swipe up on the cover</p></>}
          </div>
        </> : <div className={s.noResults}><Search size={30} strokeWidth={1}/><h2>No releases found.</h2><p>Try a different title, artist, identifier or status.</p><button type="button" className={s.primary} onClick={() => resetSearch('', 'all')}>Show all releases</button></div>}
        <footer className={s.libraryFooter}><span>Made by you. Released with HYMN.</span><nav aria-label="Release insights"><Link href="/dashboard/releases?view=promotion">Promotion</Link><Link href="/dashboard/releases?view=trends">Trends</Link><Link href="/dashboard/releases?view=earnings">Earnings</Link></nav></footer>
      </section>
      {!hasActiveSubscription && <PlanCollection singleReleasePrice={singleReleasePrice}/>}
    </>}
    <CustomerDialog open={Boolean(deleteTarget)} titleId="gallery-delete-title" title={`Delete ${deleteTarget?.status === 'draft' ? 'draft' : 'release'}?`} eyebrow="Your release library" description={deleteTarget ? titleOf(deleteTarget) : undefined} busy={busy === 'delete'} dialogRef={dialogRef} compact onClose={() => { if (!busy) setDeleteTarget(null); }} footer={<><button type="button" className={s.cancel} data-autofocus disabled={Boolean(busy)} onClick={() => setDeleteTarget(null)}>Keep release</button><button type="button" className={s.danger} disabled={Boolean(busy)} onClick={remove}>{busy === 'delete' ? 'Deleting…' : 'Delete release'}</button></>}><p className={s.dialogCopy}>This removes the release from your library. Payment and audit records are retained. This does not remove music from streaming stores.</p>{notice && <p role="alert" className={s.dialogError}>{notice}</p>}</CustomerDialog>
  </div>;
}
