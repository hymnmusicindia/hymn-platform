"use client";
import {playlistCoverUrl} from '@/lib/home-playlists';
import { DetailPeek } from './detail-peek';
import { AdjacentServices } from './adjacent-services';

import { useEffect, useRef, useState } from "react";
import {useRecordSaves} from "./use-record-saves";
import {PlaylistSubmissionTimeline} from "./playlist-submission-timeline";
import {workspaceMatch} from "@/lib/workspace-search";
import dynamic from "next/dynamic";
const PlaylistReviewDesk=dynamic(()=>import("./playlist-review-desk").then(module=>module.PlaylistReviewDesk),{loading:()=> <p role="status">Loading listening workspace?</p>});
import { CuratorPlaylistApplication } from "./curator-playlist-application";
import { artworkPreviewUrl } from "@/lib/artwork-preview";
import { CustomerDialog } from "./customer-dialog";
import { useAccessibleDialog } from "./ui/use-accessible-dialog";
import { PlaylistFeedbackPrompt, PlaylistTestimonials } from "./playlist-service-feedback";
import { useDriftingRail } from "./ui/use-drifting-rail";
import { ArrowUpRight, AudioLines, Check, Clock3, Headphones, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import { loadBioRazorpay } from "@/lib/client-razorpay";
import { REVIEW_TERMS_VERSION, REVIEW_NOT_A_FIT_COPY, reviewFeeMinor, playlistCatalogueStatus } from "@/lib/playlist-review-domain";
import "./playlist-review-marketplace.css";
import "./playlist-banner-compact.css";

type Listing = { id: number; name: string; playlistUrl: string; description: string; genres: string; coverUrl?: string; moods?: string; languages?: string; audience?: string; feeMinor: number; isHymn: boolean; capacity: number; status: string; moderationNote?: string | null; curator?: { name: string; email: string } | null };
type Review = { id: number; listing: Listing; trackTitle: string; artistName: string; trackUrl: string; pitch: string; amountMinor: number; status: string; createdAt?:string; paidAt?:string; dueAt?: string; reviewedAt?: string; remark?: string; nextStep?: string; payoutStatus: string };
type CatalogueTrack = { id: number; title: string; primaryArtist: string | null; isrc: string | null; release: { id: number; title: string; artistName: string; artworkUrl: string | null; status?: string } };
type Snapshot = { releasedTracks?: CatalogueTrack[]; listings: Listing[]; requests: Review[]; ownListings: Listing[]; inbox: Review[]; checkoutAvailable: boolean };
const money = (minor: number) => `₹${(minor / 100).toLocaleString("en-IN")}`;
const hymnCovers: Record<string, string> = { "Dusk Till Dawn": "1", "Indie Hits": "2", "Ungatekept Gems": "4", "Fresh Releases": "3" };
const statusLabel: Record<string, string> = { WAITING_FOR_RELEASE: "Reserved · waiting for release", WAITING_FOR_LINK: "Live · add listening link", AWAITING_PAYMENT: "Payment not completed", IN_REVIEW: "Listening & reviewing", SHORTLISTED: "Caught the curator’s attention", NOT_A_FIT: "Not a fit for this playlist", REFUND_PENDING: "Refund in progress", REFUNDED: "Fee refunded", DISPUTED: "HYMN is reviewing your concern" };

export function PlaylistReviewMarketplace({ admin = false, page = false }: { admin?: boolean; page?: boolean }) {
  const carousel = useRef<HTMLDivElement>(null);
  const secondCarousel = useRef<HTMLDivElement>(null);
  useDriftingRail(carousel, 12, admin || page);
  useDriftingRail(secondCarousel, 8, admin || page);
  useEffect(() => {
    if (!page && !admin && ["curator", "submissions"].includes(new URLSearchParams(window.location.search).get("reviewView") || "")) window.location.replace(`/dashboard/playlists?${window.location.search.slice(1)}`);
  }, []);
  if (admin || page) return <PlaylistReviewWorkspace admin={admin} />;
  const covers = [{ name: "Dusk Till Dawn", image: "1" }, { name: "Indie Hits", image: "2" }, { name: "Ungatekept Gems", image: "4" }, { name: "Fresh Releases", image: "3" }];
  return <>
    <section className="playlist-invitation" aria-labelledby="playlist-invitation-title">
      <div className="playlist-invitation-main"><div className="playlist-invitation-copy"><Headphones size={30} strokeWidth={1.5} /><h2 id="playlist-invitation-title">Your sound.<br />A new discovery.</h2><p>Discover playlists that fit your music.<br />Get heard. Take your next step.</p><button type="button" className="playlist-invitation-cta" onClick={() => window.location.assign("/dashboard/playlists")}>Explore playlists <ArrowUpRight size={18} /></button><small>Reviews from ₹50 for HYMN releases<br />₹80 for external tracks · No paid placement</small></div>
      <div className="playlist-invitation-gallery"><div className="playlist-cover-wall">{[0, 1].map(row => <div className="playlist-invitation-covers" key={row} ref={row === 0 ? carousel : secondCarousel} aria-label={row === 0 ? "Explore HYMN playlists" : "More HYMN playlists"}>{Array.from({ length: 16 }, (_, index) => covers[(index + row * 2) % covers.length]).map((cover, index) => <button type="button" key={`${cover.image}:${index}`} data-loop-start={index === 8 ? "true" : undefined} onClick={() => window.location.assign("/dashboard/playlists")} aria-label={`Explore ${cover.name}`}><img src={artworkPreviewUrl(playlistCoverUrl(cover.image), 192)} width={112} height={112} loading="lazy" decoding="async" alt={`${cover.name} playlist cover`} /><span>{cover.name}</span></button>)}</div>)}</div><PlaylistTestimonials paused={false} /></div></div>
      <div className="playlist-invitation-benefits" aria-label="What your review includes">{[[Headphones, "A real listen", "Your recording, heard by a curator."], [AudioLines, "Useful feedback", "Specific notes. A practical next step."], [Clock3, "Seven-day window", "No review on time? Your fee is refunded."]].map(([Icon, title, text]) => { const Symbol = Icon as typeof Headphones; return <div key={String(title)}><Symbol size={20} /><span><strong>{String(title)}</strong><small>{String(text)}</small></span></div>; })}</div>
    </section>
  </>;
}

function PlaylistReviewWorkspace({ admin = false }: { admin?: boolean }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const saves=useRecordSaves("saved-playlists",!admin);
  const [savedOnly,setSavedOnly]=useState(false);
  const [tab, setTab] = useState("discover"); const [query, setQuery] = useState(""); const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Listing | null>(null); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const submissionDialog = useAccessibleDialog(Boolean(selected) && !busy, () => { if (!busy) setSelected(null); });
  const [requestKey, setRequestKey] = useState("");
  const [trackSource, setTrackSource] = useState<"hymn" | "external">("hymn");
  const [catalogueId, setCatalogueId] = useState("");
  const catalogueTrack = data?.releasedTracks?.find(track => String(track.id) === catalogueId);
  const reviewPrice = selected ? reviewFeeMinor(selected.isHymn, selected.feeMinor, trackSource === "hymn") : 0;
  function changeSource(source: "hymn" | "external") { setTrackSource(source); setRequestKey(crypto.randomUUID()); }
  const endpoint = admin ? "/api/admin/playlist-reviews" : "/api/playlist-reviews";
  const recommendationOpened = useRef(false);
  const reviewDirty=useRef(false);
  const applicationRef = useRef<HTMLDivElement>(null);
  const [applicationRequested, setApplicationRequested] = useState(false);
  useEffect(() => {
    if (!applicationRequested || tab !== "curator" || !data) return;
    const frame = requestAnimationFrame(() => {
      applicationRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
      applicationRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
      setApplicationRequested(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [applicationRequested, tab, data]);
  function changeTab(next:string){if(reviewDirty.current&&!window.confirm("Leave this unsaved review? Save a private draft first to keep your notes."))return false;reviewDirty.current=false;setTab(next);setSelected(null);const url=new URL(location.href);url.searchParams.set("reviewView",next);history.pushState(history.state,"",url);return true;}
  useEffect(() => {
    if (!data || admin || recommendationOpened.current) return;
    recommendationOpened.current = true;
    const id = Number(new URLSearchParams(window.location.search).get('playlistId'));
    const listing = data.listings.find(row => row.id === id);
    if (listing) { setSelected(listing); setRequestKey(crypto.randomUUID()); }
  }, [data, admin]);
  useEffect(() => { const update=()=>{const view=new URLSearchParams(location.search).get('reviewView');setTab(view==='curator'||view==='submissions'?view:'discover');};update();window.addEventListener('popstate',update);return()=>window.removeEventListener('popstate',update); }, []);
  async function refresh() {
    const response = await fetch(endpoint); const value = await response.json();
    if (!response.ok) throw new Error(value.error || "Could not load the review workspace."); setData(value);
  }
  useEffect(() => { let active = true; fetch(endpoint).then(async response => { const value = await response.json(); if (!response.ok) throw new Error(value.error); if (active) setData(value); }).catch(error => { if (active) setMessage(error.message || "Could not load playlists."); }); return () => { active = false; }; }, [endpoint]);
  useEffect(() => {
    if (!selected) return;
    setTrackSource("hymn");
    const invitedReleaseId = new URLSearchParams(window.location.search).get("releaseId");
    setCatalogueId(String(data?.releasedTracks?.find(track => String(track.release.id) === invitedReleaseId)?.id || ""));
  }, [selected]);
  async function action(body: Record<string, unknown>) {
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const value = await response.json(); if (!response.ok) throw new Error(value.error || "Please try again."); return value;
  }
  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || busy) return;
    const form = new FormData(event.currentTarget); setBusy(true); setMessage("");
    try {
      await loadBioRazorpay();
      const checkout = await action({ action: "checkout", listingId: selected.id, requestKey, ...(trackSource === "hymn" ? { trackId: Number(catalogueId) } : {}), trackTitle: form.get("trackTitle"), artistName: form.get("artistName"), trackUrl: form.get("trackUrl"), pitch: form.get("pitch"), accepted: form.get("accepted") === "on", termsVersion: REVIEW_TERMS_VERSION });
      const gateway = new window.Razorpay!({ key: checkout.keyId, amount: checkout.amount, currency: "INR", order_id: checkout.orderId, name: "HYMN", description: "Curator listening & feedback · no guaranteed placement", handler: async (payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        try { await action({ action: "verify", orderId: payment.razorpay_order_id, paymentId: payment.razorpay_payment_id, signature: payment.razorpay_signature }); setSelected(null); setTab("submissions"); setMessage("Your music is in the review queue. Unreleased songs wait until live. Feedback is due within seven days after the listening link is ready."); await refresh(); }
        catch (error) { setMessage(`${error instanceof Error ? error.message : "Verification is pending."} If charged, do not pay again: we’ll reconcile the payment automatically.`); }
        finally { setBusy(false); }
      }, modal: { ondismiss: () => { setBusy(false); setMessage("Checkout closed. If you were charged, check My submissions before trying again."); void refresh(); } } });
      gateway.open();
    } catch (error) { setBusy(false); setMessage(error instanceof Error ? error.message : "Checkout unavailable."); }
  }
  async function formAction(event: React.FormEvent<HTMLFormElement>, kind: "apply" | "decide" | "moderate" | "dispute" | "resolve" | "settle" | "pricing" | "listening-link", id?: number) {
    event.preventDefault(); if (busy) return; const form = event.currentTarget; const values = Object.fromEntries(new FormData(form)); setBusy(true); setMessage("");
    try {
      await action({ ...values, action: kind, id, feeRupees: Number(values.feeRupees), capacity: Number(values.capacity), ownershipConfirmed: values.ownershipConfirmed === "on", termsVersion: REVIEW_TERMS_VERSION });
      form.reset(); await refresh(); setMessage(kind === "apply" ? "Application received. HYMN will verify your playlist ownership and review the listing before it opens." : kind === "decide" ? "Feedback delivered. Thank you for giving this artist a thoughtful next step." : "Update saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Please try again."); } finally { setBusy(false); }
  }
  const listings = (data?.listings || []).filter(row => (filter === "all" || (filter === "hymn" ? row.isHymn : !row.isHymn)) && workspaceMatch(query,`${row.name} ${row.genres} ${row.moods || ""} ${row.languages || ""} ${row.audience || ""} ${row.description}`)>0&&(!savedOnly||saves.ids.includes(`playlist-${row.id}`)));
  return <div className="playlist-marketplace">
    {tab==="discover"&&!admin ? <header className="playlist-marketplace-hero"><div><span className="playlist-eyebrow"><AudioLines size={14} /> A thoughtful next listen</span><h2>Your sound.<br /><span>Meet your next curator.</span></h2><p>Real ears. Useful feedback. Independent decisions.<br />Start with a ₹50 HYMN review, or discover an independent curator.</p><div className="playlist-trust"><span><Headphones size={14} /> Listening + written feedback</span><span><Clock3 size={14} /> Seven-day response window</span></div></div><aside><span className="playlist-orbit"><Headphones size={42} /></span><strong>Feedback, not a promise.</strong><p>No bought playlist slots. No guaranteed streams. Just a fair chance to be heard.</p></aside></header> : <header className="playlist-workspace-heading"><h2>{admin?"Playlist operations":tab==="curator"?"Curator studio":"My submissions"}</h2><p>Assigned reviews, clear deadlines and useful artist feedback.</p></header>}
    <nav className="playlist-marketplace-nav" aria-label="Playlist review workspace">{[["discover", "Discover playlists"], ["submissions", "My submissions"], ["curator", admin ? "Curator operations" : "Curator studio"]].map(([key, label]) => <button type="button" key={key} aria-current={tab === key ? "page" : undefined} onClick={() => changeTab(key)}>{label}{key === "submissions" && data?.requests.length ? <span>{data.requests.length}</span> : null}</button>)}{!admin ? <button type="button" className="playlist-add-curator" onClick={() => { if (changeTab("curator")) setApplicationRequested(true); }}>Add your playlist</button> : null}<a href="/playlist-review-terms" target="_blank" rel="noreferrer">How it works & terms <ArrowUpRight size={14} /></a></nav>
    {message ? <div className="playlist-message" role="status">{message}<button type="button" aria-label="Dismiss message" onClick={() => setMessage("")}><X size={15} /></button></div> : null}
    {!admin && tab === "submissions" ? data?.requests.filter(row => row.reviewedAt && ["SHORTLISTED", "NOT_A_FIT"].includes(row.status)).map(row => <PlaylistFeedbackPrompt key={row.id} reviewId={row.id} trackTitle={row.trackTitle} />) : null}
    {!admin && tab === "submissions" ? data?.requests.filter(row => ["WAITING_FOR_RELEASE", "WAITING_FOR_LINK"].includes(row.status)).map(row => <form key={`link:${row.id}`} className="playlist-form" onSubmit={event => formAction(event, "listening-link", row.id)}><h3>{row.trackTitle}</h3><p>{row.status === "WAITING_FOR_RELEASE" ? "Review reserved. We’ll notify you when your release is live. The review clock has not started." : "Your release is live. Add its Spotify track link to start the review."}</p><label>Listening link<input type="url" name="trackUrl" defaultValue={row.trackUrl} required placeholder="https://open.spotify.com/track/…" /></label><button className="playlist-primary" disabled={busy}>Save listening link</button><button type="button" className="btn-outline" disabled={busy} onClick={async () => { setBusy(true); try { await action({ action: "cancel-scheduled", id: row.id }); await refresh(); setMessage("Your reserved review is cancelled and a full refund is queued."); } catch (error) { setMessage(error instanceof Error ? error.message : "Please try again."); } finally { setBusy(false); } }}>Cancel reservation & refund</button></form>) : null}
    {!data ? <div className="playlist-empty">{message ? <><p>The marketplace couldn’t load.</p><button className="btn-outline" onClick={() => { void refresh().catch(error => setMessage(error.message)); }}>Try again</button></> : "Loading your review workspace…"}</div> : null}
    {data && tab === "discover" ? <>
      <p className="playlist-source-note">HYMN reviews: ₹50 for your released HYMN catalogue tracks · ₹80 for external tracks. Independent curators set their own fees.</p>
      <div className="playlist-toolbar"><label><Search size={17} /><input aria-label="Search playlists" placeholder="Find a playlist or genre…" value={query} onChange={event => setQuery(event.target.value)} /></label><div>{[["all", "All curators"], ["hymn", "HYMN"], ["independent", "Independent"]].map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div></div>
      {!admin&&<div className="playlist-personal-tools"><label><input type="checkbox" checked={savedOnly} onChange={event=>setSavedOnly(event.target.checked)} disabled={!saves.loaded}/>Saved playlists only</label><span>{saves.ids.length} saved for your account</span>{saves.error&&<p role="alert">{saves.error} <button type="button" onClick={saves.reload}>Reload saved playlists</button></p>}</div>}
      <div className="playlist-catalogue">{listings.map((listing, index) => <article className="playlist-listing" key={listing.id}><div className="playlist-art" data-tone={index % 4}>{(listing.coverUrl || (listing.isHymn && hymnCovers[listing.name])) ? <img src={artworkPreviewUrl(listing.coverUrl || playlistCoverUrl(hymnCovers[listing.name]), 320)} alt={`${listing.name} playlist cover`} width={480} height={480} loading="lazy" decoding="async" /> : <AudioLines size={68} strokeWidth={1} />}<span>{listing.isHymn ? "HYMN SELECTS" : "INDEPENDENT CURATOR"}</span><a href={listing.playlistUrl} target="_blank" rel="noreferrer" aria-label={`Listen to ${listing.name}`}><ArrowUpRight size={18} /></a></div><div className="playlist-listing-body"><span className="playlist-owner"><ShieldCheck size={13} />{listing.isHymn ? "HYMN curator" : "Ownership reviewed · independent"}</span><h3>{listing.name}</h3>{!admin&&<button type="button" className="playlist-save" aria-pressed={saves.ids.includes(`playlist-${listing.id}`)} disabled={saves.busy||!saves.loaded} onClick={()=>void saves.toggle(`playlist-${listing.id}`)}>{saves.ids.includes(`playlist-${listing.id}`)?"Saved playlist":"Save playlist"}</button>}<div className="playlist-identifiers"><span className="playlist-genre">{listing.genres}</span></div><DetailPeek title={listing.name} eyebrow={listing.isHymn?'HYMN CURATOR':'INDEPENDENT CURATOR'}><p>{listing.description}</p><dl><dt>Genres</dt><dd>{listing.genres}</dd>{listing.moods&&<><dt>Moods</dt><dd>{listing.moods}</dd></>}{listing.languages&&<><dt>Languages</dt><dd>{listing.languages}</dd></>}{listing.audience&&<><dt>Audience</dt><dd>{listing.audience}</dd></>}</dl><h3>Review fee</h3><p>{money(listing.feeMinor)} per track. {listing.isHymn?'HYMN release reviews are Rs 50; external-track reviews are Rs 80.':'This independent curator sets their own fee.'} Your exact fee is confirmed before payment.</p><p>Listening and written feedback. No guaranteed placement or streams.</p><a href={listing.playlistUrl} target="_blank" rel="noreferrer">Listen to this playlist <ArrowUpRight size={15}/></a></DetailPeek><footer><div><strong>{money(listing.feeMinor)}</strong><small>per track review</small></div><button type="button" disabled={busy || !data.checkoutAvailable || admin} aria-expanded={selected?.id === listing.id} aria-controls="playlist-submission-form" onClick={() => { setSelected(listing); setRequestKey(crypto.randomUUID()); }}>Send a track <ArrowUpRight size={16} /></button></footer></div></article>)}</div>
      {!listings.length ? <div className="playlist-empty">No playlists match yet. Try another search or curator filter.</div> : null}
      {selected ? <CustomerDialog open wide dialogRef={submissionDialog} titleId="playlist-submit-title" title={`Send your track to ${selected.name}`} eyebrow="Playlist review" description="Listening and written feedback within seven days after your live track and listening link are ready. No recurring charge or paid placement." busy={busy} onClose={() => { if (!busy) setSelected(null); }} closeLabel="Close submission form" footer={<><button type="button" className="btn-outline" disabled={busy} onClick={() => setSelected(null)}>Not now</button><button type="submit" form="playlist-submission-form" className="btn-primary" disabled={busy || (trackSource === "hymn" && !catalogueTrack)}>{busy ? "Opening secure checkout…" : `Continue to payment · ${money(reviewPrice)}`}</button></>}><div className="playlist-submission-dialog"><form id="playlist-submission-form" className="playlist-form" onSubmit={submitReview}>
        {message ? <p role="status">{message}</p> : null}
        <fieldset className="playlist-source" disabled={busy}><legend>Choose your track</legend>
          <div className="playlist-catalogue-heading"><div><span className="playlist-eyebrow">Your distribution catalogue</span><h4>Choose a HYMN song</h4><p>Select a recording. We’ll bring its title and artist with it.</p></div><span className="playlist-catalogue-rate">{money(reviewFeeMinor(selected.isHymn, selected.feeMinor, true))}<small>per review</small></span></div>
          <div className="playlist-track-grid" role="group" aria-label="Your released HYMN tracks">{(data?.releasedTracks || []).map(track => {
            const active = trackSource === "hymn" && catalogueId === String(track.id);
            return <button key={track.id} type="button" className="playlist-track-card" title={`${track.title} · ${track.primaryArtist || track.release.artistName}`} aria-pressed={active} aria-label={`Select ${track.title} by ${track.primaryArtist || track.release.artistName}`} onClick={() => { setTrackSource("hymn"); setCatalogueId(String(track.id)); setRequestKey(crypto.randomUUID()); }}><div className="playlist-track-art">{track.release.artworkUrl ? <img src={artworkPreviewUrl(track.release.artworkUrl, 192)} alt={`${track.release.title} cover`} loading="lazy" decoding="async" onError={event => { event.currentTarget.style.display = "none"; }} /> : null}<AudioLines size={34} aria-hidden="true" /><span className="playlist-track-selected" aria-hidden="true">{active ? <Check size={16} /> : <span />}</span></div><div className="playlist-track-copy"><span className="playlist-track-live"><span />{playlistCatalogueStatus(track.release.status || "LIVE")}</span><strong>{track.title}</strong><span>{track.primaryArtist || track.release.artistName}</span></div></button>;
          })}</div>
          {!data?.releasedTracks?.length ? <div className="playlist-catalogue-empty"><AudioLines size={28} /><strong>Your HYMN music will appear here</strong><p>No eligible HYMN tracks yet. Approved, under-review and delivery-stage releases will appear here. You can submit an external recording below.</p></div> : null}
          <div className="playlist-external-section"><button type="button" className="playlist-external-toggle" aria-expanded={trackSource === "external"} aria-controls="playlist-external-details" onClick={() => changeSource(trackSource === "external" ? "hymn" : "external")}><span><strong>Not distributed via HYMN?</strong><small>Submit a track from another distributor</small></span><span>{money(reviewFeeMinor(selected.isHymn, selected.feeMinor, false))} <ArrowUpRight size={16} /></span></button>{trackSource === "external" ? <p id="playlist-external-details" className="playlist-source-note">You’re welcome here too. Enter your song details and Spotify link below. {selected.isHymn ? "External-track reviews cost ₹80." : "This independent curator’s own fee applies."}</p> : null}</div>
        </fieldset>
        <div className="playlist-form-grid" key={`${trackSource}:${catalogueId}`}><label>Track title<input name="trackTitle" required maxLength={200} readOnly={trackSource === "hymn"} defaultValue={trackSource === "hymn" ? catalogueTrack?.title || "" : ""} /></label><label>Artist name<input name="artistName" required maxLength={120} readOnly={trackSource === "hymn"} defaultValue={trackSource === "hymn" ? catalogueTrack?.primaryArtist || catalogueTrack?.release.artistName || "" : ""} /></label><label className="playlist-full">Spotify track link<input type="url" name="trackUrl" required={trackSource === "external"} placeholder="https://open.spotify.com/track/…" /><small>For a HYMN release, you can add this later. The review starts only after the track is live and this exact recording’s link is ready.</small></label><label className="playlist-full">Introduce your song<textarea name="pitch" required minLength={20} maxLength={1500} placeholder="What should the curator listen for? Tell them about the sound, mood, and intended audience." /></label></div>
        <label className="playlist-check"><input name="accepted" type="checkbox" required />I control this music and accept the <a href="/playlist-review-terms" target="_blank" rel="noreferrer">review terms</a>. I understand I’m paying for feedback, not placement or streams; a timely review is chargeable even if my song isn’t selected.</label>
        <div className="playlist-source-total" aria-live="polite"><span>{trackSource === "hymn" ? "HYMN catalogue review" : "External-track review"}<small>One track · one review · no recurring charge</small></span><strong>{money(reviewPrice)}</strong></div>
      </form></div></CustomerDialog> : null}
      <p className="playlist-disclaimer"><ShieldCheck size={16} />Research each playlist before submitting. Independent curators make their own editorial decisions. HYMN offers reporting and dispute support, but does not guarantee their audience, placement, streams, or results.</p>
    </> : null}
    {data && tab === "submissions" ? <div className="playlist-review-list"><header><h3>Every listen is a step forward.</h3><p>Track your reviews, read the feedback, and decide what comes next.</p></header>{!data.requests.length ? <div className="playlist-empty"><Sparkles /><h3>Your first thoughtful listen starts here.</h3><p>Explore a playlist and introduce your song. You stay in control of where you pitch.</p><button type="button" className="playlist-primary" onClick={() => setTab("discover")}>Discover playlists</button></div> : null}{data.requests.map(row => <article className="playlist-review-card" key={row.id}><header><div><span className="playlist-eyebrow">{row.listing.name} · {money(row.amountMinor)}</span><h3>{row.trackTitle}</h3><p>{row.artistName}</p></div><span className="playlist-status" data-status={row.status}>{statusLabel[row.status] || row.status}</span></header><PlaylistSubmissionTimeline createdAt={row.createdAt} paidAt={row.paidAt} dueAt={row.dueAt} reviewedAt={row.reviewedAt} status={row.status}/>{row.status === "IN_REVIEW" && row.dueAt ? <p><Clock3 size={14} /> Feedback due {new Date(row.dueAt).toLocaleString("en-IN")}</p> : null}{row.status === "NOT_A_FIT" ? <p className="playlist-encouragement">{REVIEW_NOT_A_FIT_COPY}</p> : null}{row.remark ? <div className="playlist-feedback"><h4>From your curator</h4><p>{row.remark}</p><h4>Your next step</h4><p>{row.nextStep}</p></div> : null}{["IN_REVIEW", "NOT_A_FIT", "SHORTLISTED"].includes(row.status) ? <details className="playlist-dispute"><summary>Need help with this review?</summary><form onSubmit={event => formAction(event, "dispute", row.id)}><label>Tell HYMN what happened<textarea name="reason" required minLength={20} maxLength={1500} /></label><button className="btn-outline" disabled={busy}>Ask HYMN to review</button></form></details> : null}</article>)}</div> : null}
    {data && tab === "curator" ? <div className="playlist-review-list"><header><h3>{admin ? "Curator approval & review desk" : "Make every response useful."}</h3><p>Listen before deciding. Describe the fit—not the artist’s worth. Leave one specific observation and one practical next step.</p></header>
      <PlaylistReviewDesk onDirtyChange={value=>{reviewDirty.current=value;}} reviews={data.inbox} endpoint={endpoint} onDecide={async(id,body)=>{await action({...body,action:'decide',id});try{await refresh();}catch{setMessage('Feedback delivered. Refresh the workspace to see the updated queue.');}}}/>
      <details className="playlist-listing-management"><summary>Playlist listings &amp; applications ({data.ownListings.length})</summary>
      {data.ownListings.map(listing => <article className="playlist-review-card" key={listing.id}><header><div><h3>{listing.name}</h3><a href={listing.playlistUrl} target="_blank" rel="noreferrer">Open playlist ↗</a><p>{money(listing.feeMinor)} / review · {listing.capacity} queue capacity</p></div><span className="playlist-status">{listing.status}</span></header><div className="curator-listing-profile">{listing.coverUrl ? <img src={artworkPreviewUrl(listing.coverUrl, 192)} width={72} height={72} loading="lazy" decoding="async" alt={`${listing.name} cover`} /> : null}<div><strong>{listing.genres}</strong>{listing.moods ? <p>{listing.moods} · {listing.languages}</p> : null}{listing.audience ? <p>{listing.audience}</p> : null}</div></div>{admin && listing.curator ? <p>Applied by {listing.curator.name} · {listing.curator.email}</p> : null}{listing.moderationNote ? <p>{listing.moderationNote}</p> : null}{admin ? <form className="playlist-form-grid" onSubmit={event => formAction(event, "moderate", listing.id)}><label>Decision<select name="status"><option value="APPROVED">Approve ownership & listing</option><option value="PAUSED">Pause new submissions</option><option value="DECLINED">Decline application</option></select></label><label>Verification / moderation note<input name="note" required minLength={20} maxLength={2000} placeholder="Record how ownership was verified." /></label><button className="playlist-primary" disabled={busy}>Save moderation</button></form> : null}{!admin ? <form className="playlist-form-grid" onSubmit={event => formAction(event, "pricing", listing.id)}><label>Review fee (₹)<input name="feeRupees" type="number" min={10} max={10000} step={1} defaultValue={listing.feeMinor / 100} required /></label><label>Active-review capacity<input name="capacity" type="number" min={1} max={100} defaultValue={listing.capacity} required /></label><button className="btn-outline" disabled={busy}>Update future review pricing</button><small>Existing checkouts keep their original fee. <a href="/payout">Manage payout verification ↗</a></small></form> : null}</article>)}
      </details>

      {admin && data.inbox.filter(row=>row.status==='DISPUTED'||row.payoutStatus==='HELD').map(row=><article className="playlist-review-card" key={row.id}><h3>{row.trackTitle} &middot; Financial follow-up</h3>{admin && row.status === "DISPUTED" ? <form className="playlist-form-grid" onSubmit={event => formAction(event, "resolve", row.id)}><label>Resolution<select name="resolution"><option value="REFUND">Refund the fee</option><option value="UPHOLD">Uphold delivered review</option></select></label><label>Artist-facing explanation<input name="note" required minLength={20} maxLength={2000} /></label><button className="playlist-primary" disabled={busy}>Resolve concern</button></form> : null}{admin && row.payoutStatus === "HELD" ? <form className="playlist-form-grid" onSubmit={event => formAction(event, "settle", row.id)}><p className="playlist-full">This records payment for ALL cleared reviews belonging to this curator. Minimum batch: Rs 1,500. Verify the batch total and payment amount before recording.</p><label>Actual amount paid (INR)<input name="paidAmount" type="number" min={1500} step="0.01" required /></label><label className="playlist-full">Actual bank/provider settlement reference<input name="reference" required minLength={8} maxLength={200} placeholder="Only after verified transfer and the seven-day dispute hold." /></label><button className="btn-outline" disabled={busy}>Record completed settlement</button></form> : null}</article>)}
      {!admin ? <div ref={applicationRef} className="playlist-curator-application-anchor"><CuratorPlaylistApplication busy={busy} onSubmit={event => formAction(event, "apply")} /></div> : null}
    </div> : null}
    {!admin && data?.requests.some(row=>row.paidAt) && <AdjacentServices purchased="curation"/>}
  </div>;
}
