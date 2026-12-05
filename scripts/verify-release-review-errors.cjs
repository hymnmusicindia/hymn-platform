const assert = require('node:assert/strict');
const { build } = require('esbuild');
const Module = require('node:module');
const path = require('node:path');

(async () => {
  global.reviewAuth = { user: { id: 7 } };
  global.reviewDraft = { id: 12 };
  global.reviewValidation = {
    ready: false, warnings: [],
    payload: { artists: [{ name: 'Primary' }], featuring_artists: [{ name: 'Guest' }], tracks: [{ artists: [{ name: 'Track artist' }], featuring_artists: [{ name: 'Track guest' }] }], private: 'MUST_NOT_LEAK' },
    issues: ['artists.0.instagram_url', 'featuring_artists.0.instagram_url', 'tracks.0.artists.0.instagram_url', 'tracks.0.featuring_artists.0.instagram_url', 'albumLanguage'].map(field => ({ field, message: 'Review this detail.' })),
  };
  const fixtures = {
    '@/lib/access': 'export const requireUser=async()=>global.reviewAuth;',
    '@/lib/policy-agreement': 'export const requireCurrentPolicyAcceptance=async()=>null;',
    '@/lib/prisma': 'export const prisma={release:{findFirst:async()=>global.reviewDraft}};',
    '@/lib/release-review-snapshot': 'export const releaseReviewSnapshotHash=async()=>{throw Error("Invalid reviews must not reach payment review confirmation")};',
    '@/lib/distribution-db': 'export const getDetailedReleaseById=async()=>({id:12,userId:7,tracks:[]});',
    '@/lib/direnote-readiness': 'export const validateReleaseForDireNote=async()=>global.reviewValidation;',
    '@/lib/release-identifier-conflicts': 'export const findReleaseIdentifierConflicts=async()=>[];',
    '@/lib/release-artist-verification': 'export class ArtistVerificationError extends Error{constructor(message,artistName){super(message);this.artistName=artistName}};export const assertReleaseArtistVerification=async()=>{if(global.reviewArtistMissing)throw new ArtistVerificationError("Instagram is required.","Missing Artist")};',
  };
  const result = await build({ entryPoints: ['app/api/distribution/review-confirm/route.ts'], write: false, bundle: true, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'review-error-fixture', setup(b) {
    b.onResolve({ filter: /.*/ }, args => fixtures[args.path] ? { path: args.path, namespace: 'fixture' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: fixtures[args.path] }));
  } }] });
  const filename = path.resolve('.cache/review-error-fixture.cjs');
  const fixture = new Module(filename, module); fixture.filename = filename; fixture.paths = Module._nodeModulePaths(process.cwd()); fixture._compile(result.outputFiles[0].text, filename);
  const request = id => new Request('https://hymn.fixture/api/distribution/review-confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ releaseId: id }) });
  const { POST } = fixture.exports;
  const response = await POST(request(12)); assert.equal(response.status, 422);
  const body = await response.json();
  assert.deepEqual(body.errors.map(issue => issue.artistName), ['Primary', 'Guest', 'Track artist', 'Track guest', undefined]);
  assert.equal(body.code, 'RELEASE_VALIDATION_FAILED'); assert(!JSON.stringify(body).includes('MUST_NOT_LEAK'));
  global.reviewArtistMissing = true;
  const missingArtist = await POST(request(12)); assert.equal(missingArtist.status, 409);
  const missingBody = await missingArtist.json(); assert.equal(missingBody.code, 'ARTIST_INSTAGRAM_REQUIRED'); assert.equal(missingBody.errors[0].artistName, 'Missing Artist');
  global.reviewArtistMissing = false;
  assert.equal((await POST(request('bad'))).status, 400);
  global.reviewDraft = null; assert.equal((await POST(request(12))).status, 404);
  global.reviewAuth = { error: new Response('Unauthorized', { status: 401 }) }; assert.equal((await POST(request(12))).status, 401);
  console.log('Review errors: primary/track/featured artist correction targets, metadata errors, no private payload exposure, authentication and draft ownership checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
