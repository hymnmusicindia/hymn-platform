import Link from 'next/link';
import type { BundleService } from '@/lib/service-bundles';
import styles from './bundle-builder.module.css';

export function AdjacentServices({purchased}:{purchased:BundleService}) {
  const offers=[
    {id:'mixing' as const,title:'Finish your sound',detail:'Choose an engineer. Bulk Studio savings start at 3 tracks.',label:'Compare engineers'},
    {id:'distribution' as const,title:'Release your finished song',detail:purchased==='beat'?'Prepare a beat-linked single for ₹120, or compare standalone distribution from ₹99. Optional extras cost separately.':'Prepare your master, artwork and credits. Standard distribution starts at ₹99.',label:'Plan my release'},
    {id:'curation' as const,title:'Give your track a review',detail:'HYMN editorial review is ₹50 per track. Placement and streams are not guaranteed.',label:'Explore playlist reviews'},
    {id:'beat' as const,title:'Start your next record',detail:'Find another sound. Save 5–10% when buying 3–20 different non-exclusive beats.',label:'Find beats'},
  ].filter(offer=>offer.id!==purchased);
  return <section className={styles.adjacent} aria-label="Optional next services"><h3>Your next step, when you’re ready</h3><p>Optional services. Each has a separate price and checkout.</p><div className={styles.adjacentGrid}>{offers.map(offer=><article key={offer.id}><h4>{offer.title}</h4><p>{offer.detail}</p><Link className={styles.secondary} href={`/bundles?service=${offer.id}`}>{offer.label}</Link></article>)}</div></section>;
}
