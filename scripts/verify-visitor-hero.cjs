// Browser regression and visual review using the real hero and app styles.
// Local assets only: no account, payment, or production data is accessed.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

async function main() {
  const output = path.resolve('artifacts/visitor-hero');
  fs.mkdirSync(output, { recursive: true });
  const cssImports = [...fs.readFileSync('app/layout.tsx', 'utf8').matchAll(/import\s+['"](.+?\.css)['"]/g)]
    .map(match => `import './app/${match[1].replace(/^\.\//, '')}';`).join('\n');
  const result = await build({ stdin: { contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {VisitorReleaseHero} from './components/visitor-release-hero';
    ${cssImports}
    import './app/(public)/homepage.css';
    createRoot(document.getElementById('root')).render(<>
      <header id="fixture-header" style={{height:64,display:'flex',alignItems:'center',padding:'0 24px',background:'#121315',color:'#fff'}}>HYMN <span style={{marginLeft:36}}>Home</span></header>
      <main className="hymn-landing landing-visitor"><div className="landing-workspace"><div className="landing-canvas"><div className="landing-page-content">
      <VisitorReleaseHero artistAvatars={Array(4).fill('/assets/onboarding/hymn-music-artist-onboarding.jpg')} liveTrackCount={37} releases={[{id:1,title:'Independent evenings',artistName:'Fixture artist',artworkUrl:'/hymn-music-live-concert-audience.jpg'}]} beats={[{id:1,title:'After hours',producerName:'Fixture producer',coverImage:'/hymn-music-recording-studio-mixing-console.jpg'}]}/>
      </div></div></div></main><button id="outside">Outside the slideshow</button><div style={{height:1800}}/>
    </>);
  `, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, outfile: 'hero.js', jsx: 'automatic', external: ['/fonts/*'],
    define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'next-fixture', setup(b) {
      b.onResolve({ filter: /^next\/(image|link)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ loader: 'tsx', resolveDir: process.cwd(), contents: args.path === 'next/image'
        ? "import React from 'react';export default function Image({priority,unoptimized,...props}){return <img {...props}/>;}"
        : "import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>;}" }));
    } }] });
  const js = result.outputFiles.find(file => file.path.endsWith('.js')).text;
  const css = (await require('postcss')([require('tailwindcss')({ content: ['./components/visitor-release-hero.tsx'] }), require('autoprefixer')])
    .process(result.outputFiles.find(file => file.path.endsWith('.css')).text, { from: undefined })).css;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/hero.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end(js); }
    if (url.pathname === '/hero.css') { res.setHeader('Content-Type', 'text/css'); return res.end(css); }
    const assetPath = url.pathname === '/api/image-preview' ? url.searchParams.get('src') : url.pathname;
    const file = path.resolve('public', '.' + assetPath);
    if (file.startsWith(path.resolve('public') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.setHeader('Content-Type', file.endsWith('.webp') ? 'image/webp' : file.endsWith('.jpg') ? 'image/jpeg' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream');
      return res.end(fs.readFileSync(file));
    }
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/hero.css"><style>@font-face{font-family:Manrope;src:url(/fonts/manrope-variable.ttf)}body{margin:0;font-family:Manrope,Arial,sans-serif}#fixture-header{position:static!important}</style></head><body><div id="root"></div><script src="/hero.js"></script></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    for (const reduced of [false, true]) for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1267, 645], [1440, 900]]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.clock.install();
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      const hero = page.locator('[data-hero-slide]');
      await expect(hero).toBeVisible(); await page.evaluate(() => document.fonts.ready);
      await expect(hero).toHaveAttribute('data-rotation-paused', String(reduced));
      const initial = await hero.boundingBox(); const header = await page.locator('#fixture-header').boundingBox();
      assert(initial.y - header.y - header.height >= 16, 'Header and hero have a visible gap');
      await page.clock.runFor(8100);
      await expect(hero).toHaveAttribute('data-hero-slide', reduced ? '0' : '1');
      for (const [index, name] of ['Distribution', 'Your sound', 'Discovery', 'Creators'].entries()) {
        await hero.getByRole('button', { name: `Show ${name} slide`, exact: true }).click();
        await expect(hero).toHaveAttribute('data-hero-slide', String(index));
        await hero.evaluate(el => el.getAnimations({ subtree: true }).forEach(animation => { if (animation.effect?.getTiming().iterations !== Infinity) animation.finish(); }));
        await hero.evaluate(async el => Promise.all([...el.querySelectorAll('img')].filter(img => img.getClientRects().length).map(img => { img.loading = 'eager'; return img.decode(); })));
        const frame = await hero.boundingBox();
        assert(Math.abs(frame.width - initial.width) < 1 && Math.abs(frame.height - initial.height) < 1, `${name} has identical frame dimensions`);
        assert.equal(await page.locator('h1').count(), 1);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
        const copy = await hero.locator('[class*=copy]').boundingBox();
        const visual = await hero.locator('[class*=visual]').boundingBox();
        const controls = await hero.locator('[class*=controls]').boundingBox();
        if (width <= 760) assert(copy.y + copy.height <= visual.y + 1, `${name}: copy does not overlap visual`);
        assert(visual.y + visual.height <= controls.y + 1, `${name}: visual stays clear of controls`);
        if (index === 0) {
          await expect(hero.locator('[class*=artistAvatar] img')).toHaveCount(4);
          assert(await page.evaluate(() => document.fonts.check('80px "HYMN Allura"')), 'Self-hosted cursive font loads');
          const title = hero.locator('[class*=worldTitle]');
          const titleBox = await title.boundingBox(), earthBox = await hero.locator('[class*=earth]').boundingBox();
          assert(Math.abs(titleBox.y + titleBox.height - earthBox.y) <= 36, 'Risen lettering sits against the globe horizon');
          assert(titleBox.y < earthBox.y, 'The heading remains above the globe');
          assert((await hero.locator('[class*=artistAvatar]').last().boundingBox()).width <= 22, 'Profile circles stay compact');
          const socialBox = await hero.locator('[class*=worldHeading]').boundingBox();
          assert(socialBox.y + socialBox.height <= titleBox.y + 1, 'Avatar row stays clear of the globe heading');
          assert.equal(await title.evaluate(el => getComputedStyle(el).animationName.includes('worldRise')), !reduced);
          if (!reduced) {
            const movement = await title.evaluate(el => {
              const animation = el.getAnimations()[0]; animation.pause(); animation.currentTime = 400;
              const start = el.getBoundingClientRect().y; animation.currentTime = 1750;
              return start - el.getBoundingClientRect().y;
            });
            assert(movement > 20, 'The globe text actually rises');
          }
        }
        if (!reduced) {
          await hero.screenshot({ path: path.join(output, `${width}-${index}-hero.png`) });
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: path.join(output, `${width}-${index}.png`) });
        }
      }
      await expect(hero.getByRole('button', { name: /Pause slideshow|Resume slideshow/ })).toHaveCount(0);
      await hero.focus(); await page.keyboard.press('Space');
      await page.locator('#outside').focus(); await hero.scrollIntoViewIfNeeded();
      const held = await hero.getAttribute('data-hero-slide'); await page.clock.runFor(17000);
      await expect(hero).toHaveAttribute('data-hero-slide', held);
      await hero.focus(); await page.keyboard.press('Space');
      await page.locator('#outside').focus(); await hero.scrollIntoViewIfNeeded();
      await expect(hero).toHaveAttribute('data-rotation-paused', String(reduced));
      await page.clock.runFor(8100); await expect(hero).toHaveAttribute('data-hero-slide', reduced ? held : String((Number(held) + 1) % 4));
      await hero.focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
      await expect(hero).toHaveAttribute('data-hero-slide', '1');
      await page.keyboard.press('End'); await expect(hero).toHaveAttribute('data-hero-slide', '3');
      await expect(hero).toHaveAttribute('data-rotation-paused', 'true');
      await hero.evaluate(el => {
        for (const [type, x, y] of [['touchstart', 280, 300], ['touchend', 100, 310]]) {
          const event = new Event(type, { bubbles: true });
          Object.defineProperty(event, type === 'touchstart' ? 'touches' : 'changedTouches', { value: [{ clientX: x, clientY: y }] });
          el.dispatchEvent(event);
        }
      });
      await expect(hero).toHaveAttribute('data-hero-slide', '0');
      await hero.evaluate(el => {
        for (const [type, x, y] of [['touchstart', 200, 300], ['touchend', 185, 100]]) {
          const event = new Event(type, { bubbles: true });
          Object.defineProperty(event, type === 'touchstart' ? 'touches' : 'changedTouches', { value: [{ clientX: x, clientY: y }] });
          el.dispatchEvent(event);
        }
      });
      await expect(hero).toHaveAttribute('data-hero-slide', '0');
      assert.deepEqual(errors, []);
      console.log(`PASS ${width}x${height}, reduced=${reduced}: autoplay, rising text, uniform slides, header gap, controls, keyboard, and no overflow`);
      await page.close();
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
