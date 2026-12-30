const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

async function main() {
  const out = path.resolve('.cache/beat-discovery-integration');
  await fs.mkdir(out, { recursive: true });
  const beats = [
    { id: 1, title: 'Night drive', genre: 'Hip Hop', mood: 'Dark, Chill', bpm: 140, price: 120 },
    { id: 2, title: 'Blue room', genre: 'R&B', mood: 'Chill', bpm: 80, price: 600 },
    { id: 3, title: 'Side street', genre: 'Hip Hop', mood: 'Dark', bpm: 100, price: 300 }
  ].map(beat => ({ ...beat, producerId: 1, producerName: 'HYMN', generalPrice: 1000, enabled: true, status: 'PUBLISHED', availableLicenses: ['mp3', 'wav'], createdAt: `2026-12-${20 + beat.id}T00:00:00Z`, fileUrl: '/preview.wav', coverUrl: '/cover.svg' }));
  await build({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {BeatStoreExperience} from './components/beat-store-experience';import {BeatPreviewPlayerProvider} from './components/beat-preview-player';createRoot(document.getElementById('root')).render(<BeatPreviewPlayerProvider><BeatStoreExperience beats={${JSON.stringify(beats)}}/></BeatPreviewPlayerProvider>);` }, outfile: path.join(out, 'ui.js'), bundle: true, jsx: 'automatic', external: ['/fonts/*'], define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'next-fixture', setup(b) { b.onResolve({ filter: /^next\/(link|navigation)$/ }, a => ({ path: a.path, namespace: 'fixture' })); b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ loader: 'tsx', resolveDir: process.cwd(), contents: a.path.endsWith('navigation') ? `const params=new URLSearchParams();export function useSearchParams(){return params}export function usePathname(){return '/beat-store'}export function useRouter(){return {push(){},refresh(){}}}` : `import React from 'react';export default function Link({prefetch,children,...props}){return <a {...props}>{children}</a>}` })); } }] });
  const postcss = require('postcss'), tailwind = require('tailwindcss');
  const css = await postcss([tailwind({ content: ['./components/**/*.{ts,tsx}'], theme: { extend: {} }, plugins: [] })]).process('@tailwind base;@tailwind components;@tailwind utilities;', { from: undefined });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://discovery.fixture/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.startsWith('/api/')) return route.fulfill({ json: { counts: {}, user: null } });
      if (pathname.endsWith('.svg')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#334155"/></svg>' });
      return route.fulfill({ contentType: 'text/html', body: '<html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>' });
    });
    await page.goto('https://discovery.fixture/');
    await page.addStyleTag({ content: css.css + 'body{background:#101114;color:#f4f4f5;--text:#f4f4f5;--text-muted:#aeb0bb;--text-soft:#aeb0bb;--border:#33363a;--card:#18191b;--bg:#101114}button{cursor:pointer}' });
    await page.addStyleTag({ path: path.join(out, 'ui.css') });
    await page.addScriptTag({ path: path.join(out, 'ui.js') });
    const catalogue = page.locator('#beat-catalog');
    const ids = () => catalogue.locator('[id^="beat-"]').evaluateAll(elements => elements.map(element => element.id));
    await expect(catalogue.locator('#beat-1')).toBeVisible();
    await page.getByRole('button', { name: 'Explore Hip Hop, 2 beats' }).click();
    await expect.poll(ids).toEqual(['beat-3', 'beat-1']);
    await expect(catalogue).toBeFocused();
    await page.getByRole('button', { name: /Slow burn/ }).click();
    await expect.poll(ids).toEqual(['beat-2']);
    await page.getByRole('region', { name: 'Follow your sound.' }).getByRole('button', { name: /^Dark/ }).click();
    await expect.poll(ids).toEqual(['beat-3', 'beat-1']);
    await page.getByRole('button', { name: /Big ideas/ }).click();
    await expect.poll(ids).toEqual(['beat-1', 'beat-3']);
    await expect(page.getByLabel('Budget', { exact: true })).toHaveValue('500');
    await page.getByRole('button', { name: 'Explore new arrivals' }).click();
    await expect.poll(ids).toEqual(['beat-3', 'beat-2', 'beat-1']);
    await expect(page.getByLabel('Budget', { exact: true })).toHaveValue('all');
    await expect(page.getByLabel('Sort beats')).toHaveValue('newest');
    await expect(page.getByRole('link', { name: 'Promote your beat' })).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log('PASS real BeatStoreExperience: collection clicks replace prior filters, match displayed counts, preserve explicit ordering, reset budget, focus catalogue, and remove public promotion CTA.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
