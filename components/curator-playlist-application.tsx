"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, ShieldCheck } from "lucide-react";
import { artworkPreviewUrl } from "@/lib/artwork-preview";

const stages = ["Cover artwork", "Playlist details", "Review settings"];
export function CuratorPlaylistApplication({ busy, onSubmit }: { busy: boolean; onSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void> }) {
  const [coverUrl, setCoverUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [name, setName] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLInputElement>(null);
  const settingsRef = useRef<HTMLInputElement>(null);
  const uploadLock = useRef(false);
  useEffect(() => {
    if (uploading || busy) return;
    const frame = requestAnimationFrame(() => {
      if (step === 1) detailsRef.current?.focus();
      if (step === 2) settingsRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [step, uploading, busy]);
  async function upload(file?: File) {
    if (!file || uploadLock.current || busy) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) { setError("Choose a JPG, PNG or WebP image up to 5 MB."); return; }
    uploadLock.current = true; setUploading(true);
    try {
      const form = new FormData(); form.set("image", file);
      const response = await fetch("/api/playlist-reviews/cover", { method: "POST", body: form });
      const value = await response.json();
      if (!response.ok || typeof value.url !== "string") throw new Error(value.error || "Cover upload failed. Please try again.");
      setCoverUrl(value.url);
      if (step === 0) { setStep(1); }
    } catch (error) { setError(error instanceof Error ? error.message : "Please try again."); }
    finally { setUploading(false); uploadLock.current = false; if (fileRef.current) fileRef.current.value = ""; }
  }
  function next() {
    const fields = formRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-details] input, [data-details] textarea');
    for (const field of fields || []) if (!field.reportValidity()) return;
    setError(""); setStep(2);
  }
  return <form ref={formRef} className="playlist-form curator-application curator-onboarding" data-step={step} noValidate
    onReset={() => { setCoverUrl(""); setStep(0); setName(""); setError(""); }}
    onSubmit={async event => {
      event.preventDefault(); if (busy || uploading) return;
      if (!coverUrl) { setError("Upload your playlist cover to get started."); return; }
      if (step !== 2) { next(); return; }
      const invalid = Array.from(event.currentTarget.elements).find(element => (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && !element.validity.valid) as HTMLInputElement | HTMLTextAreaElement | undefined;
      if (invalid) { setStep(invalid.closest('[data-details]') ? 1 : 2); requestAnimationFrame(() => invalid.reportValidity()); return; }
      await onSubmit(event);
    }}>
    <header className="curator-application-intro"><span className="playlist-eyebrow">YOUR CURATOR WORKSPACE</span><h3>Make room for new discoveries.</h3><p>Add your artwork, tell artists what fits and choose your review settings. We’ll review ownership before your playlist accepts submissions.</p><small>Step {step + 1} of {stages.length} · {stages[step]}</small></header>
    <ol className="curator-progress" aria-label="Application progress">{stages.map((stage, index) => <li key={stage} aria-current={step === index ? "step" : undefined} data-complete={step > index}><span>{step > index ? <Check size={15} /> : index + 1}</span><strong>{stage}</strong></li>)}</ol>
    <div className="curator-cover-stage" data-ready={Boolean(coverUrl)}>
      <div className="curator-artwork" data-dragging={dragging} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void upload(event.dataTransfer.files[0]); }}>
        <button type="button" className="curator-artwork-button" aria-label={coverUrl ? "Change playlist cover" : "Choose artwork file"} disabled={busy || uploading} onClick={() => fileRef.current?.click()}>
          {coverUrl ? <img src={artworkPreviewUrl(coverUrl, 320)} alt="Your playlist cover preview" width={240} height={240} /> : <ImagePlus size={44} strokeWidth={1.2} />}
          {uploading ? <span className="curator-upload-overlay"><Loader2 className="curator-spinner" size={24} /> Uploading cover…</span> : null}
        </button>
        <input ref={fileRef} className="curator-file-input" aria-label="Playlist cover image" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || uploading} onChange={event => void upload(event.target.files?.[0])} />
      </div>
      <div className="curator-cover-copy"><span className="curator-kicker">{coverUrl ? "COVER UPLOADED" : "PLAYLIST"}</span><h4>{coverUrl ? name || "Your playlist starts here." : "Add your playlist"}</h4><p>{coverUrl ? "Looking good. Add the details that help the right artists find you." : "Drop your playlist artwork here or choose an image."}</p><button type="button" className="btn-outline" disabled={busy || uploading} onClick={() => fileRef.current?.click()}>{coverUrl ? "Change artwork" : "Upload playlist cover"}</button><small>JPG, PNG or WebP · up to 5 MB · at least 300 × 300 px.<br />Square artwork works best. Images are cropped to a square.</small></div>
    </div>
    <input name="coverUrl" type="hidden" value={coverUrl} />
    <div role="status" aria-live="polite" className="curator-upload-status">{uploading ? "Saving your artwork…" : coverUrl ? "Cover saved. Continue with your playlist details." : ""}</div>
    {error ? <p className="curator-error" role="alert">{error}</p> : null}
    <fieldset data-details hidden={step !== 1} disabled={busy || uploading || step === 0} className="curator-step-fields"><legend>The sound. The audience. The fit.</legend><p>Help artists understand your playlist before they send a track.</p><div className="playlist-form-grid">
      <label>Playlist name<input ref={detailsRef} name="name" placeholder="Your playlist’s name" required minLength={3} maxLength={90} value={name} onChange={event => setName(event.target.value)} /></label>
      <label>Spotify playlist link<input name="playlistUrl" type="url" placeholder="https://open.spotify.com/playlist/…" pattern="https://open\.spotify\.com/playlist/[A-Za-z0-9]{22}/?(\?.*)?" title="Paste a full Spotify playlist link from open.spotify.com/playlist/" required /><small>In Spotify, choose Share → Copy link to playlist.</small></label>
      <label>Genres<input name="genres" placeholder="Indie pop, alternative, folk" required minLength={3} maxLength={160} /></label>
      <label>Moods & activities<input name="moods" placeholder="Late night, uplifting, road trip" required minLength={3} maxLength={120} /></label>
      <label>Song languages<input name="languages" placeholder="Hindi, English, instrumental" required minLength={2} maxLength={120} /></label>
      <label>Who listens?<input name="audience" placeholder="Fans of mellow independent music" required minLength={10} maxLength={240} /></label>
      <label className="playlist-full">What makes a good fit?<textarea name="description" placeholder="Tell artists about your sound, the tracks you welcome, and the feedback they can expect." required minLength={30} maxLength={800} rows={4} /></label>
    </div></fieldset>
    <fieldset hidden={step !== 2} disabled={busy || uploading || step === 0} className="curator-step-fields"><legend>Set your pace.</legend><p>You choose your review fee and how much music you can give your full attention.</p><div className="playlist-form-grid">
      <label>Review fee (₹)<input aria-label="Review fee (₹)" ref={settingsRef} name="feeRupees" type="number" min={10} max={10000} step={1} defaultValue={50} required /><small>₹10–₹10,000 per review. Payment is for listening and feedback. You receive 80% of the standard fee; HYMN receives 20%. Yearly+ waives HYMN’s share while preserving your payout.</small></label>
      <label>Maximum active reviews<input aria-label="Maximum active reviews" name="capacity" type="number" min={1} max={100} defaultValue={20} required /><small>1–100 reviews at a time. Choose a queue you can comfortably manage.</small></label>
    </div><div className="curator-review-note"><ShieldCheck size={22} /><div><strong>Your taste. Your editorial independence.</strong><p>HYMN verifies playlist ownership before publishing. Personally listen and respond within seven days. Placement and streams are never guaranteed.</p></div></div>
    <label className="playlist-check"><input name="ownershipConfirmed" type="checkbox" required /><span>I control this playlist, will personally listen and respond within seven days, prohibit artificial streams, and accept the <a href="/playlist-review-terms" target="_blank" rel="noreferrer">curator terms</a>.</span></label></fieldset>
    {step > 0 ? <footer className="curator-step-actions"><button type="button" className="btn-outline" disabled={busy || uploading} onClick={() => setStep(step - 1)}>{step === 1 ? "Back to artwork" : "Back to playlist details"}</button><span>{step === 1 ? "Next: your review preferences" : "Your listing will be reviewed before going live."}</span>{step === 1 ? <button type="button" className="playlist-primary" disabled={busy || uploading} onClick={event => { event.preventDefault(); next(); }}>Continue</button> : <button type="submit" className="playlist-primary" disabled={busy || uploading || !coverUrl}>{busy ? <><Loader2 size={16} className="curator-spinner" /> Sending application…</> : "Apply to curate"}</button>}</footer> : <><p className="curator-start-note"><ShieldCheck size={16} /> Your listing opens after HYMN verifies ownership.</p>{coverUrl ? <button type="button" className="playlist-primary" disabled={busy || uploading} onClick={() => { setStep(1); }}>Continue to playlist details</button> : null}</>}
  </form>;
}
