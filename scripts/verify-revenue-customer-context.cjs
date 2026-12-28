const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');

async function bundle(entry, name, mocks) {
  const out = path.resolve('.cache/revenue-customer-context'); await fs.mkdir(out, { recursive: true });
  const target = path.join(out, name + '.cjs');
  await build({ entryPoints: [entry], outfile: target, bundle: true, platform: 'node', format: 'cjs', plugins: [{ name: 'fixtures', setup(b) {
    b.onResolve({ filter: /.*/ }, a => a.path === 'server-only' ? { path: 'server-only', namespace: 'mock' } : Object.keys(mocks).find(key => a.path === key || a.path.endsWith(key)) ? { path: Object.keys(mocks).find(key => a.path === key || a.path.endsWith(key)), namespace: 'mock' } : null);
    b.onLoad({ filter: /.*/, namespace: 'mock' }, a => ({ contents: a.path === 'server-only' ? '' : mocks[a.path], loader: 'ts', resolveDir: process.cwd() }));
  }}] });
  return require(target);
}
(async () => {
  const fixture = global.revenueFixture = { permissions: ['payouts.review'], reads: [], missing: false, fail: false };
  const query = (kind, value, result) => { fixture.reads.push({ kind, value }); if (fixture.fail) throw Error('private database diagnostic'); return result; };
  fixture.prisma = {
    user: { findUnique: async q => query('user', q, fixture.missing ? null : { id: 7, name: 'Artist', email: 'artist@fixture.invalid', avatar: '/avatar.png', status: 'ACTIVE', role: 'CUSTOMER', createdAt: new Date('2026-01-01'), subscription: { plan: 'yearly', status: 'active', expiryDate: new Date('2026-01-02'), currentPeriodEnd: null } }) },
    release: { groupBy: async q => query('counts', q, [{ status: 'LIVE', _count: { _all: 3 } }, { status: 'DRAFT', _count: { _all: 2 } }, { status: 'CHANGES_REQUESTED', _count: { _all: 1 } }]), findMany: async q => query('releases', q, []) },
    supportTicket: { count: async q => query('support', q, 1) }, studioServiceOrder: { count: async q => query('studio', q, 2) }
  };
  const route = await bundle('app/api/admin/revenue/customers/[id]/route.ts', 'route', {
    '@/lib/access': `export const getAdminAccessForPage=async()=>({permissions:global.revenueFixture.permissions});`,
    './prisma': `export const prisma=global.revenueFixture.prisma;`,
    './subscription-billing': `export const subscriptionHasEntitlement=s=>s?.status==='active'&&new Date(s.currentPeriodEnd||s.expiryDate)>new Date();`
  });
  const call = id => route.GET(new Request('https://fixture.invalid/api/admin/revenue/customers/' + id), { params: Promise.resolve({ id }) });
  fixture.permissions = ['users.read']; assert.equal((await call('7')).status, 403); assert.equal(fixture.reads.length, 0);
  fixture.permissions = ['payouts.review'];
  for (const id of ['0', '-1', '1.5', '2147483648', 'invalid']) assert.equal((await call(id)).status, 400);
  assert.equal(fixture.reads.length, 0);
  let response = await call('7'), context = await response.json();
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(context.user.id, 7); assert.equal(context.catalogue, null); assert.equal(context.openSupport, null);
  assert.equal(context.subscription.entitled, false, 'Expired active status must not imply paid access.');
  assert.deepEqual(fixture.reads.map(row => row.kind), ['user']);
  fixture.reads = []; fixture.permissions = ['royalties.reconcile', 'releases.read', 'users.read', 'services.manage'];
  context = await (await call('7')).json();
  assert.equal(context.catalogue.live, 3); assert.equal(context.catalogue.drafts, 2); assert.equal(context.catalogue.total, 6); assert.equal(context.links.user, '/admin?tab=users&userId=7');
  const counts = fixture.reads.find(row => row.kind === 'counts').value;
  assert.deepEqual(counts.where.OR, [{ ownerUserId: 7 }, { ownerUserId: null, userId: 7, releaseSource: { not: 'ADMIN_MANUAL' } }]);
  assert.equal(counts.where.archivedAt, null);
  assert.equal(fixture.reads.find(row => row.kind === 'releases').value.take, 5);
  fixture.missing = true; assert.equal((await call('7')).status, 404); fixture.missing = false;
  fixture.fail = true; response = await call('7'); assert.equal(response.status, 503); assert(!JSON.stringify(await response.json()).includes('private database')); fixture.fail = false;

  // Enrichment must preserve ledger math and use stored customer IDs, including studio customers.
  const prisma = global.platformFixture = {
    beatSale: { findMany: async () => [] },
    studioPayment: { findMany: async () => [{ id: 1, orderId: 5, amount: { sub: () => 500 }, refundedAmount: 0, currency: 'INR', capturedAt: new Date('2026-12-01'), razorpayPaymentId: 'pay_studio', order: { customerId: 7, publicId: 'project-public', projectTitle: 'Mix project' } }] },
    studioEarning: { findMany: async () => [] }, royaltyLineItem: { findMany: async () => [] }, royaltyAllocation: { findMany: async () => [] }, payoutRequest: { findMany: async () => [] },
    user: { findMany: async q => { assert(q.where.id.in.includes(7)); return [{ id: 7, name: 'Artist', email: 'artist@fixture.invalid', avatar: '/avatar.png' }]; } }
  };
  const { listPlatformRevenue } = await bundle('lib/platform-revenue.ts', 'platform', { '@/lib/prisma': `export const prisma=global.platformFixture;` });
  const previous = process.env.DATABASE_URL; process.env.DATABASE_URL = 'postgresql://fixture.invalid/test';
  try {
    const rows = await listPlatformRevenue([{ id: 1, userId: 7, releaseId: 71, plan: 'one_time', amount: 99, paymentStatus: 'paid', razorpayPaymentId: 'pay_release', razorpayOrderId: 'order_release', createdAt: '2026-12-02' }], [], []);
    assert.equal(rows.length, 2); assert.equal(rows.reduce((sum, row) => sum + row.receipt, 0), 599);
    assert(rows.every(row => row.userId === 7 && row.customerName === 'Artist' && row.customerAvatar === '/avatar.png'));
    assert.equal(rows.find(row => row.channel === 'Studio').sourceHref, '/admin/studio/orders/project-public');
    assert.equal(rows.find(row => row.channel === 'Distribution').sourceHref, '/admin?tab=releases&releaseId=71');
  } finally { if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous; }
  console.log('PASS finance authorization, catalogue/support permission isolation, ownership, bounded recent releases, entitlement expiry, controlled errors and ledger identity enrichment without changing amounts.');
})().catch(error => { console.error(error); process.exitCode = 1; });
