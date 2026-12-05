const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { build } = require('esbuild');
const { Prisma } = require('@prisma/client');

// The actual promotion module runs against this isolated in-memory transaction
// fixture. No DATABASE_URL is read and no network, email or payment call is made.
const now = Date.now();
let state;
const baseQuote = { userId: 7, releaseId: 12, originalAmount: 149, discountAmount: 99, finalAmount: 50 };
function reset(overrides = {}) {
  state = {
    offer: { id: 1, code: 'FIRST_RELEASE_FREE', active: true, startsAt: null, endsAt: null, maxRedemptions: null },
    subscription: null, releases: [], redemptions: [], orders: [], serialFailures: 0, uniqueFailure: false,
    transactionCalls: 0, writes: [], ...overrides,
  };
}
function reservation(overrides = {}) {
  return { id: 9, promotionId: 1, userId: 7, releaseId: 12, originalAmount: 149, discountAmount: 99, finalAmount: 50, status: 'RESERVED', createdAt: new Date(now), updatedAt: new Date(now), ...overrides };
}
function valueMatches(value, condition) {
  if (condition === null || typeof condition !== 'object' || condition instanceof Date) return Number.isNaN(Number(value)) || Number.isNaN(Number(condition)) ? value === condition : Number(value) === Number(condition);
  if (condition.is !== undefined) return condition.is === null ? value === null : matches(value, condition.is);
  if (condition.isNot !== undefined) return condition.isNot === null ? value !== null && value !== undefined : !matches(value, condition.isNot);
  if (condition.some !== undefined) return (value ?? []).some(item => matches(item, condition.some));
  if (condition.path) {
    let selected = value;
    for (const field of condition.path) selected = selected?.[field];
    if (Object.hasOwn(condition, 'equals')) return selected === condition.equals;
    if (Object.hasOwn(condition, 'not')) return selected !== undefined && selected !== null;
    throw Error('Unimplemented JSON condition');
  }
  for (const [key, expected] of Object.entries(condition)) {
    if (key === 'equals' && !valueMatches(value, expected)) return false;
    if (key === 'in' && !expected.includes(value)) return false;
    if (key === 'notIn' && expected.includes(value)) return false;
    if (key === 'not' && valueMatches(value, expected)) return false;
    if (key === 'lt' && !(value < expected)) return false;
    if (key === 'lte' && !(value <= expected)) return false;
    if (key === 'gt' && !(value > expected)) return false;
    if (key === 'gte' && !(value >= expected)) return false;
    if (!['equals', 'in', 'notIn', 'not', 'lt', 'lte', 'gt', 'gte'].includes(key) && !valueMatches(value?.[key], expected)) return false;
  }
  return true;
}
function matches(row, where = {}) {
  if (!row) return false;
  for (const [key, condition] of Object.entries(where)) {
    if (key === 'AND') { if (!(Array.isArray(condition) ? condition : [condition]).every(part => matches(row, part))) return false; continue; }
    if (key === 'OR') { if (!condition.some(part => matches(row, part))) return false; continue; }
    if (key === 'NOT') { if ((Array.isArray(condition) ? condition : [condition]).some(part => matches(row, part))) return false; continue; }
    if (key === 'promotionId_userId') { if (row.promotionId !== condition.promotionId || row.userId !== condition.userId) return false; continue; }
    let value = row[key];
    if (key === 'release') {
      value = state.releases.find(release => release.id === row.releaseId) ?? null;
      if (value) value = { ...value, distributionOrder: state.orders.find(order => order.releaseId === value.id) ?? null };
    }
    if (!valueMatches(value, condition)) return false;
  }
  return true;
}
const db = {
  promotion: {
    findFirst: async ({ where }) => matches(state.offer, where) ? state.offer : null,
    findUnique: async () => state.offer,
  },
  subscription: { findUnique: async () => state.subscription },
  release: { count: async ({ where }) => state.releases.filter(row => matches(row, where)).length },
  distributionOrder: {
    findUnique: async ({ where }) => state.orders.find(row => matches(row, where)) ?? null,
    findMany: async ({ where }) => state.orders.filter(row => matches(row, where)),
  },
  promotionRedemption: {
    findUnique: async ({ where }) => state.redemptions.find(row => matches(row, where)) ?? null,
    findMany: async ({ where = {} } = {}) => state.redemptions.filter(row => matches(row, where)),
    count: async ({ where }) => state.redemptions.filter(row => matches(row, where)).length,
    create: async ({ data }) => {
      if (state.uniqueFailure || state.redemptions.some(row => row.promotionId === data.promotionId && row.userId === data.userId)) throw new Prisma.PrismaClientKnownRequestError('PRIVATE constraint details', { code: 'P2002', clientVersion: 'fixture' });
      const row = reservation({ ...data, id: 100 + state.redemptions.length }); state.redemptions.push(row); state.writes.push('create'); return row;
    },
    update: async ({ where, data }) => {
      const row = state.redemptions.find(row => matches(row, where)); assert(row); Object.assign(row, data); state.writes.push('update'); return row;
    },
    updateMany: async ({ where, data }) => {
      const rows = state.redemptions.filter(row => matches(row, where)); for (const row of rows) Object.assign(row, data); if (rows.length) state.writes.push('updateMany'); return { count: rows.length };
    },
    deleteMany: async ({ where }) => {
      const previous = state.redemptions.length; state.redemptions = state.redemptions.filter(row => !matches(row, where)); const count = previous - state.redemptions.length; if (count) state.writes.push('delete'); return { count };
    },
  },
  $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable'); state.transactionCalls++;
    if (state.serialFailures > 0) { state.serialFailures--; throw new Prisma.PrismaClientKnownRequestError('PRIVATE serialization details', { code: 'P2034', clientVersion: 'fixture' }); }
    const snapshot = structuredClone(state);
    try { return await callback(db); } catch (error) { const calls = state.transactionCalls; state = snapshot; state.transactionCalls = calls; throw error; }
  },
};

