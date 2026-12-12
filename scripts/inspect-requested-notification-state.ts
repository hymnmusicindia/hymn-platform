async function main() {
  process.loadEnvFile(".env.hostinger");
  const { prisma } = await import("../lib/prisma");
  try {
    const releases = await prisma.release.findMany({ where: { id: { in: [81, 83, 116] } }, select: { id: true, title: true, upc: true, status: true, archivedAt: true, direNoteStatus: true, user: { select: { status: true } } } });
    const emails = await prisma.emailLog.findMany({ where: { entityType: "release", entityId: { in: ["81", "83", "116"] }, createdAt: { gte: new Date("2026-10-17T00:00:00Z") } }, select: { id: true, entityId: true, template: true, status: true, sentAt: true }, orderBy: { id: "desc" }, take: 20 });
    console.log(JSON.stringify({ releases, emails }, null, 2));
  } finally { await prisma.$disconnect(); }
}
main().catch(() => { console.error("Read-only notification verification failed."); process.exitCode = 1; });
