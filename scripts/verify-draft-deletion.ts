import assert from "node:assert/strict";

// All database methods used here are stubbed; never connect to a real database.
process.env.DATABASE_URL = "postgresql://test:test@localhost:1/draft_deletion_test";

async function main() {
  const { prisma } = await import("../lib/prisma");
  const { deleteDraftReleaseForUser } = await import("../lib/distribution-db");
  let row: Record<string, unknown> | null = { id: 42, user_id: 7, status: "DRAFT", version: 4, created_at: new Date() };
  let writes = 0;
  let affected = 1;
  let expectedStatus = 'DRAFT';
  prisma.$queryRaw = (async () => row ? [row] : []) as any;
  prisma.track.findMany = (async () => []) as any;
  prisma.releaseChangeRequest.findMany = (async () => []) as any;
  prisma.release.delete = (async () => { throw new Error("Must preserve linked records"); }) as any;
  prisma.release.updateMany = (async (args: any) => {
    writes++;
    assert.equal(args.where.id, 42);
    assert.equal(args.where.status, expectedStatus);
    assert.equal(args.where.direNoteStatus, null);
    assert.equal(args.where.version, 4, 'Archive must compare the exact version read before removal');
    assert.equal(args.where.archivedAt, null);
    assert.deepEqual(args.where.OR, [
      { ownerUserId: 7 },
      { ownerUserId: null, userId: 7, releaseSource: { not: "ADMIN_MANUAL" } }
    ]);
    assert.equal(args.data.status, "ARCHIVED");
    assert.ok(args.data.archivedAt instanceof Date);
    return { count: affected };
  }) as any;

  assert.equal(await deleteDraftReleaseForUser(7, 42), "deleted");
  affected = 0;
  assert.equal(await deleteDraftReleaseForUser(7, 42), "blocked", "Concurrent submission must prevent deletion");
  row = { ...row, status: "SUBMITTED" };
  assert.equal(await deleteDraftReleaseForUser(7, 42), "blocked");
  row = { ...row, status: 'REJECTED' };
  expectedStatus = 'REJECTED'; affected = 1;
  assert.equal(await deleteDraftReleaseForUser(7, 42), 'deleted', 'Rejected releases use the same archive operation');
  row = { ...row, status: 'CHANGES_REQUESTED' };
  expectedStatus = 'CHANGES_REQUESTED';
  assert.equal(await deleteDraftReleaseForUser(7, 42), 'deleted', 'Changes requested releases use the same archive operation');
  affected = 0;
  assert.equal(await deleteDraftReleaseForUser(7, 42), 'blocked', 'A correction resubmitted during removal must be preserved');
  affected = 1;
  row = { ...row, direnote_status: 'live', direNoteStatus: 'live' };
  assert.equal(await deleteDraftReleaseForUser(7, 42), 'blocked', 'Active provider records must not be removed');
  row = null;
  assert.equal(await deleteDraftReleaseForUser(7, 42), "not_found");
  assert.equal(writes, 5, "Missing, submitted or live releases must not be mutated");
  console.log("Draft deletion verification passed.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
