const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build}=require('esbuild'),{chromium}=require('@playwright/test');

async function main(){
 const dir=path.resolve('.tmp/producer-upgrade');fs.mkdirSync(dir,{recursive:true});
 const entry=`import React from 'react';import{createRoot}from'react-dom/client';import{ProducerOnboarding}from'./components/producer-onboarding';createRoot(document.getElementById('app')).render(<ProducerOnboarding user={{name:'Midnight Audio',role:'producer',status:'active'}} initialProfile={window.fixture} uploaded={false}/>);`;
 await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},outfile:path.join(dir,'app.js'),bundle:true,platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'next-fixtures',setup(b){
  b.onResolve({filter:/^(next\/(link|image|navigation)|@\/components\/(google-auth-button|email-auth-form))$/},a=>({path:a.path,namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'tsx',resolveDir:process.cwd(),contents:a.path==='next/link'?`import React from'react';export default function Link({children,...p}){return <a {...p}>{children}</a>}`:a.path==='next/image'?`import React from'react';export default function Image({priority,unoptimized,fill,...p}){return <img {...p}/>} `:a.path==='next/navigation'?`export const useRouter=()=>({refresh(){},push(){}});export const usePathname=()=>'/producer-onboarding';`:`export const GoogleAuthButton=()=>null;export const EmailAuthForm=()=>null;`}));
 }}]});
 const browser=await chromium.launch({headless:true});
 try{for(const width of [320,390,1440]){
  const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));let uploads=0;
  await page.route('http://producer.test/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/producer/profile')return route.fulfill({json:{profile:{displayName:'Midnight Audio',avatarUrl:'/a.png',coverPhotoUrl:'/c.png',status:'pending_review',active:true}}});
   if(url.pathname==='/api/producer/beats'){uploads++;const payload=route.request().postData()||'';assert(payload.includes('specialTerms'));assert(payload.includes('30000'));assert(payload.includes('authorizationConfirmed'));return route.fulfill({json:{beat:{id:uploads,title:'After Hours',bpm:140,genre:'Trap',status:'PENDING_REVIEW'}}});}
   if(url.pathname.endsWith('.png'))return route.fulfill({contentType:'image/png',body:fs.readFileSync('public/assets/hymn-music-logo-white.png')});
   const css=fs.readFileSync('app/styles/theme-tokens.css','utf8')+'\n'+fs.readFileSync(path.join(dir,'app.css'),'utf8');
   return route.fulfill({contentType:'text/html',body:`<html data-theme="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;background:var(--hymn-bg);color:var(--hymn-text);font-family:Arial;--hymn-bg:#101216;--hymn-bg-soft:#20242c;--hymn-card:#191c23;--hymn-text:#f5f5f6;--hymn-text-muted:#a5acb8;--hymn-border:#343944;--hymn-accent:#c9bbff}.field{padding:10px;border:1px solid #343944;background:#20242c;color:#fff;border-radius:8px}h1,h2,h3,p{margin:0}button,a{color:inherit}a{text-decoration:none}.btn-primary{background:#ddd3ff;color:#161319;border:0;border-radius:9px}.btn-outline{background:transparent;border:1px solid #45434e;border-radius:9px}button{padding:10px;cursor:pointer}input,select,textarea{max-width:100%}${css}</style></head><body><div id="app"></div><script>window.fixture=null</script></body></html>`});
  });
  await page.goto('http://producer.test');await page.addScriptTag({path:path.join(dir,'app.js')});
  await page.locator('[name="displayName"]').fill('Midnight Audio');
  const image={name:'cover.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64')};
  await page.locator('[name="avatar"]').setInputFiles(image);await page.locator('[name="coverPhoto"]').setInputFiles(image);
  await page.getByRole('complementary',{name:'Live storefront preview'}).getByRole('heading',{name:'Midnight Audio'}).waitFor();
  assert(await page.getByAltText('Storefront cover preview').getAttribute('src').then(s=>s.startsWith('blob:')));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:path.join(dir,`store-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'Save storefront & continue'}).click();
  await page.getByRole('link',{name:/Upload later/}).waitFor();
  await page.locator('[name="file"]').setInputFiles({name:'master.wav',mimeType:'audio/wav',buffer:Buffer.from('fixture')});
  await page.locator('[name="preview"]').setInputFiles({name:'preview.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('fixture')});
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.locator('[name="title"]').fill('After Hours');await page.locator('[name="bpm"]').fill('140');
  await page.locator('[name="keySignature"]').selectOption('F Minor');await page.locator('[name="genre"]').selectOption('Trap');await page.getByLabel(/Moods \(/).selectOption('Dark');
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.locator('select[name="sampleDeclaration"]').selectOption('LICENSED_SAMPLES');
  assert(await page.getByLabel('Exclusive price').isDisabled());
  await page.locator('select[name="sampleDeclaration"]').selectOption('NO_UNCONTROLLED_SAMPLES');
  await page.getByRole('button',{name:'Use suggested prices'}).click();
  await page.getByText('Special commercial terms',{exact:false}).first().click();
  await page.getByLabel('Producer royalty / recording profit share').check();
  await page.getByLabel('Additional one-time or recurring fee').check();
  await page.getByLabel(/Payment schedule/).selectOption('MONTHLY');
  await page.getByLabel('Special terms preview').getByText('Additional producer royalty.',{exact:true}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:path.join(dir,`terms-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.locator('[name="authorizationRequired"]').selectOption('yes');
  assert.equal(await page.locator('[name="sampleLicenseEvidence"]').getAttribute('required'),null);
  await page.locator('[name="authorizationConfirmed"]').check();await page.locator('[name="masterContentConfirmed"]').check();await page.locator('[name="sampleRightsConfirmed"]').check();
  await page.getByRole('button',{name:'Submit for review'}).click();
  await page.getByRole('heading',{name:'Your store is in review.'}).waitFor();
  await page.getByRole('complementary',{name:'Your store preview'}).getByText('After Hours',{exact:true}).waitFor();
  assert.equal(uploads,1);assert.deepEqual(errors,[]);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:path.join(dir,`submitted-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'Add another beat'}).click();await page.getByRole('heading',{name:'Upload beat',exact:true}).waitFor();
  assert.equal(await page.locator('[name="file"]').inputValue(),'');
  await page.close();console.log(`PASS onboarding store preview, optional upload, source eligibility, special terms, authorization and repeat upload ${width}px`);
 }}finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
