"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, ChevronRight, Disc3, Search, UserRound, Wallet } from "lucide-react";

type Artist = { id: number; name: string; avatar: string | null; releaseCount: number; songCount: number; lifetimeEarnings: string; currency: string };
type CatalogueTrack = { releaseId: number; releaseTitle: string; artistName: string; artworkUrl: string | null; releaseDate: string | null; releaseStatus: string; trackId: number; trackTitle: string; trackNumber: number | null; isrc: string | null; earnings: string; reportRows: number; currency: string };
type TrackRecord = { id: number; statementMonth: string; salesMonth: string | null; platform: string; territory: string | null; salesType: string | null; quantity: number; currency: string; grossRevenue: string; reportedNet: string; artistEarnings: string };
type TrackDetail = { id: number; title: string; isrc: string | null; trackNumber: number | null; release: { id: number; title: string; artistName: string; artworkUrl: string | null } };

async function readResponse<T>(response: Response): Promise<T & { error?: string }> {
  try { return await response.json() as T & { error?: string }; }
  catch { return { error: response.ok ? "The server returned an invalid response." : `Could not load royalty data (${response.status}).` } as T & { error?: string }; }
}

function money(value: string | number, currency = "INR") {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount); }
  catch { return `${currency} ${amount.toFixed(2)}`; }
}

function ArtistAvatar({ artist, size = "large" }: { artist: Pick<Artist, "name" | "avatar">; size?: "large" | "small" }) {
  const dimension = size === "large" ? "h-24 w-24" : "h-12 w-12";
  return <div className={`${dimension} grid shrink-0 place-items-center overflow-hidden rounded-full border`} style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}>
    {artist.avatar ? <img src={artist.avatar} alt="" className="h-full w-full object-cover" loading="lazy" /> : <span className="text-2xl font-semibold" style={{ color: "var(--text-muted)" }}>{artist.name.trim().charAt(0).toUpperCase() || <UserRound size={25} />}</span>}
  </div>;
}

