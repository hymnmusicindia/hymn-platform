'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Check, Disc3, Headphones, Layers3, Phone, Radio } from 'lucide-react';
import { BUNDLE_SERVICES, bundleConsultationHref, recommendBundle, type BundleService } from '@/lib/service-bundles';
import styles from './bundle-builder.module.css';

const icons = { distribution: Radio, curation: Headphones, beat: Disc3 };
const presets: { title: string; description: string; services: BundleService[] }[] = [
  { title: 'Release & discovery', description: 'Your single, with editorial consideration.', services: ['distribution', 'curation'] },
  { title: 'Create & release', description: 'The right beat. A plan for your release.', services: ['distribution', 'beat'] },
  { title: 'The complete release', description: 'Sound, release and playlist consideration.', services: ['distribution', 'curation', 'beat'] },
];

export function BundleBuilder() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [selected, setSelected] = useState<BundleService[]>(['distribution', 'curation']);
  const bundle = recommendBundle(selected);
  function toggle(id: BundleService) { setSelected(current => current.includes(id) ? current.filter(service => service !== id) : [...current, id]); }
  return <main className={styles.page}>
    <header className={styles.hero}>
      <div className={styles.eyebrow}><Image src="/assets/hymn-logo-320.webp" width={104} height={42} alt="HYMN" /> <span>MADE FOR YOUR NEXT CHAPTER</span></div>
      <p className={styles.kicker}>THE HYMN COLLECTION</p>
      <h1>Your sound.<br />Your release.<br /><em>Your combination.</em></h1>
      <p className={styles.intro}>Bring the services you need into one conversation. Build your music package, then let HYMN help you find the right fit.</p>
      <a className={styles.primary} href="#build">Build my package</a>
      <div className={styles.orbit} aria-hidden="true"><div /><span>H</span></div>
    </header>
    <section className={styles.builder} id="build" aria-labelledby="build-title">
      <div className={styles.selection}>
        <p className={styles.kicker}>01 / MAKE IT YOURS</p><h2 id="build-title">What does your next release need?</h2>
        <p className={styles.muted}>Select or deselect any service. Start with a combination, or build your own.</p>
        <div className={styles.presets} aria-label="Package combinations">{presets.map(preset => <button key={preset.title} type="button" disabled={!ready} aria-pressed={bundle.key === recommendBundle(preset.services).key} onClick={() => setSelected([...preset.services])}><strong>{preset.title}</strong><span>{preset.description}</span></button>)}</div>
        <div className={styles.services}>{BUNDLE_SERVICES.map(service => { const Icon = icons[service.id]; const checked = selected.includes(service.id); return <label key={service.id} className={`${styles.service} ${checked ? styles.selected : ''}`}><input type="checkbox" disabled={!ready} checked={checked} onChange={() => toggle(service.id)} /><Icon size={25} aria-hidden="true" /><div><strong>{service.title}</strong><p>{service.detail}</p></div><span className={styles.check} aria-hidden="true">{checked && <Check size={18} />}</span></label>; })}</div>
        <p className={styles.small}>Playlist consideration is an editorial review. Placement, streams and audience growth are never guaranteed.</p>
      </div>
      <aside className={styles.summary} aria-labelledby="summary-title">
        <Layers3 size={26} aria-hidden="true" /><p className={styles.kicker}>YOUR PERSONAL PACKAGE</p>
        <div aria-live="polite" aria-atomic="true"><h2 id="summary-title">{bundle.title}</h2><p className={styles.muted}>{selected.length ? `${selected.length} ${selected.length === 1 ? 'service selected' : 'services selected'}` : 'Select a service to get started.'}</p>
        <ul>{BUNDLE_SERVICES.filter(service => selected.includes(service.id)).map(service => <li key={service.id}><Check size={17} aria-hidden="true" />{service.title}</li>)}</ul></div>
        <div className={styles.quote}><span>PACKAGE PRICING</span><strong>Personal quote</strong><p>Your beat, licence and release needs determine the price. The team will confirm the total and any included benefits before you pay.</p></div>
        {selected.length ? <Link className={styles.primary} href={bundleConsultationHref(selected)}><Phone size={18} aria-hidden="true" /> Request a team callback</Link> : <button className={styles.primary} disabled>Select a service first</button>}
        <p className={styles.small}>Free consultation. No payment or purchase commitment.</p>
      </aside>
    </section>
    <section className={styles.details} aria-labelledby="details-title"><div><p className={styles.kicker}>02 / KNOW WHAT YOU GET</p><h2 id="details-title">A package that fits.<br />Terms you can see.</h2></div><div><article><h3>Ask about included benefits</h3><p>Buying a beat? Ask whether your quoted package can include one single’s base distribution fee or one HYMN playlist review. Benefits apply only when explicitly included in your written quote.</p></article><article><h3>Already covered? Tell us.</h3><p>If your subscription or first-release offer already covers distribution, the team can help avoid doubling up on the same service.</p></article><article><h3>Keep the essentials clear</h3><p>Beat usage rights depend on the selected licence. Distribution remains subject to QC and store acceptance. Optional extras and independent curator fees are quoted separately.</p></article></div></section>
    <footer className={styles.footer}><p>Prefer to explore first?</p><div><Link href="/beat-store">Browse beats</Link><Link href="/pricing">Distribution pricing</Link><Link href="/consultation">Talk through an idea</Link></div></footer>
  </main>;
}
