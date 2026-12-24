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
 const usd={currency:'USD',importedAt:'2026-12-16T00:00:00Z',streams:14,downloads:0,revenue:0.003948,grossShare:0.003948,partnerShare:0.000197,earnings:0.003751,held:0,months:[{month:'2026-11',streams:14,revenue:0.003948}],platforms:[{platform:'Spotify',streams:14,revenue:0.003948}],details:[detail]};window.reports=[usd,{...usd,currency:'INR',revenue:20.123456,details:[{...detail,id:2,title:'Rupee song',revenue:20.123456}]}];createRoot(document.getElementById('app')).render(<StatementAnalytics reports={window.reports}/>);`);
 await build({entryPoints:[entry],outfile:path.join(out,'bundle.js'),bundle:true,jsx:'automatic',platform:'browser',tsconfig:path.join(root,'tsconfig.json'),plugins:[{name:'next-link',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({loader:'jsx',resolveDir:root,contents:`import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}`}));}}]});
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/bundle.js'?'application/javascript':'text/html');res.end(req.url==='/bundle.js'?fs.readFileSync(path.join(out,'bundle.js')):'<html><body><div id="app"></div><script src="/bundle.js"></script></body></html>');});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByRole('heading',{name:'Your music, in perspective.'}).waitFor();assert.ok((await page.locator('body').innerText()).includes('$0.003948'));assert.ok((await page.locator('body').innerText()).includes('$0.003751'));
 await page.getByLabel('Search statement details').fill('missing');assert.equal(await page.getByText('No statement lines match your filters.').count(),1);
 await page.getByLabel('Search statement details').fill('INHYM2600001');assert.equal(await page.locator('tbody').getByText('Fixture song',{exact:true}).count(),1);
 await page.getByLabel('Report currency').selectOption('INR');assert.ok((await page.locator('body').innerText()).includes('₹20.123456'));assert.equal(await page.locator('tbody').getByText('Rupee song',{exact:true}).count(),1);
 await page.route('**/api/analytics',route=>route.fulfill({status:500,body:'{}'}));await page.getByRole('button',{name:'Refresh analytics'}).click();await page.getByRole('alert').waitFor();assert.equal(await page.locator('tbody').getByText('Rupee song',{exact:true}).count(),1,'Refresh failure preserves report');
 assert.deepEqual(errors,[]);console.log('PASS statement UI: native currency and precision, searchable details, currency switching and safe refresh failure.');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1});
