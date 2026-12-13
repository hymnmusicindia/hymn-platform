const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');
const { chromium, expect } = require('@playwright/test');
(async () => {
  const out = path.resolve('.cache/artist-card-edit-browser');
  await fs.mkdir(out, { recursive: true });
  await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{ArtistCardCorrectionDialog}from'./components/artist-card-correction-dialog';createRoot(document.getElementById('root')).render(<ArtistCardCorrectionDialog allowRename={window.allowRename} creditedArtist="Old Artist" initialProfileId={1} onClose={()=>{}} onSaved={p=>window.saved=p}/>);`, loader:'tsx',resolveDir:process.cwd() }, bundle:true,outfile:path.join(out,'ui.js'),jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'next-image',setup(b){b.onResolve({filter:/^next\/image$/},()=>({path:'image',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`export default function Image(){return null}`,loader:'tsx'}));}}] });
  const browser = await chromium.launch();
  try {
    for (const allowRename of [false,true]) for (const width of [390,1280]) {
      const page = await browser.newPage({viewport:{width,height:900}});
      const errors=[]; const patches=[]; let fail=true;
      const profile={id:1,userId:1,name:'Old Artist',instagramUrl:'@oldartist'};
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/api/artists',r=>r.fulfill({json:{artists:[profile]}}));
      await page.route('**/api/artists/1',r=>{
        const patch=r.request().postDataJSON();patches.push(patch);
        if(fail){fail=false;return r.fulfill({status:409,json:{error:'An artist with this name is already saved.'}});}
        return r.fulfill({json:{profile:{...profile,...patch}}});
      });
      await page.setContent('<html><head><base href="http://artist.fixture/"></head><body><div id="root"></div></body></html>');
      await page.evaluate(v=>window.allowRename=v,allowRename);
      await page.addScriptTag({path:path.join(out,'ui.js')});
      const name=page.getByLabel('Artist name',{exact:true});
      await expect(name).toHaveValue('Old Artist');
      if(!allowRename){await expect(name).toHaveAttribute('readonly','');}
      else {
        await name.fill('evenn0dd');
        await page.getByRole('button',{name:'Save artist card'}).click();
        await expect(page.getByRole('alert')).toContainText('already saved');
        assert.deepEqual(patches[0],{name:'evenn0dd'});
        await name.fill('New Artist');
        await page.getByRole('button',{name:'Save artist card'}).click();
        await expect(page.getByRole('status')).toContainText('HYMN saved');
        assert.equal(await page.evaluate(()=>window.saved.name),'New Artist');
        assert.equal(patches[1].instagramUrl,undefined,'Name-only edit must not trigger social link cooldown.');
      }
      assert.deepEqual(errors,[]);await page.close();
    }
    console.log('PASS artist card editor: mobile/desktop, protected correction names, rename, duplicate rejection, retry and name-only patches; no browser errors.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
