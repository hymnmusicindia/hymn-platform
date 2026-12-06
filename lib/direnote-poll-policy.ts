import type { Prisma } from '@prisma/client';

/** Keep the provider's limited hourly allowance available for changing releases. */
export function direNotePollDueWhere(now = Date.now()): Prisma.DistributionSubmissionAttemptWhereInput {
  const before = (minutes: number) => ({ lastCheckedAt: { lte: new Date(now - minutes * 60_000) } });
  return { OR: [
    { lastCheckedAt: null },
    { providerStatus: 'live', release: { status: 'LIVE' }, ...before(360) },
    { providerStatus: { in: ['rejected', 'taken_down'] }, ...before(360) },
    { providerStatus: 'changes_required', ...before(60) },
    { providerStatus: { in: ['processing', 'queued'] }, upc: null, ...before(60) },
    { AND: [
      { OR: [{ providerStatus: null }, { providerStatus: { notIn: ['live', 'rejected', 'taken_down', 'changes_required'] } }, { providerStatus: 'live', release: { status: { not: 'LIVE' } } }] },
      { OR: [{ upc: { not: null } }, { providerStatus: null }, { providerStatus: { notIn: ['processing', 'queued'] } }] },
      before(15)
    ] }
  ] };
}
