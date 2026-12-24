const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

async function main() {
  const root = path.resolve(__dirname, '..'), out = path.join(root, '.tmp', 'home-beat-grid');
  fs.mkdirSync(out, { recursive: true });
  await build({
    stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{HomeBeatCarousel}from'./components/home-beat-carousel';const beats=Array.from({length:12},(_,i)=>({id:i+1,title:'Beat '+(i+1),coverImage:'',producer:{name:'Producer '+(i+1),slug:'producer-'+i},availableLicenses:[]}));createRoot(document.getElementById('app')).render(<main><HomeBeatCarousel beats={beats}/></main>);`, resolveDir: root, loader: 'tsx' },
    outfile: path.join(out, 'bundle.js'), bundle: true, jsx: 'automatic', platform: 'browser',
    plugins: [{ name: 'fixture', setup(b) {
      b.onResolve({ filter: /beat-preview-player$/ }, () => ({ path: 'player', namespace: 'fixture' }));
      b.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ loader: 'jsx', resolveDir: root, contents: a.path === 'player'
        ? `export const useBeatPreviewPlayer=()=>({activeBeatId:null,playing:false,error:null,playBeat:(beat,queue)=>{window.playRequest={id:beat.id,count:queue.length}}});`
        : `import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}` }));
    } }],
  });
  const server = http.createServer((req, res) => {
    if(req.url === '/bundle.js' || req.url === '/bundle.css') { res.setHeader('Content-Type', req.url.endsWith('css') ? 'text/css' : 'application/javascript'); res.end(fs.readFileSync(path.join(out, req.url.slice(1)))); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end(`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>*{box-sizing:border-box}body{margin:0;background:#0a0a0a;color:#eee;font-family:Arial;--text:#eee;--text-muted:#aaa;--card:#191919;--border:#333;--bg-soft:#222;--focus:#bcb0ff}main{padding:32px}article{padding:12px;border-radius:10px;background:var(--card)}@media(max-width:600px){main{padding:16px}}</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage(); let previousColumns = 0;
    for(const width of [390, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 1000 }); await page.goto(`http://127.0.0.1:${server.address().port}`);
      const grid = page.getByRole('region', { name: 'Featured beats' }); await expect(grid.locator('article')).toHaveCount(12);
      const columns = await grid.evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
      assert.ok(columns >= previousColumns); previousColumns = columns;
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await grid.evaluate(e => e.scrollWidth <= e.clientWidth + 1), true);
      await page.getByRole('button', { name: 'Play Beat 12', exact: true }).click();
      assert.deepEqual(await page.evaluate(() => window.playRequest), { id: 12, count: 12 });
      await page.screenshot({ path: path.join(out, `beats-${width}.png`), fullPage: true });
      console.log(`PASS ${width}px: ${columns} columns, 12 visible cards, no horizontal overflow, existing preview action retained.`);
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
