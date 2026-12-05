const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

// Real customer components with isolated browser responses; never contacts production.
const output = path.resolve('.cache/first-release-removal-ui');
const baseRelease = {
  id: 25, userId: 51, status: 'draft', paymentStatus: 'pending', releaseType: 'single',
  releaseTitle: 'Preserved song', trackName: 'Preserved song', artistName: 'Fixture Artist',
  labelName: 'HYMN Music', contentType: 'Original/Exclusive Licensed', primaryGenre: 'Hip-Hop',
  secondaryGenre: 'Alternative Hip-Hop', language: 'Hindi', releaseDate: '2026-12-20',
  createdAt: '2026-11-03', copyrightOwner: 'Fixture Artist', publishingRights: 'Fixture Artist',
  artworkUrl: '/fixture-cover.png', platforms: ['Spotify', 'Instagram / Facebook'],
  ownershipConfirmed: true, noUnauthorizedSamples: true, collaboratorsCredited: true,
  platformCompliant: true, hymnNotLiable: true, agreedToTerms: true, falseMetadataAcknowledged: true,
  metadata: { promotionCode: 'FIRST_RELEASE_FREE' },
  tracks: [{ id: 400, trackNumber: 1, trackTitle: 'Preserved song', language: 'Hindi',
    audioUrl: '/api/assets/185/download', artistProfileIds: [10], primaryArtist: 'Fixture Artist',
    songwriters: 'Fixture Writer', composers: 'Fixture Writer', producers: 'Fixture Producer', duration: '02:37' }],
};
const artist = { id: 10, name: 'Fixture Artist', artistName: 'Fixture Artist',
  instagramUrl: 'https://instagram.com/fixture.artist', spotifyUrl: 'https://open.spotify.com/artist/7nQW2TLxs3otw6ZgYP6cjx' };

