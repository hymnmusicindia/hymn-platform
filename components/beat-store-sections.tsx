"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BarChart3, CheckCircle2, Headphones, LayoutDashboard, Megaphone, Music2, Play, Upload } from "lucide-react";
import type { StorefrontBeat } from "@/lib/beat-store";
import styles from "./beat-store-sections.module.css";

export function beatStoreOnboardingHref(signedIn: boolean) {
  return signedIn ? "/producer-onboarding" : "/login?role=producer&next=%2Fproducer-onboarding";
}

function genreImage(genre: string) {
  if (/drill/i.test(genre)) return "/assets/beat-store/genre-drill-performance.jpg";
  if (/trap/i.test(genre)) return "/assets/beat-store/genre-trap-performance.jpg";
  if (/lo[\s-]?fi/i.test(genre)) return "/assets/beat-store/genre-lofi-turntable.jpg";
  if (/hip|trap|drill|rap|boom/i.test(genre)) return "/assets/beat-store/genre-hiphop-divine.jpg";
  if (/jazz|blues/i.test(genre)) return "/assets/beat-store/genre-jazz-saxophonist.jpg";
  if (/reggae|dancehall/i.test(genre)) return "/assets/beat-store/genre-reggae-bob-marley.jpg";
  if (/soul|r&b/i.test(genre)) return "/assets/beat-store/genre-rnb-marvin-gaye.jpg";
  if (/electro|house|techno|edm|dance|trance|dubstep|garage|disco|drum/i.test(genre)) return "/assets/beat-store/genre-electronic-dj.jpg";
  if (/rock|punk|metal|acoustic|country|indie/i.test(genre)) return "/assets/beat-store/genre-rock-guitarist.jpg";
  return "/assets/beat-store/genre-pop-vocalist.jpg";
}

