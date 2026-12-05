const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const esbuild=require('esbuild');
const sharp=require('sharp');
const {chromium,expect}=require('@playwright/test');
const out=path.resolve('artifacts/artwork-text');
async function main(){
  await fs.mkdir(out,{recursive:true});
  for(const [name,extra] of [['allowed',''],['extra','<text x="1500" y="2100" text-anchor="middle" font-size="145" fill="black">OUT NOW www.example.com</text>']]){
    await sharp(Buffer.from(`<svg width="3000" height="3000"><rect width="3000" height="3000" fill="white"/><g font-family="Arial"><text x="1500" y="1000" text-anchor="middle" font-size="200" fill="black">THE LONGEST NIGHT</text><text x="1500" y="1550" text-anchor="middle" font-size="160" fill="black">RIYA SHARMA</text>${extra}</g></svg>`)).jpeg().toFile(path.join(out,name+'.jpg'));
  }
  await sharp({create:{width:3000,height:3000,channels:3,background:'#ddd'}}).jpeg().toFile(path.join(out,'blank.jpg'));
  const hindi=process.argv.includes('--hindi');
  if(hindi)await sharp(Buffer.from('<svg width="3000" height="3000"><rect width="3000" height="3000" fill="white"/><g font-family="Nirmala UI" fill="black" text-anchor="middle"><text x="1500" y="1100" font-size="250">रात की बातें</text><text x="1500" y="1700" font-size="220">आर्या</text></g></svg>')).jpeg().toFile(path.join(out,'hindi.jpg'));
  const entry=`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{ArtworkTextCheck}from'./components/artwork-text-check';function App(){const[file,setFile]=useState(null);const[title,setTitle]=useState('The Longest Night');const[busy,setBusy]=useState(false);return <main><label><input type="checkbox" aria-label="Other release dialog" checked={busy} onChange={e=>setBusy(e.target.checked)}/>Other dialog</label><input aria-label="Release metadata" value={title} onChange={e=>setTitle(e.target.value)}/><input aria-label="Artwork fixture" type="file" onChange={e=>setFile(e.target.files[0])}/><ArtworkTextCheck source={file} deferPopup={busy} allowedNames={[title,'Riya Sharma','रात की बातें','आर्या']}/></main>}createRoot(document.getElementById('root')).render(<App/>);`;
  const uiOnly=process.argv.includes('--ui-only');
  const plugins=uiOnly?[{name:'failure-fixture',setup(build){build.onResolve({filter:/artwork-ocr-client$/},()=>({path:'scan',namespace:'fixture'}));build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`export async function scanArtworkText(){window.scanCalls=(window.scanCalls||0)+1;if(window.scanCalls===1)throw Error('Fixture OCR outage');return[{confidence:95,words:[{text:'OUT',confidence:95},{text:'NOW',confidence:95}]}];}`}));}}]:[{name:'capture-ocr-evidence',setup(build){build.onResolve({filter:/artwork-ocr-client$/},()=>({path:'scan',namespace:'fixture'}));build.onLoad({filter:/.*/,namespace:'fixture'},()=>({resolveDir:process.cwd(),contents:`import{scanArtworkText as scan}from${JSON.stringify(path.resolve('lib/artwork-ocr-client.ts').replaceAll('\\','/'))};export async function scanArtworkText(...args){const result=await scan(...args);window.ocrPasses=result;return result;}`}));}}];
  await esbuild.build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'browser',format:'iife',outfile:path.join(out,'ui.js'),jsx:'automatic',plugins,define:{'process.env.NODE_ENV':'"production"'}});
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/ui.js'||req.url==='/ui.css'){res.setHeader('Content-Type',req.url.endsWith('.js')?'text/javascript':'text/css');res.end(await fs.readFile(path.join(out,req.url.slice(1))));return;}
    res.end('<html><head><link rel="stylesheet" href="/ui.css"><style>:root{--text:#f5f5f7;--text-muted:#b4b4be;--border:#39393d;--border-strong:#555;--card:#202024;--accent-soft:#29292e}*{box-sizing:border-box}body{margin:0;padding:20px;background:#101012;color:var(--text);font-family:Arial}main{max-width:650px;margin:auto}.btn-primary,.btn-outline{padding:12px 16px;border-radius:8px;border:1px solid #666;cursor:pointer}.btn-primary{background:#f5f5f7;color:#171719}.btn-outline{background:transparent;color:var(--text)}</style></head><body><div id="root"></div><script src="/ui.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    if(hindi){
      await page.getByLabel('Artwork fixture').setInputFiles(path.join(out,'hindi.jpg'));
      await page.getByLabel('Cover text language').selectOption('hin');
      await expect.poll(()=>page.evaluate(()=>!!window.ocrPasses),{timeout:150000}).toBe(true);
      await fs.writeFile(path.join(out,'hindi-evidence.json'),JSON.stringify(await page.evaluate(()=>window.ocrPasses),null,2));
      await expect(page.getByText('No extra wording detected in the readable text.',{exact:true})).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(errors).toEqual([]);
      console.log('PASS real multilingual OCR reads Devanagari title and artist names');
      return;
    }
    if(uiOnly){
      await page.getByLabel('Artwork fixture').setInputFiles(path.join(out,'extra.jpg'));
      await expect(page.getByRole('alert')).toContainText('not a passed check');
      await page.getByLabel('Other release dialog').check();
      await page.getByRole('button',{name:'Retry text check'}).click();
      await expect(page.getByRole('button',{name:'Review caution'})).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByLabel('Other release dialog').uncheck();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('button',{name:'Keep artwork for now'}).click();
      await page.getByLabel('Release metadata').fill('OUT NOW');
      await expect(page.getByText('No extra wording detected in the readable text.',{exact:true})).toBeVisible();
      expect(await page.evaluate(()=>window.scanCalls)).toBe(2);
      expect(errors).toEqual([]);
      console.log('PASS OCR outage is explicit, retry works, metadata changes re-evaluate cached evidence without rescanning');
      return;
    }
    await page.getByLabel('Artwork fixture').setInputFiles(path.join(out,'allowed.jpg'));
    await expect(page.getByText('No extra wording detected in the readable text.',{exact:true})).toBeVisible({timeout:150000});
    await expect(page.getByRole('dialog')).toHaveCount(0);console.log('PASS real OCR accepts long title and artist-only cover');
    await page.getByLabel('Artwork fixture').setInputFiles(path.join(out,'extra.jpg'));
    await expect(page.getByRole('dialog')).toBeVisible({timeout:150000});
    await expect(page.getByRole('dialog')).toContainText('out now');
    for(const width of [360,390,768,1440]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:path.join(out,'caution-'+width+'.png'),fullPage:true});}
    await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button',{name:'Review caution'}).click();await page.getByRole('button',{name:'Keep artwork for now'}).click();
    console.log('PASS real OCR identifies promotional text; caution popup, dismissal, keyboard and responsive layouts');
    await page.getByLabel('Artwork fixture').setInputFiles(path.join(out,'blank.jpg'));
    await expect(page.getByText('No text could be read reliably. Please check the cover manually.',{exact:true})).toBeVisible({timeout:150000});
    console.log('PASS unreadable cover requires manual review');
    expect(errors).toEqual([]);
    await page.getByLabel('Artwork fixture').setInputFiles(path.join(out,'extra.jpg'));
    await page.waitForTimeout(100);
    await page.getByLabel('Artwork fixture').setInputFiles(path.join(out,'allowed.jpg'));
    await expect(page.getByText('No extra wording detected in the readable text.',{exact:true})).toBeVisible({timeout:150000});
    await expect(page.getByRole('dialog')).toHaveCount(0);console.log('PASS replacing cover cancels stale OCR results');
    await page.close();
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