async function bundle() {
  await fs.mkdir(output, { recursive: true });
  await build({ stdin: { contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {ReleaseSummaryCard} from './components/release-summary-card';
    import {SubscriptionOptions} from './components/subscription-options';
    import {FirstReleaseFunnel} from './components/first-release-funnel';
    import {ReleaseForm} from './components/release-form';
    import {PortalLayout} from './components/portal-layout';
    import './app/styles/landing.css'; import './app/styles/portal.css';
    import './app/styles/workspace-enterprise.css'; import './app/styles/dashboard-design-system.css';
    import './app/styles/sidebar-consistency.css'; import './app/styles/workspace-navigation.css';
    import './app/styles/workspace-pages.css'; import './app/styles/distribution-consistency.css';
    import './app/styles/release-navigation-header.css';
    const root=createRoot(document.getElementById('root'));
    window.renderFixture=(next)=>{window.fixture=next;root.render(next.kind==='badge'
      ? <ReleaseSummaryCard release={next.release} href={'/distribution/start?edit='+next.release.id}/>
      : next.kind==='subscriptions' ? <SubscriptionOptions/>
      : next.kind==='funnel' ? <FirstReleaseFunnel eligibility={next.eligibility} query={{}}/>
      : <div className="hymn-portal-root"><PortalLayout><main className="distribution-start-page"><section className="shell"><ReleaseForm initialStage={3} selectedPlan="one_time" firstReleaseOffer={Boolean(next.firstReleaseOffer)} initialRelease={next.release}/></section></main></PortalLayout></div>);};
    window.renderFixture(window.fixture);
  `, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, outfile: path.join(output, 'ui.js'),
    jsx: 'automatic', external: ['/fonts/*'], define: { 'process.env': '{}', 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_FIRST_RELEASE_REVEAL_ENABLED': '"false"' },
    plugins: [{ name: 'browser-isolation', setup(builder) {
      builder.onResolve({ filter: /artwork-ocr-client$/ }, () => ({ path: 'ocr', namespace: 'ocr-fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'ocr-fixture' }, () => ({ contents: 'export async function scanArtworkText(){return []}' }));
      builder.onResolve({ filter: /^next\/(navigation|image|link)$/ }, args => ({ path: args.path, namespace: 'next-fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'next-fixture' }, args => ({ resolveDir: process.cwd(), contents: args.path.endsWith('navigation')
        ? 'export function usePathname(){return "/distribution/start"}export function useSearchParams(){return new URLSearchParams()}export function useRouter(){return {push(href){window.fixtureNavigated=href},replace(){},refresh(){window.fixtureRefreshes=(window.fixtureRefreshes||0)+1}}}'
        : `import React from 'react';export default function C({children,fill,priority,unoptimized,prefetch,...props}){return React.createElement('${args.path.endsWith('image') ? 'img' : 'a'}',props,children)}` }));
    } }],
  });
  const css = await require('postcss')([require('tailwindcss')({ content: ['./components/**/*.{ts,tsx}'], theme: { extend: {} }, plugins: [] })])
    .process(await fs.readFile('app/globals.css', 'utf8'), { from: 'app/globals.css' });
  await fs.writeFile(path.join(output, 'global.css'), css.css);
}

function wav() {
  const data = Buffer.alloc(16044); data.write('RIFF'); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(8000, 24);
  data.writeUInt32LE(16000, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(16000, 40); return data;
}

async function mount(browser, fixture, width = 390) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const state = { eligibility: { authenticated: true, eligible: false, reason: 'promotion_inactive' }, eligibilityStatus: 200,
    savedOffer: false, orderCode: null, orders: [], eligibilityCalls: [], errors: [] };
  const cover = await require('sharp')({ create: { width: 3000, height: 3000, channels: 3, background: '#405f82' } }).png().toBuffer();
  page.on('pageerror', error => { state.errors.push(error.message); console.error('Browser fixture ' + fixture.kind + ': ' + error.message); });
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (request.resourceType() === 'document') return route.fulfill({ contentType: 'text/html', body: '<html data-theme="dark"><body><div id="root"></div><script>window.fixture=' + JSON.stringify(fixture) + ';window.fixtureRefreshes=0;window.Razorpay=class{constructor(o){window.paymentOptions=o}on(){}open(){window.paymentOpened=true}};</script></body></html>' });
    if (url.pathname === '/api/promotions/first-release' && request.method() === 'GET') {
      state.eligibilityCalls.push(url); return route.fulfill({ status: state.eligibilityStatus, json: state.eligibility });
    }
    if (url.pathname === '/fixture-cover.png') return route.fulfill({ contentType: 'image/png', body: cover });
    if (url.pathname.startsWith('/api/assets/')) return route.fulfill({ contentType: 'audio/wav', body: wav() });
    if (url.pathname === '/api/distribution/save-draft') return route.fulfill({ json: { release: { ...baseRelease, draftVersion: '2026-12-05T10:00:00.000Z' }, firstReleaseOffer: state.savedOffer } });
    if (url.pathname === '/api/distribution/review-confirm') return route.fulfill({ json: { updatedAt: '2026-12-05T10:00:01.000Z' } });
    if (url.pathname === '/api/distribution/payment/create-order') {
      state.orders.push(request.postDataJSON());
      if (state.orderCode) return route.fulfill({ status: 409, json: { code: state.orderCode, error: 'The offer changed. Your draft is saved. Review the standard charges before continuing.' } });
      return route.fulfill({ json: { requiresPayment: true, key: 'fixture', orderId: 'order_fixture', amount: 14900, currency: 'INR', displayAmount: 149,
        quote: { currency: 'INR', basePrice: 99, ugcAddon: 50, firstReleaseDiscount: 0, payable: 149 } } });
    }
    if (url.pathname.includes('artist-verification')) return route.fulfill({ json: { profiles: [], artists: [], required: [], requiresConfirmation: false } });
    if (request.method() === 'PATCH') return route.fulfill({ json: { draft: { id: 25, updatedAt: '2026-12-05T09:00:00.000Z' } } });
    return route.fulfill({ json: { artists: [artist], profiles: [], sessions: [], requests: [], workspaces: [], notifications: [] } });
  });
  page.on('dialog', dialog => dialog.accept());
  await page.goto('https://hymn.fixture/distribution/start');
  await page.addStyleTag({ path: path.join(output, 'global.css') });
  await page.addStyleTag({ path: path.join(output, 'ui.css') });
  await page.addScriptTag({ path: path.join(output, 'ui.js') });
  if (fixture.kind !== 'subscriptions') await expect(page.locator('#root')).not.toBeEmpty();
  else await page.waitForTimeout(100);
  return { page, state };
}

async function confirmSubmission(page) {
  await page.getByRole('button', { name: 'Review release', exact: true }).last().click();
  const review = page.getByRole('dialog', { name: 'Review your release', exact: true });
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: /Continue to Checkout|Submit your release/ }).click();
  const final = page.getByRole('dialog', { name: 'One final confirmation', exact: true });
  await expect(final).toBeVisible(); await final.getByRole('button', { name: 'I agree - submit release', exact: true }).click();
}

async function main() {
  await bundle(); const browser = await chromium.launch(); const failures = [];
  const check = async (name, work) => { try { await work(); console.log('PASS ' + name); } catch (error) { failures.push({ name, error: error.message }); console.error('FAIL ' + name + ': ' + error.message); } };
  try {
    for (const width of [390, 1440]) {
      for (const authenticated of [false, true]) for (const reason of ['promotion_inactive', 'promotion_exhausted', 'promotion_excluded']) await check(`${width}px ${authenticated ? 'signed-in' : 'signed-out'} funnel ${reason}`, async () => {
        const { page, state } = await mount(browser, { kind: 'funnel', eligibility: { authenticated, eligible: false, reason } }, width);
        try { await expect(page.getByRole('link', { name: 'Start your next release' })).toBeVisible();
          await expect(page.getByText(/CLAIM MY FREE RELEASE|START MY FREE RELEASE/)).toHaveCount(0);
          if (reason === 'promotion_excluded') await expect(page.locator('main')).not.toContainText('gift has already been used');
          assert.deepEqual(state.errors, []);
        } finally { await page.close(); }
      });
      await check(`${width}px subscriptions refresh pause, outage and re-enable`, async () => {
        const { page, state } = await mount(browser, { kind: 'subscriptions' }, width);
        try {
          for (const scenario of [
            { response: { authenticated: false, eligible: false, reason: 'promotion_inactive' }, status: 200, offer: 'one-time' },
            { response: { authenticated: true, eligible: false, reason: 'promotion_excluded' }, status: 200, offer: 'one-time' },
            { response: { authenticated: true, eligible: true, reason: 'available' }, status: 200, offer: 'gift' },
            { response: {}, status: 503, offer: 'unverified' },
          ]) {
            state.eligibility = scenario.response; state.eligibilityStatus = scenario.status;
            await page.evaluate(() => window.dispatchEvent(new Event('hymn-open-subscriptions')));
            await expect(page.locator('.subscription-first-release')).toHaveAttribute('data-offer', scenario.offer);
            if (scenario.offer !== 'gift') await expect(page.getByRole('link', { name: 'Start free' })).toHaveCount(0);
            await page.getByRole('button', { name: 'Close subscriptions', exact: true }).click();
          }
          assert.equal(state.eligibilityCalls.length, 4); assert.deepEqual(state.errors, []);
        } finally { await page.close(); }
      });
    }
    await check('draft badge scopes eligibility and refreshes paused or failed checks', async () => {
      const { page, state } = await mount(browser, { kind: 'badge', release: baseRelease });
      try {
        await expect.poll(() => state.eligibilityCalls.length).toBeGreaterThan(0);
        assert.equal(state.eligibilityCalls[0].searchParams.get('releaseId'), '25');
        await expect(page.getByText('Free release', { exact: true })).toHaveCount(0);
        state.eligibility = { authenticated: true, eligible: true, reason: 'reserved' };
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(page.getByText('Free release', { exact: true })).toBeVisible();
        state.eligibility = { authenticated: true, eligible: false, reason: 'promotion_inactive' };
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(page.getByText('Free release', { exact: true })).toHaveCount(0);
        state.eligibility = { authenticated: true, eligible: true, reason: 'available' };
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(page.getByText('Free release', { exact: true })).toBeVisible();
        state.eligibilityStatus = 503;
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(page.getByText('Free release', { exact: true })).toHaveCount(0);
      } finally { await page.close(); }
    });
    await check('another reserved or excluded draft never gets a free badge', async () => {
      const { page, state } = await mount(browser, { kind: 'badge', release: baseRelease });
      try {
        state.eligibility = { authenticated: true, eligible: false, reason: 'reserved' };
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(page.getByText('Free release', { exact: true })).toHaveCount(0);
        state.eligibility = { authenticated: true, eligible: true, reason: 'available' };
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(page.getByText('Free release', { exact: true })).toBeVisible();
        state.eligibility = { authenticated: true, eligible: false, reason: 'promotion_excluded' };
        await page.evaluate(release => window.renderFixture({ kind: 'badge', release: { ...release, id: 26, metadata: { promotionCode: 'FIRST_RELEASE_FREE', firstReleaseOfferExcluded: true } } }), baseRelease);
        await expect(page.getByText('Free release', { exact: true })).toHaveCount(0);
        await expect.poll(() => state.eligibilityCalls.at(-1)?.searchParams.get('releaseId')).toBe('26');
      } finally { await page.close(); }
    });
    for (const width of [390, 1440]) {
      await check(`${width}px paid gift correction header asks for no new payment`, async () => {
        const { page } = await mount(browser, { kind: 'form', release: { ...baseRelease, status: 'changes_requested', paymentStatus: 'paid' } }, width);
        try { await expect(page.locator('.release-due-today')).toContainText(/0|No additional payment|Paid/i); }
        finally { await page.close(); }
      });
      await check(`${width}px stale gift stops before order when saved draft loses eligibility`, async () => {
        const { page, state } = await mount(browser, { kind: 'form', firstReleaseOffer: true, release: baseRelease }, width);
        try { await confirmSubmission(page); await expect(page.getByRole('alert').filter({ hasText: 'Review the standard charges' })).toBeVisible();
          assert.equal(state.orders.length, 0); assert(await page.evaluate(() => window.fixtureRefreshes > 0));
          assert.equal(await page.evaluate(() => window.paymentOpened), undefined); }
        finally { await page.close(); }
      });
      for (const code of ['promotion_inactive', 'promotion_exhausted', 'promotion_excluded', 'reserved', 'release_already_submitted', 'already_redeemed', 'FIRST_RELEASE_OFFER_CHANGED']) await check(`${width}px checkout eligibility changed: ${code}`, async () => {
        const { page, state } = await mount(browser, { kind: 'form', firstReleaseOffer: true, release: baseRelease }, width);
        state.savedOffer = true; state.orderCode = code;
        try { await confirmSubmission(page); await expect(page.getByRole('alert').filter({ hasText: 'Review the standard charges' })).toBeVisible();
          assert.equal(state.orders.length, 1); assert(await page.evaluate(() => window.fixtureRefreshes > 0));
          assert.equal(await page.evaluate(() => window.paymentOpened), undefined);
          await expect(page.locator('body')).toContainText('Preserved song'); }
        finally { await page.close(); }
      });
    }
  } finally { await browser.close(); }
  if (failures.length) { console.error(JSON.stringify(failures, null, 2)); throw new Error(`${failures.length} offer-removal UI regression scenario(s) failed`); }
  console.log('All first-release removal customer UI scenarios passed. No live services were contacted.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
