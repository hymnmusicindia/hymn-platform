const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {build} = require('esbuild');
const {chromium} = require('@playwright/test');
async function main(){
 const root=path.resolve(__dirname,'..'), out=path.join(root,'.tmp','statement-browser');fs.mkdirSync(out,{recursive:true});
 const entry=path.join(out,'fixture.tsx');
 fs.writeFileSync(entry,`import React from 'react';import {createRoot} from 'react-dom/client';import {StatementAnalytics} from '${path.join(root,'components/statement-analytics').replaceAll('\\','/')}';
 const detail={id:1,releaseId:25,title:'Fixture song',isrc:'INHYM2600001',upc:'012345678905',month:'2026-11',salesMonth:'2026-09',platform:'Spotify',country:'IN',salesType:'Stream',quantity:14,streams:14,downloads:null,revenue:0.003948,grossShare:0.003948,partnerShare:0.000197,earnings:0.003751,held:0};
 const usd={currency:'USD',importedAt:'2026-12-16T00:00:00Z',streams:14,downloads:0,revenue:0.003948,grossShare:0.003948,partnerShare:0.000197,earnings:0.003751,held:0,months:[{month:'2026-11',streams:14,revenue:0.003948}],platforms:[{platform:'Spotify',streams:14,revenue:0.003948}],details:[detail]};if(location.search.includes('adjustments'))usd.details.push({...detail,id:3,month:'2026-10',platform:'Apple Music',country:'US',streams:-1,quantity:-1,revenue:-0.001,earnings:-0.00095});window.reports=[usd,{...usd,currency:'INR',revenue:20.123456,details:[{...detail,id:2,title:'Rupee song',revenue:20.123456}]}];createRoot(document.getElementById('app')).render(<StatementAnalytics reports={window.reports}/>);`);
 await build({entryPoints:[entry],outfile:path.join(out,'bundle.js'),bundle:true,jsx:'automatic',platform:'browser',tsconfig:path.join(root,'tsconfig.json'),plugins:[{name:'next-link',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({loader:'jsx',resolveDir:root,contents:`import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}`}));}}]});
 const server=http.createServer((req,res)=>{const asset=req.url==='/bundle.js'?'bundle.js':req.url==='/bundle.css'?'bundle.css':null;res.setHeader('Content-Type',asset?(asset.endsWith('.css')?'text/css':'application/javascript'):'text/html');res.end(asset?fs.readFileSync(path.join(out,asset)):'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>*{box-sizing:border-box}body{margin:0;padding:24px;background:#141414;color:#eee;font-family:Arial;--text:#eee;--text-muted:#a8acb7;--bg:#141414;--bg-soft:#1d1d20;--card:#18181b;--border:#353539}#app{max-width:1180px;margin:auto}.overflow-auto{overflow:auto}.grid{display:grid;min-width:0;grid-template-columns:minmax(0,1fr)}.grid>section{min-width:0}.gap-6{gap:24px}button,input,select{font:inherit}</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByRole('heading',{name:'Your music, in perspective.'}).waitFor();assert.ok((await page.locator('body').innerText()).includes('$0.003948'));assert.ok((await page.locator('body').innerText()).includes('$0.003751'));
 await page.getByRole('img',{name:'By platform pie chart'}).waitFor();await page.getByRole('img',{name:'By country pie chart'}).waitFor();
 await page.getByRole('button',{name:'Reported revenue',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'2026-11: $0.003948 Reported revenue',exact:true}).count(),1);
 await page.getByRole('button',{name:'Your earnings',exact:true}).click();
 const earningsBar=page.getByRole('button',{name:'2026-11: $0.003751 Your earnings',exact:true});await earningsBar.focus();assert.equal(await earningsBar.count(),1);
 await page.getByRole('button',{name:'Streams',exact:true}).click();
 await page.getByLabel('Search statement details').fill('missing');assert.equal(await page.getByText('No statement lines match your filters.').count(),1);
 assert.equal(await page.getByText('No reported stream counts match this selection.',{exact:true}).count(),1);
 await page.getByLabel('Search statement details').fill('INHYM2600001');assert.equal(await page.locator('tbody').getByText('Fixture song',{exact:true}).count(),1);
 await page.getByLabel('Report currency').selectOption('INR');assert.ok((await page.locator('body').innerText()).includes('₹20.123456'));assert.equal(await page.locator('tbody').getByText('Rupee song',{exact:true}).count(),1);
 await page.route('**/api/analytics',route=>route.fulfill({status:500,body:'{}'}));await page.getByRole('button',{name:'Refresh analytics'}).click();await page.getByRole('alert').waitFor();assert.equal(await page.locator('tbody').getByText('Rupee song',{exact:true}).count(),1,'Refresh failure preserves report');
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:1000});const chart=page.getByRole('region',{name:'Your report, at a glance.',exact:true});assert.ok((await chart.boundingBox()).width<=width-40);await chart.screenshot({path:path.join(out,`charts-${width}.png`)});}
 await page.goto('http://127.0.0.1:'+server.address().port+'?adjustments');
 await page.getByRole('button',{name:'Reported revenue',exact:true}).click();
 const negativeBar=page.getByRole('button',{name:'2026-10: -$0.001 Reported revenue',exact:true});await negativeBar.focus();assert.equal(await negativeBar.count(),1);
 assert.equal(await page.getByText('Coral bars below zero mark negative adjustments.',{exact:false}).count(),1);
 assert.equal(await page.getByText('Pie slices show positive net values only.',{exact:false}).count(),2);
 await page.setViewportSize({width:1440,height:1000});await page.getByRole('region',{name:'Your report, at a glance.',exact:true}).screenshot({path:path.join(out,'charts-adjustments.png')});
 await page.addStyleTag({content:'body{background:#fff;color:#17191c;--text:#17191c;--text-muted:#6d737c;--bg:#fff;--bg-soft:#f4f5f7;--card:#fff;--border:#e3e5e9}'});await page.getByRole('region',{name:'Your report, at a glance.',exact:true}).screenshot({path:path.join(out,'charts-light.png')});
 assert.deepEqual(errors,[]);console.log('PASS statement UI: native currency and precision, searchable details, currency switching and safe refresh failure.');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1});
