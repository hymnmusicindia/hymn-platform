const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

(async () => {
  const out = path.resolve('.cache/revenue-ledger-browser');
  await fs.mkdir(out, { recursive: true });
  const base = { currency: 'INR', customer: 'artist@fixture.invalid', userId: 7, customerName: 'Mira Kapoor', customerEmail: 'artist@fixture.invalid', customerAvatar: '/fixture-avatar.svg', evidence: 'gateway', date: '2026-12-27T09:30:00Z', reference: 'pay_fixture_a' };
  const entries = [
    { ...base, id: 'subscription:1', channel: 'Subscriptions', service: 'yearly', receipt: 1099, hymn: 1099 },
    { ...base, id: 'distribution:1', date: '2026-12-26T09:00:00Z', channel: 'Distribution', service: 'one_time', receipt: 99, hymn: 99, sourceHref: '/admin?tab=releases&releaseId=71', reference: 'pay_fixture_b' },
    { ...base, id: 'distribution:2', date: '2026-12-25T09:00:00Z', channel: 'Distribution', receipt: 0, hymn: 0, evidence: 'ledger', funding: 'subscription', reference: 'subscription_covered' },
    { ...base, id: 'distribution:3', date: '2026-12-24T09:00:00Z', channel: 'Distribution', receipt: 0, hymn: 0, evidence: 'ledger', funding: 'credits', creditsUsed: 99, reference: 'credits_fixture' },
    { ...base, id: 'manual:1', date: '2026-11-01T09:00:00Z', channel: 'Subscriptions', service: 'half_yearly', receipt: 300, hymn: 300, evidence: 'merchant_confirmation', reference: 'HYMN-MR-fixture' },
    ...Array.from({ length: 8 }, (_, index) => ({ ...base, id: 'other:' + index, userId: 8 + index, customerName: 'Customer ' + (index + 1), customerAvatar: index === 0 ? '/broken.png' : null, customerEmail: 'customer' + index + '@fixture.invalid', channel: 'Beat Store', service: 'Late night · WAV licence', receipt: 120 + index, hymn: 36, date: '2026-10-20T09:00:00Z', reference: 'pay_other_' + index }))
  ];
  const customer = { user: { id: 7, name: 'Mira Kapoor', email: 'artist@fixture.invalid', avatar: '/fixture-avatar.svg', status: 'ACTIVE', role: 'CUSTOMER', createdAt: '2026-08-14T09:00:00Z' }, subscription: { plan: 'yearly', planName: 'Yearly', status: 'active', entitled: true, expiryDate: '2027-12-27', currentPeriodEnd: null, cancelAtPeriodEnd: false, releasesUsed: 4, releaseLimit: null }, catalogue: { total: 9, live: 4, drafts: 2, inReview: 1, changesRequested: 1, rejected: 1, releases: [{ id: 71, title: 'City after dark', artistName: 'Mira', artworkUrl: null, status: 'UNDER_REVIEW', updatedAt: '2026-12-27' }, { id: 72, title: 'Another beginning', artistName: 'Mira', artworkUrl: null, status: 'DRAFT', updatedAt: '2026-12-26' }] }, openSupport: 1, studioProjects: 2, links: { user: '/admin?tab=users&userId=7' }, generatedAt: '2026-12-29T10:00:00Z' };
  await build({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `import React from 'react';import{createRoot}from'react-dom/client';import{AdminRevenueWorkspace}from'./components/admin-revenue-workspace';createRoot(document.getElementById('root')).render(<AdminRevenueWorkspace entries={${JSON.stringify(entries)}} onPayments={()=>{}}/>);` }, outfile: path.join(out, 'ui.js'), bundle: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'next', setup(b) {
    b.onResolve({ filter: /^next\/(link|image)$/ }, a => ({ path: a.path, namespace: 'next' }));
    b.onLoad({ filter: /.*/, namespace: 'next' }, a => ({ loader: 'tsx', resolveDir: process.cwd(), contents: a.path.endsWith('image') ? `import React from'react';export default function Image({unoptimized,priority,fill,...props}){return <img {...props}/>}` : `import React from'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}` }));
  }}] });
  const css = await require('postcss')([require('tailwindcss')({ content: ['./components/**/*.{ts,tsx}'], theme: { extend: {} }, plugins: [] })]).process(await fs.readFile('app/globals.css', 'utf8'), { from: 'app/globals.css' });
  await fs.writeFile(path.join(out, 'global.css'), css.css);
  const layout = await fs.readFile('app/layout.tsx', 'utf8'), styles = [...layout.matchAll(/import ["']\.\/styles\/([^"']+)["']/g)].map(match => 'app/styles/' + match[1]);
  const browser = await chromium.launch();
  try {
    for (const theme of ['dark', 'light']) for (const width of [1440, 1024, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 1080 } });
      const errors = []; let fail = true;
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://revenue.fixture/**', route => {
        const url = new URL(route.request().url());
        if (url.pathname === '/fixture-avatar.svg') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#7c8b91"/><circle cx="40" cy="29" r="14" fill="#d1bca9"/><ellipse cx="40" cy="75" rx="29" ry="29" fill="#263d48"/></svg>' });
        if (url.pathname === '/broken.png') return route.fulfill({ status: 404, body: '' });
        if (url.pathname.startsWith('/api/admin/revenue/customers/')) return route.fulfill({ status: fail ? 503 : 200, json: fail ? { error: 'Customer overview is temporarily unavailable. Please retry.' } : customer });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { views: [], version: 0, items: [] } });
        return route.fulfill({ contentType: 'text/html', body: '<html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>' });
      });
      await page.goto('https://revenue.fixture/');
      await page.addStyleTag({ path: path.join(out, 'global.css') });
      for (const file of styles) await page.addStyleTag({ path: file });
      await page.addStyleTag({ path: path.join(out, 'ui.css') });
      await page.addStyleTag({ content: '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:Arial,sans-serif}#root{padding:32px;max-width:1480px;margin:auto}@media(max-width:600px){#root{padding:18px 12px}}' });
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      await page.addScriptTag({ path: path.join(out, 'ui.js') });
      await expect(page.getByRole('heading', { name: 'Revenue, in focus.' })).toBeVisible();
      const ledger = page.getByRole('region', { name: 'Revenue ledger' });
      await expect(ledger.getByRole('button', { name: 'View Subscriptions entry for Mira Kapoor' }).first()).toBeVisible();
      await page.screenshot({ path: path.join(out, `ledger-${theme}-${width}.png`), fullPage: true });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Page overflow');
      await ledger.getByRole('combobox', { name: 'Ledger entry type' }).selectOption('payments');
      await expect(ledger.getByText('Plan covered', { exact: true })).toHaveCount(0);
      await ledger.getByRole('combobox', { name: 'Ledger entry type' }).selectOption('non-cash');
      await expect(ledger.getByText('Plan covered', { exact: true })).toBeVisible();
      await expect(ledger.getByText('Credits used', { exact: true })).toBeVisible();
      await ledger.getByRole('combobox', { name: 'Ledger entry type' }).selectOption('all');
      await ledger.getByRole('textbox', { name: 'Search revenue ledger' }).fill('pay_fixture_b');
      await expect(ledger.getByRole('button', { name: /View .* entry for/ })).toHaveCount(1);
      const row = ledger.getByRole('button', { name: 'View Distribution entry for Mira Kapoor' });
      await row.focus(); await page.keyboard.press('Enter');
      const drawer = page.getByRole('dialog', { name: 'Payment & customer' });
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole('link', { name: 'Open related record' })).toHaveAttribute('href', '/admin?tab=releases&releaseId=71');
      await drawer.getByRole('button', { name: 'Customer overview', exact: true }).click();
      await expect(drawer.getByRole('alert')).toContainText('temporarily unavailable');
      // Unfiltered lifetime receipts: 1099 + 99 + 300. Covered releases add zero.
      await expect(drawer.getByText('₹1,498.00', { exact: true }).last()).toBeVisible();
      fail = false;
      await drawer.getByRole('button', { name: 'Retry customer overview' }).click();
      await expect(drawer.getByLabel('Current release counts')).toContainText('Drafts');
      await expect(drawer.getByRole('link', { name: 'Open customer workspace' })).toHaveAttribute('href', '/admin?tab=users&userId=7');
      assert.equal(await drawer.evaluate(element => element.scrollWidth > element.clientWidth + 1), false, 'Drawer overflow');
      await drawer.evaluate(element => element.scrollTop = 0);
      await page.screenshot({ path: path.join(out, `customer-${theme}-${width}.png`), fullPage: true });
      await page.keyboard.press('Escape'); await expect(drawer).toHaveCount(0); await expect(row).toBeFocused();
      await ledger.getByRole('button', { name: 'Clear ledger search' }).click();
      await ledger.getByRole('button', { name: 'Next ledger page' }).click();
      await expect(ledger.getByText('11–13 of 13')).toBeVisible();
      await page.getByText('Revenue insights', { exact: false }).first().click();
      await expect(page.getByRole('img', { name: /HYMN share by source/ })).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Expanded chart overflow');
      if (width === 1440) {
        await page.evaluate(() => document.getElementById('root').style.width = '640px');
        assert.equal(await ledger.evaluate(element => element.scrollWidth > element.clientWidth + 1), false, 'Sidebar-constrained ledger overflow');
        assert.equal(await ledger.locator('ul').getByRole('button').first().evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length), 2, 'Compact rows follow container width');
      }
      assert.deepEqual(errors, []);
      await page.close(); console.log(`PASS ${theme} ${width}px: customer-first ledger, search/pagination, non-cash labels, keyboard drawer, failure/retry, unfiltered lifetime payments, profile links, charts and no overflow.`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
