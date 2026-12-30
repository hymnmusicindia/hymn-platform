"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BarChart3, CheckCircle2, Headphones, LayoutDashboard, Megaphone, Music2, Upload } from "lucide-react";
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
    <div className={styles.studioCopy}><div className={styles.studioBrand}><span className={styles.brandMark}><Music2 size={22}/></span><span>HYMN <strong>STUDIO</strong></span></div><span className={styles.eyebrow}>For producers</span><h2 id="producer-studio-title">Your music business in one place</h2><ul>{studioFeatures.map(({icon: Icon, title, text}, index) => <li key={title}><span className={styles.featureIcon} data-tone={index}><Icon size={25}/></span><div><h3>{title}</h3><p>{text}</p></div></li>)}</ul><Link className={styles.primaryLink} href={beatStoreOnboardingHref(signedIn)}>Learn more <ArrowRight size={17}/></Link></div>
    <div className={styles.studioVisual} role="img" aria-label="Preview of the HYMN producer workspace with catalogue, activity and upload tools"><div className={styles.tablet}><div className={styles.screen}>
      <aside className={styles.previewSidebar}><strong>HYMN</strong><LayoutDashboard size={16}/><Music2 size={16}/><BarChart3 size={16}/><Headphones size={16}/></aside>
      <div className={styles.previewMain}><div className={styles.previewTop}><span>PRODUCER WORKSPACE</span><span className={styles.previewAvatar}>H</span></div><h3>Your sound.<br/>Your next chapter.</h3><p className={styles.previewMuted}>Everything you need to build your beat business.</p><div className={styles.previewMetrics}><span><Music2 size={16}/><strong>Your catalogue</strong><small>Original beats, organised.</small></span><span><BarChart3 size={16}/><strong>Your performance</strong><small>Sales and earnings, together.</small></span></div><div className={styles.previewBanner}><span>Make room for<br/><strong>your next idea.</strong></span><Headphones size={54}/></div><div className={styles.previewActions}><span><Upload size={18}/><strong>Upload a beat</strong><small>Bring your sound to life</small></span><span><Megaphone size={18}/><strong>Build your audience</strong><small>Grow your storefront</small></span></div><span className={styles.previewLabel}>Workspace preview</span></div>
    </div></div><div className={styles.keyboard}/><div className={styles.floatingNote}><span><CheckCircle2 size={16}/></span><div><strong>Your next chapter starts here.</strong><small>Create. Connect. Keep moving.</small></div></div></div>
  </div></section>;
}
