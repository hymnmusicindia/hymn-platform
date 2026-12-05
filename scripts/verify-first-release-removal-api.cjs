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

let session = { sub: 7 }, owner = true, outage = false, calls = [];
global.offerApiFixture = { session, owner, outage, calls };
(async () => {
 const route = await load('app/api/promotions/first-release/route.ts', {
  '@/lib/session': 'export const getSession=async()=>global.offerApiFixture.session;',
  '@/lib/prisma': 'export const prisma={release:{findFirst:async()=>global.offerApiFixture.owner?{id:12}:null}};',
  '@/lib/first-release-promotion': 'export const isFirstReleaseOfferAvailable=async()=>false;export const trackFirstReleaseEvent=async()=>{};export const getFirstReleaseEligibility=async(...args)=>{global.offerApiFixture.calls.push(args);if(global.offerApiFixture.outage)throw Error("PRIVATE DATABASE DETAILS");return {eligible:false,reason:"promotion_excluded"}};',
  '@/lib/rate-limit': 'export const consumeRateLimit=async()=>({allowed:true});export const requestIdentity=()=>"fixture";'
 });
 const get = query => route.GET(new Request('https://hymn.fixture/api/promotions/first-release'+query));
 for (const bad of ['0','-1','abc','1.5','9007199254740992','']) assert.equal((await get('?releaseId='+bad)).status,400);
 let response=await get('?releaseId=12');assert.equal(response.status,200);assert.deepEqual(calls.at(-1),[7,12]);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 global.offerApiFixture.owner=false;assert.equal((await get('?releaseId=12')).status,404);
 global.offerApiFixture.session=null;assert.equal((await get('?releaseId=12')).status,401);
 response=await get('');assert.equal((await response.json()).reason,'promotion_inactive');
 global.offerApiFixture.session=session;global.offerApiFixture.outage=true;response=await get('');assert.equal(response.status,503);assert(!(await response.text()).includes('PRIVATE'));
 console.log('PASS scoped eligibility: invalid IDs, ownership, authentication, private caching, paused guest and sanitized outage');
})().catch(error=>{console.error(error);process.exitCode=1});
