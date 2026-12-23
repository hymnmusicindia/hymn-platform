/* Isolated visual/interaction fixture. No production server, credentials or API calls. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { build } = require('esbuild');
const { chromium, webkit } = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const out = path.join(root, '.codex-tmp', 'release-gallery-check');
const baseCss = `*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;background:#fff;color:#17191c;--bg:#fff;--card:#fff;--bg-soft:#f4f5f6;--text:#17191c;--text-muted:#71757a;--text-soft:#92979c;--accent:#17191c;--accent-foreground:#fff;--border:#e5e7e9;--danger:#b53232;--warning-soft:#fff6eb;--hymn-material-ink:#536578;--overlay:#0005;--hymn-font-sans:Arial,sans-serif}#app{max-width:1180px;margin:0 auto;padding:35px 35px 60px}button,input,select{font:inherit}a{color:inherit}h1,h2,h3,p{margin-top:0}button{cursor:pointer}body[data-dark=true]{background:#15171a;--bg:#15171a;--card:#1b1e22;--bg-soft:#24282d;--text:#f0f1f3;--text-muted:#a5aab1;--text-soft:#858d97;--accent:#e8edf3;--accent-foreground:#15171a;--border:#373d45;--warning-soft:#30271e}@media(max-width:600px){#app{padding:24px 16px 40px}}`;

async function main() {
  fs.mkdirSync(out, { recursive: true });
  const entry = path.join(out, 'fixture.tsx');
  fs.writeFileSync(entry, `import React from 'react'; import {createRoot} from 'react-dom/client'; import {ReleaseGallery} from '${path.join(root, 'components/release-gallery').replaceAll('\\', '/')}';
const q=new URLSearchParams(location.search);document.body.dataset.dark=q.get('dark')||'false';
const releases=[{id:42,releaseTitle:'A little closer',artistName:'Demo Artist',status:'draft',lastEditedAt:'2026-12-23T20:00:00Z'},{id:43,releaseTitle:'After hours',artistName:'Demo Artist',status:'live',lastEditedAt:'2026-12-22T20:00:00Z'},{id:44,releaseTitle:'Starting over',artistName:'Another Artist',status:'rejected',lastEditedAt:'2026-12-21T20:00:00Z'}].map(r=>({...r,userId:7,trackName:r.releaseTitle,createdAt:'2026-10-01T00:00:00Z',artworkUrl:'/cover/'+r.id+'.svg',releaseType:'single',metadata:{},tracks:[]}));
if(q.has('correction')) releases[0].status='changes_requested';
if(q.has('two-live')||q.has('more-live')) releases.push({...releases[1],id:45,releaseTitle:'Second live release',lastEditedAt:'2026-12-20T20:00:00Z'});
if(q.has('more-live')) releases.push({...releases[1],id:46,releaseTitle:'Third live release',lastEditedAt:'2026-12-19T20:00:00Z'});
window.refreshes=0;window.pushed='';createRoot(document.getElementById('app')).render(<ReleaseGallery releases={q.has('empty')?[]:q.has('single')?releases.slice(0,1):releases} hasActiveSubscription={q.has('subscriber')} subscriptionName="Annual"/>);`);
  const mock = { name: 'next-fixture', setup(builder) {
    builder.onResolve({ filter: /^next\/(link|image|navigation)$/ }, args => ({ path: args.path, namespace: 'mock-next' }));
    builder.onLoad({ filter: /.*/, namespace: 'mock-next' }, args => ({ loader: 'jsx', resolveDir: root, contents: args.path === 'next/navigation' ? `export const useRouter=()=>({push:(url)=>{window.pushed=url},refresh:()=>{window.refreshes++}});` : args.path === 'next/link' ? `import React from 'react';export default function Link({children,href,...props}){return <a href={href} {...props}>{children}</a>}` : `import React from 'react';export default function Image({fill,sizes,unoptimized,priority,alt,...props}){return <img alt={alt} {...props} style={{...props.style,...(fill?{position:'absolute',inset:0,width:'100%',height:'100%'}:{})}}/>}` }));
  } };
  await build({ entryPoints: [entry], outfile: path.join(out, 'bundle.js'), bundle: true, jsx: 'automatic', platform: 'browser', plugins: [mock], external: ['/fonts/*'], define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'warning' });
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/cover/')) { const id = Number(req.url.match(/\d+/)?.[0]); res.setHeader('Content-Type', 'image/svg+xml'); return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="${id === 42 ? '#465852' : id === 43 ? '#72665c' : '#4b5569'}"/><circle cx="320" cy="240" r="140" fill="#ffffff12"/><path d="M0 500L640 330V640H0Z" fill="#0002"/><text x="42" y="550" fill="#fff" font-family="Arial" font-size="46">${id === 42 ? 'A little closer' : id === 43 ? 'After hours' : 'Starting over'}</text><text x="44" y="592" fill="#ffffffaa" font-family="Arial" font-size="17">HYMN TEST FIXTURE</text></svg>`); }
    if (req.url === '/bundle.js' || req.url === '/bundle.css') { res.setHeader('Content-Type', req.url.endsWith('css') ? 'text/css' : 'text/javascript'); return res.end(fs.readFileSync(path.join(out, req.url.slice(1)))); }
    res.setHeader('Content-Type', 'text/html'); res.end(`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${baseCss}</style><link rel="stylesheet" href="/bundle.css"></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  let safari;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 940 } });
    await context.addInitScript(() => { window.pulses = []; Object.defineProperty(navigator, 'vibrate', { value: pattern => { window.pulses.push(pattern); return true; }, configurable: true }); });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    let deletes = 0, duplicates = 0, rejectDeletion = false;
    await page.route('**/api/releases/**', route => { const req = route.request(); if (req.method() === 'DELETE') { deletes++; return route.fulfill({ status: rejectDeletion ? 409 : 200, contentType: 'application/json', body: JSON.stringify(rejectDeletion ? { error: 'This release is now under review.' } : { success: true }) }); } duplicates++; return route.fulfill({ status: 201, contentType: 'application/json', body: '{"releaseId":100}' }); });
    await page.goto(url); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, 'desktop.png'), fullPage: true });
    assert.equal(await page.getByRole('link', { name: 'One-time release', exact: true }).count(), 1);
    assert.equal(await page.getByRole('article', { name: /subscription/ }).count(), 3);
    assert.equal(await page.getByRole('button', { name: /subscription plan/ }).count(), 0, 'Plans are a comparison, without slider controls');
    const columns = await page.getByRole('article', { name: /subscription/ }).evaluateAll(cards => cards.map(card => ({ x: card.getBoundingClientRect().x, y: card.getBoundingClientRect().y })));
    assert(columns.every(card => Math.abs(card.y - columns[0].y) < 2) && columns[0].x < columns[1].x && columns[1].x < columns[2].x, 'Desktop plans must appear in three columns');
    const stage = page.getByRole('region', { name: /Release artwork/ });
    const artwork = page.getByRole('button', { name: 'Select A little closer by Demo Artist', exact: true });
    assert.equal(await artwork.evaluate(el => getComputedStyle(el).filter), 'blur(0px)', 'Focused artwork remains sharp');
    const backgroundArtwork = page.getByRole('button', { name: 'Select After hours by Demo Artist', exact: true });
    assert(await backgroundArtwork.evaluate(el => parseFloat(getComputedStyle(el).filter.replace('blur(', '')) >= 4), 'Neighbouring artwork must be visibly blurred');
    const initialLeft = await stage.evaluate(el => el.scrollLeft);
    await backgroundArtwork.dispatchEvent('wheel', { deltaY: 20 });
    assert.equal(await stage.evaluate(el => el.scrollLeft), initialLeft, 'Wheel over an unfocused card must not move the carousel');
    await artwork.hover(); await page.mouse.wheel(0, 20);
    await page.getByRole('heading', { name: 'After hours', exact: true }).waitFor();
    await page.waitForFunction(() => { const rail = document.querySelector('[aria-roledescription="carousel"]'); const width = rail.querySelector('[data-slot]').offsetWidth; return Math.abs(rail.scrollLeft / width - Math.round(rail.scrollLeft / width)) < .01; });
    await page.mouse.wheel(0, -120);
    await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await page.waitForFunction(() => { const rail = document.querySelector('[aria-roledescription="carousel"]'); const width = rail.querySelector('[data-slot]').offsetWidth; return Math.abs(rail.scrollLeft / width - Math.round(rail.scrollLeft / width)) < .01; });
    await stage.hover(); await stage.evaluate(element => element.blur()); await page.keyboard.press('ArrowRight');
    await page.getByRole('heading', { name: 'After hours', exact: true }).waitFor();
    await page.keyboard.press('ArrowLeft'); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await artwork.scrollIntoViewIfNeeded();
    const mouseCover = await artwork.boundingBox();
    await page.mouse.move(mouseCover.x + mouseCover.width / 2, mouseCover.y + mouseCover.height * .7);
    await page.mouse.down();
    await page.mouse.move(mouseCover.x + mouseCover.width / 2, mouseCover.y + mouseCover.height * .7 - 110, { steps: 8 });
    await page.mouse.up();
    await page.getByRole('dialog').waitFor(); assert.equal(deletes, 0, 'Desktop upward drag requires confirmation');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await stage.focus(); await page.keyboard.press('ArrowRight');
    await page.getByRole('heading', { name: 'After hours', exact: true }).waitFor();
    await page.waitForFunction(() => window.pulses.includes(8));
    assert.equal(await page.getByRole('button', { name: /delete draft/i }).count(), 0);
    await page.keyboard.press('ArrowLeft'); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await page.getByRole('button', { name: /delete draft/i }).click();
    await page.getByRole('dialog').waitFor(); assert.equal(deletes, 0);
    await page.keyboard.press('Escape'); assert.equal(await page.getByRole('dialog').count(), 0);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.getByRole('searchbox').fill('Another Artist'); await page.getByRole('heading', { name: 'Starting over', exact: true }).waitFor();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.getByRole('searchbox').evaluate(input => input.selectionStart), 'Another Artist'.length - 1, 'Carousel arrow shortcuts must not intercept search editing');
    await page.getByRole('button', { name: /delete release/i }).click(); rejectDeletion = true;
    await page.getByRole('dialog').getByRole('button', { name: 'Delete release', exact: true }).click();
    await page.getByRole('dialog').getByRole('alert').waitFor(); assert.equal(deletes, 1); assert.equal(await page.getByRole('dialog').count(), 1);
    rejectDeletion = false; await page.getByRole('dialog').getByRole('button', { name: 'Delete release', exact: true }).click();
    await page.getByRole('heading', { name: 'No releases found.' }).waitFor(); assert.equal(deletes, 2);
    assert(await page.evaluate(() => window.pulses.some(pulse => Array.isArray(pulse))), 'Successful deletion provides feedback');
    await page.getByRole('button', { name: 'Show all releases' }).click();
    await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Duplicate A little closer', exact: true }).click(); await page.waitForFunction(() => window.pushed.endsWith('edit=100')); assert.equal(duplicates, 1);
    await page.goto(url + '?empty'); await page.getByRole('heading', { name: /Release your\s*song with HYMN/ }).waitFor();
    await page.screenshot({ path: path.join(out, 'empty-desktop.png'), fullPage: true });
    await page.goto(url + '?subscriber'); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Start a release', exact: true }).count(), 1); assert.equal(await page.getByRole('article', { name: /subscription/ }).count(), 0);
    await page.goto(url + '?two-live'); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    assert(await page.getByRole('button', { name: /Select encouragement:/ }).count() > 0, 'Tips remain for two live releases');
    await page.goto(url + '?more-live'); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: /Select encouragement:/ }).count(), 0, 'No tips after three live releases');
    await page.screenshot({ path: path.join(out, 'established-catalogue.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(url + '?single');
    await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, 'mobile.png'), fullPage: true });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Mobile layout must not overflow');
    const touch = await context.newCDPSession(page);
    await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    async function swipeUp(art) {
      await art.scrollIntoViewIfNeeded(); const box = await art.boundingBox(); const x = box.x + box.width / 2, y = box.y + box.height * .75;
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 110 }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const art = page.getByRole('button', { name: 'Select A little closer by Demo Artist', exact: true });
    await swipeUp(art);
    await page.getByRole('dialog').waitFor(); assert.equal(deletes, 2, 'Swipe cannot delete without confirmation');
    assert(await page.evaluate(() => window.pulses.includes(18)), 'Swipe threshold provides feedback');
    await page.getByRole('button', { name: 'Keep release' }).click();
    await page.goto(url + '?single&correction'); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await page.getByText('Changes Requested', { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, 'correction-mobile.png'), fullPage: true });
    await swipeUp(art);
    await page.getByRole('dialog').waitFor(); assert.equal(deletes, 2, 'Changes requested swipe still requires confirmation');
    await page.getByRole('dialog').getByRole('button', { name: 'Delete release', exact: true }).click();
    await page.getByRole('heading', { name: /Release your\s*song with HYMN/ }).waitFor(); assert.equal(deletes, 3);
    await page.goto(url + '?empty'); await page.getByRole('heading', { name: /Release your\s*song with HYMN/ }).waitFor();
    await page.screenshot({ path: path.join(out, 'empty-mobile.png'), fullPage: true });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.goto(url + '?dark=true'); await page.getByRole('heading', { name: 'A little closer', exact: true }).waitFor();
    await page.locator('#app').evaluate(app => {
      const theme = getComputedStyle(document.body);
      for (const key of ['bg','card','bg-soft','text','text-muted','text-soft','border','accent']) app.style.setProperty('--hymn-' + key, theme.getPropertyValue('--' + key));
      app.style.setProperty('--hymn-font-sans', 'Arial,sans-serif');
      app.setAttribute('data-dashboard-surface', '');
    });
    await page.addStyleTag({ path: path.join(root, 'app/styles/dashboard-design-system.css') });
    for (const control of [page.getByRole('searchbox'), page.getByRole('combobox')]) {
      const style = await control.evaluate(el => { const css = getComputedStyle(el); return { background: css.backgroundColor, border: css.borderTopWidth }; });
      assert.equal(style.background, 'rgba(0, 0, 0, 0)', 'Integrated controls must share their outer frame background under real dashboard CSS');
      assert.equal(style.border, '0px', 'Integrated controls must not acquire a second dashboard border');
    }
    await page.screenshot({ path: path.join(out, 'dark-mobile.png'), fullPage: true });
    assert.equal(errors.length, 0, errors.join('\n'));
    try { safari = await webkit.launch({ headless: true }); } catch { console.log('WebKit runtime is not installed; Chromium mobile verification completed.'); }
    if (safari) { const ios = await safari.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await ios.goto(url); await ios.getByRole('heading', { name: 'A little closer', exact: true }).waitFor(); await ios.screenshot({ path: path.join(out, 'webkit-mobile.png'), fullPage: true }); assert(await ios.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); }
    console.log(`PASS release gallery: search, wheel/keyboard navigation, blur, live-count tips, subscription states, duplication, rejected/correction deletion/races, real touch confirmation, mobile and empty states. Screenshots: ${out}`);
  } finally { if (safari) await safari.close(); await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
