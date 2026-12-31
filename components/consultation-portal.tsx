"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { EmailAuthForm } from "@/components/email-auth-form";
import { GoogleAuthButton } from "@/components/google-auth-button";
import { contactNumberToE164, contactPhoneCountries } from "@/lib/contact-phone-countries";
import { CONSULTATION_INTERESTS, type CONSULTATION_STATUSES } from "@/lib/consultation-domain";
import styles from "./consultation-portal.module.css";
import { bundleConsultationContext } from "@/lib/service-bundles";
import { AR_RATE_LABEL, AR_PRICING_VERSION, arConsultationQuote, type ArConsultationQuote } from '@/lib/ar-consultation-pricing';
import { payForArConsultation } from '@/lib/client-ar-payment';

type Interest = (typeof CONSULTATION_INTERESTS)[number]["id"];
type FunnelEvent = "CONSULTATION_PAGE_VIEWED" | "CTA_CLICKED" | "NAME_SUBMITTED" | "AUTHENTICATION_STARTED" | "AUTHENTICATION_COMPLETED" | "PHONE_SUBMITTED" | "INTERESTS_SELECTED" | "SLOT_SELECTED" | "CONSULTATION_SUBMITTED";
type UTM = { source: string; medium: string; campaign: string; content: string; term: string };
type Draft = {
  arHours?: number;
  fullName: string;
  phone: string;
  dialCode: string;
  countryCode: string;
  interests: Interest[];
  otherRequirement: string;
  callbackAt: string;
  consent: boolean;
  marketingConsent: boolean;
  idempotencyKey: string;
  funnelEvents: FunnelEvent[];
  utm: UTM;
  source: string;
  campaign: string;
  referralUrl: string;
  landingPageUrl: string;
  referrer: string;
  firstTouchSource: string;
  latestTouchSource: string;
};
type Account = { id: number; name: string; email: string; mobile: string | null };
type Confirmation = { id: string; fullName: string; email: string; phone: string; interests: Interest[]; preferredCallback: string | null; status: (typeof CONSULTATION_STATUSES)[number]; assigned: boolean; pricing?:ArConsultationQuote|null };
type Stored = { step?: number; draft?: Partial<Draft> };

const STORAGE_KEY = "hymn-consultation-draft-v1";
const emptyUtm: UTM = { source: "", medium: "", campaign: "", content: "", term: "" };
const newDraft = (): Draft => ({
  fullName: "", phone: "", dialCode: "91", countryCode: "IN", interests: [], otherRequirement: "", callbackAt: "",
  consent: false, marketingConsent: false, idempotencyKey: crypto.randomUUID(), funnelEvents: ["CONSULTATION_PAGE_VIEWED"],
  utm: emptyUtm, source: "website", campaign: "", referralUrl: "", landingPageUrl: "/consultation", referrer: "",
  firstTouchSource: "website", latestTouchSource: "website"
});

function sourceFrom(utm: UTM, referrer: string) {
  if (utm.source) return utm.source;
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (host.includes("instagram")) return "instagram";
    if (host.includes("whatsapp")) return "whatsapp";
    if (host) return host.replace(/^www\./, "");
  } catch { /* Missing or non-URL referrer uses the website default. */ }
  return "website";
}

function addEvent(draft: Draft, event: FunnelEvent): Draft {
  return { ...draft, funnelEvents: draft.funnelEvents.includes(event) ? draft.funnelEvents : [...draft.funnelEvents, event] };
}

