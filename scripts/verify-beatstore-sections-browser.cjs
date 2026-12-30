const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

async function main() {
  const out = path.resolve('.cache/beatstore-sections-browser');
  await fs.mkdir(out, { recursive: true });
  const beats = ['Hip Hop', 'Pop', 'R&B', 'Drill', 'Lo-Fi', 'Trap', 'Jazz'].map((genre, index) => ({ id: index + 1, title: `${genre} sessions`, genre, mood: 'Chill', bpm: 90 + index, price: 120, generalPrice: 1000, producerId: 1, producerName: 'HYMN', enabled: true, status: 'PUBLISHED', availableLicenses: ['mp3', 'wav'], createdAt: '2026-12-30T00:00:00Z', fileUrl: '/preview.wav', coverUrl: '/assets/services/artist-studio.webp' }));
  await build({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {BeatStoreExperience} from './components/beat-store-experience';import {BeatPreviewPlayerProvider} from './components/beat-preview-player';import {reportReturnPath} from './lib/routes';window.validOnboardingReturn=reportReturnPath('/producer-onboarding');function App(){const [signedIn,setSignedIn]=React.useState(false);return <><button onClick={()=>setSignedIn(!signedIn)}>Toggle signed in</button><BeatPreviewPlayerProvider><BeatStoreExperience signedIn={signedIn} beats={${JSON.stringify(beats)}}/></BeatPreviewPlayerProvider></>}createRoot(document.getElementById('root')).render(<App/>);` }, outfile: path.join(out, 'ui.js'), bundle: true, jsx: 'automatic', external: ['/fonts/*'], define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'next-fixture', setup(b) { b.onResolve({ filter: /^next\/(link|navigation)$/ }, a => ({ path: a.path, namespace: 'fixture' })); b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ loader: 'tsx', resolveDir: process.cwd(), contents: a.path.endsWith('navigation') ? `const params=new URLSearchParams();export function useSearchParams(){return params}export function usePathname(){return '/beat-store'}export function useRouter(){return {push(){},refresh(){}}}` : `import React from 'react';export default function Link({prefetch,children,...props}){return <a {...props}>{children}</a>}` })); } }] });
  const postcss = require('postcss'), tailwind = require('tailwindcss');
  const css = await postcss([tailwind({ content: ['./components/**/*.{ts,tsx}'], theme: { extend: {} }, plugins: [] })]).process('@tailwind base;@tailwind components;@tailwind utilities;', { from: undefined });
  const browser = await chromium.launch();
  try {
    for (const theme of ['dark', 'light']) for (const width of [1800, 768, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://sections.fixture/**', async route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname.startsWith('/api/')) return route.fulfill({ json: { counts: {}, user: null } });
        const asset = path.resolve('public', '.' + pathname);
        if (asset.startsWith(path.resolve('public') + path.sep)) {
          try { const body = await fs.readFile(asset); return route.fulfill({ body, contentType: pathname.endsWith('.webp') ? 'image/webp' : pathname.endsWith('.png') ? 'image/png' : 'image/jpeg' }); } catch {}
        }
        return route.fulfill({ contentType: 'text/html', body: '<html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>' });
      });
      await page.goto('https://sections.fixture/');
      const dark = theme === 'dark';
      await page.addStyleTag({ content: css.css + `body{font-family:Arial;background:${dark ? '#090a0b' : '#fafafa'};color:${dark ? '#f4f4f5' : '#17191c'};--text:${dark ? '#f4f4f5' : '#17191c'};--text-muted:${dark ? '#aeb0bb' : '#666a73'};--text-soft:${dark ? '#aeb0bb' : '#666a73'};--border:${dark ? '#33363a' : '#dedfe2'};--card:${dark ? '#18191b' : '#fff'};--bg:${dark ? '#090a0b' : '#fafafa'}}button{cursor:pointer}` });
      await page.addStyleTag({ path: path.join(out, 'ui.css') });
      await page.addScriptTag({ path: path.join(out, 'ui.js') });
      const genres = page.getByRole('region', { name: 'Popular Genres' });
      await expect(genres.getByRole('button', { name: /^Browse/ })).toHaveCount(6);
      await genres.getByRole('button', { name: 'See more' }).click();
      await expect(genres.getByRole('button', { name: /^Browse/ })).toHaveCount(7);
      const genrePhotos = await genres.locator('img').evaluateAll(images => images.map(image => image.getAttribute('src')));
      assert.equal(new Set(genrePhotos).size, 7, 'Hip Hop, Pop, R&B, Drill, Lo-Fi, Trap and Jazz each have a different photograph');
      await genres.getByRole('button', { name: 'Show less' }).click();
      await expect(genres.getByRole('button', { name: /^Browse/ })).toHaveCount(6);
      await page.getByLabel('Search beat catalog').fill('no matching sound');
      await genres.getByRole('button', { name: 'Browse Hip Hop beats' }).focus();
      await page.keyboard.press('Enter');
      const catalogue = page.locator('#beat-catalog');
      await expect(catalogue).toBeFocused();
      await expect(catalogue.locator('[id^="beat-"]')).toHaveCount(1);
      await expect(catalogue.locator('#beat-1')).toBeVisible();
      await expect(page.getByLabel('Search beat catalog')).toHaveValue('');
      await expect(page.getByRole('heading', { name: 'One beat. Your way.' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Follow your sound.' })).toHaveCount(0);
      const start = page.getByRole('link', { name: 'Get started', exact: true });
      await expect(start).toHaveAttribute('href', '/login?role=producer&next=%2Fproducer-onboarding');
      assert.equal(await page.evaluate(() => window.validOnboardingReturn), '/producer-onboarding');
      if (width <= 700) {
        const studio = page.getByRole('region', { name: 'Your music business in one place' });
        const features = studio.getByRole('group', { name: 'Explore Studio features' });
        await features.getByRole('button', { name: 'Track', exact: true }).click();
        await expect(studio.locator('#studio-feature-description')).toContainText('recorded sales');
        await features.getByRole('button', { name: 'Grow', exact: true }).click();
        await expect(studio.locator('#studio-feature-description')).toContainText('public storefront');
        await features.getByRole('button', { name: 'Manage', exact: true }).click();
        await expect(studio.locator('#studio-feature-description')).toContainText('Upload your beats');
        assert.ok((await studio.boundingBox()).height < 800, 'Mobile Studio stays compact');
      }
      for (const [name, label] of [['Popular Genres', 'genres'], ['Kickstart your music career today', 'benefits'], ['Your music business in one place', 'studio']]) {
        const section = page.getByRole('region', { name });
        if (label === 'studio' || label === 'benefits') {
          const height = (await section.boundingBox()).height;
          if (width <= 700) assert.ok(height < 650, `${label} stays compact on mobile`);
          if (width === 1800) assert.ok(height < 550, `${label} stays compact on desktop`);
        }
        await section.scrollIntoViewIfNeeded();
        await page.waitForFunction(() => [...document.querySelectorAll('section img')].filter(image => image.getBoundingClientRect().top < innerHeight && image.getBoundingClientRect().bottom > 0).every(image => image.complete && image.naturalWidth > 0));
        await section.screenshot({ path: path.join(out, `${label}-${theme}-${width}.png`) });
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${theme} ${width}px overflow`);
      await page.getByRole('button', { name: 'Toggle signed in' }).click();
      await expect(start).toHaveAttribute('href', '/producer-onboarding');
      await expect(page.getByRole('link', { name: 'Learn more', exact: true })).toHaveAttribute('href', '/producer-onboarding');
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS reference sections ${theme} ${width}px: image tiles, see more/less, real genre filtering, keyboard/focus, login return path, signed-in onboarding, removed old modules, local images and no overflow.`);
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
