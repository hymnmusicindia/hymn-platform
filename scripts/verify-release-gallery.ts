import assert from 'node:assert/strict';
import type { Release } from '../lib/types';
import { canRemoveLibraryRelease, recentlyEditedReleaseFirst, releaseEncouragement } from '../lib/release-gallery';

const release = (id: number, status: Release['status'], draftVersion?: string) => ({ id, status, createdAt: '2026-01-01T00:00:00Z', draftVersion } as Release);
assert.deepEqual([release(1, 'draft', '2026-12-20'), release(3, 'live', '2026-12-18'), release(2, 'rejected', '2026-12-22')].sort(recentlyEditedReleaseFirst).map(item => item.id), [2, 1, 3]);
assert(recentlyEditedReleaseFirst({ ...release(1, 'draft', '2026-12-24'), lastEditedAt: '2026-12-18' }, { ...release(2, 'draft'), lastEditedAt: '2026-12-22' }) > 0, 'Background updates must not replace the last edit timestamp');
assert.equal(canRemoveLibraryRelease(release(1, 'draft')), true);
assert.equal(canRemoveLibraryRelease(release(1, 'rejected')), true);
for (const status of ['live', 'under_review', 'scheduled', 'submitting_to_distributor', 'awaiting_payment'] as const) assert.equal(canRemoveLibraryRelease(release(1, status)), false);
assert.equal(canRemoveLibraryRelease({ ...release(1, 'rejected'), direNoteStatus: 'live' }), false);
assert.equal(canRemoveLibraryRelease({ ...release(1, 'draft'), liveAt: '2026-12-01' }), false);
assert.equal(canRemoveLibraryRelease({ ...release(1, 'rejected'), direNoteStatus: 'processing' }), false);
assert(releaseEncouragement.length >= 5);
assert(releaseEncouragement.every(message => message.title.length > 10 && !/\d|Kendrick/i.test(message.copy + message.title)), 'Encouragement must not invent artist statistics');
console.log('PASS gallery ordering, removal eligibility, live-record protection and original encouragement.');
