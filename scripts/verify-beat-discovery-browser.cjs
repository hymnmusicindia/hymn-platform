const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

async function main() {
  const out = path.resolve('.cache/beat-discovery-browser');
  await fs.mkdir(out, { recursive: true });
  const beats = [
    { id: 1, genre: 'Hip Hop', mood: 'Dark, Chill', bpm: 140, startingPrice: 120 },
    { id: 2, genre: 'R&B', mood: 'Chill', bpm: 80, startingPrice: 600 },
    { id: 3, genre: 'Hip Hop', mood: 'Dark', bpm: 100, startingPrice: 300 },
    { id: 4, genre: 'Pop', mood: 'Happy', bpm: 125, startingPrice: 700 },
    { id: 5, genre: 'Electronic', mood: 'Energetic', bpm: 130, startingPrice: 250 },
    { id: 6, genre: 'Afrobeat', mood: 'Happy', bpm: 110, startingPrice: 350 },
    { id: 7, genre: 'Rock', mood: 'Energetic', bpm: 155, startingPrice: 800 }
  ];
  await build({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {BeatStoreDiscovery} from './components/beat-store-discovery';import {CreatorDiscoveryNote} from './components/creator-discovery-note';const beats=${JSON.stringify(beats)};function App(){const [empty,setEmpty]=React.useState(false);return <main><BeatStoreDiscovery beats={empty?[]:beats} onExplore={choice=>{document.querySelector('output').textContent=JSON.stringify(choice)}}/><output aria-label="Chosen collection"/><button onClick={()=>setEmpty(!empty)}>Toggle empty catalogue</button><CreatorDiscoveryNote/></main>}createRoot(document.getElementById('root')).render(<App/>);` }, outfile: path.join(out, 'ui.js'), bundle: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'next-link', setup(b) { b.onResolve({ filter: /^next\/link$/ }, a => ({ path: a.path, namespace: 'fixture' })); b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ loader: 'tsx', resolveDir: process.cwd(), contents: `import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}` })); } }] });
  const browser = await chromium.launch();
  try {
    for (const theme of ['dark', 'light']) for (const width of [1440, 768, 390, 320]) {
      const errors = [];
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      page.on('pageerror', e => errors.push(e.message));
      await page.setContent('<html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>');
      const dark = theme === 'dark';
      await page.addStyleTag({ content: `*{box-sizing:border-box}body{margin:0;font-family:Arial;background:${dark ? '#0b0c0e' : '#fafaf9'};color:${dark ? '#f4f4f4' : '#161718'};--text:${dark ? '#f4f4f4' : '#161718'};--text-muted:${dark ? '#adaeb5' : '#5d6269'};--card:${dark ? '#151618' : '#fff'};--border:${dark ? '#303238' : '#dedfe3'}}main{max-width:1300px;padding:32px 24px;margin:auto}button{font:inherit}output{display:block;margin:20px}details{margin-top:32px;padding:20px;border:1px solid var(--border);border-radius:16px}details p{line-height:1.6}a{color:inherit}@media(max-width:650px){main{padding:12px 16px}}` });
      await page.addStyleTag({ path: path.join(out, 'ui.css') });
      await page.addScriptTag({ path: path.join(out, 'ui.js') });
      const choice = page.getByLabel('Chosen collection');
      await expect(page.getByRole('heading', { name: 'Follow your sound.' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Explore Hip Hop, 2 beats' })).toBeVisible();
      await page.getByRole('button', { name: 'Explore Hip Hop, 2 beats' }).click();
      await expect(choice).toHaveText(JSON.stringify({ genre: 'Hip Hop' }));
      await page.getByRole('button', { name: /^Chill/ }).click();
      await expect(choice).toHaveText(JSON.stringify({ mood: 'Chill' }));
      await page.getByRole('button', { name: /Slow burn/ }).click();
      await expect(choice).toHaveText(JSON.stringify({ min: 40, max: 89 }));
      await page.getByRole('button', { name: /Big ideas/ }).click();
      await expect(choice).toHaveText(JSON.stringify({ budget: 500, sort: 'price-asc' }));
      await page.getByRole('button', { name: 'Explore new arrivals' }).focus();
      await page.keyboard.press('Enter');
      await expect(choice).toHaveText(JSON.stringify({ sort: 'newest' }));
      await page.locator('section').screenshot({ path: path.join(out, `${theme}-${width}.png`) });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${theme} ${width}px overflow`);
      await expect(page.getByText('For your sound uses', { exact: false })).not.toBeVisible();
      await page.getByText('How listeners discover your work', { exact: true }).click();
      await expect(page.getByRole('link', { name: 'Explore paid promotion' })).toHaveAttribute('href', '/marketplace/promote');
      await page.getByRole('button', { name: 'Toggle empty catalogue' }).click();
      await expect(page.getByRole('heading', { name: 'Follow your sound.' })).toHaveCount(0);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS discovery ${theme} ${width}px: real counts, genre/mood/tempo/budget/newest actions, keyboard, empty catalogue, creator disclosure, no overflow.`);
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
