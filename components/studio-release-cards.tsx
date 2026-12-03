"use client";

import { useState } from 'react';
import Link from 'next/link';
import { WorkspaceEmptyState } from './workspace-empty-state';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { ReleaseSummaryCard } from './release-summary-card';
import { getReleasePortalAction } from '@/lib/release-portal';
import type { Release } from '@/lib/types';
import styles from './studio-release-cards.module.css';

export function StudioReleaseCards({ releases }: { releases: Release[] }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const terms = search.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = releases.filter(release => terms.every(term => `${release.releaseTitle || release.trackName || ''} ${release.artistName} ${release.status} ${release.upcCode || ''}`.toLocaleLowerCase().includes(term)));
  const lastPage = Math.max(0, Math.ceil(matches.length / 10) - 1);
  const current = Math.min(page, lastPage);
  return <div>
    <div className={styles.toolbar}><label><Search size={16} aria-hidden="true"/><input aria-label="Search releases" placeholder="Search releases" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }}/></label><span role="status">{matches.length} releases</span></div>
    {matches.length ? <div className={`release-library-grid ${styles.grid}`}>{matches.slice(current * 10, current * 10 + 10).map(release => {
      const action = getReleasePortalAction(release);
      return <ReleaseSummaryCard key={release.id} release={release} href={release.status === 'draft' ? `/distribution/start?edit=${release.id}` : action.href} actionLabel={action.label} compact/>;
    })}</div> : <WorkspaceEmptyState kind={search ? 'search' : 'releases'} title={search ? 'No matching releases' : 'Build your catalogue.'} description={search ? 'Try another title, artist or release status.' : 'Bring your artwork and master. Keep every release, draft and delivery together.'} actions={search ? <button type="button" className="btn-outline" onClick={() => { setSearch(''); setPage(0); }}>Clear search</button> : <Link className="btn-primary" href="/distribution/start">Create a release</Link>}/>}
    {matches.length > 10 ? <nav className={styles.pagination} aria-label="Release pages"><span>{current * 10 + 1}–{Math.min((current + 1) * 10, matches.length)} of {matches.length}</span><button aria-label="Previous release page" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></button><button aria-label="Next release page" disabled={current === lastPage} onClick={() => setPage(current + 1)}><ChevronRight size={16}/></button></nav> : null}
  </div>;
}
