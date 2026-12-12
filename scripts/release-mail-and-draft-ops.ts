async function main() {
  process.loadEnvFile(".env.hostinger");
  const { prisma } = await import("../lib/prisma");
  const { runDraftLifecycle } = await import("../lib/draft-lifecycle");
  const { queueReleaseStatusUpdate, deliverReleaseOutbox } = await import("../lib/email/release-outbox");
  try {
    const releases = await prisma.release.findMany({ where: { id: { in: [81, 83, 116] }, archivedAt: null }, select: { id: true, title: true, status: true } });
    for (const release of releases) console.log(JSON.stringify({ release, emails: await prisma.emailLog.findMany({ where: { entityType: "release", entityId: String(release.id) }, select: { id: true, template: true, status: true, eventKey: true, providerMessageId: true, sentAt: true }, orderBy: { id: "desc" }, take: 12 }) }));
    console.log(JSON.stringify({ untitledDrafts: await runDraftLifecycle({ untitledOnly: true }) }));
    if (process.argv.includes("--apply")) {
      if (releases.length !== 3) throw new Error("Expected exactly the three requested releases.");
      const logIds: number[] = [];
      for (const release of releases) {
        const id = await prisma.$transaction(tx => queueReleaseStatusUpdate(tx, release.id, release.status.toLowerCase(), release.id === 116 ? "requested-2026-10-17" : undefined));
        if (id) logIds.push(id);
      }
      console.log(JSON.stringify({ delivery: await deliverReleaseOutbox(releases.map(r => r.id), 3, undefined, logIds) }));
      console.log(JSON.stringify({ cleanup: await runDraftLifecycle({ untitledOnly: true, apply: true }) }));
    }
  } finally { await prisma.$disconnect(); }
}
main().catch(() => { console.error("Scoped release email/draft operation failed. No credentials printed."); process.exitCode = 1; });
