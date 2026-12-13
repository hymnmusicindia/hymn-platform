const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');
(async () => {
  const output = path.resolve('artifacts/curator-onboarding');
  await fs.mkdir(output, { recursive: true });
  await build({ stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {CuratorPlaylistApplication} from './components/curator-playlist-application';createRoot(document.getElementById('root')).render(<CuratorPlaylistApplication busy={false} onSubmit={async e=>{e.preventDefault();window.submission=Object.fromEntries(new FormData(e.currentTarget));if(!window.failSubmission)e.currentTarget.reset();}}/>);`, loader: 'tsx', resolveDir: process.cwd() }, bundle:true, outfile:path.join(output,'fixture.js'), jsx:'automatic', define:{'process.env.NODE_ENV':'"production"'} });
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({reducedMotion:'reduce'});
    const errors = []; page.on('pageerror',error=>errors.push(error.message));
    let rejectUpload = false, uploads=0;
    const url = '/api/public-uploads/site/playlists/51/12345678-1234-1234-1234-123456789abc.webp';
    await page.route('https://hymn.fixture/**',async route=>{
      if(route.request().url().endsWith('/api/playlist-reviews/cover')){uploads++;return route.fulfill({status:rejectUpload?400:200,json:rejectUpload?{error:'Please use a larger cover.'}:{url}});}
      if(route.request().url().includes('/api/image-preview'))return route.fulfill({path:'public/assets/playlist-images/previews/dusk-till-dawn-playlist-cover.webp',contentType:'image/webp'});
      return route.fulfill({body:'<div id="root"></div>',contentType:'text/html'});
    });
    await page.goto('https://hymn.fixture');
    await page.addStyleTag({content:'*{box-sizing:border-box}body{margin:0;padding:20px;background:#1d2025;font-family:Arial;color:#f4f4f4;--bg:#1d2025;--bg-soft:#25292f;--card:#21252a;--border:#383d46;--text:#f4f4f4;--text-muted:#bac0ca;--text-soft:#919ba8}#root{max-width:1000px;margin:auto}button,input,textarea{font:inherit}a{color:inherit}'});
    await page.addStyleTag({path:'app/styles/theme-tokens.css'});
    await page.addStyleTag({path:'components/playlist-review-marketplace.css'});
    await page.addScriptTag({path:path.join(output,'fixture.js')});
    await expect(page.getByLabel('Playlist name',{exact:true})).toBeHidden();
    await page.screenshot({path:path.join(output,'desktop-cover.png'),fullPage:true});
    const file = {name:'cover.png',mimeType:'image/png',buffer:Buffer.from('fixture raster')};
    await page.getByLabel('Playlist cover image').setInputFiles({name:'wrong.svg',mimeType:'image/svg+xml',buffer:Buffer.from('invalid')});
    await expect(page.getByRole('alert')).toContainText('JPG');assert.equal(uploads,0);
    await page.getByLabel('Playlist cover image').setInputFiles(file);
    await expect(page.getByLabel('Playlist name',{exact:true})).toBeFocused();
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await expect(page.getByLabel('Playlist name',{exact:true})).toBeFocused();
    await page.getByLabel('Playlist name',{exact:true}).fill('Independent evenings');
    await page.getByLabel('Spotify playlist link').fill('https://evil.example/playlist/123');
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await expect(page.getByLabel('Spotify playlist link')).toBeFocused();
    await page.getByLabel('Spotify playlist link').fill('https://open.spotify.com/playlist/2soKoURWSXnWJ48ygivet8?si=fixture');
    for (const [label,value] of [['Genres','Indie pop'],['Moods & activities','Late night'],['Song languages','English'],['Who listens?','Independent music fans worldwide'],['What makes a good fit?','Reflective independent songs with intimate vocals and thoughtful lyrics.']]) await page.getByLabel(label,{exact:true}).fill(value);
    await page.getByRole('button',{name:'Back to artwork'}).click();
    await page.getByRole('button',{name:'Continue to playlist details'}).click();
    await expect(page.getByLabel('Playlist name',{exact:true})).toHaveValue('Independent evenings');
    rejectUpload=true;
    await page.getByLabel('Playlist cover image').setInputFiles(file);
    await expect(page.getByRole('alert')).toContainText('larger cover');
    await expect(page.getByAltText('Your playlist cover preview')).toBeVisible();
    rejectUpload=false;
    for(const width of [1440,768,390,320]) {
      await page.setViewportSize({width,height:1000});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`No overflow at ${width}`);
      await page.screenshot({path:path.join(output,`details-${width}.png`),fullPage:true});
    }
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await expect(page.getByLabel('Review fee (₹)',{exact:true})).toBeFocused();
    await page.getByRole('button',{name:'Apply to curate'}).click();
    assert.equal(await page.evaluate(()=>window.submission),undefined,'Consent blocks submission');
    await page.getByRole('checkbox').check();
    await page.evaluate(()=>{window.failSubmission=true});
    await page.getByRole('button',{name:'Apply to curate'}).click();
    assert.equal((await page.evaluate(()=>window.submission)).coverUrl,url);
    await expect(page.getByLabel('Review fee (₹)',{exact:true})).toHaveValue('50');
    await page.evaluate(()=>{window.failSubmission=false});
    await page.screenshot({path:path.join(output,'mobile-settings.png'),fullPage:true});
    await page.getByRole('button',{name:'Apply to curate'}).click();
    const data = await page.evaluate(()=>window.submission);
    assert.equal(data.name,'Independent evenings'); assert.equal(data.ownershipConfirmed,'on'); assert.equal(data.capacity,'20');assert.equal(data.genres,'Indie pop');
    await expect(page.getByRole('button',{name:'Upload playlist cover',exact:true})).toBeVisible();
    await expect(page.getByLabel('Playlist name',{exact:true})).toBeHidden();
    assert.deepEqual(errors,[]);
    console.log('PASS curator onboarding: cover first, upload validation/recovery, progress, Spotify URL validation, preserved back navigation, consent, complete FormData, reset, responsive 320–1440px. Previews: '+output);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
