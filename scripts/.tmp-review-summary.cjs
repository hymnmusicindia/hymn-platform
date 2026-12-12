const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
(async () => {
  const rows = await prisma.purchaseReview.findMany({ where: { status: "approved", rating: { gte: 4 } }, select: { id: true, rating: true, body: true } });
  const ids = new Set(rows.map(row => row.id));
  const ratingCounts = rows.reduce((counts, row) => ({ ...counts, [row.rating]: (counts[row.rating] || 0) + 1 }), {});
  console.log(JSON.stringify({ count: rows.length, uniqueIds: ids.size, withComment: rows.filter(row => row.body?.trim()).length, starOnly: rows.filter(row => !row.body?.trim()).length, ratingCounts }, null, 2));
})().catch(error => { console.error(error instanceof Error ? error.message : "Review summary failed"); process.exitCode = 1; }).finally(() => prisma.$disconnect());
