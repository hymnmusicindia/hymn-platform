import { Disc3, Store } from 'lucide-react';
import type { ProducerSetupProfile } from '@/lib/producer-setup';

export type ProducerLaunchBeat = {id:number;title:string;bpm?:number;genre?:string;previewUrl?:string|null;artworkUrl?:string|null};
export function ProducerLaunchPreview({profile,beats}:{profile:ProducerSetupProfile;beats:ProducerLaunchBeat[]}) {
  return <aside className="producer-launch-preview" aria-label="Your store preview">
    <div className="producer-launch-cover">{profile.coverPhotoUrl&&<img src={profile.coverPhotoUrl} alt="Your store cover"/>}<span><Store size={12}/> STORE PREVIEW</span></div>
    <div className="producer-launch-body"><div className="producer-launch-identity">{profile.avatarUrl&&<img src={profile.avatarUrl} alt="Your producer profile"/>}<div><h2>{profile.displayName}</h2><p>{profile.status==='active'?'Approved store':'Private until HYMN approval'} · {beats.length} submitted {beats.length===1?'beat':'beats'}</p></div></div>
      <div className="producer-launch-tracks">{beats.length?beats.map(beat=><article key={beat.id}>{beat.artworkUrl?<img src={beat.artworkUrl} alt=""/>:<Disc3 size={28}/>}<div><strong>{beat.title}</strong><small>{[beat.bpm&&`${beat.bpm} BPM`,beat.genre,'Subject to beat review'].filter(Boolean).join(' · ')}</small>{beat.previewUrl&&<audio aria-label={`Preview ${beat.title}`} controls preload="none" src={beat.previewUrl}/>}</div></article>):<p>Your catalogue will appear here as you add beats.</p>}</div>
    </div>
  </aside>;
}
