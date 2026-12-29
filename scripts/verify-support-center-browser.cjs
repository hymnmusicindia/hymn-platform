const assert = require('node:assert/strict'), fs = require('node:fs/promises'), path = require('node:path');
const { build } = require('esbuild'), { chromium, expect } = require('@playwright/test');
(async () => {
  const out = path.resolve('.cache/support-center-browser'); await fs.mkdir(out, { recursive: true });
  const ticket = { id: 1, userId: 7, customerName: 'Mira Kapoor', subject: 'Help with my release delivery', message: 'Please check the delivery of the selected recording. One store is still missing.', status: 'in_progress', priority: 'normal', category: 'distribution', relatedReleaseId: 71, details: { serviceKey: 'distribution', issueKey: 'delivery', language: 'Hindi', email: 'artist@fixture.invalid', releaseTitle: 'City after dark', trackId: 171, trackTitle: 'City after dark - radio edit', trackNumber: 2 }, replies: [{ id: 'reply1', kind: 'solution', body: 'We are checking the store delivery for your selected track and will update this request.', subject: 'Your HYMN support update', status: 'SENT', createdAt: '2026-12-28T10:00:00Z' }], createdAt: '2026-12-27T09:00:00Z', updatedAt: '2026-12-28T10:00:00Z' };
  const context = { releases: [{ id: 71, label: 'City after dark · Mira', tracks: [{ id: 170, title: 'City after dark', trackNumber: 1 }, { id: 171, title: 'City after dark - radio edit', trackNumber: 2 }] }], purchases: [{ id: 8, label: 'Beat licence #8' }], payouts: [{ id: 9, label: 'Payout #9' }], orders: [{ id: 10, label: 'Order #10' }], projects: [{ id: 11, label: 'Mix project' }] };
  await build({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{SupportWorkspace}from'./components/support-workspace';import{AdminSupportWorkspace}from'./components/admin-support-workspace';function App(){const[tickets,setTickets]=useState([${JSON.stringify(ticket)}]);const update=ticket=>setTickets(items=>[ticket,...items.filter(item=>item.id!==ticket.id)]);return new URLSearchParams(location.search).get('view')==='admin'?<AdminSupportWorkspace tickets={tickets} onUpdated={update} canReadUsers/>:<SupportWorkspace name="Mira Kapoor" email="artist@fixture.invalid" phone="+919876543210" tickets={tickets} releases={${JSON.stringify(context.releases)}} purchases={[]} payouts={[]} onRetry={()=>{}} onCreated={update}/>};createRoot(document.getElementById('root')).render(<App/>);` }, outfile: path.join(out, 'ui.js'), bundle: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'next', setup(b) {
    b.onResolve({ filter: /^next\/(link|image)$/ }, a => ({ path: a.path, namespace: 'next' })); b.onLoad({ filter: /.*/, namespace: 'next' }, a => ({ loader: 'tsx', resolveDir: process.cwd(), contents: a.path.endsWith('image') ? `import React from'react';export default function Image({unoptimized,...props}){return <img {...props}/>} ` : `import React from'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}` }));
  }}] });
  const css = await require('postcss')([require('tailwindcss')({ content: ['./components/**/*.{ts,tsx}'], theme: { extend: {} }, plugins: [] })]).process(await fs.readFile('app/globals.css', 'utf8'), { from: 'app/globals.css' }); await fs.writeFile(path.join(out, 'global.css'), css.css);
  const layout = await fs.readFile('app/layout.tsx', 'utf8'), styles = [...layout.matchAll(/import ["']\.\/styles\/([^"']+)["']/g)].map(m => 'app/styles/' + m[1]);
  const browser = await chromium.launch();
  try { for (const theme of ['dark', 'light']) for (const width of [1440, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 1080 } }), errors = []; let tickets = [structuredClone(ticket)], fail = true, last, stale = true;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://support.fixture/**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/support-tickets/context') return route.fulfill({ json: context });
      if (url.pathname === '/api/support-tickets') {
        if (route.request().method() === 'GET') return route.fulfill({ json: { tickets, reviewer: url.searchParams.get('reviewer') === 'true' } });
        const body = route.request().postDataJSON(); last = body;
        if (fail) return route.fulfill({ status: 503, json: { error: 'Temporary support error. Please retry.' } });
        if (body.action === 'update-status' && stale) return route.fulfill({ status: 409, json: { error: 'This request changed. Refresh before updating it.' } });
        let item;
        if (!body.action) { item = { ...body, id: 2, userId: 7, subject: body.subject, status: 'open', details: { serviceKey: body.serviceKey, issueKey: body.issueKey, releaseTitle: 'City after dark', trackTitle: 'City after dark - radio edit', trackId: 171, trackNumber: 2, email: body.email, language: body.language }, replies: [], createdAt: '2026-12-29T10:00:00Z', updatedAt: '2026-12-29T10:00:00Z' }; tickets.push(item); }
        else { item = tickets.find(item => item.id === body.ticketId); if (body.action === 'customer-review') { item = { ...item, details: { ...item.details, review: { stars: body.stars, remarks: body.remarks, createdAt: new Date().toISOString() } } }; } else if (body.action === 'staff-chat') { item = { ...item, replies: [...item.replies, { id: 'staff-' + item.replies.length, kind: 'staff-chat', body: body.message, status: 'DELIVERED', createdAt: new Date().toISOString() }] }; } else if (body.action.startsWith('customer-')) { item = { ...item, status: body.action === 'customer-close' ? 'closed' : item.status, replies: [...item.replies, { id: 'customer-' + item.replies.length, kind: body.action, subject: item.subject, body: body.message || (body.action === 'customer-close' ? 'The customer closed this request.' : 'The customer requested an update.'), status: 'RECEIVED', createdAt: new Date().toISOString() }] }; } else item = { ...item, ...(body.status ? { status: body.status } : {}), ...(body.priority ? { priority: body.priority } : {}) }; tickets = tickets.map(ticket => ticket.id === item.id ? item : ticket); }
        return route.fulfill({ json: { ticket: item } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { views: [], items: [], version: 0 } });
      return route.fulfill({ contentType: 'text/html', body: '<html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>' });
    });
    async function open(view) { await page.goto('https://support.fixture/?view=' + view); await page.addStyleTag({ path: path.join(out, 'global.css') }); for (const file of styles) await page.addStyleTag({ path: file }); await page.addStyleTag({ path: path.join(out, 'ui.css') }); await page.addStyleTag({ content: '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:Arial,sans-serif}#root{max-width:1450px;margin:auto;padding:32px}@media(max-width:600px){#root{padding:20px 12px}}' }); await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme); await page.addScriptTag({ path: path.join(out, 'ui.js') }); }
    await open('customer'); await expect(page.getByRole('heading', { name: 'How can we help?' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Email support/ })).toHaveAttribute('href', /^mailto:hymnmusicindia@gmail.com/);
    await expect(page.getByRole('link', { name: /WhatsApp support/ })).toHaveAttribute('href', 'https://wa.me/918793643228');
    await expect(page.getByText(/If your WhatsApp call isn’t answered/)).toBeVisible();
    await page.screenshot({ path: path.join(out, `hub-${theme}-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: /Music distribution Releases/ }).click();
    const form = page.getByRole('form', { name: 'New support request' });
    await form.getByLabel('Related release', { exact: true }).selectOption('71'); await form.getByLabel('Specific track', { exact: true }).selectOption('171');
    await form.getByLabel('Summary', { exact: true }).fill('One store is missing'); await form.getByLabel('The details', { exact: false }).fill('Please help me check the selected track in the store.');
    await form.getByLabel('Preferred language').selectOption('Hindi');
    await form.getByRole('button', { name: 'Send request', exact: true }).click(); await expect(form.getByRole('alert')).toContainText('Temporary support'); await expect(form.getByLabel('Summary', { exact: true })).toHaveValue('One store is missing');
    await page.screenshot({ path: path.join(out, `form-${theme}-${width}.png`), fullPage: true });
    fail = false; await form.getByRole('button', { name: 'Send request', exact: true }).click();
    assert.equal(last.relatedReleaseId, '71'); assert.equal(last.trackId, '171'); assert.equal(last.serviceKey, 'distribution');
    await expect(page.getByRole('heading', { name: 'One store is missing', exact: true })).toBeVisible();
    await page.getByLabel('Message HYMN Support').fill('I have attached the correct release in this request.'); fail = true;
    await page.getByRole('button', { name: 'Send message', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('Temporary support'); await expect(page.getByLabel('Message HYMN Support')).toHaveValue('I have attached the correct release in this request.');
    fail = false; await page.getByRole('button', { name: 'Send message', exact: true }).click(); await expect(page.getByText('I have attached the correct release in this request.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Follow up', exact: true }).click(); await expect(page.getByText('The customer requested an update.', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(out, `thread-${theme}-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: 'Close request', exact: true }).click(); await expect(page.getByRole('group', { name: 'Confirm closing request' })).toBeVisible(); await page.getByRole('button', { name: 'Confirm close', exact: true }).click(); await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '4 stars', exact: true }).click(); await page.getByLabel('Remarks (optional)').fill('Helpful and clear.'); await page.getByRole('button', { name: 'Submit review', exact: true }).click(); await expect(page.getByText('4 / 5 stars', { exact: true })).toBeVisible(); await page.screenshot({path:path.join(out, `review-${theme}-${width}.png`),fullPage:true});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Customer overflow');
    await open('admin'); await page.getByRole('complementary', { name: 'Support requests' }).getByRole('button').first().click();
    await expect(page.getByRole('heading', { name: 'Help with my release delivery', exact: true, level: 2 })).toBeVisible(); await expect(page.getByText('City after dark - radio edit', { exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(out, `admin-inbox-${theme}-${width}.png`), fullPage: true });
    await page.getByRole('combobox', { name: 'Request status', exact: true }).selectOption('resolved'); await expect(page.getByRole('alert')).toContainText('changed');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click(); stale = false; await page.getByRole('combobox', { name: 'Request status', exact: true }).selectOption('resolved'); await expect(page.getByRole('combobox', { name: 'Request status', exact: true })).toHaveValue('resolved');
    await page.getByLabel('Reply as HYMN Support').fill('We have checked your release and will update you here.'); await page.getByRole('button', { name: 'Send message', exact: true }).click(); await expect(page.getByText('We have checked your release and will update you here.', { exact: true })).toBeVisible();
    await page.getByText('Reply to customer by email', { exact: true }).click(); await expect(page.getByRole('button', { name: 'Send email', exact: true })).toBeDisabled();
    await page.screenshot({ path: path.join(out, `admin-${theme}-${width}.png`), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Admin overflow');
    assert.deepEqual(errors, []); await page.close(); console.log(`PASS ${theme} ${width}px: service/track routing, contact links, creation/reply recovery, follow-up/close, admin context, stale updates and responsive layouts.`);
  }} finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
