import Image from 'next/image';
import styles from './distribution-store-slider.module.css';

const stores = [
  ['Spotify','spotify'], ['Apple Music','apple'], ['YouTube Music','youtube'],
  ['Amazon Music','amazon'], ['JioSaavn','jiosaavn'], ['Deezer','deezer'],
  ['TIDAL','tidal'], ['SoundCloud','soundcloud'], ['Pandora','pandora'],
  ['Anghami','anghami'], ['Boomplay','boomplay'], ['Gaana','gaana'],
  ['Instagram','instagram'], ['Facebook','facebook'], ['TikTok','tiktok']
] as const;

export function DistributionStoreSlider() {
  return <section className={styles.section} aria-label="Music distribution destinations">
    <div className={styles.intro}><h2>Distribute to</h2><p>Where your listeners already are.</p></div>
    <div className={styles.window} tabIndex={0} role="region" aria-label="Streaming and social platforms">
      <div className={styles.track}>{[false,true].map(duplicate=><div key={String(duplicate)} className={styles.set} role={duplicate?undefined:'list'} aria-hidden={duplicate||undefined}>{stores.map(([name,file])=><span key={file} className={styles.logo} role={duplicate?undefined:'listitem'}><Image src={`/assets/store-logos/wordmark-${file}.png`} alt={duplicate?'':name} width={154} height={42} loading="lazy"/></span>)}</div>)}</div>
    </div>
  </section>;
}
