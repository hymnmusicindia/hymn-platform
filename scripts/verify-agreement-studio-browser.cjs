const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build}=require('esbuild'),{chromium}=require('@playwright/test'),{PDFDocument}=require('pdf-lib');
async function main(){
 const dir=path.resolve('.tmp/agreement-browser');fs.mkdirSync(dir,{recursive:true});
 const fixture=`import React from'react';import{createRoot}from'react-dom/client';import{AgreementStudio}from'./components/agreement-studio';import{AgreementStudioAdmin}from'./components/agreement-studio-admin';const admin=new URLSearchParams(location.search).has('admin');createRoot(document.getElementById('app')).render(admin?<AgreementStudioAdmin initialId="11111111-1111-4111-8111-111111111111"/>:<AgreementStudio user={null} today="2026-12-07"/>);`;
 await build({stdin:{contents:fixture,resolveDir:process.cwd(),loader:'tsx'},outfile:path.join(dir,'app.js'),bundle:true,platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'next',setup(b){b.onResolve({filter:/^\/fonts\//},a=>({path:a.path,external:true}));b.onResolve({filter:/^next\/(link|image)$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({loader:'tsx',resolveDir:process.cwd(),contents:a.path==='next/image'?`import React from'react';export default function Image({priority,...props}){return <img {...props}/>} `:`import React from'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}`}));}}]});
 const css=fs.readFileSync('app/styles/theme-tokens.css','utf8')+'\n'+fs.readFileSync(path.join(dir,'app.css'),'utf8');
 const browser=await chromium.launch({headless:true});
 const sample=await PDFDocument.create();sample.addPage().drawText('Authorized source certificate');const evidence=Buffer.from(await sample.save());
 try{for(const width of[320,390,1440])for(const theme of['light','dark']){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));let savedInput=null,callbackCount=0;const id='11111111-1111-4111-8111-111111111111';let record;
  await page.route('http://agreements.test/**',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname==='/fonts/allura-regular.ttf')return route.fulfill({contentType:'font/ttf',body:fs.readFileSync('public/fonts/allura-regular.ttf')});
   if(url.pathname==='/assets/hymn-music-logo-white.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync('public/assets/hymn-music-logo-white.png')});
   if(url.pathname==='/api/agreements'&&request.method()==='POST'){
    const raw=request.postDataBuffer().toString('utf8');const json=raw.match(/name="input"\r\n\r\n([^\r]+)\r\n/)[1];savedInput=JSON.parse(json);if(savedInput.plan==='standard'){assert.equal(savedInput.specialTerms.royalty.percent,5);assert(raw.includes('licence.pdf'));}else{assert.equal(savedInput.template,'custom');assert.equal(savedInput.partyA,'');assert.equal(savedInput.brief,'');assert.equal(savedInput.rightsAttested,false);}
    record={id,userId:null,input:savedInput,plan:savedInput.plan,status:'DRAFT',paymentStatus:'UNPAID',version:1,revisionUsed:0,callbackStatus:null,deliveryVersion:0,documents:[],evidence:[{id:'proof',filename:'licence.pdf'}],downloadUrl:null,mailState:'NONE',contactEmail:savedInput.contactEmail};return route.fulfill({status:201,json:{id}});
   }
   if(url.pathname===`/api/agreements/${id}`&&request.method()==='POST'){
    const body=request.postDataJSON();if(body.action==='checkout')return route.fulfill({json:{orderId:'order_fixture',amount:record.plan==='custom'?50000:10000,plan:record.plan,email:savedInput.contactEmail,key:'fixture_key',currency:'INR'}});
    if(body.action==='verify')record={...record,paymentStatus:'PAID',status:record.plan==='custom'?'AWAITING_BRIEF':'DELIVERED',version:2,mailState:'SENT'};
    if(body.action==='brief')record={...record,status:'QUEUED',input:{...record.input,brief:body.brief,workTitle:body.workTitle},version:record.version+1};
    if(body.action==='callback'){callbackCount++;record={...record,callbackStatus:'REQUESTED',callback:body,version:3};}
    return route.fulfill({json:{request:record}});
   }
   if(url.pathname===`/api/agreements/${id}`)return route.fulfill({json:{request:record}});
   if(url.pathname==='/api/agreements')return route.fulfill({json:{requests:record?[record]:[]}});
   if(url.pathname==='/api/admin/agreements')return route.fulfill({json:{requests:[record]}});
   if(url.pathname===`/api/admin/agreements/${id}`){if(request.method()==='POST'){const body=request.postDataJSON();record={...record,workingDocument:body.document,version:record.version+1,...(body.action==='deliver'?{status:'DELIVERED',deliveryVersion:1,mailState:'SENT',documents:[{number:1,document:body.document}]}:{status:'DRAFTING'})};}return route.fulfill({json:{request:record}});}
   return route.fulfill({contentType:'text/html',body:`<html data-theme="${theme}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;background:var(--hymn-bg);color:var(--hymn-text)}${css}</style></head><body><div id="app"></div><script>window.Razorpay=class {constructor(options){this.options=options}on(){}open(){this.options.handler({razorpay_order_id:'order_fixture',razorpay_payment_id:'pay_fixture',razorpay_signature:'fixture_signature'})}};</script></body></html>`});
  });
  await page.goto('http://agreements.test/agreements');await page.addScriptTag({path:path.join(dir,'app.js')});
  await page.getByRole('heading',{level:1}).waitFor();await page.getByRole('img',{name:'HYMN Music'}).first().waitFor();assert.equal(await page.getByRole('link',{name:'Login is recommended'}).count(),1);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(dir,`start-${theme}-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:/Use a template/}).click();await page.getByRole('button',{name:'Continue',exact:true}).click();
  for(const [label,value]of[['First party · legal name','Example Producer'],['Second party · legal name','Example Artist'],['First party email','producer@example.test'],['Second party email','artist@example.test'],['First party address','Producer Address, Delhi'],['Second party address','Artist Address, Mumbai'],['Track / work title','Nightfall Demo']])await page.getByLabel(label,{exact:true}).fill(value);
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.getByLabel('Music transaction fee (INR)',{exact:true}).fill('500');await page.getByLabel('Agreed credit',{exact:true}).fill('Produced by Example');await page.getByLabel('Jurisdiction city',{exact:true}).fill('Delhi');await page.getByLabel('Deliverables & timeline',{exact:true}).fill('WAV master and stems within seven days');
  await page.getByText('Royalties & additional payments',{exact:true}).click();
  await page.getByText('Special commercial terms',{exact:false}).first().click();await page.getByLabel('Producer royalty / recording profit share').check();
  if(width<760){await page.getByRole('button',{name:'Live preview',exact:true}).click();await page.getByRole('article',{name:'Agreement preview'}).getByText('Additional producer royalty',{exact:true}).waitFor();await page.getByRole('button',{name:'Edit details',exact:true}).click();}
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.getByLabel('Does the work use third-party material?').selectOption('licensed');await page.getByLabel('Source, licence reference & usage restrictions',{exact:true}).fill('Independent authorized library licence reference 123, commercial non-exclusive use; no standalone loop resale.');
  await page.locator('input[type=file]').setInputFiles({name:'licence.pdf',mimeType:'application/pdf',buffer:evidence});await page.getByLabel('Delivery & recovery email',{exact:true}).fill('guest@example.test');
  await page.getByRole('checkbox',{name:/I confirm I control/}).check();await page.getByRole('checkbox',{name:/I am 18/}).check();await page.getByRole('checkbox',{name:/I accept the/}).check();
  await page.getByLabel('Producer share (%)',{exact:true}).fill('101');
  await page.getByRole('button',{name:'Pay ₹150',exact:true}).click();assert.equal(savedInput,null,'Invalid sidebar payment terms cannot submit stale valid values.');await page.getByLabel('Producer share (%)',{exact:true}).fill('5');
  await page.getByRole('button',{name:'Pay ₹150',exact:true}).click();await page.getByRole('heading',{name:'Your brief is with HYMN.'}).waitFor();assert(savedInput);assert.equal(savedInput.source,'licensed');
  await page.getByRole('button',{name:'New agreement',exact:true}).click();await page.getByRole('button',{name:/Request a custom agreement/}).click();
  assert.equal(await page.getByRole('form',{name:'Agreement details'}).count(),0);await page.screenshot({path:path.join(dir,`custom-${theme}-${width}.png`),fullPage:true});
  await page.getByLabel('Delivery & workroom email',{exact:true}).fill('guest@example.test');await page.getByRole('checkbox',{name:/I am 18/}).check();await page.getByRole('checkbox',{name:/I accept the/}).check();
  await page.getByRole('button',{name:'Pay ₹500 & continue',exact:true}).click();await page.getByRole('heading',{name:'Your custom workroom is ready.'}).waitFor();
  await page.getByLabel('What would you call this agreement?').fill('Artist management agreement');await page.getByLabel('Tell us what you need',{exact:true}).fill('I want an artist management agreement with a three year term, fair commission and clear exit terms.');await page.getByRole('button',{name:'Send brief to HYMN'}).click();await page.getByRole('heading',{name:'Your brief is with HYMN.'}).waitFor();
  await page.getByLabel('Phone with country code').fill('+919876543210');await page.getByLabel('Preferred day & time').fill('Weekdays 3–5 PM');await page.getByRole('button',{name:'Request callback & save number',exact:true}).click();await page.getByText(/Callback requested\./).waitFor();assert.equal(callbackCount,1);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(dir,`workroom-${theme}-${width}.png`),fullPage:true});
  await page.goto('http://agreements.test/admin/agreements?admin=1');await page.addScriptTag({path:path.join(dir,'app.js')});await page.getByLabel('Document title',{exact:true}).waitFor();assert.equal(await page.locator('img[alt="HYMN Music"]').count(),2,'Admin header and document use the PNG logo.');
  const headings=page.getByLabel('Clause heading',{exact:true});await headings.first().fill('Parties and agreed commercial scope');await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Draft saved. It stays private until delivered.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Deliver & email',exact:true}).click();await page.getByText('Version 1 delivered. Email sent.',{exact:true}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);await page.screenshot({path:path.join(dir,`admin-${theme}-${width}.png`),fullPage:true});await page.close();console.log(`PASS guest builder, live preview, custom payment, evidence, callback and admin drafting ${theme} ${width}px`);
 }}finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
