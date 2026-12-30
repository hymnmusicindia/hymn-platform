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
  if (/hip|trap|drill|rap|boom/i.test(genre)) return "/images/producers/noirwave-music-producer-profile.png";
  if (/pop/i.test(genre)) return "/images/producers/nysa-bloom-music-producer-profile.png";
  if (/soul|r&b/i.test(genre)) return "/images/producers/mira-sol-music-producer-profile.png";
  if (/electro|house|techno|edm|dance/i.test(genre)) return "/hymn-music-recording-studio-mixing-console.jpg";
  if (/rock|punk|metal/i.test(genre)) return "/hymn-music-live-concert-audience.jpg";
  if (/afro|reggae|world/i.test(genre)) return "/assets/onboarding/hymn-music-producer-onboarding.jpg";
  return "/assets/services/artist-studio.webp";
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
  </section>;
}

const benefits = [
  ["Find a beat that sounds like you", "Discover original beats from independent producers. Explore genres, preview your favourites and find the right sound for your next track."],
  ["A seamless purchasing experience", "Preview, choose your licence and purchase in one place. Keep your order records and available downloads together."],
  ["Clear licensing options", "Compare the available formats and usage terms before you buy, so you can choose a licence that fits your release."],
  ["A community that understands you", "Connect your beats, recording projects and releases with a platform built around independent music."]
];

export function BeatStoreBenefits({ signedIn = false }: { signedIn?: boolean }) {
  return <section className={styles.benefits} aria-labelledby="beatstore-benefits-title"><div className={styles.benefitsInner}>
    <div className={styles.benefitsCopy}><h2 id="beatstore-benefits-title">Kickstart your music career today</h2><ul>{benefits.map(([title, description]) => <li key={title}><CheckCircle2 size={27} aria-hidden="true"/><div><h3>{title}</h3><p>{description}</p></div></li>)}</ul><Link className={styles.primaryLink} href={beatStoreOnboardingHref(signedIn)}>Get started <ArrowRight size={17}/></Link></div>
    <div className={styles.benefitsImage}><img src="/assets/services/artist-studio.webp" alt="Artist recording vocals beside a mixing console in a music studio" loading="lazy" width={1536} height={1024}/></div>
  </div></section>;
}

const studioFeatures = [
  { icon: LayoutDashboard, title: "Manage your business", text: "Upload your beats, manage your catalogue and keep customer conversations together in your producer workspace." },
  { icon: BarChart3, title: "Understand your performance", text: "Review recorded sales, earnings and beat activity, so your next move starts with a clearer picture." },
  { icon: Megaphone, title: "Grow your audience", text: "Build your public storefront and explore paid promotion to bring eligible beats to more listeners." }
];

export function BeatStoreStudioShowcase({ signedIn = false }: { signedIn?: boolean }) {
  return <section className={styles.studio} aria-labelledby="producer-studio-title"><div className={styles.studioInner}>
    <div className={styles.studioCopy}><div className={styles.studioBrand}><img className={styles.studioLogo} src="/assets/hymn-music-logo-white.png" alt="HYMN" width={126} height={43} loading="lazy"/><strong>STUDIO</strong></div><span className={styles.eyebrow}>For producers</span><h2 id="producer-studio-title">Your music business in one place</h2><ul>{studioFeatures.map(({icon: Icon, title, text}, index) => <li key={title}><span className={styles.featureIcon} data-tone={index}><Icon size={25}/></span><div><h3>{title}</h3><p>{text}</p></div></li>)}</ul><Link className={styles.primaryLink} href={beatStoreOnboardingHref(signedIn)}>Learn more <ArrowRight size={17}/></Link></div>
    <div className={styles.studioVisual} role="img" aria-label="Illustrative HYMN Studio laptop preview with studio photography, artwork, catalogue and upload tools">
      <div className={styles.laptop}><div className={styles.tablet}><div className={styles.screen}>
        <aside className={styles.previewSidebar}><img src="/assets/hymn-music-logo-white.png" alt="" width={40} height={14}/><LayoutDashboard size={16}/><Music2 size={16}/><BarChart3 size={16}/><Headphones size={16}/></aside>
        <div className={styles.previewMain}>
          <div className={styles.previewTop}><span>YOUR CREATIVE WORKSPACE</span><span className={styles.previewAvatar}>H</span></div>
          <div className={styles.previewHero}><img src="/assets/services/artist-studio.webp" alt="" width={768} height={512} loading="lazy"/><div><small>CREATE SOMETHING THAT LASTS</small><h3>Your sound.<br/>Your next chapter.</h3><span>From the first idea to your next release.</span><span className={styles.previewHeroLink}>Make your next move <ArrowRight size={12}/></span></div></div>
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
