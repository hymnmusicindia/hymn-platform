const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { chromium } = require('@playwright/test');
const { PrismaClient } = require('@prisma/client');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const origin = 'http://127.0.0.1:3044';
const output = path.resolve('artifacts/page-composition');
const phase = process.env.COMPOSITION_PHASE || 'before';
fs.mkdirSync(output,{recursive:true});
const fixtureUserSecret = 'hymn-local-visual-audit-fixture-user-secret-only';
const fixtureAdminSecret = 'hymn-local-visual-audit-fixture-admin-secret-only';
(async () => {
    const integrationMode=process.env.COMPOSITION_INTEGRATION==='true';
    if (!/^postgresql:\/\/fixture:fixture@127\.0\.0\.1:\d+\/visual_audit$/.test(process.env.VISUAL_AUDIT_DATABASE_URL || '') && !(integrationMode && /^postgresql:\/\/fixture:fixture@127\.0\.0\.1:\d+\/studio_fixture$/.test(process.env.VISUAL_AUDIT_DATABASE_URL || '')))
        throw Error('Only an explicitly isolated visual_audit database is allowed');
    let logs = '';
    const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3044'], { windowsHide: true, env: { ...process.env, NEXT_DIST_DIR: '.next-visual-refinement', DATABASE_URL: process.env.VISUAL_AUDIT_DATABASE_URL, EMAIL_ENABLED: 'false', HYMN_CRON_WORKER_ENABLED: 'false', JWT_SECRET: fixtureUserSecret, ADMIN_JWT_SECRET: fixtureAdminSecret }, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [server.stdout, server.stderr])
        stream.on('data', chunk => logs = (logs + chunk).slice(-3000));
    let browser;
    const results = [];
    try {
        let ready = false;
        for (let i = 0; i < 50; i++) {
            try {
                const r = await fetch(origin + '/robots.txt', { signal: AbortSignal.timeout(2000), redirect: 'manual', headers: { 'x-forwarded-host': 'hymnmusic.fun', 'x-forwarded-proto': 'https' } });
                if (r.ok) {
                    ready = true;
                    break;
                }
            }
            catch { }
            await new Promise(r => setTimeout(r, 500));
        }
        if (!ready)
            throw Error('Local production server did not become ready: ' + logs);
        const db = new PrismaClient({ datasources: { db: { url: process.env.VISUAL_AUDIT_DATABASE_URL } } });
        await db.growthRewardPolicy.upsert({where:{id:1},create:{id:1},update:{}});
        const suffix = crypto.randomUUID();
        const user = integrationMode ? await db.user.findFirstOrThrow({where:{googleId:{startsWith:'studio-customer-'}},orderBy:{id:'desc'}}) : await db.user.create({ data: { googleId: 'visual-' + suffix, name: 'Visual audit fixture', email: suffix + '@example.test', mobile: '+919000000001', role: 'CUSTOMER', onboardingDone: true, onboardingCompletedAt: new Date() } });
        if(integrationMode)await db.user.update({where:{id:user.id},data:{onboardingDone:true,onboardingCompletedAt:new Date()}});
        const populatedRoutes = [];
        let engineerToken;
        const existingProducer=integrationMode?await db.user.findFirstOrThrow({where:{googleId:{startsWith:'studio-producer-'}},orderBy:{id:'desc'}}):null;
        const producer = existingProducer ? await db.user.update({where:{id:existingProducer.id},data:{role:'PRODUCER',onboardingDone:true,onboardingCompletedAt:new Date()}}) : await db.user.create({data:{googleId:'producer-'+suffix,name:'Fixture producer',email:'producer-'+suffix+'@example.test',role:'PRODUCER',mobile:'+919000000003',onboardingDone:true,onboardingCompletedAt:new Date()}});
        const producerToken = jwt.sign({sub:producer.id,name:producer.name,email:producer.email,role:'producer'},fixtureUserSecret,{expiresIn:'1h'});
        const team = await db.teamWorkspace.create({data:{name:'Local composition review'}});
        const memberMode=process.env.COMPOSITION_MEMBER==='true';
        const memberPermissions=JSON.parse(fs.readFileSync('lib/team/policy.ts','utf8').match(/const member: Permission\[\] = (\[[^;]+\]);/)[1]);
        const ownerRole = await db.teamRole.create({data:{workspaceId:team.id,name:memberMode?'Team Member':'Owner',owner:!memberMode,permissions:memberMode?memberPermissions:[]}});
        await db.teamMember.create({data:{workspaceId:team.id,userId:user.id,roleId:ownerRole.id}});
        if(integrationMode){
            const orders=await db.studioServiceOrder.findMany({where:{customerId:user.id},include:{engineerProfile:{include:{contributorParty:{include:{claimedBy:true}}}}},orderBy:{id:'asc'},take:2});
            for(const order of orders)populatedRoutes.push('/studio/orders/'+order.publicId,'/admin/studio/orders/'+order.publicId,'/studio/engineers/'+order.engineerProfile.slug);
            const engineer=orders[0]?.engineerProfile.contributorParty.claimedBy;
            if(engineer)engineerToken=jwt.sign({sub:engineer.id,name:engineer.name,email:engineer.email,role:'customer'},fixtureUserSecret,{expiresIn:'1h'});
            for(const release of await db.release.findMany({where:{userId:user.id}}))populatedRoutes.push('/dashboard/releases/'+release.id,'/dashboard/releases/'+release.id+'/qc-report');
            for(const purchase of await db.beatPurchase.findMany({where:{userId:user.id}}))populatedRoutes.push('/dashboard/purchases/'+purchase.id,'/licenses/'+purchase.id,'/producer/deliveries/'+purchase.id);
            for(const beat of await db.beat.findMany({where:{userId:producer.id}}))populatedRoutes.push('/producer/beats/'+beat.id+'/sample-license');
            for(const vouch of await db.studioVouch.findMany({where:{status:'APPROVED'}}))populatedRoutes.push('/studio/share/vouch/'+vouch.id);
            for(const review of await db.studioReview.findMany({where:{status:'PUBLISHED'}}))populatedRoutes.push('/studio/share/client/'+review.id);
            for(const credit of await db.studioShowcase.findMany({where:{status:'APPROVED',artistConfirmedAt:{not:null}}}))populatedRoutes.push('/studio/share/credit/'+credit.id);
        }
        if (process.env.COMPOSITION_POPULATED === 'true') {
            await db.playlistReviewListing.create({data:{ownerId:user.id,slug:'fixture-playlist-'+suffix,name:'Local curator fixture',playlistUrl:'https://open.spotify.com/playlist/0000000000000000000000',description:'Isolated curator development fixture. No placement or audience metrics are claimed.',genres:'Pop',feeMinor:8000,status:'APPROVED',capacity:5}});
            const engineer = await db.user.create({data:{googleId:'engineer-'+suffix,name:'Fixture sound engineer',email:'engineer-'+suffix+'@example.test',mobile:'+919000000002',onboardingDone:true,onboardingCompletedAt:new Date()}});
            engineerToken = jwt.sign({sub:engineer.id,name:engineer.name,email:engineer.email,role:'customer'},fixtureUserSecret,{expiresIn:'1h'});
            const party = await db.contributorParty.create({data:{publicId:crypto.randomUUID(),professionalName:engineer.name,displayName:engineer.name,claimedByUserId:engineer.id}});
            const profile = await db.engineerProfile.create({data:{contributorPartyId:party.id,slug:'fixture-'+suffix,professionalName:engineer.name,bio:'Local development engineer fixture. No public profile or paid service is created.',specialties:['Mixing','Mastering'],genres:['Pop'],verificationState:'VERIFIED'}});
            const listing = await db.studioServiceListing.create({data:{engineerProfileId:profile.id,title:'Fixture mix and master',description:'Local visual fixture',standardPrice:2000,additionalRevisionPrice:300,turnaroundDays:5,sourceRequirements:['Consolidated stems'],deliverables:['24-bit WAV']}});
            for (const [index,status] of ['DRAFT','AWAITING_SOURCE_FILES','IN_PROGRESS','REVISION_REQUESTED','COMPLETED','CANCELLED'].entries()) {
                const order = await db.studioServiceOrder.create({data:{customerId:user.id,engineerPartyId:party.id,engineerProfileId:profile.id,serviceListingId:listing.id,serviceType:'MIXING_MASTERING',projectTitle:index===0?'An extended recording title for a late night vocal arrangement and final master':'Fixture recording '+index,basePrice:2000,finalPrice:2000,includedRevisions:2,additionalRevisionPrice:300,turnaroundDays:5,commissionRate:.15,engineerShareRate:.85,status,paymentStatus:['DRAFT','CANCELLED'].includes(status)?'UNPAID':status==='COMPLETED'?'RELEASED':'HELD',paidAt:['DRAFT','CANCELLED'].includes(status)?null:new Date(),termsVersion:'fixture-only',termsAcceptedAt:new Date(),deliveryDueAt:status==='IN_PROGRESS'?new Date(Date.now()+86400000):null}});
                if (index===2) populatedRoutes.push('/studio/orders/'+order.publicId, '/admin/studio/orders/'+order.publicId);
            }
            populatedRoutes.push('/studio/engineers/'+profile.slug);
        }
        const sid = crypto.randomUUID();
        await db.session.create({ data: { userId: user.id, tokenHash: crypto.createHash('sha256').update(sid).digest('hex'), expiresAt: new Date(Date.now() + 3600000) } });
        await db.$disconnect();
        const userToken = jwt.sign({ sub: user.id, name: user.name, email: user.email, role: 'customer', sid }, fixtureUserSecret, { expiresIn: '1h' });
        const adminToken = jwt.sign({ role: 'admin', username: 'admin' }, fixtureAdminSecret, { expiresIn: '1h' });
        browser = await chromium.launch();
        const page = await browser.newPage({ reducedMotion: 'reduce', extraHTTPHeaders: { 'x-forwarded-host': 'hymnmusic.fun', 'x-forwarded-proto': 'https' } });
        await page.addInitScript(id => sessionStorage.setItem('hymn-contact-number-prompt-skipped:'+id,'true'),user.id);
        const inventory = JSON.parse(fs.readFileSync('docs/visual-refinement-routes.json', 'utf8'));
        const routes = [...new Set(inventory.filter(r => !r.route.includes('[') && !r.route.startsWith('/desktop') && !r.route.includes('/test')).map(r => r.route))];
        routes.push('/dashboard/playlists?reviewView=curator','/dashboard/playlists?reviewView=submissions','/studio?view=projects','/studio?view=engineers',...['releases','artists','analytics','promotions','content-id','collaborators','subscription','referral','messages','settings','account','support'].map(tab=>'/studio?tab='+tab));
        if(process.env.COMPOSITION_ROUTES)routes.splice(0,routes.length,...process.env.COMPOSITION_ROUTES.split(','));
        if (process.env.COMPOSITION_EXPAND === 'true') {
            const source = fs.readFileSync('lib/navigation-sections.ts','utf8');
            for (const [key,prefix] of [['adminSections','/admin?tab='],['teamSections','/team?module=']]) {
                const block=source.split('const '+key+':')[1].split('\n};')[0];
                for (const list of block.matchAll(/\[([^\]]+)\]/g)) for (const item of list[1].matchAll(/"([^"]+)"/g)) routes.push(prefix+item[1]);
            }
            for (const tab of ['overview','catalog','upload','earnings','profile','messages','settings']) routes.push('/producer/dashboard?tab='+tab);
            for (const view of ['files','purchases']) routes.push('/library?view='+view);
            for (const match of fs.readFileSync('lib/policy-content.ts','utf8').matchAll(/slug: "([^"]+)"/g)) routes.push('/policies/'+match[1]);
            for (const match of fs.readFileSync('lib/blog-content.ts','utf8').matchAll(/\["([a-z0-9-]+)","/g)) routes.push('/blog/'+match[1]);
            for (const role of ['engineer','curator']) routes.push('/join/'+role);
            routes.push('/studio/genres/pop','/blog/category/mixing-and-mastering');
        }
        routes.push(...populatedRoutes);
        for (const route of [...new Set(routes)]) {
            await page.context().clearCookies();
            if (process.env.COMPOSITION_VISITOR === 'true') {
                // Deliberately inspect the signed-out public experience.
            } else if (route.startsWith('/admin'))
                await page.context().addCookies([{ name: 'hymn_admin_session', value: adminToken, url: origin }]);
            else if (route.startsWith('/producer')) await page.context().addCookies([{name:'hymn_session',value:producerToken,url:origin}]);
            else if (inventory.some(r => r.route === route.split('?')[0] && r.group === 'authenticated') || route.startsWith('/dashboard') || route.startsWith('/studio') || route.startsWith('/library') || route.startsWith('/team') || route.startsWith('/licenses/'))
                await page.context().addCookies([{ name: 'hymn_session', value: engineerToken && /^\/studio\/engineer(?:\/|$)/.test(route) ? engineerToken : userToken, url: origin }]);
            let response;
            const widths = process.env.COMPOSITION_SWEEP === 'true' ? [390,360,768,1024,1280,1440,1920] : [390,1440];
            for (const [index,width] of widths.entries()) {
                try {
                    await page.setViewportSize({ width, height: 1000 });
                    if (index === 0 || process.env.COMPOSITION_SWEEP !== 'true') {
                        response = await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
                        await page.waitForLoadState('networkidle',{timeout:1000}).catch(()=>{});
                        await page.waitForTimeout(300);
                    } else await page.waitForTimeout(100);
                    const state = await page.evaluate(() => ({ origin: location.origin, destination: location.pathname, overflow: document.documentElement.scrollWidth > innerWidth + 1, errorPage: /We couldn.t load this page|Application error/i.test(document.body.innerText), headings: [...document.querySelectorAll('h1,h2')].filter(e => e.getBoundingClientRect().height).map(e => e.textContent.trim().slice(0, 90)) }));
                    if (state.origin !== origin)
                        throw Error('Navigation left isolated local origin: ' + state.origin);
                    results.push({ route, width, status: response.status(), ...state });
                    if ([390,1440].includes(width)) await page.screenshot({ path: path.join(output, phase + '-' + route.replace(/[^a-z0-9]/gi, '_') + '-' + width + '.png'), fullPage: true });
                    console.log(route, width, response.status(), state.destination, state.overflow ? 'OVERFLOW' : 'ok');
                }
                catch (e) {
                    results.push({ route, width, error: e.message });
                    console.log(route, width, e.message.slice(0, 150));
                }
            }
        }
    }
    finally {
        await browser?.close();
        spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        server.stdout.destroy();
        server.stderr.destroy();
        server.unref();
        fs.writeFileSync(path.join(output, phase + '.json'), JSON.stringify(results, null, 2));
    }
})().catch(e => { console.error(e); process.exitCode = 1; });
