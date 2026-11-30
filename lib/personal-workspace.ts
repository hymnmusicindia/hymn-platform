import 'server-only';
import { prisma } from './prisma';
import { type CareerAction, type CareerEvent, type CareerRecord, sortCareerActions } from './personal-workspace-policy';

/** Each source is independently scoped and bounded. Missing sources never become zero activity. */
export async function personalWorkspace(userId: number, from: Date, to: Date) {
  const owned = { archivedAt: null, OR: [{ ownerUserId: userId }, { ownerUserId: null, userId, releaseSource: { not: 'ADMIN_MANUAL' as const } }] };
  const results = await Promise.allSettled([
    prisma.release.findMany({ where: owned, orderBy: { updatedAt: 'desc' }, take: 101, select: { id: true, title: true, status: true, releaseDate: true, draftCompletionPercent: true } }),
    prisma.studioServiceOrder.findMany({ where: { OR: [{ customerId: userId }, { engineerParty: { claimedByUserId: userId } }] }, orderBy: { updatedAt: 'desc' }, take: 101, select: { publicId: true, customerId: true, projectTitle: true, status: true, deliveryDueAt: true, autoCompleteAt: true } }),
    prisma.playlistReviewRequest.findMany({ where: { OR: [{ customerId: userId }, { listing: { ownerId: userId } }] }, orderBy: { updatedAt: 'desc' }, take: 101, select: { id: true, customerId: true, trackTitle: true, status: true, dueAt: true, reviewedAt: true, listing: { select: { name: true, ownerId: true } }, drafts: { where: { actorId: userId }, select: { id: true }, take: 1 } } }),
    prisma.beat.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take: 101, select: { id: true, title: true, status: true, enabled: true } }),
    prisma.artistCard.findMany({ where: { userId, archivedAt: null }, take: 101, select: { id: true, artistName: true, spotifyProfileUrl: true, appleMusicProfileUrl: true } }),
    prisma.release.findMany({ where: { ...owned, releaseDate: { gte: from, lt: to } }, orderBy: { releaseDate: 'asc' }, take: 201, select: { id: true, title: true, status: true, releaseDate: true } }),
  ]);
  const names = ['releases','projects','playlist reviews','producer catalogue','artist profiles','release calendar'];
  const incomplete = results.flatMap((result,index) => result.status === 'rejected' ? [names[index]] : []);
  const values = results.map(result => result.status === 'fulfilled' ? result.value : []);
  // Preserve Prisma's exact per-source types after independently reporting failures.
  const releases = results[0].status === 'fulfilled' ? results[0].value : [];
  const projects = results[1].status === 'fulfilled' ? results[1].value : [];
  const reviews = results[2].status === 'fulfilled' ? results[2].value : [];
  const beats = results[3].status === 'fulfilled' ? results[3].value : [];
  const artists = results[4].status === 'fulfilled' ? results[4].value : [];
  const scheduled = results[5].status === 'fulfilled' ? results[5].value : [];
  const actions: CareerAction[] = [], events: CareerEvent[] = [], records: CareerRecord[] = [];
  for (const row of releases.slice(0,100)) {
    const href = `/dashboard/releases/${row.id}`, title = row.title || 'Untitled release';
    records.push({ id: `release-${row.id}`, title, detail: row.status.replaceAll('_',' '), kind: 'Release', href });
    if (['CHANGES_REQUESTED','REJECTED','FAILED'].includes(row.status)) actions.push({ id: `release-${row.id}`, title: `Review ${title}`, reason: 'The release needs attention. Open the actual review and correction requirements.', urgency: 'attention', href });
    else if (row.status === 'DRAFT') actions.push({ id: `release-${row.id}`, title: `Continue ${title}`, reason: 'This is a saved draft; it has not been submitted for distribution.', urgency: 'continue', href: `/distribution/start?edit=${row.id}` });
  }
  for (const row of scheduled.slice(0,200)) if (row.releaseDate) events.push({ id: `release-${row.id}`, title: row.title || 'Untitled release', at: row.releaseDate.toISOString(), allDay: true, kind: 'release', status: row.status, href: `/dashboard/releases/${row.id}` });
  for (const row of projects.slice(0,100)) {
    const href = `/studio/orders/${row.publicId}`;
    records.push({ id: `project-${row.publicId}`, title: row.projectTitle, detail: row.status.replaceAll('_',' '), kind: 'Project', href });
    const active = !['COMPLETED','CANCELLED','REFUNDED','EXPIRED'].includes(row.status);
    const due = row.status === 'DELIVERED' ? row.autoCompleteAt : row.deliveryDueAt;
    if (active && due && due >= from && due < to) events.push({ id: `project-${row.publicId}`, title: row.projectTitle, at: due.toISOString(), allDay: false, kind: 'project', status: row.status === 'DELIVERED' ? 'DELIVERY_REVIEW_DEADLINE' : row.status, href });
    if (row.customerId === userId && ['DELIVERED','AWAITING_SOURCE_FILES'].includes(row.status) || row.customerId !== userId && ['AWAITING_ENGINEER_ACCEPTANCE','REVISION_REQUESTED'].includes(row.status)) actions.push({ id: `project-${row.publicId}`, title: row.projectTitle, reason: row.status === 'DELIVERED' ? 'Delivery is ready. Listen before approving or requesting an eligible revision.' : row.status === 'AWAITING_SOURCE_FILES' ? 'Your engineer is waiting for source files.' : row.status === 'REVISION_REQUESTED' ? 'The customer requested a revision. Check their actual feedback.' : 'A project is waiting for your response.', urgency: 'attention', href, dueAt: due?.toISOString() });
  }
  for (const row of reviews.slice(0,100)) {
    const curator = row.listing.ownerId === userId, href = `/dashboard/playlists?reviewView=${curator ? 'curator' : 'submissions'}&reviewId=${row.id}`;
    records.push({ id: `review-${row.id}`, title: row.trackTitle, detail: row.listing.name, kind: curator ? 'Review queue' : 'Playlist submission', href });
    if (row.status === 'IN_REVIEW' && row.dueAt) {
      if (row.dueAt >= from && row.dueAt < to) events.push({ id: `review-${row.id}`, title: row.trackTitle, at: row.dueAt.toISOString(), allDay: false, kind: 'review', status: curator ? 'FEEDBACK_DUE' : 'REVIEW_DEADLINE', href });
      if (curator) actions.push({ id: `review-${row.id}`, title: `${row.drafts.length ? 'Resume' : 'Review'} ${row.trackTitle}`, reason: row.dueAt < new Date() ? 'The deadline passed. Open the queue to check the current request status.' : row.drafts.length ? 'You have a private draft for this request.' : 'Feedback is due for your playlist. Listen before deciding.', urgency: 'attention', href, dueAt: row.dueAt.toISOString() });
    }
  }
  for (const row of beats.slice(0,100)) {
    records.push({ id: `beat-${row.id}`, title: row.title, detail: row.status, kind: 'Your beat', href: '/producer/dashboard?tab=catalog' });
    if (row.status === 'DRAFT') actions.push({ id: `beat-${row.id}`, title: `Prepare ${row.title}`, reason: 'This beat is a draft. Review its assets, metadata and license terms before submitting.', urgency: 'continue', href: '/producer/dashboard?tab=catalog' });
  }
  for (const row of artists.slice(0,100)) if (!row.spotifyProfileUrl && !row.appleMusicProfileUrl) actions.push({ id: `artist-${row.id}`, title: row.artistName, reason: 'Optional: add an existing store profile to help identify your artist. New artists may leave this empty.', urgency: 'optional', href: '/studio?tab=artists' });
  return { events, actions: sortCareerActions(actions).slice(0,30), records, incomplete, limited: values.some((rows,index) => rows.length > (index === 5 ? 200 : 100)), range: { from: from.toISOString(), to: to.toISOString() } };
}
