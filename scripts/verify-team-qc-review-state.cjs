const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

(async () => {
  const out = path.resolve('.cache/team-qc-review-state');
  await fs.mkdir(out, { recursive: true });
  await build({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {TeamReleaseQc} from './components/team/release-qc';
    const task=id=>({id,title:'Review '+id,status:'IN_PROGRESS',version:1,recordId:id==='a'?1:2,owner:{user:{name:'Reviewer'}}});
    const api=async(resource)=>{
      if(resource==='release-qc')return {items:[task('a'),task('b')]};
      const id=new URLSearchParams(resource.split('?')[1]).get('task');
      if(id==='a'&&window.delayA)await new Promise(r=>setTimeout(r,900));
      return {task:task(id),release:{id:id==='a'?1:2,title:'Release '+id,artistName:'Artist',status:'UNDER_REVIEW',version:1,genre:'Pop',language:'Hindi',releaseDate:'2026-12-20',metadata:{},tracks:[]},assets:[]};
    };
    createRoot(document.getElementById('root')).render(<TeamReleaseQc api={api}/>);
  ` }, bundle: true, jsx: 'automatic', outfile: path.join(out, 'ui.js'), plugins: [{ name: 'fixtures', setup(b) {
    b.onResolve({ filter: /(?:distribution-automation-insight|release-review-context|review-snippets)$/ }, a => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const DistributionAutomationInsight=()=>null;export const ReleaseReviewContext=()=>null;export const ReviewSnippets=()=>null;', loader: 'js' }));
    b.onResolve({ filter: /^next\/image$/ }, a => ({ path: a.path, namespace: 'image' }));
    b.onLoad({ filter: /.*/, namespace: 'image' }, () => ({ contents: 'export default ()=>null', loader: 'js' }));
  }}] });
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.route('https://qc.fixture/**', route => route.fulfill({ contentType: 'text/html', body: '<html><div id="root"></div></html>' }));
      await page.goto('https://qc.fixture/');
      await page.addStyleTag({ path: path.join(out, 'ui.css') });
      await page.addScriptTag({ path: path.join(out, 'ui.js') });
      await page.getByRole('button', { name: /Review a/ }).click();
      await expect(page.getByRole('heading', { name: 'Release a', exact: true })).toBeVisible();
      await page.getByRole('combobox', { name: /^Decision/ }).selectOption('changes_requested');
      await page.getByRole('button', { name: 'release Title', exact: true }).click();
      await page.getByLabel('Clear customer-facing explanation').fill('Correct this title for release A only.');
      await page.getByRole('button', { name: 'All assignments' }).click();
      await page.getByRole('button', { name: /Review b/ }).click();
      await expect(page.getByRole('heading', { name: 'Release b', exact: true })).toBeVisible();
      await expect(page.getByRole('combobox', { name: /^Decision/ })).toHaveValue('approved');
      await expect(page.getByRole('textbox')).toHaveValue('');
      await page.getByRole('combobox', { name: /^Decision/ }).selectOption('changes_requested');
      await expect(page.getByRole('button', { name: 'release Title', exact: true })).toHaveAttribute('aria-pressed', 'false');
      await page.getByRole('button', { name: 'All assignments' }).click();
      await page.evaluate(() => window.delayA = true);
      await page.getByRole('button', { name: /Review a/ }).click();
      await page.getByRole('button', { name: 'All assignments' }).click();
      await page.getByRole('button', { name: /Review b/ }).click();
      await expect(page.getByRole('heading', { name: 'Release b', exact: true })).toBeVisible();
      await page.waitForTimeout(1100);
      await expect(page.getByRole('heading', { name: 'Release a', exact: true })).toHaveCount(0);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS ${width}px: QC notes and fields reset between releases; delayed previous responses cannot replace the selected review.`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