async function load() {
  global.__firstReleaseRemovalDomain = { db, entitled: () => state.subscription?.status === 'active' };
  const built = await build({ entryPoints: ['lib/first-release-promotion.ts'], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'removal-domain-isolation', setup(builder) {
    builder.onResolve({ filter: /^@\/lib\/(prisma|subscription-billing)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path.endsWith('prisma') ? 'export const prisma=global.__firstReleaseRemovalDomain.db;' : 'export const subscriptionHasEntitlement=global.__firstReleaseRemovalDomain.entitled;' }));
  } }] });
  const filename = path.resolve('.cache/first-release-removal-domain.cjs');
  const fixtureModule = new Module(filename, module); fixtureModule.filename = filename; fixtureModule.paths = Module._nodeModulePaths(process.cwd()); fixtureModule._compile(built.outputFiles[0].text, filename); return fixtureModule.exports;
}

(async () => {
  const domain = await load(); const failures = []; let passed = 0;
  async function check(name, fn) {
    reset(); try { await fn(); passed++; console.log(`PASS ${name}`); } catch (error) { failures.push(name); console.error(`FAIL ${name}: ${error.message}`); }
  }
  await check('invalid and tampered monetary amounts never reserve an offer', async () => {
    for (const values of [
      { originalAmount: -1 }, { discountAmount: 100 }, { finalAmount: -1 },
      { originalAmount: NaN }, { finalAmount: 49 }, { discountAmount: 1.5 }
    ]) await assert.rejects(domain.reserveFirstRelease({ ...baseQuote, ...values }), /amounts/);
    assert.equal(state.writes.length, 0);
  });
  await check('pause rejects new claims and preserves reservations', async () => {
    state.offer.active = false; state.redemptions = [reservation()];
    const before = structuredClone(state.redemptions);
    assert.equal(await domain.isFirstReleaseOfferAvailable(), false);
    assert.equal((await domain.getFirstReleaseEligibility(7, 12)).reason, 'promotion_inactive');
    await assert.rejects(domain.reserveFirstRelease(baseQuote), /not available/);
    assert.deepEqual(state.redemptions, before);
  });
  await check('same validated checkout survives pause, expiry and exhausted cap', async () => {
    state.offer.active = false; state.offer.endsAt = new Date(now - 1); state.offer.maxRedemptions = 0; state.redemptions = [reservation()];
    assert.equal((await domain.reserveFirstRelease({ ...baseQuote, existingReservationId: 9 })).id, 9);
  });
  await check('wrong reservation, release and user cannot inherit a paused quote', async () => {
    state.offer.active = false; state.redemptions = [reservation()];
    for (const changed of [{ existingReservationId: 999 }, { existingReservationId: 9, releaseId: 99 }, { existingReservationId: 9, userId: 8 }]) await assert.rejects(domain.reserveFirstRelease({ ...baseQuote, ...changed }), /not available/);
    assert.equal(state.writes.length, 0);
  });
  await check('active plan acquired after validated quote does not strand checkout', async () => {
    state.subscription = { status: 'active' }; state.offer.active = false; state.redemptions = [reservation()];
    assert.equal((await domain.reserveFirstRelease({ ...baseQuote, existingReservationId: 9 })).id, 9);
    await assert.rejects(domain.reserveFirstRelease(baseQuote), /subscription|not available/);
  });
  await check('another release submitted after validated quote does not strand checkout', async () => {
    state.offer.active = false; state.redemptions = [reservation()]; state.releases = [{ id: 25, userId: 7, ownerUserId: 7, status: 'SUBMITTED', metadata: {}, statusTransitions: [] }];
    assert.equal((await domain.reserveFirstRelease({ ...baseQuote, existingReservationId: 9 })).id, 9);
    state.offer.active = true;
    await assert.rejects(domain.reserveFirstRelease(baseQuote), /already|not available/);
  });
  await check('validated reservation amounts are immutable', async () => {
    state.redemptions = [reservation()]; const before = structuredClone(state.redemptions);
    for (const changed of [{ originalAmount: 150 }, { discountAmount: 100 }, { finalAmount: 51 }]) await assert.rejects(domain.reserveFirstRelease({ ...baseQuote, existingReservationId: 9, ...changed }), /match|changed|amount|quote/);
    assert.deepEqual(state.redemptions, before);
  });
  await check('explicit exclusion blocks new claim while issued quote remains protected', async () => {
    state.redemptions = [reservation()]; state.releases = [{ id: 12, userId: 7, status: 'DRAFT', metadata: { firstReleaseOfferExcluded: true }, statusTransitions: [] }];
    assert.equal((await domain.getFirstReleaseEligibility(7, 12)).reason, 'promotion_excluded');
    await assert.rejects(domain.reserveFirstRelease(baseQuote), /not available/);
    assert.equal((await domain.reserveFirstRelease({ ...baseQuote, existingReservationId: 9 })).id, 9);
  });
  await check('upcoming and expired campaigns cannot start new checkout', async () => {
    for (const dates of [{ startsAt: new Date(Date.now() + 60_000), endsAt: null }, { startsAt: null, endsAt: new Date(now - 1) }]) {
      Object.assign(state.offer, dates);
      assert.equal(await domain.isFirstReleaseOfferAvailable(), false);
      assert.equal((await domain.getFirstReleaseEligibility(7, 12)).reason, 'promotion_inactive');
      await assert.rejects(domain.reserveFirstRelease(baseQuote), /not available/);
    }
  });
  await check('zero capacity blocks new offer and creates no reservation', async () => {
    state.offer.maxRedemptions = 0;
    assert.equal(await domain.isFirstReleaseOfferAvailable(), false);
    assert.equal((await domain.getFirstReleaseEligibility(7, 12)).reason, 'promotion_exhausted');
    await assert.rejects(domain.reserveFirstRelease(baseQuote), /ended|exhausted/);
    assert.equal(state.redemptions.length, 0);
  });
  await check('capacity includes fresh reservations and still permits own checkout', async () => {
    state.offer.maxRedemptions = 1; state.redemptions = [reservation()];
    assert.equal(await domain.isFirstReleaseOfferAvailable(), false);
    assert.equal((await domain.getFirstReleaseEligibility(8, 15)).reason, 'promotion_exhausted');
    assert.equal((await domain.getFirstReleaseEligibility(7, 12)).eligible, true);
    await assert.rejects(domain.reserveFirstRelease({ ...baseQuote, userId: 8, releaseId: 15 }), /ended|exhausted/);
    assert.equal((await domain.reserveFirstRelease({ ...baseQuote, existingReservationId: 9 })).id, 9);
  });
  await check('capacity protects stale reservation with completable payment', async () => {
    state.offer.maxRedemptions = 1; state.redemptions = [reservation({ updatedAt: new Date(now - 31 * 60_000) })];
    state.releases = [{ id: 12, userId: 7, status: 'DRAFT', metadata: {}, statusTransitions: [] }];
    state.orders = [{ id: 44, releaseId: 12, paymentStatus: 'created', razorpayPaymentId: null, fulfilledAt: null }];
    assert.equal(await domain.isFirstReleaseOfferAvailable(), false);
    await assert.rejects(domain.reserveFirstRelease({ ...baseQuote, userId: 8, releaseId: 15 }), /ended|exhausted/);
    assert.equal(state.redemptions.length, 1);
  });
  await check('expired unbound reservation recovers; failed checkout can recover', async () => {
    for (const linked of [null, { id: 44, releaseId: 12, paymentStatus: 'failed', razorpayPaymentId: null, fulfilledAt: null }]) {
      state.redemptions = [reservation({ updatedAt: new Date(now - 31 * 60_000) })]; state.orders = linked ? [linked] : [];
      assert.equal((await domain.getFirstReleaseEligibility(7, 15)).eligible, true);
      assert.notEqual((await domain.reserveFirstRelease({ ...baseQuote, releaseId: 15 })).id, 9);
    }
  });
  await check('captured and pending old checkouts cannot transfer reservation', async () => {
    for (const order of [{ paymentStatus: 'created', razorpayPaymentId: null, fulfilledAt: null }, { paymentStatus: 'failed', razorpayPaymentId: 'pay_fixture', fulfilledAt: null }, { paymentStatus: 'paid', razorpayPaymentId: 'pay_fixture', fulfilledAt: new Date(now) }]) {
      state.redemptions = [reservation({ updatedAt: new Date(now - 31 * 60_000) })]; state.orders = [{ ...order, releaseId: 12 }];
      assert.equal((await domain.getFirstReleaseEligibility(7, 15)).eligible, false);
      await assert.rejects(domain.reserveFirstRelease({ ...baseQuote, releaseId: 15 }), /checkout|reserved/);
    }
  });
  await check('redeemed history remains ineligible after pause and re-enable', async () => {
    state.redemptions = [reservation({ status: 'REDEEMED' })];
    for (const active of [false, true]) {
      state.offer.active = active; assert.equal((await domain.getFirstReleaseEligibility(7, 12)).eligible, false);
      await assert.rejects(domain.reserveFirstRelease({ ...baseQuote, existingReservationId: 9 }), /not available|already used/);
    }
  });
  await check('serializable write conflict retries without exposing database internals', async () => {
    state.serialFailures = 1;
    assert.ok(await domain.reserveFirstRelease(baseQuote));
    assert.equal(state.transactionCalls, 2); assert.equal(state.redemptions.length, 1);
  });
  await check('repeated database conflict is bounded and customer actionable', async () => {
    state.serialFailures = 20;
    await assert.rejects(domain.reserveFirstRelease(baseQuote), error => !error.message.includes('PRIVATE') && /retry|try again|changed|temporarily/i.test(error.message));
    assert.ok(state.transactionCalls >= 2 && state.transactionCalls <= 4); assert.equal(state.writes.length, 0);
  });
  await check('unique reservation race returns safe offer error', async () => {
    state.uniqueFailure = true;
    await assert.rejects(domain.reserveFirstRelease(baseQuote), error => !error.message.includes('PRIVATE') && /used|reserved|try again/.test(error.message));
    assert.equal(state.redemptions.length, 0);
  });
  await check('releasing failed submission cannot delete a bound or redeemed quote', async () => {
    state.redemptions = [reservation(), reservation({ id: 10, status: 'REDEEMED', releaseId: null }), reservation({ id: 11, releaseId: null })];
    await domain.releaseFirstReleaseReservation(9); await domain.releaseFirstReleaseReservation(10); await domain.releaseFirstReleaseReservation(11);
    assert.deepEqual(state.redemptions.map(row => row.id), [9, 10]);
  });
  await check('redemption enforces release scope and is single-use', async () => {
    state.redemptions = [reservation()];
    await assert.rejects(domain.redeemFirstRelease(9, 15), /could not/);
    await domain.redeemFirstRelease(9, 12); assert.equal(state.redemptions[0].status, 'REDEEMED');
    await assert.rejects(domain.redeemFirstRelease(9, 12), /could not/);
  });
  console.log(`First-release removal domain: ${passed} passed; ${failures.length} failed. No live writes, charges or messages.`);
  if (failures.length) { console.error(`Failed scenarios: ${failures.join('; ')}`); process.exitCode = 1; }
})().catch(error => { console.error(error); process.exitCode = 1; });