function localDateTimeValue(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const statusMessage: Record<Confirmation["status"], string> = {
  NEW_LEAD: "Your consultation request has been received.",
  UNASSIGNED: "Your request is received. Our team will arrange the right contact.",
  ASSIGNED: "Your request is with the HYMN team. We will contact you shortly.",
  CALLBACK_SCHEDULED: "Your consultation call is scheduled. Your calendar invitation will follow.",
  CONTACTED: "The HYMN team is in touch with you.",
  CONSULTATION_COMPLETED: "Your consultation is complete.",
  FOLLOW_UP_REQUIRED: "The HYMN team will follow up with you.",
  CONVERTED: "Your HYMN journey is underway.",
  NOT_INTERESTED: "Your request has been updated.",
  LOST: "Your request has been updated."
};

export function ConsultationPortal() {
  const [arFeeConsent,setArFeeConsent] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => newDraft());
  const [step, setStep] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [countrySearch, setCountrySearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [availableDates, setAvailableDates] = useState<{date:string;slots:string[]}[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotRevision, setSlotRevision] = useState(0);
  const [slotError, setSlotError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const selectedCountry = contactPhoneCountries.find(country => country.code === draft.countryCode) || contactPhoneCountries[0];
  const accountId = account?.id;
  const arSelected = draft.interests.includes('ARTIST_DEVELOPMENT');
  useEffect(()=>{setArFeeConsent(false);},[arSelected]);
  useEffect(() => {
    if (step !== 5 || !accountId) return;
    const controller = new AbortController(); setSlotsLoading(true); setSlotError("");
    void fetch("/api/consultation?mode=slots", {cache:"no-store",signal:controller.signal}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error||"Availability could not load.");return result as {dates:{date:string;slots:string[]}[]};}).then(result=>{setAvailableDates(result.dates);setSelectedDate(result.dates[0]?.date||"");setDraft(current=>({...current,callbackAt:result.dates.some(day=>day.slots.includes(current.callbackAt))?current.callbackAt:""}));}).catch(cause=>{if(!controller.signal.aborted)setSlotError(cause instanceof Error?cause.message:"Availability could not load.");}).finally(()=>{if(!controller.signal.aborted)setSlotsLoading(false);});
    return()=>controller.abort();
  }, [step, accountId, slotRevision]);
  const progress = Math.max(0, Math.min(5, step - 1));
  const progressLabel = step > 0 && step < 6 ? `Step ${step} of 5` : "";
  const serviceTitles = useMemo(() => new Map(CONSULTATION_INTERESTS.map(item => [item.id, item.title])), []);

  useEffect(() => {
    let restoredStep = 0;
    let storedDraft: Partial<Draft> | null = null;
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Stored;
        restoredStep = Number.isInteger(parsed.step) && parsed.step! >= 0 && parsed.step! <= 5 ? parsed.step! : 0;
        storedDraft = parsed.draft || null;
      }
    } catch (cause) {
      console.warn("Consultation draft could not be restored.", cause);
    }

    const query = new URLSearchParams(window.location.search);
    const bundleContext = bundleConsultationContext(query.get("bundle"));
    if (bundleContext && query.get('bundleNote')) bundleContext.note += ` Customer preferences: ${query.get('bundleNote')!.slice(0,400)}`;
    const utm: UTM = {
      source: query.get("utm_source")?.slice(0, 160) || "",
      medium: query.get("utm_medium")?.slice(0, 160) || "",
      campaign: query.get("utm_campaign")?.slice(0, 160) || "",
      content: query.get("utm_content")?.slice(0, 160) || "",
      term: query.get("utm_term")?.slice(0, 160) || ""
    };
    const referrer = document.referrer.slice(0, 1000);
    const latestTouchSource = sourceFrom(utm, referrer);
    const defaults = newDraft();
    const restored: Draft = {
      ...defaults,
      ...storedDraft,
      callbackAt: localDateTimeValue(storedDraft?.callbackAt),
      idempotencyKey: storedDraft?.idempotencyKey || defaults.idempotencyKey,
      utm: { ...emptyUtm, ...storedDraft?.utm, ...Object.fromEntries(Object.entries(utm).filter(([, value]) => value)) },
      referrer: storedDraft?.referrer || referrer,
      referralUrl: storedDraft?.referralUrl || referrer,
      landingPageUrl: `${window.location.pathname}${window.location.search}`.slice(0, 1000),
      firstTouchSource: storedDraft?.firstTouchSource || latestTouchSource,
      latestTouchSource,
      source: latestTouchSource,
      campaign: utm.campaign || storedDraft?.campaign || ""
    };
    if (bundleContext) {
      // Keep personal notes; use the current selection when returning from the builder.
      const bundleInterests = new Set<string>(['DISTRIBUTION', 'PLAYLIST_CURATION', 'BEAT_PURCHASE', 'MIX_MASTER']);
      const interests = [...new Set([...restored.interests.filter(id => !bundleInterests.has(id)), ...bundleContext.interests])];
      const personalNotes = restored.otherRequirement.split("\n").filter(line => !line.startsWith("HYMN bundle enquiry:")).join("\n").trim();
      const combinedNotes = [personalNotes, bundleContext.note].filter(Boolean).join("\n");
      // Never discard personal notes just to make room for generated context.
      const notes = combinedNotes.length <= 2000 ? combinedNotes : personalNotes.slice(0, 2000);
      if (interests.join(',') !== restored.interests.join(',') || notes !== restored.otherRequirement) {
        restored.consent = false;
        restoredStep = Math.min(restoredStep, 4);
      }
      restored.interests = interests;
      restored.otherRequirement = notes;
    }
    if(query.get('intent') === 'artist-development') {
      const track = query.get('track')?.trim().slice(0,160);
      const note = `HYMN Studio A&R enquiry: ${track ? `Track: ${track}. ` : ''}I would like feedback on my music, release suggestions and a practical artist-development action plan.`;
      const interests = [...new Set([...restored.interests,'ARTIST_DEVELOPMENT' as Interest])];
      if(interests.join(',') !== restored.interests.join(',')) {restored.consent=false;restoredStep=Math.min(restoredStep,4);}
      if(!restored.otherRequirement.includes(note)) {
        const notes = [restored.otherRequirement,note].filter(Boolean).join('\n');
        if(notes.length<=2000) restored.otherRequirement=notes;
        restored.consent=false;restoredStep=Math.min(restoredStep,4);
      }
      restored.interests=interests;
    }
    setDraft(addEvent(restored, "CONSULTATION_PAGE_VIEWED"));
    setStep(restoredStep);
    setHydrated(true);
    void fetch("/api/consultation?mode=profile", { cache: "no-store" }).then(async response => {
      if (!response.ok) {
        if (restoredStep >= 3) setStep(2);
        return;
      }
      const result = await response.json() as { account: Account };
      setAccount(result.account);
      setDraft(current => {
        if (current.phone || !result.account.mobile) return { ...current, fullName: current.fullName || result.account.name };
        const mobile = result.account.mobile!;
        const match = [...contactPhoneCountries].sort((a, b) => b.dialCode.length - a.dialCode.length).find(country => mobile.startsWith(`+${country.dialCode}`));
        return match
          ? { ...current, fullName: current.fullName || result.account.name, countryCode: match.code, dialCode: match.dialCode, phone: mobile.slice(match.dialCode.length + 1) }
          : { ...current, fullName: current.fullName || result.account.name };
      });
      setStep(current => current === 2 ? 3 : current);
    }).catch(cause => {
      console.error("Consultation account check failed.", cause);
      if (restoredStep >= 3) setStep(2);
    });
  }, []);

  useEffect(() => {
    if (!hydrated || confirmation) return;
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ step, draft } satisfies Stored)); }
    catch (cause) { console.warn("Consultation draft could not be saved in this browser session.", cause); }
  }, [draft, hydrated, step, confirmation]);

  function record(event: FunnelEvent) {
    setDraft(current => addEvent(current, event));
  }

  async function completeAuthentication() {
    let lastError = "HYMN sign-in could not be confirmed. Please try again.";
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise(resolve => window.setTimeout(resolve, attempt * 200));
      const response = await fetch("/api/consultation?mode=profile", { cache: "no-store", credentials: "same-origin" });
      const result = await response.json().catch(() => ({})) as { account?: Account; error?: string };
      if (response.ok && result.account) {
        setAccount(result.account);
        setDraft(current => addEvent({ ...current, fullName: current.fullName || result.account!.name }, "AUTHENTICATION_COMPLETED"));
        setError("");
        setStep(3);
        return;
      }
      lastError = result.error || lastError;
      if (response.status !== 401) break;
    }
    throw new Error(lastError);
  }

  function continueName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.fullName.trim();
    if (name.length < 2 || name.length > 120) {
      setError("Enter your full name so our team knows what to call you.");
      return;
    }
    setDraft(current => addEvent({ ...current, fullName: name }, "NAME_SUBMITTED"));
    setError("");
    if (account) setStep(3);
    else {
      record("AUTHENTICATION_STARTED");
      setStep(2);
    }
  }

  function continuePhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { contactNumberToE164(draft.dialCode, draft.phone); }
    catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enter a valid phone number.");
      return;
    }
    setDraft(current => addEvent(current, "PHONE_SUBMITTED"));
    setError("");
    setStep(4);
  }

  function toggleInterest(id: Interest) {
    setDraft(current => addEvent({
      ...current,
      interests: current.interests.includes(id) ? current.interests.filter(value => value !== id) : [...current.interests, id]
    }, "INTERESTS_SELECTED"));
    setError("");
  }

  async function submitConsultation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || busy) return;
    if (!draft.interests.length) { setError("Choose at least one service so we can connect you with the right team."); return; }
    if (draft.interests.includes("OTHER") && !draft.otherRequirement.trim()) { setError("Tell us a little more about the other service you need."); return; }
    if (draft.callbackAt && new Date(draft.callbackAt).getTime() <= Date.now()) { setError("Choose an available future time or ask the team to arrange one."); return; }
    if (!draft.consent) { setError("Please agree to the consultation privacy notice to submit your request."); return; }
    if(arSelected && !arFeeConsent) {setError(`Please accept the A&R consultation fee of ${AR_RATE_LABEL}.`);return;}
    setBusy(true);
    setError("");
    try {
      const phone = contactNumberToE164(draft.dialCode, draft.phone);
      const { countryCode: _countryCode, ...submission } = draft;
      void _countryCode;
      const payload = { ...submission, phone, callbackAt: draft.callbackAt ? new Date(draft.callbackAt).toISOString() : null, consent: true, ...(arSelected?{arFeeConsent:true,arPricingVersion:AR_PRICING_VERSION,arHours:draft.arHours||1}:{}) };
      let result: Confirmation;
      if(arSelected) result=await payForArConsultation(payload) as Confirmation;
      else {
      const response = await fetch("/api/consultation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const responseData = await response.json() as Confirmation & { error?: string };
      if (!response.ok) throw new Error(responseData.error || "We couldn't submit your consultation request. Please try again.");
      result=responseData;
      }
      setConfirmation(result);
      setStep(6);
      try { sessionStorage.removeItem(STORAGE_KEY); } catch (cause) { console.warn("Consultation draft could not be cleared.", cause); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't submit your consultation request. Please try again.");
    } finally { setBusy(false); }
  }

  function goBack() {
    setError("");
    if (step === 3 && !account) setStep(2);
    else if (step > 1 && step < 6) setStep(step - 1);
    else setStep(0);
  }

  return <main className={`${styles.page} ${step > 0 ? styles.wizardPage : ""}`}>
    <header className={styles.topbar}>
      <Link href="/" aria-label="HYMN Music home" className={styles.brand}><Image src="/assets/hymn-music-logo-320.webp" alt="HYMN Music" width={156} height={52} className={styles.logo} priority /></Link>
      <Link href="/" className={styles.exitLink}>Back to HYMN <ArrowRight size={14}/></Link>
    </header>

    {step > 0 && step < 6 ? <div className={styles.progressWrap} aria-label={progressLabel}>
      <div className={styles.progressMeta}><button type="button" className={styles.backButton} onClick={goBack}><ArrowLeft size={16}/>Back</button><span>{progressLabel}</span></div>
      <div className={styles.progressTrack} role="progressbar" aria-valuemin={1} aria-valuemax={5} aria-valuenow={step}><span style={{ width: `${progress * 20}%` }}/></div>
    </div> : null}

    <div className={`${styles.shell} ${step > 0 ? styles.wizardShell : ""}`}>
      {step === 0 ? <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><Sparkles size={14}/> ARTIST CONSULTATION</span>
          <h1>Your next move<br/>in music, made clear.</h1>
          <p>{arSelected?'A focused A&R session for feedback, release strategy and your next steps.':'A focused conversation about your music goals.'}</p>
          <span className={styles.freeNote}><Check size={14}/>{arSelected?'₹600 first hour · ₹400 each additional hour':'Free service guidance · A&R from ₹600'}</span>
        </div>
        <button type="button" className={styles.heroNextButton} onClick={() => { record("CTA_CLICKED"); setStep(1); if (account) setDraft(current => ({ ...current, fullName: current.fullName || account.name })); }}>
          <span>{arSelected?'Plan my session':'Choose my services'}</span><ArrowRight size={25} strokeWidth={1.5}/>
        </button>
      </section> : null}

      {step === 1 ? <section className={styles.formStep}>
        <span className={styles.eyebrow}>01 / ABOUT YOU</span><h1>What’s your name?</h1>
        <form onSubmit={continueName} className={styles.form}>
          <label htmlFor="consultation-name">Full name</label>
          <input id="consultation-name" name="name" autoComplete="name" autoFocus maxLength={120} required value={draft.fullName} onChange={event => { setDraft(current => ({ ...current, fullName: event.target.value })); setError(""); }} placeholder="Your full name"/>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <button className={styles.primaryButton} type="submit">{account?'Add my contact details':'Continue to sign-in'} <ArrowRight size={17}/></button>
        </form>
      </section> : null}

      {step === 2 ? <section className={styles.formStep}>
        <span className={styles.eyebrow}>02 / YOUR ACCOUNT</span><h1>Continue with HYMN</h1><p>Sign in or create your account to save your consultation.</p>
        <div className={styles.authCard}>
          <EmailAuthForm signup askForName={false} initialName={draft.fullName} returnTo="/consultation" onAuthenticated={completeAuthentication} showCallbackErrors/>
          <div className={styles.authDivider}><span/>or<span/></div>
          <GoogleAuthButton label="Continue with Google" expectedRole="customer" appearance="quiet" className={styles.googleButton} onAuthenticated={completeAuthentication}/>
        </div>
        <p className={styles.securityNote}><ShieldCheck size={15}/> Your HYMN sign-in keeps your request with your profile.</p>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </section> : null}

      {step === 3 ? <section className={styles.formStep}>
        <span className={styles.eyebrow}>03 / CONTACT</span><h1>Where can we reach you?</h1>
        {account ? <div className={styles.accountPill}><CheckCircle2 size={16}/><span>Signed in as <strong>{account.email}</strong></span></div> : null}
        <form onSubmit={continuePhone} className={styles.form}>
          <label htmlFor="consultation-country">Phone number</label>
          <div className={styles.phoneRow}>
            <div className={styles.countryField}>
              <input id="consultation-country" role="combobox" aria-expanded={Boolean(countrySearch)} aria-controls="consultation-country-options" value={countrySearch || `${selectedCountry.name} (+${selectedCountry.dialCode})`} onFocus={() => setCountrySearch("")} onChange={event => setCountrySearch(event.target.value)} onKeyDown={event => { if (event.key === "Escape") setCountrySearch(""); }} aria-label="Search country and calling code" autoComplete="country-name"/>
              {countrySearch ? <div id="consultation-country-options" role="listbox" className={styles.countryOptions}>{contactPhoneCountries.filter(country => `${country.name} ${country.dialCode}`.toLowerCase().includes(countrySearch.toLowerCase().replace("+", ""))).slice(0, 8).map(country => <button key={country.code} type="button" role="option" aria-selected={country.code === draft.countryCode} onClick={() => { setDraft(current => ({ ...current, countryCode: country.code, dialCode: country.dialCode })); setCountrySearch(""); }}>{country.flag} {country.name} <span>+{country.dialCode}</span></button>)}</div> : null}
              <span className={styles.countryFlag} aria-hidden="true">{selectedCountry.flag}</span><ChevronDown size={14} aria-hidden="true"/>
            </div>
            <input id="consultation-phone" aria-label="Phone number" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={24} required value={draft.phone} onChange={event => { setDraft(current => ({ ...current, phone: event.target.value })); setError(""); }} placeholder="Phone number"/>
          </div>
          <p className={styles.privacy}><ShieldCheck size={15}/>Used only to arrange your consultation. <Link href="/privacy-policy" target="_blank">Privacy policy</Link></p>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <button className={styles.primaryButton} type="submit">Choose my services <ArrowRight size={17}/></button>
        </form>
      </section> : null}

      {step === 4 ? <section className={styles.formStep}>
        <span className={styles.eyebrow}>04 / YOUR GOALS</span><h1>What do you need help with?</h1><p>Select all that apply.</p>
        <div className={styles.choiceGrid} role="group" aria-label="Select services that interest you">
          {CONSULTATION_INTERESTS.map(item => {
            const active = draft.interests.includes(item.id);
            return <button key={item.id} type="button" aria-pressed={active} onClick={() => toggleInterest(item.id)} className={`${styles.choiceCard} ${active ? styles.choiceSelected : ""}`}>
              <span className={styles.choiceCheck}>{active ? <Check size={13}/> : null}</span><strong>{item.title}</strong>
            </button>;
          })}
        </div>
        {draft.interests.includes("OTHER") || draft.interests.includes("ARTIST_DEVELOPMENT") || draft.otherRequirement.startsWith("HYMN bundle enquiry:") || draft.campaign === "service-bundles" ? <label className={styles.otherLabel} htmlFor="other-requirement">Tell us what you are looking for.<textarea id="other-requirement" rows={4} maxLength={2000} required={draft.interests.includes("OTHER")} value={draft.otherRequirement} onChange={event => setDraft(current => ({ ...current, otherRequirement: event.target.value }))} placeholder="Share a little context so we can prepare."/></label> : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <button type="button" className={styles.primaryButton} onClick={() => { if (!draft.interests.length) { setError("Choose at least one service to continue."); return; } if (draft.interests.includes("OTHER") && !draft.otherRequirement.trim()) { setError("Tell us what you are looking for."); return; } setError(""); setStep(5); }}>Next <ArrowRight size={17}/></button>
      </section> : null}

      {step === 5 ? <section className={styles.formStep}>
        <span className={styles.eyebrow}>05 / CALLBACK</span><h1>When should we call?</h1><p>Choose an available time for your consultation, or ask the team to arrange a time with you. Times are shown in IST.</p>
        <div className={styles.selectedServices}><span>CONSULTATION FOCUS</span><p>{draft.interests.map(id => serviceTitles.get(id)).filter(Boolean).join(" · ")}</p></div>
        {arSelected && <div className={styles.selectedServices}><span>A&R SESSION</span><label className={styles.callbackPreference}>Session duration<select className={styles.callbackInput} disabled={busy} value={draft.arHours||1} onChange={event=>{setDraft(current=>({...current,arHours:Number(event.target.value)}));setArFeeConsent(false);}}>{Array.from({length:8},(_,i)=><option key={i+1} value={i+1}>{i+1} {i===0?'hour':'hours'} · ₹{600+i*400}</option>)}</select></label><p>First hour ₹600{(draft.arHours||1)>1?` + ${(draft.arHours||1)-1} additional hour(s) × ₹400`:''}</p><p><strong>Total ₹{arConsultationQuote(['ARTIST_DEVELOPMENT'],draft.arHours||1)!.amountMinor/100}</strong></p><p>Pay securely here. HYMN will contact you to arrange your paid session. The callback below is for scheduling.</p></div>}
        <form className={styles.consentForm} onSubmit={submitConsultation}>
          {slotsLoading ? <p role="status">Checking consultation availability?</p> : null}
          {slotError ? <p role="alert">{slotError} <button type="button" onClick={()=>setSlotRevision(value=>value+1)}>Retry availability</button></p> : null}
          <label className={styles.callbackPreference}>Consultation date (IST)<select className={styles.callbackInput} value={selectedDate} onChange={event=>{setSelectedDate(event.target.value);setDraft(current=>({...current,callbackAt:"",consent:false}));}}><option value="">Have the team arrange a time</option>{availableDates.map(day=><option key={day.date} value={day.date}>{day.date}</option>)}</select></label>
          {selectedDate ? <label className={styles.callbackPreference}>Available time (IST)<select className={styles.callbackInput} required value={draft.callbackAt} onChange={event=>setDraft(current=>({...current,callbackAt:event.target.value,consent:false}))}><option value="">Choose an available time</option>{availableDates.find(day=>day.date===selectedDate)?.slots.map(slot=><option key={slot} value={slot}>{new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit"}).format(new Date(slot))}</option>)}</select></label> : null}
          <p className={styles.callbackDisclaimer}>We recheck availability when you submit. If the slot is taken, your request stays saved and the HYMN team will arrange another time.</p>
          <p className={styles.privacyNotice}>We use your name, email, phone, selections and referral details to arrange and manage this consultation. Request access, correction or deletion via <Link href="/contact" target="_blank">Support</Link>. <Link href="/privacy-policy" target="_blank">Privacy policy</Link>.</p>
          <label className={styles.checkboxLabel}><input type="checkbox" checked={draft.consent} onChange={event => setDraft(current => ({ ...current, consent: event.target.checked }))}/><span>I agree that HYMN may use the details I provided to respond to and manage this consultation request. See the <Link href="/privacy-policy" target="_blank">Privacy Policy</Link>.</span></label>
          <label className={styles.checkboxLabel}><input type="checkbox" checked={draft.marketingConsent} onChange={event => setDraft(current => ({ ...current, marketingConsent: event.target.checked }))}/><span>Optional: email me HYMN news and music-industry updates. This is not required for a consultation.</span></label>
          {arSelected && <label className={styles.checkboxLabel}><input type="checkbox" required checked={arFeeConsent} onChange={event=>setArFeeConsent(event.target.checked)}/><span>I agree to pay ₹{arConsultationQuote(['ARTIST_DEVELOPMENT'],draft.arHours||1)!.amountMinor/100} for {draft.arHours||1} hour(s): ₹600 for the first hour and ₹400 for each additional hour.</span></label>}
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <button className={styles.primaryButton} type="submit" disabled={busy}>{busy ? <><LoaderCircle size={17} className={styles.spin}/> {arSelected?'Confirming payment…':'Sending request…'}</> : <>{arSelected?`Pay ₹${arConsultationQuote(['ARTIST_DEVELOPMENT'],draft.arHours||1)!.amountMinor/100} & request session`:'Request my free consultation'} <ArrowRight size={17}/></>}</button>
        </form>
      </section> : null}

      {step === 6 && confirmation ? <section className={styles.successStep}>
        <span className={styles.successIcon}><CheckCircle2 size={30}/></span><span className={styles.eyebrow}>REQUEST RECEIVED</span>
        <h1>You’re one step closer to growing your music career.</h1><p className={styles.successCopy}>{statusMessage[confirmation.status]} We’ll connect with you shortly.</p>
        <div className={styles.summaryCard}>
          <div><span>NAME</span><strong>{confirmation.fullName}</strong></div>
          <div><span>HYMN ACCOUNT</span><strong>{confirmation.email}</strong></div>
          <div><span>PHONE</span><strong>{confirmation.phone}</strong></div>
          <div><span>CONSULTATION FOCUS</span><strong>{confirmation.interests.map(id => serviceTitles.get(id) || id).join(", ")}</strong></div>
          <div><span>PREFERRED CALLBACK</span><strong>{confirmation.preferredCallback ? new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeStyle: "short", hour12: true, timeZone: "Asia/Kolkata" }).format(new Date(confirmation.preferredCallback)) : "No preference provided"}{confirmation.status === "CALLBACK_SCHEDULED" ? " IST ? Appointment scheduled" : " ? Awaiting scheduling confirmation"}</strong></div>
          <div><span>STATUS</span><strong>{statusMessage[confirmation.status]}</strong></div>
          {confirmation.pricing && <div><span>PAYMENT CONFIRMED</span><strong>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(confirmation.pricing.amountMinor/100)} / {confirmation.pricing.sessionMinutes} minutes</strong><p>Your payment is confirmed. HYMN will contact you to arrange your paid session.</p></div>}
        </div>
        <Link href="/" className={styles.primaryButton}>Return to HYMN <ArrowRight size={17}/></Link>
      </section> : null}
    </div>

    {step === 0 ? <footer className={styles.footer}><span>HYMN MUSIC · BUILT FOR THE NEXT CHAPTER</span><Link href="/privacy-policy">Privacy</Link></footer> : null}
  </main>;
}
