const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

(async () => {
  const out = path.resolve('.tmp/service-bundles-browser');
  await fs.mkdir(out, { recursive: true });
  const domain = await fs.readFile('lib/consultation-domain.ts', 'utf8');
  const interests = domain.match(/export const CONSULTATION_INTERESTS = ([\s\S]*?) as const;/)[1];
  await build({
    stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {BundleBuilder} from './components/bundle-builder'; import {ConsultationPortal} from './components/consultation-portal'; createRoot(document.getElementById('root')).render(location.pathname==='/consultation'?<ConsultationPortal/>:<BundleBuilder/>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, outfile: path.join(out, 'ui.js'), jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'fixture-boundaries', setup(b) {
      b.onResolve({ filter: /^(next\/|@\/components\/(email-auth-form|google-auth-button)$|@\/lib\/consultation-domain$)/ }, a => ({ path: a.path, namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => {
        const contents = a.path === 'next/image' ? `import React from 'react';export default function Image({priority,fill,unoptimized,...props}){return <img {...props}/>}`
          : a.path === 'next/link' ? `import React from 'react';export default function Link({prefetch,children,...props}){return <a {...props}>{children}</a>}`
          : a.path.includes('consultation-domain') ? `export const CONSULTATION_INTERESTS=${interests};`
          : `import React from 'react';export function EmailAuthForm(){return <div>Sign in</div>}export function GoogleAuthButton(){return <button>Google sign in</button>}`;
        return { contents, loader: 'tsx', resolveDir: process.cwd() };
      });
    } }],
  });
  const tokens = await fs.readFile('app/styles/theme-tokens.css', 'utf8');
  const base = `*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--text);font-family:Arial,sans-serif}button,input,textarea,select{font:inherit} ${tokens}`;
  const logo = await fs.readFile('public/assets/hymn-logo-320.webp');
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 768, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 960 }, reducedMotion: 'reduce' });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.route('https://hymn.test/**', route => route.request().url().includes('/assets/') ? route.fulfill({ contentType: 'image/webp', body: logo }) : route.fulfill({ contentType: 'text/html', body: '<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>' }));
      await page.goto('https://hymn.test/bundles');
      await page.addStyleTag({ content: base }); await page.addStyleTag({ path: path.join(out, 'ui.css') }); await page.addScriptTag({ path: path.join(out, 'ui.js') });
      await expect(page.getByRole('heading', { name: 'Your sound. Your release. Your combination.' })).toBeVisible();
      const checks = page.getByRole('checkbox');
      for (let mask = 0; mask < 8; mask++) {
        for (let i = 0; i < 3; i++) { const desired = Boolean(mask & (1 << i)); if (await checks.nth(i).isChecked() !== desired) await checks.nth(i).press('Space'); }
        const count = [0, 1, 2].filter(i => mask & (1 << i)).length;
        if (!count) await expect(page.getByRole('button', { name: 'Select a service first' })).toBeDisabled();
        else {
          const href = await page.getByRole('link', { name: 'Request a team callback' }).getAttribute('href');
          const selected = new URL(href, 'https://hymn.test').searchParams.get('bundle').split(',');
          assert.deepEqual(selected, ['distribution', 'curation', 'beat'].filter((_, i) => mask & (1 << i)));
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Overflow at ${width}px / ${mask}`);
      }
      await page.getByRole('button', { name: 'Release & discovery Your single, with editorial consideration.' }).click();
      await expect(checks.nth(0)).toBeChecked(); await expect(checks.nth(1)).toBeChecked(); await expect(checks.nth(2)).not.toBeChecked();
      await page.getByRole('button', { name: 'Create & release The right beat. A plan for your release.' }).click();
      await expect(checks.nth(1)).not.toBeChecked(); await expect(checks.nth(2)).toBeChecked();
      await page.getByRole('button', { name: 'The complete release Sound, release and playlist consideration.' }).click();
      for (let i = 0; i < 3; i++) await expect(checks.nth(i)).toBeChecked();
      await page.screenshot({ path: path.join(out, `${width}-dark.png`), fullPage: true });
      await page.evaluate(() => document.documentElement.dataset.theme = 'light');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: path.join(out, `${width}-light.png`), fullPage: true });
      assert.deepEqual(errors, []); await page.close();
      console.log(`PASS ${width}px: 8 combinations, keyboard selection, presets, callback URL, empty selection and dark/light viewport fit.`);
    }
    const page = await browser.newPage();
    let submitted = null;
    await page.route('https://hymn.test/**', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.pathname === '/api/consultation') {
        if (request.method() === 'POST') {
          submitted = request.postDataJSON();
          return route.fulfill({ json: { id: 'fixture', fullName: submitted.fullName, email: 'fixture@example.test', phone: submitted.phone, interests: submitted.interests, preferredCallback: null, status: 'NEW_LEAD', assigned: false } });
        }
        return route.fulfill({ json: url.searchParams.get('mode') === 'profile' ? { account: { id: 1, name: 'Fixture Artist', email: 'fixture@example.test', mobile: '+919876543210' } } : { dates: [] } });
      }
      return route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' });
    });
    await page.goto('https://hymn.test/consultation?bundle=beat,distribution&price=0&utm_campaign=service-bundles');
    await page.addStyleTag({ content: base }); await page.addStyleTag({ path: path.join(out, 'ui.css') }); await page.addScriptTag({ path: path.join(out, 'ui.js') });
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByLabel('Full name')).toHaveValue('Fixture Artist');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Where can we reach you?' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Distribution of Songs' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Purchase Beats' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Playlist Curation' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('textarea')).toHaveValue(/HYMN bundle enquiry: Create & release/);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Request my free consultation' }).click();
    await expect(page.getByRole('alert')).toContainText('Please agree'); assert.equal(submitted, null);
    await page.getByRole('checkbox').first().check();
    await page.getByRole('button', { name: 'Request my free consultation' }).click();
    await expect(page.getByText('REQUEST RECEIVED', { exact: true })).toBeVisible();
    assert.deepEqual(submitted.interests, ['DISTRIBUTION', 'BEAT_PURCHASE']);
    assert.match(submitted.otherRequirement, /Create & release/);
    assert.equal(submitted.marketingConsent, false); assert.equal(submitted.consent, true);
    assert.equal('price' in submitted, false); assert.equal('amount' in submitted, false);
    await page.evaluate(() => sessionStorage.setItem('hymn-consultation-draft-v1', JSON.stringify({ step: 5, draft: {
      interests: ['DISTRIBUTION','PLAYLIST_CURATION','BEAT_PURCHASE','MIX_MASTER'],
      otherRequirement: 'Personal notes '.repeat(140).slice(0, 1900), consent: true, marketingConsent: false,
      fullName: 'Fixture Artist', phone: '9876543210', dialCode: '91', countryCode: 'IN', campaign: 'service-bundles',
    } })));
    await page.goto('https://hymn.test/consultation?bundle=beat');
    await page.addStyleTag({ content: base }); await page.addStyleTag({ path: path.join(out, 'ui.css') }); await page.addScriptTag({ path: path.join(out, 'ui.js') });
    await expect(page.getByRole('heading', { name: 'What do you need help with?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Distribution of Songs' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: 'Playlist Curation' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: 'Mixing & Mastering' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('textarea')).toHaveValue('Personal notes '.repeat(140).slice(0,1900));
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('hymn-consultation-draft-v1')).draft.consent)).toBe(false);
    await page.close();
    console.log('PASS returning draft: removed services stay removed, unrelated interests and long personal notes preserved, changed selection requires fresh consent.');
    console.log('PASS callback flow: preselected interests, editable context, explicit consent and CRM request payload; no entitlement or price accepted from URL.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
