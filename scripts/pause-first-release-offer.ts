import { assertProductionDatabaseReady } from '../lib/production-database-safety';
import { loadEnvConfig } from '@next/env';

// Explicit deployment operation only; never imported by application startup.
async function main() {
  loadEnvConfig(process.cwd());
  await assertProductionDatabaseReady();
  const { setFirstReleaseOfferActive } = await import('../lib/first-release-admin');
  const { prisma } = await import('../lib/prisma');
  try {
    await setFirstReleaseOfferActive(false, null);
    const offer = await prisma.promotion.findUnique({ where: { code: 'FIRST_RELEASE_FREE' }, select: { active: true } });
    if (!offer || offer.active) throw new Error('Offer pause verification failed.');
    console.log('Verified: first-release offer is paused. Existing redemption records are preserved.');
  } finally { await prisma.$disconnect(); }
}
main().catch(() => { console.error('First-release pause failed; check canonical database connectivity and permissions.'); process.exitCode = 1; });
