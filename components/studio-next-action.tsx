'use client';
import Link from 'next/link';
import type { Release } from '@/lib/types';
import { getReleasePortalStage } from '@/lib/release-portal';
import s from './studio-next-action.module.css';

export function StudioNextAction({releases}:{releases:Release[]}){
  const newest=[...releases].sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime());
  const correction=newest.find(r=>getReleasePortalStage(r)==='changes_requested');
  const draft=newest.find(r=>getReleasePortalStage(r)==='draft');
  const release=correction||draft;
  if(!release)return null;
  const title=release.releaseTitle||release.trackName||'Your next release';
  const checks=[{label:'Audio',done:!!release.audioUrl},{label:'Artwork',done:!!release.artworkUrl},{label:'Metadata',done:(release.draftCompletionPercent||0)>=100}];
  const next=checks.find(c=>!c.done);
  return <section className={s.card} aria-label="Your next action"><div><span className={s.eyebrow}>{correction?'FEEDBACK READY':'PICK UP WHERE YOU LEFT OFF'}</span><h2>{correction?'A small correction. One step closer.':next?`${title} needs ${next.label.toLowerCase()}.`:`${title} is ready for your review.`}</h2><p>{correction?'Read the review notes and update this release before resubmitting.':`Your draft is saved. ${next?'Continue with the remaining details.':'Check your details and submission requirements.'}`}</p>{!correction&&<ul>{checks.map(c=><li key={c.label} data-done={c.done}><span aria-hidden="true">{c.done?'✓':'○'}</span>{c.label}<span className={s.sr}>{c.done?' complete':' remaining'}</span></li>)}</ul>}</div><Link href={correction?`/dashboard/releases/${release.id}`:`/distribution/start?resume=${release.id}`} data-conversion-service="distribution">{correction?'Review corrections':next?`Continue ${next.label.toLowerCase()}`:'Review my release'}<span aria-hidden="true">→</span></Link></section>;
}