export function PopularBeatGenres({ beats, onGenre }: { beats: StorefrontBeat[]; onGenre: (genre: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const genres = [...new Set(beats.map(beat => beat.genre).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  if (!genres.length) return null;
  const preferred = ["hiphop", "pop", "r&b", "rock", "electronic", "reggae"];
  const normalize = (genre: string) => genre.toLowerCase().replace(/[\s-]/g, "");
  genres.sort((a, b) => {
    const rank = (value: string) => { const index = preferred.indexOf(normalize(value)); return index < 0 ? preferred.length : index; };
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  return <section className={styles.genres} aria-labelledby="popular-genres-title">
    <header className={styles.sectionHeading}><h2 id="popular-genres-title">Popular Genres</h2>{genres.length > 6 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? "Show less" : "See more"}</button>}</header>
    <div className={styles.genreGrid}>{(expanded ? genres : genres.slice(0, 6)).map(genre => <button type="button" key={genre} className={styles.genreCard} onClick={() => onGenre(genre)} aria-label={`Browse ${genre} beats`}><span className={styles.genreArtwork}><img src={genreImage(genre)} alt="" loading="lazy" width={360} height={360}/><span>{genre}</span></span><strong>{genre}</strong></button>)}</div>
    <details className={styles.photoCredits}><summary>Photo credits</summary><p>DIVINE: <a href="https://commons.wikimedia.org/wiki/File:Divine_(cropped).jpg">Bollywood Hungama</a> · <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Bob Marley: <a href="https://commons.wikimedia.org/wiki/File:Bob-Marley_3.jpg">Eddie Mallin</a> · <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>. Marvin Gaye: <a href="https://commons.wikimedia.org/wiki/File:Marvin_Gaye_1966_(cropped).jpg">J. Edward Bailey / public domain</a>. Photos displayed with a cropped, shaded presentation. Genre imagery does not imply artist endorsement.</p><p>Live performers: <a href="https://www.pexels.com/photo/female-vocalist-performing-on-stage-with-microphone-32491407/">Marcelo Verfe</a>, <a href="https://www.pexels.com/photo/male-performer-with-guitar-on-stage-1763069/">Sebastian Ervi</a>, <a href="https://www.pexels.com/photo/neon-behind-working-dj-14536016/">Benjamin Lehman</a>, <a href="https://www.pexels.com/photo/a-man-playing-a-saxophone-9418649/">cottonbro studio</a> / <a href="https://www.pexels.com/license/">Pexels</a>.</p><p>Drill: <a href="https://www.pexels.com/photo/rapper-on-stage-with-microphone-7971866/">cottonbro studio</a>. Trap: <a href="https://www.pexels.com/photo/a-man-singing-on-the-stage-12262222/">Deybson Mallony</a>. Lo-Fi: <a href="https://www.pexels.com/photo/a-vinyl-record-on-a-turntable-10648396/">Yulia Polyakova</a> / Pexels.</p></details>
  </section>;
}

const benefits = [
  ["Find your sound", "Explore original beats from independent producers."],
  ["Make it yours", "Preview, choose your licence and purchase in one place."],
  ["Know your licence", "Compare formats and usage terms before you buy."],
  ["Keep creating", "Connect your beats, studio projects and releases with HYMN."]
];

export function BeatStoreBenefits({ signedIn = false }: { signedIn?: boolean }) {
  return <section className={styles.benefits} aria-labelledby="beatstore-benefits-title"><div className={styles.benefitsInner}>
    <div className={styles.benefitsCopy}><h2 id="beatstore-benefits-title">Kickstart your music career today</h2><ul>{benefits.map(([title, description]) => <li key={title}><CheckCircle2 size={27} aria-hidden="true"/><div><h3>{title}</h3><p>{description}</p></div></li>)}</ul><Link className={styles.primaryLink} href={beatStoreOnboardingHref(signedIn)}>Get started <ArrowRight size={17}/></Link></div>
    <div className={styles.benefitsImage}><img src="/assets/services/artist-studio.webp" alt="Artist recording vocals beside a mixing console in a music studio" loading="lazy" width={1536} height={1024}/></div>
  </div></section>;
}

const studioFeatures = [
  { icon: LayoutDashboard, title: "Manage your business", text: "Upload your beats, organise your catalogue and talk to customers." },
  { icon: BarChart3, title: "Understand your performance", text: "See recorded sales, earnings and beat activity at a glance." },
  { icon: Megaphone, title: "Grow your audience", text: "Build your public storefront and promote eligible beats." }
];

export function BeatStoreStudioShowcase({ signedIn = false }: { signedIn?: boolean }) {
  const [activeFeature, setActiveFeature] = useState(0);
  return <section className={styles.studio} aria-labelledby="producer-studio-title"><div className={styles.studioInner}>
    <div className={styles.studioCopy}><div className={styles.studioBrand}><img className={styles.studioLogo} src="/assets/hymn-music-logo-white.png" alt="HYMN" width={126} height={43} loading="lazy"/><strong>STUDIO</strong></div><span className={styles.eyebrow}>For producers</span><h2 id="producer-studio-title">Your music business in one place</h2><ul>{studioFeatures.map(({icon: Icon, title, text}, index) => <li key={title}><span className={styles.featureIcon} data-tone={index}><Icon size={25}/></span><div><h3>{title}</h3><p>{text}</p></div></li>)}</ul><div className={styles.mobileFeatures}><div className={styles.featureChoices} role="group" aria-label="Explore Studio features">{studioFeatures.map(({icon: Icon, title}, index) => <button key={title} type="button" id={`studio-feature-${index}`} aria-pressed={activeFeature === index} aria-controls="studio-feature-description" onClick={() => setActiveFeature(index)}><Icon size={16}/>{["Manage", "Track", "Grow"][index]}</button>)}</div><p id="studio-feature-description" aria-live="polite">{studioFeatures[activeFeature].text}</p></div><Link className={styles.primaryLink} href={beatStoreOnboardingHref(signedIn)}>Learn more <ArrowRight size={17}/></Link></div>
    <div className={styles.studioVisual} role="img" aria-label="Illustrative HYMN Studio laptop preview with studio photography, artwork, catalogue and upload tools">
      <div className={styles.laptop}><div className={styles.tablet}><div className={styles.screen}>
        <aside className={styles.previewSidebar}><img src="/assets/hymn-music-logo-white.png" alt="" width={40} height={14}/><LayoutDashboard size={16}/><Music2 size={16}/><BarChart3 size={16}/><Headphones size={16}/></aside>
        <div className={styles.previewMain}>
          <div className={styles.previewTop}><span>YOUR CREATIVE WORKSPACE</span><span className={styles.previewAvatar}>H</span></div>
          <div className={styles.previewHero}><img src="/assets/beat-store/hymn-studio-producer-preview.jpg" alt="" width={1200} height={800} loading="lazy"/><div><small>CREATE SOMETHING THAT LASTS</small><h3>Your sound.<br/>Your next chapter.</h3><span>From the first idea to your next release.</span><span className={styles.previewHeroLink}>Make your next move <ArrowRight size={12}/></span></div></div>
          <div className={styles.previewSectionTitle}><strong>A little inspiration. A new direction.</strong><span>Your creative space</span></div>
          <div className={styles.previewArtworks}>{[
            { image: "dusk-till-dawn", title: "After hours", text: "Find your late-night sound" },
            { image: "indie-hits", title: "Different by design", text: "Make something your own" },
            { image: "fresh-releases", title: "The next chapter", text: "Give your ideas a place to grow" }
          ].map(item => <div key={item.image}><span><img src={`/assets/playlist-images/previews/${item.image}-playlist-cover.webp`} alt="" width={160} height={160} loading="lazy"/><i><Play size={11} fill="currentColor"/></i></span><strong>{item.title}</strong><small>{item.text}</small></div>)}</div>
          <div className={styles.previewCatalog}><img src="/assets/playlist-images/previews/dusk-till-dawn-playlist-cover.webp" alt="" width={36} height={36} loading="lazy"/><span><strong>Your next idea</strong><small>Beats. Stories. Possibilities.</small></span><span className={styles.previewWave} aria-hidden="true">{Array.from({length:26}, (_, index) => <i key={index} style={{height:`${6 + ((index * 13 + 9) % 22)}px`}}/>)}</span><span className={styles.previewUpload}><Upload size={13}/><span>Add a beat</span></span></div>
          <span className={styles.previewLabel}>HYMN Studio · Illustrative workspace preview</span>
        </div>
      </div></div><div className={styles.hinge}/><div className={styles.keyboard}><div className={styles.keys}>{Array.from({length:56}, (_, index) => <i key={index}/>)}</div><div className={styles.trackpad}/></div><div className={styles.laptopLip}/></div>
      <div className={styles.floatingNote}><span><CheckCircle2 size={16}/></span><div><strong>One space. Every next step.</strong><small>Your sound belongs here.</small></div></div>
    </div>
  </div></section>;
}
