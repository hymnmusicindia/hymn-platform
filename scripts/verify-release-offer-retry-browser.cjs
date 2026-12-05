const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');

function wav() {
  const data = Buffer.alloc(16044); data.write('RIFF'); data.writeUInt32LE(data.length-8,4); data.write('WAVEfmt ',8); data.writeUInt32LE(16,16); data.writeUInt16LE(1,20); data.writeUInt16LE(1,22); data.writeUInt32LE(8000,24); data.writeUInt32LE(16000,28); data.writeUInt16LE(2,32); data.writeUInt16LE(16,34); data.write('data',36); data.writeUInt32LE(16000,40); return data;
}
async function main() {
  const out = path.resolve('.cache/release-offer-retry-browser'); await fs.mkdir(out,{recursive:true});
  await build({stdin:{contents:"import React from 'react';import {createRoot} from 'react-dom/client';import {PortalLayout} from './components/portal-layout';import './app/styles/landing.css';import './app/styles/portal.css';import './app/styles/workspace-enterprise.css';import './app/styles/dashboard-design-system.css';import './app/styles/sidebar-consistency.css';import './app/styles/workspace-navigation.css';import './app/styles/workspace-pages.css';import './app/styles/distribution-consistency.css';import './app/styles/release-navigation-header.css';import {ReleaseForm} from './components/release-form';createRoot(document.getElementById('root')).render(<div className=\"hymn-portal-root\"><PortalLayout>{window.fixtureShellOnly ? <article data-existing-dashboard>Existing page</article> : <main className=\"distribution-start-page\"><section className=\"shell\"><div><ReleaseForm initialStage={window.fixtureEntry ? 1 : 3} amendmentMode={window.fixtureAmendment} selectedPlan='one_time' prefillSuggestions={window.fixturePrefills || []} firstReleaseOffer={window.staleOffer} initialRelease={window.fixtureRelease}/></div></section></main>}</PortalLayout></div>);",loader:'tsx',resolveDir:process.cwd()},external:["/fonts/*"],bundle:true,outfile:path.join(out,'ui.js'),jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'next-fixture',setup(b){b.onResolve({filter:/^next\/(navigation|image|link)$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({resolveDir:process.cwd(),contents:a.path.endsWith('navigation')?'export function usePathname(){return window.fixturePath || "/distribution/start"};export function useRouter(){return {push(){},refresh(){window.refreshes=(window.refreshes||0)+1},replace(){}}}':`import React from 'react';export default function C({children,fill,priority,unoptimized,...props}){return React.createElement('${a.path.endsWith('image')?'img':'a'}',props,children)}`}));}}]});
  const css = await require('postcss')([require('tailwindcss')({content:['./components/**/*.{ts,tsx}'],theme:{extend:{}},plugins:[]})]).process(await fs.readFile('app/globals.css','utf8'),{from:'app/globals.css'});
  await fs.writeFile(path.join(out,'global.css'),css.css);



  const fixtureRelease={id:25,userId:51,status:'draft',paymentStatus:'pending',releaseType:'single',releaseTitle:'Dreamy',trackName:'Dreamy',artistName:'Fixture Artist',labelName:'HYMN Music',contentType:'Original/Exclusive Licensed',primaryGenre:'Hip-Hop',secondaryGenre:'Alternative Hip-Hop',language:'Hindi',releaseDate:'2026-12-20',createdAt:'2026-11-03',copyrightOwner:'Fixture Artist',publishingRights:'Fixture Artist',artworkUrl:'/fixture-cover.png',platforms:['Spotify'],ownershipConfirmed:true,noUnauthorizedSamples:true,collaboratorsCredited:true,platformCompliant:true,hymnNotLiable:true,agreedToTerms:true,falseMetadataAcknowledged:true,tracks:[{id:400,trackNumber:1,trackTitle:'Dreamy',language:'Hindi',audioUrl:'/api/assets/185/download',artistProfileIds:[10],primaryArtist:'Fixture Artist',songwriters:'Fixture Writer',composers:'Fixture Writer',producers:'Fixture Producer',duration:'02:37'}]};
  const artist={id:10,name:'Fixture Artist',artistName:'Fixture Artist',spotifyUrl:'https://open.spotify.com/artist/7nQW2TLxs3otw6ZgYP6cjx'};

 const browser=await chromium.launch();try{for(const width of [390,1440])for(const stale of [true,false,"artist"]){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});const calls=[];let price='';
 fixtureRelease.platforms=['Spotify','Instagram / Facebook'];
 await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());
 if(req.resourceType()==='document')return route.fulfill({contentType:'text/html',body:'<html data-theme="dark"><body><div id="root"></div><script>window.fixtureRelease='+JSON.stringify(fixtureRelease)+';window.staleOffer='+JSON.stringify(stale===true)+';window.fixtureEntry=false;window.refreshes=0;window.Razorpay=class{constructor(o){window.paymentOptions=o}on(){}open(){window.paymentOpened=true}};</script></body></html>'});
 if(url.pathname==='/fixture-cover.png')return route.fulfill({contentType:'image/png',body:await require('sharp')({create:{width:3000,height:3000,channels:3,background:'#405f82'}}).png().toBuffer()});
 if(url.pathname.startsWith('/api/assets/'))return route.fulfill({contentType:'audio/wav',body:wav()});
 if(url.pathname==='/api/distribution/save-draft')return route.fulfill({json:{release:{...fixtureRelease,draftVersion:'2026-12-05T10:00:00.000Z'},firstReleaseOffer:false}});
 if(url.pathname==='/api/distribution/review-confirm'&&stale==='artist')return route.fulfill({status:422,json:{error:'Fix the release validation errors before payment.',errors:[{field:'artists.0.instagram_url',artistName:'Fixture Artist',message:'Add an Instagram profile link for Fixture Artist.'}]}});
 if(url.pathname==='/api/distribution/review-confirm')return route.fulfill({json:{updatedAt:'2026-12-05T10:00:01.000Z'}});
 if(url.pathname==='/api/distribution/payment/create-order'){calls.push(req.postDataJSON());return route.fulfill({json:{requiresPayment:true,key:'fixture',orderId:'order_fixture',amount:14900,currency:'INR',displayAmount:149,quote:{currency:'INR',basePrice:99,ugcAddon:50,firstReleaseDiscount:0,payable:149}}});}
 if(url.pathname.includes('artist-verification'))return route.fulfill({json:{profiles:[],artists:[],required:[],requiresConfirmation:false}});
 if(req.method()==='PATCH')return route.fulfill({json:{draft:{id:25,updatedAt:'2026-12-05T09:00:00.000Z'}}});
 return route.fulfill({json:{artists:[artist],profiles:[],sessions:[],requests:[],workspaces:[],notifications:[]}});
 });
 page.on('dialog',async dialog=>{price=dialog.message();await dialog.accept()});
 await page.goto('https://hymn.fixture/distribution/start');await page.addStyleTag({path:path.join(out,'global.css')});await page.addStyleTag({path:path.join(out,'ui.css')});await page.addScriptTag({path:path.join(out,'ui.js')});
 await page.getByRole('button',{name:'Review release',exact:true}).last().click();const review=page.getByRole('dialog',{name:'Review your release',exact:true});await expect(review).toBeVisible();await review.getByRole('button',{name:/Continue to Checkout|Submit your release/}).click();const final=page.getByRole('dialog',{name:'One final confirmation',exact:true});await expect(final).toBeVisible();await final.getByRole('button',{name:'I agree - submit release',exact:true}).click();
 if(stale==='artist'){await expect(review).toBeVisible();await expect(review.getByRole('alert')).toContainText('Add an Instagram profile link');assert.equal(calls.length,0);await review.getByRole('button',{name:'Edit artist profiles',exact:true}).click();await expect(page.getByRole('dialog',{name:'Review artist details',exact:true})).toBeVisible();}else if(stale){await expect(page.getByRole('alert').filter({hasText:'Review the standard charges'})).toBeVisible();assert.equal(calls.length,0);assert(await page.evaluate(()=>window.refreshes>0));}else{await expect.poll(()=>page.evaluate(()=>window.paymentOpened===true)).toBe(true);assert.equal(calls.length,1);assert.equal(calls[0].promotionCode,undefined);assert(price.includes('149'));assert.equal(await page.evaluate(()=>window.paymentOptions.amount),14900);}
 await page.close();console.log('PASS '+width+'px '+(stale==='artist'?'artist error visible with direct correction':stale?'stale offer refreshes without payment':'full-price review reaches payment gateway'));
 }}finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});