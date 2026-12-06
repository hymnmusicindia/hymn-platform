const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');
const postcss = require('postcss');
const tailwind = require('tailwindcss');
const { textContrast } = require('./lib/text-contrast.cjs');

async function main() {
  const output = await fs.mkdtemp(path.resolve('.cache/services-ui-'));
  await build({
    stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import ServicesPage from './app/(public)/services/page';import {SiteHeader} from './components/site-header';import {LandingWorkspace} from './components/landing-workspace';createRoot(document.getElementById('root')).render(<div className="hymn-public-workspace"><SiteHeader user={null}/><div className="hymn-landing hymn-service-pages"><LandingWorkspace workspaceHref="/studio"><div className="hymn-portal-root hymn-public-workspace"><ServicesPage/></div></LandingWorkspace></div></div>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, external: ['/fonts/*', '/assets/*'], outfile: path.join(output, 'services.js'), jsx: 'automatic', loader: { '.module.css': 'local-css' }, define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
    plugins: [{ name: 'services-fixture', setup(b) {
      b.onResolve({ filter: /public-entry-experience$/ }, () => ({ path: 'proof', namespace: 'fixture' }));
      b.onResolve({ filter: /^next\/(link|image|navigation)$/ }, a => ({ path: a.path, namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ loader: 'jsx', resolveDir: process.cwd(), contents: a.path === 'proof' ? `export function PublicEntryProof(){return <div data-proof-fixture/>}` : a.path === 'next/link' ? `import React from 'react';export default function Link({prefetch,children,...p}){return <a {...p}>{children}</a>}` : a.path === 'next/image' ? `import React from 'react';export default function Image({preload,priority,fill,unoptimized,sizes,style,...p}){return <img {...p} style={{...(fill?{position:'absolute',inset:0,width:'100%',height:'100%'}:{}),...style}}/>}` : `export const usePathname=()=>'/services';export const useSearchParams=()=>new URLSearchParams();export const useRouter=()=>({push(){},refresh(){},back(){}});` }));
    }}],
  });
  const base = await postcss([tailwind(path.resolve('tailwind.config.ts'))]).process(await fs.readFile('app/globals.css', 'utf8'), { from: path.resolve('app/globals.css') });
  let css = base.css;
  const layout = await fs.readFile('app/layout.tsx', 'utf8');
  for (const match of layout.matchAll(/import ["'](\.[^"']+\.css)["']/g)) if (!match[1].endsWith('globals.css')) css += '\n' + await fs.readFile(path.resolve('app', match[1]), 'utf8');
  css += '\n' + await fs.readFile(path.join(output, 'services.css'), 'utf8');
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    for (const theme of ['dark', 'light']) for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 1000]]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      page.on('pageerror', e => { errors.push(e.message); console.error('Browser error: ' + e.message); });
      await page.route('https://services.fixture/**', async route => {
        const url = new URL(route.request().url());
        if (/^\/(assets|fonts)\//.test(url.pathname)) {
          const asset = path.resolve('public', '.' + url.pathname);
          return route.fulfill({ body: await fs.readFile(asset), contentType: url.pathname.endsWith('.woff2') ? 'font/woff2' : url.pathname.endsWith('.webp') ? 'image/webp' : 'image/jpeg' });
        }
        if (url.pathname !== '/services') return route.fulfill({ json: {} });
        return route.fulfill({ contentType: 'text/html', body: `<html data-theme="${theme}"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>` });
      });
      await page.goto('https://services.fixture/services');
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ path: path.join(output, 'services.js') });
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Make it.Release it.Make it heard.');
      const cards = page.locator('[data-service]');
      await expect(cards).toHaveCount(6);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${theme} ${width}`);
      const main = page.locator('main').last();
      await page.waitForFunction(() => [...document.querySelectorAll('main img')].every(image => image.complete && image.naturalWidth > 0));
      const expected = { distribution: '/distribution/start', mixing: '/studio?view=engineers', beats: '/beat-store', playlists: '/playlists', youtube: '/promotion/youtube-oac', marketing: '/consultation' };
      for (const [id, href] of Object.entries(expected)) await expect(page.locator(`[data-service="${id}"] a`).first()).toHaveAttribute('href', href);
      for (const selector of ['[class*="body"]', '[class*="serviceCta"]', '[class*="price"]>strong', '[class*="filters"] button']) {
        const contrast = await main.locator(selector).first().evaluate(textContrast);
        assert(contrast.ratio >= 4.5, `${theme} ${width} ${selector} contrast ${contrast.ratio}`);
      }
      const hero = main.locator('header');
      assert.equal(await hero.locator('[class*="heroCopy"]').evaluate(e => getComputedStyle(e).animationName), 'none');
      const heading = await hero.locator('h1').boundingBox(), bounds = await hero.boundingBox();
      assert(heading.x >= bounds.x && heading.x + heading.width <= bounds.x + bounds.width + 1, `Hero headline fits ${width}`);
      await page.screenshot({ path: path.join(output, `services-${theme}-${width}.png`), fullPage: true });
      await hero.screenshot({ path: path.join(output, `hero-${theme}-${width}.png`) });
      if (theme === 'dark' && width === 1440) {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const samples = [];
        for (const time of [0, 160, 350, 650]) {
          samples.push(await hero.locator('[class*="heroCopy"]').evaluate((element, time) => {
            const animation = element.getAnimations()[0]; animation.pause(); animation.currentTime = time;
            const style = getComputedStyle(element);
            return { time, opacity: Number(style.opacity), transform: style.transform };
          }, time));
          await hero.screenshot({ path: path.join(output, `entrance-${time}.png`), animations: 'allow' });
        }
        assert.equal(samples[0].opacity, 0); assert.equal(samples[3].opacity, 1);
        assert(samples[1].opacity > 0 && samples[1].opacity < samples[2].opacity && samples[2].opacity <= 1);
        await fs.writeFile(path.join(output, 'motion.json'), JSON.stringify(samples, null, 2));
        await page.emulateMedia({ reducedMotion: 'reduce' });
      }
      for (const [name, ids] of [['Create & finish', ['mixing', 'beats']], ['Release my music', ['distribution', 'youtube']], ['Reach listeners', ['playlists', 'youtube', 'marketing']]]) {
        const filter = page.getByRole('button', { name: new RegExp('^' + name.replace('&', '&')) });
        await filter.focus(); await page.keyboard.press('Space');
        await expect(filter).toHaveAttribute('aria-pressed', 'true');
        assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(node => node.dataset.service)), ids);
      }
      await page.getByRole('button', { name: /^All services/ }).click();
      await expect(cards).toHaveCount(6);
      const names = width === 1440 ? ['Music distribution', 'Mixing & mastering', 'Beats & licences', 'Playlist reviews', 'YouTube artist channel', 'Release marketing'] : ['Playlist reviews'];
      for (const name of names) {
        const details = page.getByRole('button', { name: `Details for ${name}`, exact: true });
        await details.click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
        const box = await dialog.boundingBox(); assert(box.width <= width && box.height <= height + 1, 'Dialog fits viewport');
        await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); await expect(details).toBeFocused();
      }
      const question = page.locator('summary').filter({ hasText: 'Can I use one service without buying the others?' });
      await question.focus(); await page.keyboard.press('Enter');
      await expect(question.locator('..')).toHaveAttribute('open', '');
      await page.keyboard.press('Enter'); await expect(question.locator('..')).not.toHaveAttribute('open');
      console.log(`PASS ${theme} ${width}: layout, imagery, contrast, filters, links, details, keyboard and FAQ.`);
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  console.log('PASS services UI. Screenshots: ' + output);
}
main().catch(e => { console.error(e); process.exitCode = 1; });
