import { publicFirstReleaseOfferAvailable } from '@/lib/first-release-public';
import { DetailPeek } from './detail-peek';
import { GrowthPlanner } from './growth-planner';
import Link from 'next/link';
import { ArrowRight, FileCheck2, Headphones, Radio, ShieldCheck } from 'lucide-react';
import { getPublicHomePreview } from '@/lib/public-home-data';
import { buildHomePathBanners } from '@/components/home-path-banners';
import { HomeReviewsCarousel } from '@/components/home-reviews-carousel';
import styles from './public-entry-experience.module.css';

export async function PublicEntryHero({eyebrow,title,description,partnership=false}:{eyebrow:string;title:string;description:string;partnership?:boolean}){
 const enabled = !partnership && await publicFirstReleaseOfferAvailable();
 return <header className={styles.hero}>
  <div className={styles.heroImage}><picture><source media="(max-width:640px)" srcSet="/images/hymn-live-music-performance-640.webp"/><img src="/images/hymn-live-music-performance-1280.webp" alt="An artist performing for a live music audience" fetchPriority="high"/></picture></div>
  <div className={styles.copy}><p className={styles.eyebrow}>{eyebrow}</p><h1>{title}</h1><p className={styles.description}>{description}</p><div className={styles.actions}><Link href={partnership?'#partnership-enquiry':enabled?'/first-release':'/distribution/start'} className={styles.primary}>{partnership?'Let’s build together':'Start my first release'}<ArrowRight size={18}/></Link><Link href={partnership?'/services':'#released'} className={styles.secondary}>{partnership?'Explore HYMN services':'Meet the music'}<ArrowRight size={16}/></Link></div><div className={styles.promise}><ShieldCheck size={17}/><span>{partnership?'For labels, collectives, managers and creators.':enabled?'First single base distribution fee: FREE. Eligibility applies; optional extras cost separately.':'Worldwide distribution. Clear pricing, rights and release tracking.'}</span></div></div>
 </header>;
}

export async function PublicEntryProof({offer=true}:{offer?:boolean}){
 const enabled = offer && await publicFirstReleaseOfferAvailable();
 const {featuredReleases,featuredReviews}=await getPublicHomePreview();
 const banners=buildHomePathBanners({featuredReleases,catalog:[]});
 return <div className={`hymn-landing ${styles.proof}`}>
  {featuredReleases.length>0?banners.releases:null}
  {banners.platforms}
  <section className={styles.assurance} aria-label="A clearer release experience">{[
   {Icon:FileCheck2,title:'Release tracking',summary:'Your files. Your progress. One place.',body:'Prepare your audio, artwork and credits, respond to review requests and follow delivery updates in your workspace.'},
   {Icon:ShieldCheck,title:'Clear terms',summary:'Know the cost before you commit.',body:'Review fees, rights and royalty terms before submitting. Royalty balances follow the applicable agreement and matched statements.'},
   {Icon:Headphones,title:'Human support',summary:'A useful next step when you need it.',body:'Find release guidance, answers and a way to contact HYMN when you need support.'}
  ].map(({Icon,title,summary,body})=><article key={title}><Icon size={24}/><h3>{title}</h3><p>{summary}</p><DetailPeek title={title} label="Learn more" eyebrow="THE HYMN EXPERIENCE"><p>{body}</p></DetailPeek></article>)}</section>
  <HomeReviewsCarousel reviews={featuredReviews} compact/>
  {offer?<GrowthPlanner/>:null}
  {enabled?<section className={styles.offer}><div><p className={styles.eyebrow}><Radio size={15}/> YOUR FIRST CHAPTER</p><h2>Your first release.<br/>Base fee? <span>FREE.</span></h2><p>Your first single’s base distribution fee is on us for eligible artists. Optional services and extras are priced separately. Check eligibility and current terms before claiming.</p></div><Link href="/first-release" className={styles.primary}>Check my free release <ArrowRight size={18}/></Link></section>:null}
 </div>;
}