export function RoyaltyManagement() {
  const [query, setQuery] = useState("");
  const [artists, setArtists] = useState<Artist[]>([]);
  const [loadingArtists, setLoadingArtists] = useState(true);
  const [selectedArtist, setSelectedArtist] = useState<Artist | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueTrack[]>([]);
  const [loadingCatalogue, setLoadingCatalogue] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState<TrackDetail | null>(null);
  const [records, setRecords] = useState<TrackRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoadingArtists(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/royalties/artists?q=${encodeURIComponent(query.trim())}`, { cache: "no-store" });
        const data = await readResponse<{ artists?: Artist[] }>(response);
        if (!response.ok) throw new Error(data.error || "Could not load artist profiles.");
        if (active) { setArtists(data.artists ?? []); setError(""); }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Could not load artist profiles."); }
      finally { if (active) setLoadingArtists(false); }
    }, query ? 180 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);

  async function openArtist(artist: Artist) {
    setSelectedArtist(artist); setSelectedTrack(null); setRecords([]); setError(""); setLoadingCatalogue(true);
    try {
      const response = await fetch(`/api/admin/royalties/artists?artistId=${artist.id}`, { cache: "no-store" });
      const data = await readResponse<{ tracks?: CatalogueTrack[] }>(response);
      if (!response.ok) throw new Error(data.error || "Could not load this artist catalogue.");
      setCatalogue(data.tracks ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load this artist catalogue."); }
    finally { setLoadingCatalogue(false); }
  }

  async function openTrack(track: CatalogueTrack) {
    if (!selectedArtist) return;
    setSelectedTrack({ id: track.trackId, title: track.trackTitle, isrc: track.isrc, trackNumber: track.trackNumber, release: { id: track.releaseId, title: track.releaseTitle, artistName: track.artistName, artworkUrl: track.artworkUrl } });
    setRecords([]); setError(""); setLoadingRecords(true);
    try {
      const response = await fetch(`/api/admin/royalties/artists?artistId=${selectedArtist.id}&trackId=${track.trackId}`, { cache: "no-store" });
      const data = await readResponse<{ track?: TrackDetail; records?: TrackRecord[] }>(response);
      if (!response.ok) throw new Error(data.error || "Could not load this track report.");
      setSelectedTrack(data.track ?? null); setRecords(data.records ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load this track report."); }
    finally { setLoadingRecords(false); }
  }

  const artistsWithRevenue = useMemo(() => artists.filter(artist => Number(artist.lifetimeEarnings) !== 0).length, [artists]);

  return <div className="grid gap-6">
    <section className="overflow-hidden rounded-[30px] border" style={{ borderColor: "var(--border)", background: "var(--card)" }}>
      <div className="relative overflow-hidden border-b px-6 py-7 sm:px-9 sm:py-9" style={{ borderColor: "var(--border)", background: "radial-gradient(ellipse at 100% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 46%), var(--card)" }}>
        <p className="text-[11px] font-bold uppercase tracking-[.2em]" style={{ color: "var(--text-muted)" }}>Artist finance · Royalty ledger</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Artist earnings</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6" style={{ color: "var(--text-muted)" }}>Browse each artist’s catalogue and follow reported revenue from the release down to the individual track.</p>
        <div className="mt-6 flex flex-wrap gap-3 text-xs font-medium" style={{ color: "var(--text-muted)" }}>
          <span className="inline-flex items-center gap-2 rounded-full border px-3 py-2" style={{ borderColor: "var(--border)" }}><UserRound size={14} /> {artists.length} profiles shown</span>
          <span className="inline-flex items-center gap-2 rounded-full border px-3 py-2" style={{ borderColor: "var(--border)" }}><Wallet size={14} /> {artistsWithRevenue} with reported earnings</span>
        </div>
      </div>

      {!selectedArtist ? <div className="p-5 sm:p-8">
        <label className="relative block">
          <span className="sr-only">Search artists</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2" size={19} style={{ color: "var(--text-soft)" }} />
          <input className="field w-full rounded-2xl py-4 pl-12 pr-4 text-sm" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search artists by name or account ID" />
        </label>
        {error ? <p role="alert" className="mt-5 rounded-xl border p-4 text-sm" style={{ color: "var(--danger)", borderColor: "var(--danger)" }}>{error}</p> : null}
        {loadingArtists ? <div className="grid gap-4 pt-6 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-56 animate-pulse rounded-3xl border" style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }} />)}</div> : artists.length ? <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {artists.map(artist => <button type="button" key={artist.id} onClick={() => void openArtist(artist)} className="group rounded-3xl border p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{ borderColor: "var(--border)", background: "var(--card-strong, var(--card))", color: "var(--text)" }}>
            <div className="flex items-center gap-4"><ArtistAvatar artist={artist} size="small" /><div className="min-w-0 flex-1"><p className="truncate text-lg font-semibold tracking-tight">{artist.name}</p><p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>Artist account · #{artist.id}</p></div><ChevronRight className="shrink-0 transition group-hover:translate-x-1" size={18} style={{ color: "var(--text-soft)" }} /></div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-2xl p-3" style={{ background: "var(--bg-soft)" }}><span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Released songs</span><strong className="mt-1 block text-xl">{artist.songCount.toLocaleString("en-IN")}</strong><span className="text-xs" style={{ color: "var(--text-muted)" }}>{artist.releaseCount} {artist.releaseCount === 1 ? "release" : "releases"}</span></div>
              <div className="rounded-2xl p-3" style={{ background: "var(--bg-soft)" }}><span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Lifetime earnings</span><strong className="mt-2 block break-words text-base sm:text-lg">{money(artist.lifetimeEarnings, artist.currency)}</strong><span className="text-xs" style={{ color: "var(--text-muted)" }}>from imported reports</span></div>
            </div>
            <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold" style={{ color: "var(--accent)" }}>Open catalogue <ArrowUpRight size={14} /></span>
          </button>)}
        </div> : <div className="py-20 text-center"><Disc3 className="mx-auto" size={32} style={{ color: "var(--text-soft)" }} /><h3 className="mt-4 font-semibold">{query ? "No matching artists" : "No artist revenue yet"}</h3><p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>{query ? "Try another artist name or account ID." : "Artists will appear here when they have a catalogue or matched royalty report."}</p></div>}
      </div> : <div className="p-5 sm:p-8">
        <button type="button" onClick={() => { setSelectedArtist(null); setSelectedTrack(null); setError(""); }} className="mb-6 inline-flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-muted)" }}><ArrowLeft size={16} /> Back to artist search</button>
        <div className="flex flex-col gap-5 rounded-3xl border p-5 sm:flex-row sm:items-center sm:p-7" style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}>
          <ArtistAvatar artist={selectedArtist} />
          <div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-[.16em]" style={{ color: "var(--text-muted)" }}>Artist profile · #{selectedArtist.id}</p><h3 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{selectedArtist.name}</h3><p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>{selectedArtist.releaseCount} {selectedArtist.releaseCount === 1 ? "release" : "releases"} · {selectedArtist.songCount} {selectedArtist.songCount === 1 ? "song" : "songs"}</p></div>
          <div className="rounded-2xl border px-5 py-4 sm:min-w-52" style={{ borderColor: "var(--border)", background: "var(--card)" }}><span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Lifetime artist earnings</span><strong className="mt-2 block text-xl">{money(selectedArtist.lifetimeEarnings, selectedArtist.currency)}</strong></div>
        </div>
        {error ? <p role="alert" className="mt-5 rounded-xl border p-4 text-sm" style={{ color: "var(--danger)", borderColor: "var(--danger)" }}>{error}</p> : null}
        {loadingCatalogue ? <div className="mt-7 grid gap-3">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-20 animate-pulse rounded-2xl" style={{ background: "var(--bg-soft)" }} />)}</div> : <div className="mt-8">
          <div className="mb-4 flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em]" style={{ color: "var(--text-muted)" }}>Catalogue report</p><h4 className="mt-1 text-xl font-semibold">Revenue by song</h4></div><span className="text-xs" style={{ color: "var(--text-muted)" }}>{catalogue.length} tracks</span></div>
          {catalogue.length ? <div className="grid gap-3">{catalogue.map(track => <button type="button" key={track.trackId} onClick={() => void openTrack(track)} className="group grid w-full grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border p-3 text-left transition hover:border-[var(--text-muted)] sm:grid-cols-[56px_minmax(0,1fr)_auto_20px] sm:gap-4 sm:p-4" style={{ borderColor: selectedTrack?.id === track.trackId ? "var(--text)" : "var(--border)", background: selectedTrack?.id === track.trackId ? "var(--bg-soft)" : "var(--card)", color: "var(--text)" }}>
              <div className="grid h-12 w-12 place-items-center overflow-hidden rounded-xl sm:h-14 sm:w-14" style={{ background: "var(--bg-soft)" }}>{track.artworkUrl ? <img src={track.artworkUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Disc3 size={21} style={{ color: "var(--text-soft)" }} />}</div>
              <div className="min-w-0"><p className="truncate font-semibold">{track.trackTitle}</p><p className="mt-1 truncate text-xs" style={{ color: "var(--text-muted)" }}>{track.releaseTitle}{track.isrc ? ` · ${track.isrc}` : ""}</p><p className="mt-1 text-xs" style={{ color: "var(--text-soft)" }}>{track.reportRows ? `${track.reportRows} report ${track.reportRows === 1 ? "row" : "rows"}` : "No revenue report yet"}</p></div>
              <div className="text-right"><span className="block text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Artist earnings</span><strong className="mt-1 block text-sm sm:text-base">{money(track.earnings, track.currency)}</strong></div>
              <ChevronRight className="hidden transition group-hover:translate-x-1 sm:block" size={17} style={{ color: "var(--text-soft)" }} />
            </button>)}</div> : <div className="rounded-2xl border p-10 text-center" style={{ borderColor: "var(--border)" }}><Disc3 className="mx-auto" size={28} style={{ color: "var(--text-soft)" }} /><p className="mt-3 font-medium">No tracks in this catalogue</p></div>}
        </div>}
        {selectedTrack ? <section className="mt-9 overflow-hidden rounded-3xl border" style={{ borderColor: "var(--border)", background: "var(--card)" }}>
          <div className="flex flex-col gap-4 border-b p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6" style={{ borderColor: "var(--border)" }}><div className="flex min-w-0 items-center gap-4"><div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl" style={{ background: "var(--bg-soft)" }}>{selectedTrack.release.artworkUrl ? <img src={selectedTrack.release.artworkUrl} alt="" className="h-full w-full object-cover" /> : <Disc3 size={21} />}</div><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.16em]" style={{ color: "var(--text-muted)" }}>Track revenue detail</p><h4 className="mt-1 truncate text-lg font-semibold">{selectedTrack.title}</h4><p className="truncate text-xs" style={{ color: "var(--text-muted)" }}>{selectedTrack.release.title}{selectedTrack.isrc ? ` · ISRC ${selectedTrack.isrc}` : ""}</p></div></div><span className="inline-flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}><Disc3 size={15} /> {records.length} report rows</span></div>
          {loadingRecords ? <p className="p-8 text-sm" style={{ color: "var(--text-muted)" }}>Loading track report…</p> : records.length ? <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead style={{ background: "var(--bg-soft)", color: "var(--text-muted)" }}><tr>{["Report month", "Sales month", "Platform / territory", "Quantity", "Reported net", "Artist earnings"].map(label => <th key={label} className="px-5 py-3 text-[10px] font-bold uppercase tracking-wider">{label}</th>)}</tr></thead><tbody>{records.map(record => <tr key={record.id} className="border-t" style={{ borderColor: "var(--border)" }}><td className="px-5 py-4 font-medium">{new Date(record.statementMonth).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" })}</td><td className="px-5 py-4">{record.salesMonth ? new Date(record.salesMonth).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) : "—"}</td><td className="px-5 py-4"><span className="font-medium">{record.platform}</span><span className="block text-xs" style={{ color: "var(--text-muted)" }}>{[record.territory, record.salesType].filter(Boolean).join(" · ") || "—"}</span></td><td className="px-5 py-4">{record.quantity.toLocaleString("en-IN")}</td><td className="px-5 py-4">{money(record.reportedNet, record.currency)}</td><td className="px-5 py-4 font-semibold">{money(record.artistEarnings, record.currency)}</td></tr>)}</tbody></table></div> : <p className="p-8 text-sm" style={{ color: "var(--text-muted)" }}>No matched revenue rows are recorded for this track yet.</p>}
        </section> : null}
      </div>}
    </section>
  </div>;
}
