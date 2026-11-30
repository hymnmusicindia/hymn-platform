import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import { chromium } from '@playwright/test';
import { prisma } from '../lib/prisma';

const fixture=JSON.parse(readFileSync('.cache/customer-experience/fixture.json','utf8'));
const roles=JSON.parse(readFileSync('.cache/customer-experience/sitewide-roles.json','utf8'));
const origin=process.env.PLATFORM_TEST_ORIGIN||'http://127.0.0.1:35510';
const publicOrigin=process.env.PLATFORM_TEST_PUBLIC_ORIGIN||'https://hymnmusic.fun';
const token=(user:any)=>jwt.sign({sub:user.id,name:user.name,email:user.email,role:user.role||'customer'},'customer-experience-local-fixture-secret',{expiresIn:'1h'});
async function main(){
  assert.equal(process.env.DATABASE_URL,'postgresql://fixture:fixture@127.0.0.1:55481/customer_fixture');
  assert.ok(['http://127.0.0.1:35510','http://127.0.0.1:35511'].includes(origin));
  async function call(path:string,user:any|null=fixture.customer,body?:unknown,site=publicOrigin){return fetch(origin+path,{method:body===undefined?'GET':'PUT',redirect:'manual',headers:{'x-forwarded-proto':'https',...(user?{cookie:`hymn_session=${token(user)}`}:{ }),...(body===undefined?{}:{Origin:site,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});}
  assert.equal((await call('/api/personal-workspace',null)).status,401);
  assert.equal((await call('/api/personal-workspace?month=2026-99')).status,400);
  let response=await call('/api/personal-workspace?month=2026-12');assert.equal(response.status,200);let body=await response.json();assert.deepEqual(body.incomplete,[]);assert.ok(body.records.some((row:any)=>row.id===`release-${fixture.releases[0].id}`));assert.ok(!body.records.some((row:any)=>row.id===`release-${fixture.privateReleaseId}`));assert.match(response.headers.get('cache-control')||'',/no-store/);
  await prisma.growthEvent.deleteMany({where:{key:`workspace-ui:${fixture.customer.id}:http-verification`}});
  const path='/api/workspace-preferences/http-verification',input={version:0,views:[],bookmarks:[`release-${fixture.releases[0].id}`]};
  assert.equal((await call(path,null)).status,401);assert.equal((await call(path,fixture.customer,input,'https://evil.test')).status,403);
  response=await call(path,fixture.customer,input);assert.equal(response.status,200,await response.clone().text());assert.equal((await response.json()).version,1);
  assert.equal((await call(path,fixture.customer,input)).status,409);
  assert.equal((await call(path,fixture.customer,{...input,version:1,userId:fixture.otherId})).status,400);
  const other=await prisma.user.findUniqueOrThrow({where:{id:fixture.otherId}});response=await call(path,other);assert.equal((await response.json()).version,0);
  assert.equal((await call('/api/admin/search?q=customer',fixture.customer)).status,403);
  assert.equal((await call('/api/admin/search?q=customer',{...fixture.customer,role:'admin'})).status,403);
  response=await call('/api/admin/search?q=customer',roles.admin);assert.equal(response.status,200);body=await response.json();assert.equal(body.partial,false);assert.ok(body.items.some((row:any)=>row.id===`user-${fixture.customer.id}`));
  response=await call(`/api/admin/users/${fixture.customer.id}/workspace`,roles.admin);assert.equal(response.status,200);body=await response.json();for(const key of ['artists','projects','reviews'])assert.ok(Array.isArray(body[key]));assert.ok(!JSON.stringify(body.reviews).includes('private-draft'));
  assert.equal((await call('/api/admin/users/2147483648/workspace',roles.admin)).status,400);
  const limited=await prisma.user.upsert({where:{email:'limited-workspace-admin@audit.fixture.invalid'},create:{email:'limited-workspace-admin@audit.fixture.invalid',googleId:'limited-workspace-admin',name:'Limited workspace admin',role:'ADMIN'},update:{status:'ACTIVE'}});
  const limitedRole=await prisma.adminRole.upsert({where:{key:'platform-ui-limited'},create:{key:'platform-ui-limited',name:'Limited workspace verification'},update:{}});
  await prisma.adminRolePermission.deleteMany({where:{roleId:limitedRole.id}});
  for(const key of ['users.read','system.manage']){const permission=await prisma.adminPermission.upsert({where:{key},create:{key},update:{}});await prisma.adminRolePermission.create({data:{roleId:limitedRole.id,permissionId:permission.id}});}
  await prisma.adminMembership.upsert({where:{userId:limited.id},create:{userId:limited.id,roleId:limitedRole.id,active:true},update:{roleId:limitedRole.id,active:true,revokedAt:null}});
  response=await call(`/api/admin/users/${fixture.customer.id}/workspace`,{...limited,role:'admin'});assert.equal(response.status,200);body=await response.json();assert.equal(body.access.services,false);assert.deepEqual(body.projects,[]);assert.deepEqual(body.reviews,[]);
  const project=await prisma.studioServiceOrder.findUniqueOrThrow({where:{publicId:fixture.studioOrderPublicId}});
  response=await call('/api/admin/search?q='+encodeURIComponent(project.projectTitle),{...limited,role:'admin'});body=await response.json();assert.equal(body.partial,false);assert.ok(!body.items.some((item:any)=>item.id.startsWith('project-')));
  for(const actor of [null,fixture.customer,{...fixture.customer,role:'admin'}])assert.equal((await call('/api/admin/record-context?kind=release&id='+fixture.releases[0].id,actor)).status,actor?403:401);
  assert.equal((await call('/api/admin/record-context?kind=release&id=2147483648',roles.admin)).status,400);
  assert.equal((await call('/api/admin/record-context?kind=project&id='+project.publicId,{...limited,role:'admin'})).status,403);
  response=await call('/api/admin/record-context?kind=user&id='+fixture.customer.id,{...limited,role:'admin'});assert.equal(response.status,200);body=await response.json();assert.equal(body.teamState,'restricted');assert.deepEqual(body.nodes.find((node:any)=>node.id==='team').children,[]);
  const member=await prisma.teamMember.findFirstOrThrow({where:{workspaceId:roles.workspaceId,userId:roles.admin.id,status:'ACTIVE'}});
  const linkedTask=await prisma.teamTask.create({data:{workspaceId:roles.workspaceId,creatorId:member.id,ownerId:member.id,title:'Exact authorized release relationship',recordType:'release',recordId:fixture.releases[0].id}});
  response=await call('/api/admin/record-context?kind=release&id='+fixture.releases[0].id,roles.admin);assert.equal(response.status,200);body=await response.json();assert.equal(body.teamState,'available');assert.ok(body.nodes.find((node:any)=>node.id==='team').children.some((node:any)=>node.id==='task-'+linkedTask.id));
  await prisma.teamMember.update({where:{id:member.id},data:{status:'PAUSED'}});
  try{response=await call('/api/admin/record-context?kind=release&id='+fixture.releases[0].id,roles.admin);assert.equal(response.status,200);body=await response.json();assert.equal(body.teamState,'restricted');assert.deepEqual(body.nodes.find((node:any)=>node.id==='team').children,[]);}finally{await prisma.teamMember.update({where:{id:member.id},data:{status:'ACTIVE'}});}
  await prisma.adminMembership.update({where:{userId:limited.id},data:{active:false,revokedAt:new Date()}});assert.equal((await call(`/api/admin/users/${fixture.customer.id}/workspace`,{...limited,role:'admin'})).status,403);
  const foreignPurchase=await prisma.beatPurchase.create({data:{userId:other.id,beatId:fixture.beatId,licenseType:'WAV'}});
  const beforeTickets=await prisma.supportTicket.count();
  response=await fetch(origin+'/api/support-tickets',{method:'POST',headers:{cookie:`hymn_session=${token(fixture.customer)}`,Origin:publicOrigin,'Content-Type':'application/json','x-forwarded-proto':'https'},body:JSON.stringify({category:'beat_license',subject:'Ownership boundary fixture',message:'This request must not attach another account purchase.',relatedPurchaseId:foreignPurchase.id})});assert.equal(response.status,404);assert.equal(await prisma.supportTicket.count(),beforeTickets);
  const transferred=await prisma.release.create({data:{userId:fixture.customer.id,ownerUserId:other.id,title:'Transferred ownership fixture',artistName:'Fixture artist',genre:'Indie',releaseDate:new Date(),status:'DRAFT'}});
  response=await fetch(origin+'/api/support-tickets',{method:'POST',headers:{cookie:`hymn_session=${token(fixture.customer)}`,Origin:publicOrigin,'Content-Type':'application/json','x-forwarded-proto':'https'},body:JSON.stringify({category:'release_correction',subject:'Former owner boundary fixture',message:'A former creator must not attach a transferred release.',relatedReleaseId:transferred.id})});assert.equal(response.status,404);
  const notificationWrite=(ids:number[])=>fetch(origin+'/api/notifications',{method:'POST',headers:{cookie:`hymn_session=${token(fixture.customer)}`,Origin:publicOrigin,'Content-Type':'application/json','x-forwarded-proto':'https'},body:JSON.stringify({action:'mark-selected-read',ids})});
  assert.equal((await notificationWrite([2147483648])).status,400);assert.equal((await notificationWrite([])).status,400);
  await prisma.user.update({where:{id:fixture.customer.id},data:{status:'PAUSED'}});assert.equal((await call('/api/personal-workspace')).status,403);assert.equal((await call(path)).status,403);await prisma.user.update({where:{id:fixture.customer.id},data:{status:'ACTIVE'}});
  console.log('PASS actual HTTP: personal activity ownership, partial-source honesty, private preference save/version/identity/CSRF, fresh revocation, permission-scoped administrative search and customer relationships, support reference isolation.');
  if(process.argv.includes('--browser')){
    const browser=await chromium.launch({headless:true});mkdirSync('.cache/platform-intelligence-http',{recursive:true});
    try{const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',extraHTTPHeaders:{'x-forwarded-proto':'https'}});await context.addCookies([{name:'hymn_session',value:token(fixture.customer),url:origin}]);await context.route('**/*',async route=>{if(new URL(route.request().url()).hostname!=='127.0.0.1')return route.abort();if(!['GET','HEAD'].includes(route.request().method())){const headers=await route.request().allHeaders();headers.origin=publicOrigin;const response=await route.fetch({headers});return route.fulfill({response});}return route.continue();});const page=await context.newPage();const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
      for(const [name,path] of [['calendar','/calendar'],['journey','/artist-journey'],['studio','/studio'],['notifications','/studio?tab=messages'],['project',`/studio/orders/${fixture.studioOrderPublicId}`]]){
        await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:180000});await page.waitForLoadState('networkidle',{timeout:5000}).catch(()=>{});await page.waitForTimeout(1000);if(name==='calendar')await page.getByLabel('Calendar view',{exact:true}).waitFor({timeout:90000});if(name==='studio'||name==='journey')await page.getByText('Saved and recent records',{exact:true}).waitFor({timeout:90000});if(name==='notifications')await page.getByText('Saved views',{exact:true}).first().waitFor({timeout:90000});
        if(await page.getByRole('button',{name:'Review later',exact:true}).isVisible().catch(()=>false))await page.getByRole('button',{name:'Review later',exact:true}).click();
        for(const width of [1440,390]){await page.getByRole('button',{name:'Review later',exact:true}).waitFor({timeout:2000}).catch(()=>{});if(await page.getByRole('button',{name:'Review later',exact:true}).isVisible().catch(()=>false))await page.getByRole('button',{name:'Review later',exact:true}).click();await page.setViewportSize({width,height:1000});await page.evaluate(()=>window.scrollTo(0,0));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`${name} ${width} overflow`);await page.screenshot({path:`.cache/platform-intelligence-http/${name}-${width}.png`,fullPage:true,caret:'initial',timeout:90000});}
      }
      if(process.argv.includes('--session-boundary')){
        await page.goto(origin+'/studio',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Your profile',exact:true}).waitFor();
        if(await page.getByRole('button',{name:'Review later',exact:true}).isVisible().catch(()=>false))await page.getByRole('button',{name:'Review later',exact:true}).click();
        const second=await context.newPage();await second.goto(origin+'/studio',{waitUntil:'domcontentloaded'});await second.getByRole('button',{name:'Your profile',exact:true}).waitFor();
        await page.evaluate(()=>{localStorage.setItem('hymn-admin-manual-email-draft-v1','private message');sessionStorage.setItem('hymn-bio-payment','private payment reference');localStorage.setItem('hymn-theme','dark');});
        await page.getByRole('button',{name:'Your profile',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();
        await page.waitForURL(url=>url.pathname==='/',{timeout:90000});await second.waitForURL(url=>url.pathname==='/login',{timeout:90000});
        assert.equal(await page.evaluate(()=>localStorage.getItem('hymn-admin-manual-email-draft-v1')),null);assert.equal(await page.evaluate(()=>sessionStorage.getItem('hymn-bio-payment')),null);assert.equal(await page.evaluate(()=>localStorage.getItem('hymn-theme')),'dark');assert.ok(!(await context.cookies()).some(cookie=>cookie.name==='hymn_session'&&cookie.value));await second.close();console.log('PASS real logout clears private browser drafts, preserves theme, removes session and signs out another open tab.');
      }
      assert.deepEqual(errors,[]);await context.close();console.log('PASS full-shell calendar, personalized Studio, notification inbox and protected project at desktop/mobile.');
      if(process.argv.includes('--admin-workspace')){
        const adminContext=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',extraHTTPHeaders:{'x-forwarded-proto':'https'}});await adminContext.addCookies([{name:'hymn_session',value:token(roles.admin),url:origin}]);const adminPage=await adminContext.newPage();const adminErrors:string[]=[];adminPage.on('pageerror',error=>adminErrors.push(error.message));
        try{await adminPage.goto(origin+'/admin?tab=users',{waitUntil:'domcontentloaded',timeout:180000});
          for(const width of [320,390,1440]){await adminPage.setViewportSize({width,height:1000});await adminPage.getByRole('button',{name:'Find workspace tools and records',exact:true}).click();await adminPage.getByRole('textbox',{name:'Find a workspace tool or record',exact:true}).fill(fixture.customer.email);await adminPage.getByRole('button',{name:fixture.customer.name+' Customer / '+fixture.customer.email,exact:true}).waitFor({timeout:60000});assert.equal(await adminPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await adminPage.keyboard.press('Escape');}
          await adminPage.keyboard.press('Control+k');await adminPage.getByRole('textbox',{name:'Find a workspace tool or record',exact:true}).fill(fixture.customer.email);await adminPage.getByRole('button',{name:fixture.customer.name+' Customer / '+fixture.customer.email,exact:true}).click();await adminPage.getByRole('heading',{name:fixture.customer.name,exact:true}).first().waitFor({timeout:60000});await adminPage.getByText('Record relationships & assigned work',{exact:true}).click();await adminPage.getByText('Your authorized Team workspace',{exact:true}).waitFor({timeout:60000});await adminPage.screenshot({path:'.cache/platform-intelligence-http/admin-relationships-1440.png',fullPage:true,caret:'initial'});await adminPage.setViewportSize({width:390,height:1000});assert.equal(await adminPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await adminPage.screenshot({path:'.cache/platform-intelligence-http/admin-relationships-390.png',fullPage:true,caret:'initial'});assert.deepEqual(adminErrors,[]);console.log('PASS actual Admin shell: visible and Ctrl-K record search at 320/390/1440, customer deep link, authorized relationships and responsive layout.');
        }finally{await adminContext.close();}
      }
    }finally{await browser.close();}
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>prisma.$disconnect());
