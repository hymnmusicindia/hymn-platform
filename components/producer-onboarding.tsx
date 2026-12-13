"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, Headphones, LogIn, Store, Upload } from "lucide-react";
import { EmailAuthForm } from "@/components/email-auth-form";
import { GoogleAuthButton } from "@/components/google-auth-button";
import { ProducerLaunchPreview, type ProducerLaunchBeat } from "@/components/producer-launch-preview";
import { ProducerStorefrontEditor } from "@/components/producer-storefront-editor";
import { ProducerBeatUploader } from "@/components/producer-beat-uploader";
import { CreatorPathPreview } from "@/components/creator-path-preview";
import { CreatorBenefits } from "@/components/creator-benefits";
import { producerSetup, type ProducerSetupProfile } from "@/lib/producer-setup";
import type { UserRole } from "@/lib/types";
import "@/app/styles/producer-onboarding.css";

type Profile = ProducerSetupProfile & { slug?: string; bio?: string | null; location?: string | null; specialty?: string | null; tags?: string[]; instagramUrl?: string | null; youtubeUrl?: string | null; spotifyUrl?: string | null; websiteUrl?: string | null };
type Props = { user: { name: string; role: UserRole; status?: string; avatarUrl?: string | null } | null; initialProfile: Profile | null; uploaded: boolean; initialBeats?: ProducerLaunchBeat[] };

async function responseBody(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "Couldn't save your progress. Please try again.");
  if (!body) throw new Error("Couldn't confirm your progress. Please try again.");
  return body;
}

