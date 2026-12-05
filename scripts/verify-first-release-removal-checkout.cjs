/* Runs real checkout handlers against an isolated in-memory payment provider and DB.
 * No network, email, production credentials, or production database access. */
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const Module = require('node:module');
const path = require('node:path');

async function load(entry, mocks) {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'removal-checkout-fixture', setup(b) {
    b.onResolve({ filter: /.*/ }, a => Object.hasOwn(mocks, a.path) ? { path: a.path, namespace: 'fixture' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: mocks[a.path] }));
  } }] });
  const file = path.resolve('.cache/first-release-removal-checkout.cjs');
  const fixture = new Module(file, module); fixture.filename = file; fixture.paths = Module._nodeModulePaths(process.cwd());
  fixture._compile(result.outputFiles[0].text, file); return fixture.exports;
}

const CODE = 'FIRST_RELEASE_FREE';
const platforms = ['Spotify', 'Facebook / Instagram'];
const basePayload = { plan: 'one_time', paymentModel: 'one_time', trackCount: 1, releaseType: 'single', platforms, youtubeContentIdEnabled: false, draftReleaseId: 12 };
const metadata = () => ({ distributionPlan: 'one_time', paymentModel: 'one_time', platforms, youtubeContentIdEnabled: false, contentType: 'original' });
const quote = (offer = false) => ({ version: 1, currency: 'INR', releaseId: 12, reviewMetadataHash: 'old-review', plan: 'one_time', paymentModel: 'one_time', trackCount: 1, releaseType: 'single', platforms, youtubeContentIdEnabled: false, creditsUsed: 0, subtotal: offer ? 50 : 149, payable: offer ? 50 : 149, promotionCode: offer ? CODE : null, firstReleaseDiscount: offer ? 99 : 0, ...(offer ? { promotionRedemptionId: 9 } : {}) });
function reset() {
  const f = global.removalCheckout = {
    hash: 'current-review', verifyPhase: false, reachedVerification: false,
    providerCreated: [], providerLookups: [], storedOrders: [], writes: [], captures: [],
    draft: { id: 12, userId: 7, status: 'DRAFT', paymentStatus: 'pending', archivedAt: null, tracks: [{ id: 3, trackNumber: 1 }], releaseType: 'single', metadata: metadata(), reviewConfirmedAt: new Date(), reviewConfirmedBy: 7, reviewMetadataHash: 'current-review' },
    order: null, captureOldOrder: false,
  };
  f.db = {
    release: { findFirst: async () => f.draft, count: async () => 0, updateMany: async ({ data }) => { Object.assign(f.draft, data); return { count: 1 }; } },
    contentIdAccess: { findUnique: async () => null },
    user: { findUnique: async () => ({ referralCredits: 0 }) },
    promotionRedemption: { findUnique: async () => ({ id: 9, userId: 7, releaseId: 12, status: 'RESERVED', finalAmount: f.order?.quoteSnapshot?.subtotal ?? 50 }) },
    distributionOrder: {
      findUnique: async ({ where }) => where.razorpayOrderId ? [...f.storedOrders, f.order].find(o => o?.razorpayOrderId === where.razorpayOrderId) ?? null : f.order,
      findMany: async ({ where }) => {
        const candidates = [f.order, ...f.storedOrders].filter(Boolean);
        return candidates.filter(o => typeof where.paymentStatus === 'string' ? o.paymentStatus === where.paymentStatus : where.paymentStatus.in.includes(o.paymentStatus));
      },
      updateMany: async ({ where, data }) => { const o = [f.order, ...f.storedOrders].find(o => o?.id === where.id); if (!o) return { count: 0 }; Object.assign(o, data); f.writes.push({ where, data }); return { count: 1 }; },
    },
  };
  f.provider = { orders: {
    create: async data => { f.providerCreated.push(data); return { id: 'new_order_' + f.providerCreated.length, ...data }; },
    fetchPayments: async id => { f.providerLookups.push(id); return { items: f.captureOldOrder ? [{ id: 'payment_old', status: 'captured', amount: f.order.amount * 100, currency: 'INR' }] : [] }; },
  } };
  return f;
}
const commonMocks = {
  '@/lib/session': 'export const getSession=async()=>({sub:7,email:"fixture@example.test",name:"Fixture"});',
  '@/lib/policy-agreement': 'export const requireCurrentPolicyAcceptance=async()=>null;',
  '@/lib/prisma': 'export const prisma=new Proxy({}, {get(_t,k){return global.removalCheckout.db[k];}});',
  '@/lib/validation': 'export const distributionOrderCreateSchema={parse:x=>x}; export const distributionSubmitSchema={parse:x=>x};',
  '@/lib/razorpay': 'export const razorpay={orders:{create:(...a)=>global.removalCheckout.provider.orders.create(...a),fetchPayments:(...a)=>global.removalCheckout.provider.orders.fetchPayments(...a)}};export const verifyRazorpaySignature=()=>true;export const verifyCapturedRazorpayPayment=async()=>{};',
  '@/lib/release-review-snapshot': 'export const releaseReviewSnapshotHash=async()=>global.removalCheckout.hash;',
  '@/lib/release-artist-verification': 'export class ArtistVerificationError extends Error {} export const selectedReleaseArtistIds=()=>[]; export const assertReleaseArtistVerification=async()=>{if(global.removalCheckout.verifyPhase){global.removalCheckout.reachedVerification=true;throw Error("FIXTURE_VERIFICATION_REACHED");}};',
  '@/lib/commerce-offers': 'export const isBeatSinglePackage=()=>false;export const BEAT_SINGLE_PRICE=120;',
  '@/lib/db': 'export const getSubscriptionByUserId=async()=>null;export const listArtistProfilesByUser=async()=>[];export const touchArtistProfiles=async()=>{};export const createNotification=async()=>{};',
  '@/lib/subscription-billing': 'export const subscriptionHasEntitlement=()=>false;export const subscriptionHasReleaseAllowance=()=>false;export const isSubscriptionProduct=()=>false;export const createProviderSubscription=async()=>{throw Error("unexpected subscription")};export const attachReservedSubscriptionRelease=async()=>{};export const releaseReservedSubscriptionSlot=async()=>{};export const reserveSubscriptionReleaseSlot=async()=>{};',
  '@/lib/first-release-promotion': 'export const FIRST_RELEASE_PROMOTION_CODE="FIRST_RELEASE_FREE";export const calculateFirstReleasePrice=({normalAmount})=>({originalAmount:normalAmount,discountAmount:99,finalAmount:normalAmount-99});export const getFirstReleaseEligibility=async()=>global.removalCheckout.eligibility??({eligible:false,reason:"promotion_inactive"});export const reserveFirstRelease=async()=>{if(global.removalCheckout.reservationError)throw Error(global.removalCheckout.reservationError);return {id:9}};export const redeemFirstRelease=async()=>{};export const releaseFirstReleaseReservation=async()=>{};export const trackFirstReleaseEvent=async()=>{};',
  '@/lib/distribution-db': 'export const getDistributionPricing=()=>149;export const createDistributionOrder=async(data)=>{global.removalCheckout.storedOrders.push({...data,id:99,currency:"INR",paymentStatus:"created",fulfilledAt:null});return {id:99};};export const getDetailedReleaseById=async()=>null;export const submitPaidDistributionRelease=async()=>{throw Error("unexpected submission")};export const updatePaidDistributionRelease=async()=>{throw Error("unexpected submission")};',
  '@/lib/payment-webhooks': 'export const confirmDistributionPayment=async(data)=>{const f=global.removalCheckout;f.captures.push(data);f.order.paymentStatus="paid";f.order.razorpayPaymentId=data.paymentId;};export const attachDistributionOrderRelease=async()=>{};export const claimDistributionOrderForSubmission=async()=>{};export const confirmDistributionEntitlement=async()=>{};export const releaseDistributionOrderClaim=async()=>{};',
  '@/lib/rate-limit': 'export const consumeRateLimit=async()=>({allowed:true});',
  '@/lib/release-track-save': 'export const releaseSaveFailure=()=>null;',
  '@/lib/distribution-service': 'export const submitRelease=async()=>{};',
  '@/lib/email/email-events': 'export const emailAppUrl=x=>x;export const sendReleaseEmail=async()=>{throw Error("unexpected email")};',
  '@/lib/distribution-asset-format': 'export const assertDireNoteAssetFormat=async()=>{};',
  '@/lib/growth': 'export const recordGrowthEvent=async()=>{};',
  '@/lib/release-asset-resolution': 'export const resolvePrivateReleaseArtworkUrl=async()=>null;',
  '@/lib/release-identifier-conflicts': 'export const findReleaseIdentifierConflicts=async()=>[];',
  '@/lib/distribution-auto-qc': 'export const runPendingDistributionQc=async()=>{};',
  '@/lib/release-attachment-validation': 'export const validateReleaseDocument=async()=>null;',
};
function order(offer, status = 'created') {
  return { id: 21, userId: 7, releaseId: 12, plan: 'one_time', currency: 'INR', amount: offer ? 50 : 149, creditsUsed: 0, razorpayOrderId: 'order_old', razorpayPaymentId: status === 'paid' ? 'payment_old' : null, paymentStatus: status, fulfilledAt: null, quoteSnapshot: quote(offer), createdAt: new Date() };
}
const checkoutRequest = body => new Request('https://hymn.fixture/api/distribution/payment/create-order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? basePayload) });
function verifyRequest() {
  const data = new FormData();
  data.set('payload', JSON.stringify({ draftReleaseId: 12, razorpay_order_id: 'order_old', razorpay_payment_id: 'payment_old', razorpay_signature: 'fixture', metadata: { ...basePayload, tracks: [{ artistProfileIds: [] }], contentType: 'original' } }));
  return new Request('https://hymn.fixture/api/distribution/payment/verify-submit', { method: 'POST', body: data });
}

(async () => {
  reset();
  const create = await load('app/api/distribution/payment/create-order/route.ts', commonMocks);
  const verify = await load('app/api/distribution/payment/verify-submit/route.ts', commonMocks);
  const failures = [];
  const test = async (name, run) => { try { await run(); console.log('PASS ' + name); } catch (error) { failures.push(name); console.error('FAIL ' + name + ': ' + error.message); } };

  await test('Paused stale client cannot create a free order', async () => {
    const f = reset();
    const r = await create.POST(checkoutRequest({ ...basePayload, promotionCode: CODE }));
    assert.equal(r.status, 409); assert.equal(f.providerCreated.length, 0);
    assert.equal((await r.json()).code, 'FIRST_RELEASE_OFFER_CHANGED');
  });
  await test('Pause racing reservation gives stale tab a clear refresh directive', async () => {
    const f=reset(); f.eligibility={eligible:true}; f.reservationError='The first-release offer is not available.';
    f.draft.metadata.promotionCode=CODE;
    const r=await create.POST(checkoutRequest({...basePayload,promotionCode:CODE}));const data=await r.json();
    assert.equal(r.status,409);assert.equal(data.code,'FIRST_RELEASE_OFFER_CHANGED');assert.equal(f.providerCreated.length,0);
  });
  await test('A full-price paid order remains reusable after offer removal', async () => {
    const f = reset(); f.order = order(false, 'paid');
    const r = await create.POST(checkoutRequest()); const result = await r.json();
    assert.equal(r.status, 200); assert.equal(result.paidOrderReusable, true);
    assert.equal(result.paymentId, 'payment_old'); assert.equal(f.providerCreated.length, 0);
  });
  await test('Resaving the same release cannot strand a captured quote behind a review-hash retry loop', async () => {
    const f = reset(); f.order = order(false, 'paid');
    const r = await create.POST(checkoutRequest()); assert.equal((await r.json()).paidOrderReusable, true);
    f.verifyPhase = true;
    const result = await verify.POST(verifyRequest());
    assert.equal(f.reachedVerification, true, `Paid checkout still blocked: ${JSON.stringify(await result.json())}`);
    assert.equal(f.providerCreated.length, 0);
  });
  await test('Captured old discounted payment is reconciled before replacement at the new full price', async () => {
    const f = reset(); f.order = order(true); f.captureOldOrder = true;
    const r = await create.POST(checkoutRequest()); const result = await r.json();
    assert(f.providerLookups.includes('order_old'), 'Previous attached provider checkout was never inspected');
    assert.equal(f.providerCreated.length, 0, 'New full-price charge requested while old discounted payment was captured');
    assert(result.paidOrderReusable === true || r.status === 409 || r.status === 503, 'Return the paid entitlement or a clear reconciliation directive');
  });
  await test('Provider lookup failure prevents replacing the old differently-priced offer checkout', async () => {
    const f = reset(); f.order = order(true); f.provider.orders.fetchPayments = async () => { throw Error('fixture provider temporarily unavailable'); };
    const r = await create.POST(checkoutRequest());
    assert.equal(f.providerCreated.length, 0, 'New charge created before old provider checkout could be reconciled');
    assert([409, 503].includes(r.status));
  });
  await test('Pending issued discount resumes unchanged after pause', async () => {
    const f = reset(); f.order = order(true);
    const r = await create.POST(checkoutRequest()); const data = await r.json();
    assert.equal(r.status, 200); assert.equal(data.orderId, 'order_old');
    assert.equal(data.amount, 5000); assert.equal(data.resumedOrder, true);
    assert.equal(f.providerCreated.length, 0); assert.equal(f.order.quoteSnapshot.firstReleaseDiscount, 99);
  });
  await test('Changed delivery dimensions block another charge', async () => {
    const f = reset(); f.order = order(true); f.order.quoteSnapshot.trackCount = 2;
    const r = await create.POST(checkoutRequest());
    assert.equal(r.status, 409); assert.equal(f.providerCreated.length, 0);
  });
  await test('Zero-value issued quote stays zero after pause', async () => {
    const f = reset(); f.order = order(true); f.order.amount = 0;
    Object.assign(f.order.quoteSnapshot, { payable: 0, subtotal: 0 });
    const r = await create.POST(checkoutRequest()); const data = await r.json();
    assert.equal(r.status, 200); assert.equal(data.requiresPayment, false);
    assert.equal(data.amount, 0); assert.equal(f.providerCreated.length, 0);
  });
  await test('A quote with different delivery options cannot be verified', async () => {
    const f = reset(); f.order = order(false, 'paid'); f.hash = 'old-review';
    f.order.quoteSnapshot.platforms = ['Spotify']; f.verifyPhase = true;
    const r = await verify.POST(verifyRequest());
    assert.equal(r.status, 409); assert.equal(f.reachedVerification, false);
  });
  await test('One customer cannot verify another customer order', async () => {
    const f = reset(); f.order = order(false, 'paid'); f.order.userId = 8; f.verifyPhase = true;
    const r = await verify.POST(verifyRequest()); assert.equal(r.status, 404); assert.equal(f.reachedVerification, false);
  });
  await test('Wrong reservation cannot verify a discounted checkout', async () => {
    const f = reset(); f.order = order(true, 'paid'); f.hash = 'old-review'; f.draft.reviewMetadataHash = f.hash; f.verifyPhase = true;
    f.db.promotionRedemption.findUnique = async () => ({ userId: 8, releaseId: 12, status: 'RESERVED', finalAmount: 50 });
    const r = await verify.POST(verifyRequest()); assert.equal(r.status, 409); assert.equal(f.reachedVerification, false);
  });
  if (failures.length) throw Error(`${failures.length} checkout regressions: ${failures.join('; ')}`);
  console.log('First-release removal checkout regressions passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
