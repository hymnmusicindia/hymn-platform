const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('@playwright/test');const {textContrast}=require('./lib/text-contrast.cjs');
(async()=>{
 const layout=await fs.readFile('app/layout.tsx','utf8');
 const css=(await Promise.all([...layout.matchAll(/import ["'](\.[^"']+\.css)["']/g)].map(m=>fs.readFile(path.resolve('app',m[1]),'utf8')))).join('\n');
 const player=await fs.readFile('components/beat-player.css','utf8');
 const browser=await chromium.launch();try{for(const theme of ['dark','light']){
  const page=await browser.newPage();await page.setContent(`<html data-theme="${theme}"><body><main><section class="surface-card"><h2>Music services</h2><p>Choose your next step.</p><button class="btn-primary">Start release</button><button class="btn-outline">View details</button><button class="btn-ghost">Maybe later</button><input value="Project name"/><nav class="hymn-page-selector"><a href="#" class="site-nav-item" aria-current="page">Distribution</a></nav></section><div class="hymn-player"><button class="hymn-player-info"><strong>Beat preview</strong><small>Producer name</small></button><button class="hymn-player-price">Buy licence</button></div></main></body></html>`);
  await page.addStyleTag({content:css+'\n'+player});
  for(const selector of ['h2','p','.btn-primary','.btn-outline','.btn-ghost','input','.site-nav-item','.hymn-player-info strong','.hymn-player-info small','.hymn-player-price']){
   const el=page.locator(selector);let result=await el.evaluate(textContrast);assert.ok(result.ratio>=4.5,theme+' '+selector+' '+JSON.stringify(result));
   if(selector.startsWith('.btn-')){await el.hover();result=await el.evaluate(textContrast);assert.ok(result.ratio>=4.5,theme+' hover '+selector);await el.focus();result=await el.evaluate(textContrast);assert.ok(result.ratio>=4.5,theme+' focus '+selector);}
  }
  console.log('PASS '+theme+': filled/secondary/ghost actions, hover/focus, selected navigation, form controls and player text keep paired contrast.');await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
