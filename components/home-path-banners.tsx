import { CoverArt } from "@/components/cover-art";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HomeBeatCarousel } from "@/components/home-beat-carousel";
import { MusicLifecycleBanner } from "@/components/music-lifecycle-banner";
import { HomeProducerInvitation } from "@/components/home-producer-invitation";
import type { getPublicHomePreview } from "@/lib/public-home-data";
import type { buildBeatStorefront } from "@/lib/beat-store";
import { homeReleaseRows } from "@/lib/home-release-variety";

const storeLogos = [
  { name: "Spotify", src: "/assets/store-logos/wordmark-spotify.png", className: "h-8 w-auto" },
  { name: "Apple Music", src: "/assets/store-logos/wordmark-apple.png", className: "h-7 w-auto" },
  { name: "YouTube Music", src: "/assets/store-logos/wordmark-youtube.png", className: "h-7 w-auto" },
  { name: "Amazon Music", src: "/assets/store-logos/wordmark-amazon.png", className: "h-8 w-auto" },
  { name: "Gaana", src: "/assets/store-logos/wordmark-gaana.png", className: "h-8 w-auto" },
  { name: "TikTok", src: "/assets/store-logos/wordmark-tiktok.png", className: "h-7 w-auto" },
  { name: "Instagram", src: "/assets/store-logos/instagram.png", className: "h-8 w-auto" },
  { name: "Facebook", src: "/assets/store-logos/wordmark-facebook.png", className: "h-7 w-auto" },
  { name: "Pandora", src: "/assets/store-logos/wordmark-pandora.png", className: "h-7 w-auto" },
  { name: "Deezer", src: "/assets/store-logos/wordmark-deezer.png", className: "h-8 w-auto" },
  { name: "TIDAL", src: "/assets/store-logos/wordmark-tidal.png", className: "h-7 w-auto" },
  { name: "SoundCloud", src: "/assets/store-logos/wordmark-soundcloud.png", className: "h-7 w-auto" },
  { name: "Boomplay", src: "/assets/store-logos/wordmark-boomplay.png", className: "h-12 w-auto scale-125" },
  { name: "Anghami", src: "/assets/store-logos/wordmark-anghami.png", className: "h-8 w-auto" },
  { name: "JioSaavn", src: "/assets/store-logos/wordmark-jiosaavn.png", className: "h-8 w-auto" }
] as const;




export function buildHomePathBanners({featuredReleases,catalog,signedIn=false}:{featuredReleases:Awaited<ReturnType<typeof getPublicHomePreview>>["featuredReleases"];catalog:ReturnType<typeof buildBeatStorefront>["catalog"];signedIn?:boolean}) {
  const homepageShowcaseReleases = [...new Map(featuredReleases.map(release => [release.id, release])).values()];
  const showcaseRows = homeReleaseRows(homepageShowcaseReleases).map((source, rowIndex) => {
    return {
      direction: rowIndex === 1 ? 'right' : 'left',
      uniqueCount: source.length,
      items: Array.from({ length: source.length * Math.ceil(8 / source.length) }, (_, index) => source[index % source.length])
    };
  });
  return {
    platforms: (<section className="landing-platforms home-platform-editorial shell" aria-labelledby="home-platform-title">
      <h2 id="home-platform-title">Release to the platforms <span>your listeners use.</span></h2>
      <div className="home-platform-carousel" aria-hidden="true">{[0, 1, 2].map(column => {
        const logos = storeLogos.filter((_, index) => index % 3 === column);
        return <div className="home-platform-column" key={column}><div className="home-platform-track">{[0, 1].map(copy => <div className="home-platform-logo-set" key={copy}>{logos.map(item => <div key={item.name}><Image src={item.src} alt="" width={144} height={48} className={`distribution-store-logo${item.name === "YouTube Music" || item.name === "Boomplay" || item.name === "JioSaavn" ? " home-platform-logo-detailed" : ""}`} /></div>)}</div>)}</div></div>;
      })}</div>
      <p className="sr-only">Available on {storeLogos.map(item => item.name).join(", ")}.</p>
    </section>),
    releases: (<section id="released" className="landing-releases home-release-editorial shell">
        <div className="home-release-stage force-dark">
          <div className="home-release-layout">
            <div className="home-release-copy">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-white/50">#releasedonhymn</p>
              <h2 className="home-release-title">
                Independent music.<br />Released with<br /><span>HYMN.</span>
              </h2>
              <p className="mt-6 max-w-md text-sm font-medium leading-7 sm:text-base" style={{ color: "#d4d4d8" }}>
                Explore tracks from independent artists who released through HYMN. When your music is ready, you can submit yours too.
              </p>
              <Link prefetch={false} href={signedIn ? "/distribution/start" : "/login?mode=signup"} className="home-editorial-link">
                Start your release
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="home-release-showcase-viewport relative grid min-w-0 gap-4 overflow-hidden">
              {!homepageShowcaseReleases.length ? <p className="py-12 text-center text-sm" style={{ color: "#d4d4d8" }}>Released music will appear here soon.</p> : null}
              {showcaseRows.map((row, rowIndex) => (
                <div key={rowIndex} className="home-release-showcase-row overflow-hidden" aria-label={`Live releases, row ${rowIndex + 1}`}>
                  <div className={`home-release-showcase-track home-release-showcase-track-${row.direction}`}>
                    {[...row.items, ...row.items].map((release, index) => (
                      <article key={`${rowIndex}-${release.id}-${index}`} data-release-id={release.id} data-release-artist={release.artistName} aria-hidden={index >= row.uniqueCount ? true : undefined} className="group relative w-[140px] shrink-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.06] shadow-[0_18px_60px_rgba(0,0,0,0.32)] sm:w-[170px]">
                        <div className="aspect-square overflow-hidden">
                          <CoverArt src={release.artworkUrl} previewWidth={192} width={135} height={135} alt={`${release.title} artwork`} loading={index < Math.min(row.uniqueCount, 6) ? "eager" : "lazy"} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                        </div>
                        <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent_0%,rgba(0,0,0,0.58)_30%,rgba(0,0,0,0.94)_100%)] px-3 pb-3 pt-12 text-white">
                          <p className="line-clamp-1 text-xs font-extrabold uppercase tracking-[-0.02em] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">{release.title}</p>
                          <p className="line-clamp-1 text-[11px] font-semibold text-white/[0.82] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">{release.artistName}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>),
    beats: (<section id="beats" className="landing-beats shell py-10">
        <div className="landing-section-heading"><div><p className="landing-eyebrow">Beatstore</p><h2>Find a beat for the song you have in mind.</h2></div><Link prefetch={false} href="/beat-store">Browse all beats <ArrowRight size={16}/></Link></div>
        <HomeBeatCarousel beats={catalog.slice(0, 12)}/>
      </section>),
    journey: <div id="journey" className="landing-banner landing-journey"><MusicLifecycleBanner compact={!signedIn} /></div>,
    producers: <div id="producers" className="landing-banner landing-producers"><HomeProducerInvitation /></div>,
    studio: <section className="home-path-studio home-studio-editorial"><div><p className="landing-eyebrow">Mixing / Mastering</p><h2>Get your recording<br />ready for release.</h2><p>Work with a mixing or mastering engineer to prepare your recorded track for release.</p><Link prefetch={false} href="/studio">Explore studio services <ArrowRight size={16}/></Link></div><Image src="/hymn-music-recording-studio-mixing-console.jpg" alt="Professional recording studio and mixing console" width={1400} height={900} className="home-path-studio-image" /></section>
  };
}