export function ProducerOnboarding({ user, initialProfile, uploaded, initialBeats = [] }: Props) {
  const router = useRouter();
  const enrollPending = useRef(false);
  const [previewBeats, setPreviewBeats] = useState(initialBeats);
  const [profile, setProfile] = useState(initialProfile);
  const [submitted, setSubmitted] = useState(uploaded);
  const [addingBeat, setAddingBeat] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  const [editingStore, setEditingStore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setup = producerSetup(profile, []);
  const blocked = Boolean(user?.status && user.status !== "active") || setup.restricted;
  const finished = setup.storefrontReady && submitted;
  const step = !user ? 0 : !setup.storefrontReady || editingStore ? 1 : 2;

  async function enroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enrollPending.current) return;
    enrollPending.current = true;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(null);
    try {
      await responseBody(await fetch("/api/producer/enroll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ producerName: form.get("producerName"), genre: form.get("genre"), rightsConfirmed: form.has("rights"), ageConfirmed: form.has("age"), termsAccepted: form.has("terms") }) }));
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Please try again."); setBusy(false); enrollPending.current = false; }
  }

  async function saveStore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(null);
    try {
      const data = await responseBody(await fetch("/api/producer/profile", { method: "PATCH", body: form }));
      if (!data.profile || !producerSetup(data.profile, []).storefrontReady) throw new Error("Add your producer name, profile photo and cover to continue.");
      setProfile(data.profile); setEditingStore(false);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Please try again."); }
    finally { setBusy(false); }
  }

  async function uploadBeat(form: FormData) {
    const data = await responseBody(await fetch("/api/producer/beats", { method: "POST", body: form }));
    if (!data.beat?.id) throw new Error("Submission wasn't confirmed. Check your catalogue before trying again.");
    setPreviewBeats(beats=>[...beats,{id:data.beat.id,title:data.beat.title,bpm:data.beat.bpm,genre:data.beat.genre,previewUrl:data.beat.previewUrl||data.beat.audioPreviewUrl,artworkUrl:data.beat.artworkUrl}]);
    setSubmitted(true); setAddingBeat(false); setUploadKey(value=>value+1);
  }

  return <main className="producer-entry">
    <header className="producer-entry-header"><Link href="/" aria-label="HYMN home"><Image src="/assets/hymn-music-logo-white.png" alt="HYMN Music" width={120} height={40} priority /></Link><Link href="/#creator-invitation" className="producer-entry-back">All creator paths</Link>{user && <span className="producer-entry-user-avatar" title={user.name} aria-label={`Signed in as ${user.name}`}>{user.avatarUrl && !avatarFailed ? <Image src={user.avatarUrl} alt="" width={40} height={40} unoptimized onError={() => setAvatarFailed(true)} /> : user.name.trim().slice(0, 1).toUpperCase()}</span>}</header>
    <nav className="producer-entry-progress" aria-label="Producer onboarding progress">{[[LogIn, "Sign in"], [Store, "Your store"], [Upload, "Add beats"]].map(([Icon, label], index) => {
      const done = index === 0 ? Boolean(user) : index === 1 ? setup.storefrontReady : finished;
      return <div key={String(label)} aria-current={!finished && index === step ? "step" : undefined} data-done={done}><span>{done ? <Check size={16} /> : <Icon size={16} />}</span><strong>{String(label)}</strong>{index < 2 && <i aria-hidden="true" />}</div>;
    })}</nav>

    {user?.role === "producer" && !blocked && <section className="producer-entry-readiness" aria-label="Launch readiness"><div><span className="producer-entry-eyebrow">YOUR PRODUCER STUDIO</span><h1>Build your store. Bring your sound.</h1><p>Shape your identity, preview your beats and prepare a catalogue for review.</p></div><aside><span data-ready={setup.storefrontReady}>{setup.storefrontReady ? <Check size={12} aria-hidden="true"/> : "01"} Store identity</span><span data-ready={submitted}>{submitted ? <Check size={12} aria-hidden="true"/> : "02"} Beats · optional now</span><span data-ready={profile?.status === "active"}>{profile?.status === "active" ? "Approved" : "03 HYMN review"}</span></aside></section>}
    {blocked ? <section className="producer-entry-message"><Headphones size={36} /><h1>Your account needs a hand.</h1><Link href="/contact" className="btn-primary">Contact HYMN</Link></section>
      : user?.role === "admin" ? <section className="producer-entry-message"><Store size={36}/><h1>This link is ready for producers.</h1><p>Share /producer-onboarding with your next producer.</p><Link className="btn-outline" href="/admin">Back to admin</Link></section>
      : !user ? <section className="producer-entry-intro producer-entry-welcome">
        <div className="producer-entry-intro-copy"><span className="producer-entry-eyebrow">YOUR SOUND. YOUR STORE.</span><h1>Make your sound.<br/><span>Make it your own.</span></h1><p>A storefront for your original beats. Licence documents, order records and buyer delivery, together.</p></div>
        <aside aria-label="Your producer journey"><CreatorPathPreview role="producer"/></aside>
        <div className="producer-entry-auth"><GoogleAuthButton label="Start with Google" expectedRole="producer" appearance="quiet" onAuthenticated={() => router.refresh()} /><details className="producer-entry-email"><summary>Continue with email</summary><EmailAuthForm signup askForName={false} returnTo="/producer-onboarding" onAuthenticated={() => router.refresh()}/></details><small>New here? Your account is created when you sign in.</small><p className="producer-entry-share">You earn 70% of eligible sales. HYMN&apos;s share is 30%. Listings are reviewed before going live.</p><Link href="/policies/producer-terms">Read producer terms</Link><CreatorBenefits role="producer"/></div>
      </section>
      : user.role !== "producer" ? <section className="producer-entry-activate"><header><Store size={30}/><h1>Make it official.</h1><p>Two details, then your storefront.</p></header><form onSubmit={enroll}><div className="producer-entry-fields"><label>Producer name<input name="producerName" className="field" defaultValue={user.name} minLength={2} maxLength={100} required /></label><label>Your sound<input name="genre" className="field" placeholder="Trap, R&B, Drill" minLength={2} maxLength={100} required /></label></div><div className="producer-entry-consent"><label><input name="rights" type="checkbox" required/><span>I own or control the rights to the beats and assets I upload.</span></label><label><input name="age" type="checkbox" required/><span>I am 18 or older.</span></label><label><input name="terms" type="checkbox" required/><span>I accept the <Link href="/policies/producer-terms" target="_blank">Producer Terms</Link> and <Link href="/policies/beat-store-terms" target="_blank">Beat Store Terms</Link>.</span></label></div><p className="producer-entry-share">You earn 70% of eligible sales. HYMN's share is 30%. Listings are reviewed before going live.</p>{error && <p className="producer-entry-error" role="alert">{error}</p>}<button className="btn-primary" disabled={busy}>{busy ? "Opening your store..." : "Set up my store"}<ArrowRight size={16}/></button></form></section>
      : finished && !editingStore && !addingBeat ? <div className="producer-entry-completion"><section className="producer-entry-message"><span className="producer-entry-success"><Check size={30}/></span><h1>{profile?.status === "active" ? "Your store is ready." : "Your store is in review."}</h1><p>Your progress is saved. Your store becomes visible after HYMN approval; each beat must also pass its review before appearing. You can keep adding beats while you wait.</p><button className="btn-outline" type="button" onClick={()=>setAddingBeat(true)}>Add another beat</button><Link className="btn-primary" href="/producer/dashboard?tab=catalog">Open my workspace<ArrowRight size={16}/></Link><button className="btn-outline" type="button" onClick={() => setEditingStore(true)}>Edit storefront</button></section>{profile&&<ProducerLaunchPreview profile={profile} beats={previewBeats}/>}</div>
      : !setup.storefrontReady || editingStore ? <ProducerStorefrontEditor name={user.name} profile={profile} onSubmit={saveStore} pending={busy} feedback={error} />
      : <><div className="producer-entry-upload-heading"><button type="button" onClick={() => setEditingStore(true)}>Edit storefront</button><span>Your store is saved. Add beats now or continue without uploading.</span></div><ProducerBeatUploader key={uploadKey} reviewOnly={profile?.status !== "active"} producerName={profile?.displayName || user.name} onUpload={uploadBeat}/><div className="producer-entry-upload-later"><Link className="btn-outline" href="/producer/dashboard?tab=catalog">Upload later · open workspace</Link><p>Store approval and beat review are separate. Saving your store submits it for review.</p></div></>}
    <footer className="producer-entry-footer"><Link href="/">HYMN Music</Link><span>Independent sound. A place to grow.</span></footer>
  </main>;
}
