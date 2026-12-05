"use client";
import type { CSSProperties } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, AudioLines, Globe2, Headphones, ListMusic, Play, Pause, Disc3, UserRound } from 'lucide-react';
import { CoverArt } from './cover-art';
import { homePlaylists } from '@/lib/home-playlists';
import { useShowcaseRotation } from './use-showcase-rotation';
import styles from './visitor-release-hero.module.css';
type ShowcaseRelease = { id: number; title: string; artistName: string; artworkUrl: string };
type ShowcaseBeat = { id: number; title: string; coverImage: string; producerName: string };
const slides = [
  { name: 'Distribution', title: 'Release your track.', promise: 'Worldwide.', copy: 'Your sound. On the platforms your listeners love.', action: 'Start a release', href: '/distribution/start', secondary: 'View pricing', secondaryHref: '/pricing', Icon: Globe2 },
  { name: 'Your sound', title: 'Find your sound.', promise: 'Make it release-ready.', copy: 'Discover independent beats. Work with a mixing or mastering engineer. Bring your recording together.', action: 'Browse beats', href: '/beat-store', secondary: 'Explore studio services', secondaryHref: '/studio', Icon: AudioLines },
  { name: 'Discovery', title: 'Your music.', promise: 'Its next introduction.', copy: 'Explore playlists, get personal feedback and find a useful next step for your track.', action: 'Explore playlist reviews', href: '/login?next=%2Fdashboard%2Fplaylists', secondary: 'Explore all playlists', secondaryHref: '/playlists', Icon: ListMusic },
  { name: 'Creators', title: 'Work with HYMN.', promise: 'Make room to grow.', copy: 'Sell your beats, deliver your best mixes or discover new artists. Build your presence with tools that take care of the details.', action: 'Explore creator roles', href: '#creator-invitation', secondary: 'Open my beat store', secondaryHref: '/producer-onboarding', Icon: Headphones }
] as const;
export function VisitorReleaseHero({ releases, beats = [], liveTrackCount, artistAvatars = [] }: { releases: ShowcaseRelease[]; beats?: ShowcaseBeat[]; liveTrackCount?: number | null; artistAvatars?: string[] }) {
  const { root, index: active, select, paused, tapped, togglePause, handlers } = useShowcaseRotation(slides.length, 8000);
  const slide = slides[active];
  const releaseCovers = releases.slice(0, 12).map(item=>({title:item.title,artist:item.artistName,cover:item.artworkUrl,href:'#released'}));
  const beatCovers = beats.slice(0, 5).map(item=>({title:item.title,artist:item.producerName,cover:item.coverImage,href:'/beat-store'}));
  const playlistCovers = homePlaylists.map(item=>({title:item.title,artist:'Curated by HYMN',cover:item.cover,href:item.href}));
  const soundCovers = beatCovers.length ? beatCovers : releaseCovers;
  const backgrounds = [releases[0]?.artworkUrl || '/images/home-hero-1280.webp', beats[0]?.coverImage || '/home-studio.jpg', homePlaylists[0].cover, '/home-studio.jpg'];
  return <section ref={root} tabIndex={0} {...handlers} className={`landing-hero force-dark ${styles.hero}`} aria-label="Discover HYMN" aria-describedby="hero-rotation-help" aria-roledescription="carousel" data-hero-slide={active} data-rotation-paused={paused}>
    <span id="hero-rotation-help" className={styles.srOnly}>Slides advance every eight seconds. Choose a service below, use the arrow keys, or pause the slideshow. Automatic rotation pauses while using the keyboard, when off screen, and when reduced motion is enabled.</span>
    <div className={styles.backdrops} aria-hidden="true">{backgrounds.map((src,index)=><div key={index} className={styles.backdrop} data-active={active===index}><CoverArt src={src} alt="" previewWidth={960} width={1200} height={800} loading={index===0?'eager':'lazy'}/></div>)}</div>
    <div className={styles.layout} aria-live={paused?'polite':'off'} aria-atomic="true">
      <div className={styles.copy} key={`copy-${active}`}>
        <h1 id="visitor-hero-title">{slide.title}<br/><span className="home-hero-promise">{slide.promise}</span></h1>
        <p>{slide.copy}</p>
        <div className={styles.actions}><Link href={slide.href} className={styles.primary}>{slide.action}<ArrowRight size={15}/></Link><Link href={slide.secondaryHref} className={styles.secondary}>{slide.secondary}<ArrowRight size={15}/></Link></div>
      </div>
      <div className={styles.visual} key={`visual-${active}`}>
        {active===0 && <div className={styles.releaseScene} data-hero-visual="releases">
          <div className={styles.globeStage}>
            <div className={styles.worldHeading}>
            <div className={styles.liveHeading}><span><i/> {liveTrackCount != null ? <><strong>{liveTrackCount.toLocaleString('en-IN')}</strong> tracks live with HYMN</> : 'Live with HYMN'}</span><a className={styles.artistLink} href="#released"><span className={styles.artistAvatars} aria-hidden="true">{Array.from({length:4},(_,index)=><span className={styles.artistAvatar} key={index}><UserRound size={15}/>{artistAvatars[index] && <Image unoptimized src={artistAvatars[index]} alt="" width={22} height={22} loading="eager" decoding="async" referrerPolicy="no-referrer" onError={event=>{event.currentTarget.style.display='none';}}/>}</span>)}</span>Meet the artists <ArrowRight size={13}/></a></div>
            </div>
            <div className={styles.worldTitle} aria-hidden="true"><span>Your music.</span><strong>Worldwide.</strong></div>
            <div className={styles.earth}><Image src="/assets/home/earth-silver-v1.webp" alt="Earth, representing worldwide music distribution" width={768} height={768} priority/></div>
          </div>
        </div>}
        {active===1 && <div className={styles.beatScene} data-hero-visual="beats">
          {[0,1].map(row=>{
            const rowCovers = soundCovers.length ? Array.from({length:Math.max(soundCovers.length,6)},(_,index)=>soundCovers[(index+row*2)%soundCovers.length]) : [];
            return <div className={styles.beatWindow} key={row} data-beat-row={row}>
              <div className={styles.beatTrack}>{[false,true].map(duplicate=><div className={styles.beatSet} key={String(duplicate)} aria-hidden={duplicate||undefined}>{rowCovers.map((item,index)=><Link key={`${item.title}-${index}`} href="/beat-store" tabIndex={duplicate?-1:undefined} className={styles.beatCard} aria-label={`Explore ${item.title} by ${item.artist}`}><CoverArt src={item.cover} alt={duplicate?'':item.title} width={180} height={180} previewWidth={240}/><div><span><strong>{item.title}</strong><small>{item.artist}</small></span><span className={styles.playIcon}><Play size={12}/></span></div></Link>)}</div>)}</div>
            </div>;
          })}
        </div>}
        {active===2 && <div className={styles.playlistScene} data-hero-visual="playlists">
          <div className={styles.playlistBundle}>{playlistCovers.map((item,index)=><a key={item.title} href={item.href} target="_blank" rel="noreferrer" aria-label={`Listen to ${item.title} on Spotify`} style={{'--card':index} as CSSProperties}><CoverArt src={item.cover} alt={item.title} width={320} height={320} previewWidth={400}/><span><strong>{item.title}</strong><Play size={14}/></span></a>)}</div>
          <Link className={styles.explorePlaylists} href="/playlists">Explore all playlists <ArrowRight size={16}/></Link>
          <small className={styles.note}>A review does not guarantee playlist placement or streams.</small>
        </div>}
        {active===3 && <div className={styles.creatorScene} data-hero-visual="creators">
          <div className={styles.creatorManifesto}><strong>Your next<br/><em>opportunity.</em></strong><div className={styles.creatorSignal} aria-hidden="true">{[15,25,39,28,51,67,44,75,91,65,100,84,113,96,125,108,142].map((height,index)=><i key={index} style={{'--bar':`${height}px`,'--delay':`${index*.05}s`} as CSSProperties}/>)}</div></div>
          <div className={styles.creatorPaths}>
            <Link href="/producer-onboarding"><Disc3 size={23}/><span><strong>Sell your beats</strong><small>Your store. Licences &amp; private delivery.</small></span><ArrowRight size={18}/></Link>
            <Link href="/join/engineer"><AudioLines size={23}/><span><strong>Build your studio presence</strong><small>Your portfolio. Projects &amp; revisions.</small></span><ArrowRight size={18}/></Link>
            <Link href="/join/curator"><ListMusic size={23}/><span><strong>Discover your next artist</strong><small>Your playlists. Your editorial choice.</small></span><ArrowRight size={18}/></Link>
          </div>
        </div>}
      </div>
    </div>
    <div className={styles.controls}><div className={styles.dots} role="group" aria-label="Choose a HYMN feature">{slides.map((item,index)=><button key={item.name} type="button" aria-label={`Show ${item.name} slide`} aria-current={active===index?'true':undefined} onClick={()=>select(index)}><span/>{item.name}</button>)}</div><button type="button" className={styles.rotationToggle} onClick={togglePause} aria-label={tapped ? 'Resume slideshow' : 'Pause slideshow'}>{tapped ? <Play size={14}/> : <Pause size={14}/>}</button></div>
  </section>;
}
