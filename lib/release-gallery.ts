import type { Release } from './types';
import { effectiveReleaseStatus } from './release-status-presentation';
import { getReleasePortalStage } from './release-portal';

/** Deleting from the library archives the record; it never requests a takedown. */
export function canRemoveLibraryRelease(release: Pick<Release, 'status' | 'direNoteStatus' | 'metadata' | 'liveAt'>) {
  return ['draft', 'rejected', 'changes_requested', 'distributor_changes_required'].includes(effectiveReleaseStatus(release.status, release.direNoteStatus, release.metadata))
    && !['live', 'partially_live', 'scheduled', 'submitting_to_distributor', 'processing', 'distributor_processing'].includes(release.status.toLowerCase())
    && !['live', 'partially_live', 'distributed', 'delivered', 'scheduled', 'processing', 'distributor_processing'].includes(String(release.direNoteStatus || '').trim().toLowerCase())
    && !release.liveAt;
}

export function showReleaseSuggestions(releases: Release[]) {
  return releases.filter(release => ['released', 'partially_live'].includes(getReleasePortalStage(release))).length <= 2;
}

export function recentlyEditedReleaseFirst(a: Release, b: Release) {
  const timestamp = (release: Release) => [release.lastEditedAt, release.draftVersion, release.createdAt].map(value => Date.parse(value || '')).find(Number.isFinite) ?? 0;
  return timestamp(b) - timestamp(a) || b.id - a.id;
}

// Original HYMN encouragement. No invented artist statistics or attributed quotes.
export const releaseEncouragement = [
  { title: 'The next one could be the one.', copy: 'Make the song. Give it a home. Leave room for what comes next.' },
  { title: 'A catalogue starts with a single.', copy: 'You do not need a whole album to begin your next chapter.' },
  { title: 'Someone has not heard your sound yet.', copy: 'Give them somewhere to find it.' },
  { title: 'Keep a little room for the unexpected.', copy: 'The track you almost kept to yourself might become someone’s favourite.' },
  { title: 'Make music at your own pace.', copy: 'A steady creative practice matters more than a deadline you cannot sustain.' },
];
