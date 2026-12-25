import type { Release } from './types';
import { getReleasePortalStage } from './release-portal';

const time = (value?: string | null) => {const parsed=Date.parse(value || '');return Number.isFinite(parsed)?parsed:0;};
export function studioHighlight(releases: Release[]) {
  const review = releases.filter(release=>getReleasePortalStage(release)==='review').sort((a,b)=>time(b.submittedAt||b.lastEditedAt||b.createdAt)-time(a.submittedAt||a.lastEditedAt||a.createdAt)||b.id-a.id);
  if(review.length) return {release:review[0],kind:'review' as const};
  const live = releases.filter(release=>getReleasePortalStage(release)==='released').sort((a,b)=>time(b.liveAt||b.distributedAt||b.releaseDate||b.createdAt)-time(a.liveAt||a.distributedAt||a.releaseDate||a.createdAt)||b.id-a.id);
  return live.length?{release:live[0],kind:'released' as const}:null;
}

export function arConsultationHref(release?: Release | null) {
  const query = new URLSearchParams({intent:'artist-development',utm_source:'hymn-studio'});
  if(release) query.set('track',(release.releaseTitle||release.trackName||'Untitled release').slice(0,160));
  return '/consultation?'+query.toString();
}
