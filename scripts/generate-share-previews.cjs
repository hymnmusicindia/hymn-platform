/** Regenerate public, anonymous screenshot cards after a significant page redesign.
 * Usage: node scripts/generate-share-previews.cjs [--only=home,beat-store] [--reuse]
 * Bump lib/share-previews.json version before changing published cards (immutable asset caching).
 * No authenticated browser state, private records or user-supplied URLs are used.
 */
const fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('@playwright/test');
const registry=require('../lib/share-previews.json');
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7).split(',');
const pages=registry.pages.filter(page=>!only||only.includes(page.id));
const origin='https://hymnmusic.fun';
const cache=path.resolve('.cache/share-preview-screenshots'),output=path.resolve('public/assets/share-previews');

async function main(){
  await fs.mkdir(cache,{recursive:true});await fs.mkdir(output,{recursive:true});
  const [logo,font]=await Promise.all([fs.readFile('public/assets/hymn-music-logo-white.png'),fs.readFile('public/fonts/manrope-regular.ttf')]);
  const browser=await chromium.launch();
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce',colorScheme:'dark'});
  await context.addInitScript(()=>{localStorage.setItem('hymn-theme','dark');});
  // Rendering a visual preview never needs audio playback or downloads.
  await context.route('**/*',route=>route.request().resourceType()==='media'?route.abort():route.continue());
  try{
    const captured=new Map();
    for(const item of pages){
      const capturePath=item.capturePath||item.path;
      if(!capturePath.startsWith('/')||capturePath.startsWith('//'))throw Error('Only registered relative page paths are allowed');
      const screenshotFile=path.join(cache,`${item.id}.jpg`);
      let screenshot=captured.get(capturePath);
      if(!screenshot&&process.argv.includes('--reuse')){try{screenshot=await fs.readFile(screenshotFile)}catch{}}
      if(!screenshot){
        const page=await context.newPage();
        try{
          const response=await page.goto(new URL(capturePath,origin).href,{waitUntil:'domcontentloaded',timeout:45000});
          if(!response?.ok())throw Error(`Page ${capturePath} returned ${response?.status()}`);
          if(new URL(page.url()).origin!==origin)throw Error('Unexpected off-site redirect');
          if((new URL(page.url()).pathname==='/login'||new URL(page.url()).pathname==='/admin/login')&&!['/login','/admin/login'].includes(capturePath))throw Error(`Use an explicit public capture for ${capturePath}`);
          await page.locator('main,h1,[role=main]').first().waitFor({state:'visible',timeout:15000});
          await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,8000))]));
          await page.evaluate(()=>Promise.race([Promise.all([...document.images].map(image=>image.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,3500))]));
          await page.addStyleTag({content:'[data-support-chat-root],.support-chat-widget,.smart-help-launcher,.hymn-cookie-banner{visibility:hidden!important}*{caret-color:transparent!important}'});
          screenshot=await page.screenshot({type:'jpeg',quality:86,animations:'disabled'});
          await fs.writeFile(screenshotFile,screenshot);captured.set(capturePath,screenshot);
        }finally{await page.close()}
      }
      const card=await context.newPage();await card.setViewportSize({width:1200,height:630});
      try{
        await card.setContent(`<!doctype html><html><head><style>
          @font-face{font-family:Manrope;src:url(data:font/ttf;base64,${font.toString('base64')})}*{box-sizing:border-box}body{margin:0;font-family:Manrope,Arial,sans-serif;color:#f5f5f7;background:#0b101a}.canvas{position:relative;width:1200px;height:630px;overflow:hidden;background:radial-gradient(ellipse at 78% 5%,${item.accent}26,transparent 62%),linear-gradient(130deg,#121725,#080b12)}.canvas:after{content:'';position:absolute;inset:0;border:1px solid #ffffff12;pointer-events:none}.brand{position:absolute;left:48px;top:35px;width:155px;height:53px;object-fit:contain}.site{position:absolute;right:45px;top:46px;font-size:15px;color:#c0c5d0;letter-spacing:.04em}.copy{position:absolute;left:50px;top:137px;width:405px}.category{font-size:11px;letter-spacing:.15em;color:${item.accent};font-weight:600;margin:0 0 20px;max-width:390px;line-height:1.6}h1{font-size:49px;line-height:1.08;letter-spacing:-2.4px;font-weight:600;margin:0;max-width:405px;text-wrap:balance}.description{font-size:18px;line-height:1.65;color:#bdc5d5;margin:21px 0 0;max-width:370px}.tags{position:absolute;left:50px;bottom:62px;display:flex;flex-wrap:wrap;gap:8px;max-width:410px}.tags span{font-size:11px;padding:8px 11px;border-radius:999px;border:1px solid #ffffff23;background:#ffffff07;color:#d9deea}.browser{position:absolute;left:510px;top:143px;width:800px;border:1px solid #ffffff38;border-radius:16px;overflow:hidden;transform:rotate(-4deg);transform-origin:top left;background:#181b23;box-shadow:0 32px 80px #0009}.browser-bar{display:flex;align-items:center;height:32px;padding:0 13px;gap:5px;background:#212633}.browser-bar i{width:6px;height:6px;border-radius:50%;background:#768092}.browser-bar small{font-size:9px;letter-spacing:.025em;margin-left:14px;color:#bcc5d7}.browser img{display:block;width:800px;height:500px;object-fit:cover;object-position:top}.footer{position:absolute;left:50px;bottom:25px;font-size:10px;letter-spacing:.04em;color:#8996ad}.private{position:absolute;left:510px;top:107px;font-size:10px;letter-spacing:.08em;color:#aab6cc}
          </style></head><body><main class="canvas"><img class="brand" alt="HYMN Music" src="data:image/png;base64,${logo.toString('base64')}"><span class="site">hymnmusic.fun</span><div class="copy"><p class="category">${escape(item.category)}</p><h1>${escape(item.title)}</h1><p class="description">${escape(item.description)}</p></div>${item.private?'<span class="private">PUBLIC SERVICE PREVIEW · SIGN IN TO CONTINUE</span>':''}<div class="browser"><div class="browser-bar"><i></i><i></i><i></i><small>hymnmusic.fun${escape(capturePath==='/'?'':capturePath)}</small></div><img alt="Public webpage screenshot" src="data:image/jpeg;base64,${screenshot.toString('base64')}"></div><div class="tags">${item.tags.map(tag=>`<span>${escape(tag)}</span>`).join('')}</div><div class="footer">${escape(item.category)} · HYMN MUSIC</div></main></body></html>`,{waitUntil:'load'});
        await card.evaluate(()=>document.fonts.ready);
        const crowded=await card.evaluate(()=>{const copy=document.querySelector('.copy'),tags=document.querySelector('.tags');return copy.getBoundingClientRect().bottom>tags.getBoundingClientRect().top-16});
        if(crowded)await card.addStyleTag({content:'h1{font-size:43px;line-height:1.08}.description{font-size:17px;line-height:1.55;margin-top:17px}.category{margin-bottom:15px}'});
        if(await card.evaluate(()=>document.querySelector('.copy').getBoundingClientRect().bottom>document.querySelector('.tags').getBoundingClientRect().top-10))throw Error(`Card copy overlaps tags: ${item.id}`);
        const file=path.join(output,`${item.id}-${registry.version}.jpg`);
        await card.screenshot({path:file,type:'jpeg',quality:89});
        console.log(`CREATED ${item.id} (${Math.round((await fs.stat(file)).size/1024)} KB)`);
      }finally{await card.close()}
    }
  }finally{await context.close();await browser.close()}
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
