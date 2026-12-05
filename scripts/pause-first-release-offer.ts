import { assertProductionDatabaseReady } from '../lib/production-database-safety';
import { setFirstReleaseOfferActive } from '../lib/first-release-admin';
import { prisma } from '../lib/prisma';

// Explicit deployment operation only; never imported by application startup.
async function main() {
  await assertProductionDatabaseReady();
  await setFirstReleaseOfferActive(false, null);
  const offer = await prisma.promotion.findUnique({ where: { code: 'FIRST_RELEASE_FREE' }, select: { active: true } });
  if (!offer || offer.active) throw new Error('Offer pause verification failed.');
  console.log('Verified: first-release offer is paused. Existing redemption records are preserved.');
}
main().catch(() => { console.error('First-release pause failed; check canonical database connectivity and permissions.'); process.exitCode = 1; }).finally(() => prisma.$disconnect());
