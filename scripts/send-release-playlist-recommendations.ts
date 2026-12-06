import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

async function main() {
  const argument = (name: string) => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  const date = argument('date');
  const ids = (argument('release-ids') ?? '').split(',').map(Number);
  assert.ok(date && /^\d{4}-\d{2}-\d{2}$/.test(date), 'An explicit IST submission date is required.');
  assert.ok(ids.length && ids.length <= 5 && ids.every(id => Number.isSafeInteger(id) && id > 0) && new Set(ids).size === ids.length, 'One to five explicit unique release IDs are required.');
  const start = new Date(`${date}T00:00:00+05:30`), end = new Date(start.getTime() + 86400000);
  assert.ok(Number.isFinite(start.getTime()));
  process.loadEnvFile('.env.hostinger');
  const { prisma } = await import('../lib/prisma');
  const { getEmailConfig } = await import('../lib/email/email-client');
  const { previewReleasePlaylistRecommendation, processReleasePlaylistRecommendations, recommendationEventKey } = await import('../lib/email/release-playlist-recommendations');
  try {
    const receipts = await prisma.emailLog.findMany({ where: { template: 'release_submitted', entityType: 'release', entityId: { in: ids.map(String) }, status: 'sent', createdAt: { gte: start, lt: end } }, select: { entityId: true } });
    assert.deepEqual([...new Set(receipts.map(row => Number(row.entityId)))].sort((a,b)=>a-b), [...ids].sort((a,b)=>a-b), 'Each targeted release needs a sent submission receipt on the requested IST date.');
    const directory = path.resolve('.tmp/release-playlist-recommendations'); await mkdir(directory, { recursive: true });
    for (const id of ids) {
      const preview = await previewReleasePlaylistRecommendation(id);
      assert.ok(preview.eligible, `Release ${id}: ${preview.eligible ? '' : preview.reason}`);
      await writeFile(path.join(directory, `${id}.html`), preview.email.html);
      await writeFile(path.join(directory, `${id}.txt`), preview.email.text);
      console.log(JSON.stringify({ releaseId: id, subject: preview.email.subject, picks: preview.picks.map(pick => ({ name: pick.name, feeMinor: pick.feeMinor })), preview: path.join(directory, `${id}.html`) }));
    }
    if (!process.argv.includes('--apply')) { console.log('Preview only; no emails queued or sent.'); return; }
    assert.ok(getEmailConfig().enabled, 'SMTP must be enabled before sending.');
    console.log(JSON.stringify({ delivery: await processReleasePlaylistRecommendations({ releaseIds: ids, limit: ids.length }) }));
    const rows = await prisma.emailLog.findMany({ where: { eventKey: { in: ids.map(recommendationEventKey) } }, select: { entityId: true, status: true, sentAt: true, providerMessageId: true } });
    console.log(JSON.stringify({ outcomes: rows.map(row => ({ releaseId: row.entityId, status: row.status, sentAt: row.sentAt, providerAccepted: Boolean(row.providerMessageId) })) }));
    assert.equal(rows.filter(row => row.status === 'sent' && row.providerMessageId).length, ids.length, 'Confirm any review/pending outcome before retrying; never blindly resend.');
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error('Scoped recommendation operation failed:', error.code ?? error.message); process.exitCode = 1; });
