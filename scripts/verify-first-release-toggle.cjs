const assert = require('node:assert/strict');
const { build } = require('esbuild');
const Module = require('node:module');
const path = require('node:path');

async function load(entry, mocks) {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'offer-fixture', setup(b) {
    b.onResolve({ filter: /.*/ }, args => Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'fixture' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path] }));
  } }] });
  const file = path.resolve('.cache/offer-fixture.cjs');
  const fixture = new Module(file, module); fixture.filename = file; fixture.paths = Module._nodeModulePaths(process.cwd());
  fixture._compile(result.outputFiles[0].text, file); return fixture.exports;
}

(async () => {
  let active = false, prior = null, redeemed = 0, excluded = false;
  const audits = [], offer = () => ({ id: 1, code: 'FIRST_RELEASE_FREE', active, startsAt: null, endsAt: null, maxRedemptions: null });
  global.offerDb = {
    promotion: {
      findFirst: async () => active ? offer() : null,
      findUnique: async () => offer(),
      upsert: async ({ update }) => { active = update.active; return offer(); },
    },
    subscription: { findUnique: async () => null },
    release: { count: async ({ where }) => where.metadata?.path?.[0] === 'firstReleaseOfferExcluded' && excluded ? 1 : 0 },
    promotionRedemption: {
      count: async () => redeemed,
      findUnique: async () => prior,
      create: async ({ data }) => (prior = { ...data, id: 9, status: 'RESERVED', updatedAt: new Date() }),
      update: async ({ data }) => (prior = { ...prior, ...data }),
      deleteMany: async () => { throw Error('Pause must never delete redemption records'); },
    },
    auditLog: { create: async ({ data }) => { audits.push(data); } },
    $transaction: async fn => fn(global.offerDb),
  };
  const promotion = await load('lib/first-release-promotion.ts', {
    '@/lib/prisma': 'export const prisma=global.offerDb;',
    '@/lib/subscription-billing': 'export const subscriptionHasEntitlement=()=>false;',
  });
  const admin = await load('lib/first-release-admin.ts', {
    './prisma': 'export const prisma=global.offerDb;',
    './first-release-promotion': 'export const FIRST_RELEASE_PROMOTION_CODE="FIRST_RELEASE_FREE", FIRST_RELEASE_BASE_DISCOUNT=99;',
  });
  const input = { userId: 7, releaseId: 12, originalAmount: 99, discountAmount: 99, finalAmount: 0 };
  assert.equal(await promotion.isFirstReleaseOfferAvailable(), false);
  assert.equal((await promotion.getFirstReleaseEligibility(7)).reason, 'promotion_inactive');
  await assert.rejects(promotion.reserveFirstRelease(input), /not available/);
  await admin.setFirstReleaseOfferActive(true, 3);
  assert.equal(await promotion.isFirstReleaseOfferAvailable(), true);
  assert.equal((await promotion.getFirstReleaseEligibility(7)).eligible, true);
  excluded = true;
  assert.equal((await promotion.getFirstReleaseEligibility(7, 12)).reason, 'promotion_excluded');
  await assert.rejects(promotion.reserveFirstRelease(input), /not available/);
  excluded = false;
  await promotion.reserveFirstRelease(input);
  const snapshot = JSON.stringify(prior);
  await admin.setFirstReleaseOfferActive(false, 3);
  assert.equal(JSON.stringify(prior), snapshot);
  await assert.rejects(promotion.reserveFirstRelease(input), /not available/);
  await assert.rejects(promotion.reserveFirstRelease({ ...input, existingReservationId: 999 }), /not available/);
  await assert.rejects(promotion.reserveFirstRelease({ ...input, releaseId: 99, existingReservationId: 9 }), /not available/);
  assert.equal((await promotion.reserveFirstRelease({ ...input, existingReservationId: 9 })).id, 9);
  await admin.setFirstReleaseOfferActive(false, 3);
  assert.equal(audits.length, 2, 'Repeated pause does not duplicate audit events');
  assert.deepEqual(audits.map(x => x.action), ['FIRST_RELEASE_OFFER_ENABLED', 'FIRST_RELEASE_OFFER_DISABLED']);
  await admin.setFirstReleaseOfferActive(true, 3);
  prior.status = 'REDEEMED'; redeemed = 1;
  assert.equal((await promotion.getFirstReleaseEligibility(7)).reason, 'already_redeemed');
  await assert.rejects(promotion.reserveFirstRelease(input), /already used/);

  global.offerAdmin = { error: new Response('Unauthorized', { status: 401 }) };
  global.offerCalls = [];
  const { PATCH } = await load('app/api/admin/promotions/first-release/route.ts', {
    '@/lib/access': 'export async function requireAdminPermission(permission){global.offerPermission=permission;return global.offerAdmin;}',
    '@/lib/first-release-admin': 'export async function setFirstReleaseOfferActive(...args){global.offerCalls.push(args);if(global.offerFailure)throw Error("PRIVATE");return {active:args[0]};}',
  });
  const request = (body, origin = 'https://hymnmusic.fun') => new Request('https://hymnmusic.fun/api/admin/promotions/first-release', { method: 'PATCH', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await PATCH(request({ active: false }))).status, 401);
  assert.equal(global.offerPermission, 'system.manage');
  global.offerAdmin = { error: new Response('Forbidden', { status: 403 }) };
  assert.equal((await PATCH(request({ active: false }))).status, 403);
  global.offerAdmin = { sub: '3' };
  assert.equal((await PATCH(request({ active: false }, 'https://evil.invalid'))).status, 403);
  for (const body of [null, {}, { active: 'false' }, { active: false, userId: 9 }]) assert.equal((await PATCH(request(body))).status, 400);
  assert.equal(global.offerCalls.length, 0);
  for (const active of [false, true]) {
    const response = await PATCH(request({ active }));
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await response.json(), { active });
  }
  assert.deepEqual(global.offerCalls, [[false, 3], [true, 3]]);
  global.offerFailure = true;
  const failure = await PATCH(request({ active: false }));
  assert.equal(failure.status, 409); assert(!JSON.stringify(await failure.json()).includes('PRIVATE'));
  global.excludedDraft = { metadata: { firstReleaseOfferExcluded: true }, status: 'DRAFT', updatedAt: new Date(), tracks: [] };
  global.excludedDraftDb = {
    $queryRaw: async () => [{ locked: true }],
    release: { findFirst: async () => global.excludedDraft, update: async ({ data }) => { global.excludedSaved = data; return { id: 12, updatedAt: new Date() }; } },
    $transaction: async fn => fn(global.excludedDraftDb),
  };
  const draftRoute = await load('app/api/distribution/drafts/[id]/route.ts', {
    '@/lib/access': 'export const requireUser=async()=>({user:{id:7},session:{sub:7}});',
    '@/lib/prisma': 'export const prisma=global.excludedDraftDb;',
    '@/lib/distribution-db': 'export const getDetailedReleaseByUserId=async()=>({id:12,status:"draft"});',
    '@/lib/release-contributor-sync': 'export const releaseSaveTransactionOptions={};',
    '@/lib/release-track-save': 'export const releaseSaveFailure=()=>null;export const saveReleaseTracks=async()=>[];',
    '@/lib/release-asset-resolution': 'export const resolvePrivateReleaseArtworkUrl=async()=>null;',
  });
  for (const marker of [false, null, undefined]) {
    const response = await draftRoute.PATCH(new Request('https://hymn.fixture/api/distribution/drafts/12', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ metadata: { firstReleaseOfferExcluded: marker, promotionCode: 'FIRST_RELEASE_FREE', language: 'Hindi' } }) }), { params: Promise.resolve({ id: '12' }) });
    assert.equal(response.status, 200); assert.equal(global.excludedSaved.metadata.firstReleaseOfferExcluded, true);
    assert.equal(global.excludedSaved.metadata.promotionCode, null); assert.equal(global.excludedSaved.metadata.language, 'Hindi');
  }
  console.log('First-release toggle: pause/re-enable, eligibility, reservation preservation, quote scope, redeemed history, audit, permissions, origin and payload checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
