const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { build } = require('esbuild');
const { chromium } = require('@playwright/test');
const phase = process.argv.includes('--before') ? 'before' : 'after';
const output = path.resolve('artifacts/page-composition/components');
const entry = "import React from 'react';import{createRoot}from'react-dom/client';import{StudioProjectList}from'./components/studio-project-library';import{StudioReleaseCards}from'./components/studio-release-cards';import{UserLibrary}from'./components/user-library';import{MediaArtwork}from'./components/media-artwork';import{HymnStudioHome}from'./components/hymn-studio-home';import{HymnStudioFrame}from'./components/hymn-studio-frame';import{WorkspaceQueueState}from'./components/workspace-queue-state';import adminStyles from './components/admin-workspace.module.css';import './app/styles/dashboard.css';import './app/styles/premium-actions.css';import './app/globals.css';import './app/styles/theme-tokens.css';import './app/styles/premium-foundation.css';const view=new URLSearchParams(location.search).get('view');const statuses=['IN_PROGRESS','DELIVERED','AWAITING_SOURCE_FILES','COMPLETED','DRAFT','REVISION_REQUESTED','REFUND_PENDING','CANCELLED','CUSTOMER_APPROVED'];const projects=statuses.map((status,i)=>({publicId:'fixture-'+i,projectTitle:i===0?'A very long project title with a new arrangement and extended version for the final master':'Fixture recording '+i,status,updatedAt:'2026-12-01T10:00:00Z',engineerName:i===0?'An engineer with a long professional name':'Fixture engineer',deliveryCount:i%3,serviceType:'MIXING_MASTERING',deliveryDueAt:i%2?'2026-12-15T10:00:00Z':null,activeRevisionCount:i%2}));function App(){const [revision,setRevision]=React.useState(0);if(view==='queues')return <><WorkspaceQueueState icon={<svg/>} title=\"No inquiries yet\" description=\"Artist inquiries and partner applications will appear here with their contact details and next steps.\"/><WorkspaceQueueState icon={<svg/>} title=\"No payout profiles submitted\" description=\"Customer-submitted payout details will appear here for a manual review. Account information remains masked.\"/><WorkspaceQueueState icon={<svg/>} title=\"No service requests yet\" description=\"Submitted requests will appear here with their supporting documents and fulfilment status.\"/></>;if(view==='home')return <><button type=\"button\" onClick={()=>setRevision(v=>v+1)}>Refresh dashboard</button><HymnStudioFrame activeKey=\"overview\" navItems={[]} onSelect={()=>{}} user={{name:'Fixture artist',role:'customer'}}><HymnStudioHome user={{id:1,name:'Fixture artist'}} releases={[]} notifications={[]} onTab={()=>{}} purchaseCount={revision}/></HymnStudioFrame></>;return <main style={{maxWidth:1200,margin:'auto',padding:20}}>{view==='admin-action'?<div className={adminStyles.content}><button type='button' className='btn-primary'>Apply filters</button></div>:view?.startsWith('projects')?<><h1 style={{fontSize:26,marginBottom:24}}>Projects</h1><StudioProjectList projects={view==='projects-empty'?[]:view==='projects-one'?projects.slice(0,1):projects}/></>:view==='releases'?<StudioReleaseCards releases={[]}/>:view==='broken-art'?<MediaArtwork src='/assets/does-not-exist.jpg'/>:<>{view==='library-embedded'&&<h1>My library</h1>}<UserLibrary showHeading={view!=='library-embedded'} assets={[]} purchases={[]} storage={{usedBytes:0,limitBytes:1000000000,percent:0,plan:null,remainingBytes:1000000000}} errors={{files:view==='library-error',purchases:false}}/></>}</main>}createRoot(document.getElementById('root')).render(<App/>);";
const shim = `import React from 'react';export const usePathname=()=>new URLSearchParams(location.search).get('role')==='team'?'/team':'/dashboard';export const useSearchParams=()=>new URLSearchParams(location.search);export const useRouter=()=>({push:()=>{},replace:()=>{},refresh:()=>{},prefetch:()=>{}});export const useParams=()=>({});export const useSelectedLayoutSegment=()=>null;export const useSelectedLayoutSegments=()=>[];export const notFound=()=>null;export const redirect=()=>null;export default React.forwardRef(function Link({href,prefetch,priority,fill,unoptimized,quality,sizes,loader,...props},ref){return React.createElement(props.src?'img':'a',{...props,href,ref})});`;
(async () => {
    await fs.mkdir(output, { recursive: true });
    const result = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, outfile: 'fixture.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'next-fixture', setup(b) { b.onResolve({ filter: /^next\/(link|image|navigation|dynamic)$/ }, a => ({ path: a.path, namespace: 'next-fixture' })); b.onLoad({ filter: /.*/, namespace: 'next-fixture' }, a => ({ contents: a.path === 'next/dynamic' ? `import React from 'react';export default function dynamic(load){const C=React.lazy(()=>Promise.resolve(load()).then(m=>({default:m.default||m})));return props=>React.createElement(React.Suspense,{fallback:null},React.createElement(C,props));}` : shim, loader: 'js', resolveDir: process.cwd() })); } }], external: ['/fonts/*'] });
    const js = result.outputFiles.find(f => f.path.endsWith('.js')).text;
    const css = (await require('postcss')([require('tailwindcss')({ content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './scripts/fixtures/**/*.{ts,tsx}'] }), require('autoprefixer')]).process(result.outputFiles.find(f => f.path.endsWith('.css')).text, { from: undefined })).css;
    const server = http.createServer(async (req, res) => { const pathname = new URL(req.url, 'http://127.0.0.1').pathname; if (pathname === '/fixture.js') {
        res.setHeader('content-type', 'text/javascript');
        return res.end(js);
    } if (pathname === '/fixture.css') {
        res.setHeader('content-type', 'text/css');
        return res.end(css);
    } if (pathname.startsWith('/api/')) {
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({ listings: [], requests: [], ownListings: [], inbox: [], releasedTracks: [], notifications: [], items: [], tasks: [], members: [], incomplete: [], events: [], records: [], purchases: [], orders: [], releases: [], beats: [], memberships: [], profiles: [], tickets: [], actions: [], roles: [], commissions: [], ledger: [], sales: [], licenses: [], payouts: [], summary: {}, counts: {}, draft: null, ids: [], logs: [], workload: [], workspaces: [] }));
    } if (pathname.startsWith('/fonts/') || pathname.startsWith('/assets/') || pathname.endsWith('.jpg')) {
        try {
            return res.end(await fs.readFile(path.join(process.cwd(), 'public', pathname)));
        }
        catch {
            res.statusCode = 404;
            return res.end();
        }
    } res.setHeader('content-type', 'text/html'); res.end('<!doctype html><html data-theme="dark"><head><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>'); });
    await new Promise(r => server.listen(3040, '127.0.0.1', r));
    const browser = await chromium.launch();
    const results = [];
    try {
        const page = await browser.newPage({ reducedMotion: 'reduce' });
        const errors = [];
        page.on('pageerror', e => errors.push(e.stack || e.message));
        for (const view of process.argv.includes('--interactions-only') ? [] : (process.env.VISUAL_AUDIT_VIEWS || 'projects-empty,projects-one,projects-populated,releases,library,library-error,broken-art,admin-action,home,queues,library-embedded').split(',')) {
            for (const width of phase === 'before' ? [390, 768, 1440] : [360, 390, 768, 1024, 1280, 1440, 1920]) {
                await page.setViewportSize({ width, height: 1000 });
                const query = 'view=' + view;
                await page.goto('http://127.0.0.1:3040/?' + query, { waitUntil: 'networkidle' });
                for (const theme of phase === 'before' ? ['dark'] : ['dark', 'light']) {
                    await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
                    await page.waitForTimeout(80);
                    const metrics = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 1, rendered: !!document.querySelector('#root').children.length, fonts: [...new Set([...document.querySelectorAll('h1,h2,p,label')].filter(e => e.getBoundingClientRect().height).map(e => getComputedStyle(e).fontFamily))], headings: [...document.querySelectorAll('h1,h2')].filter(e => e.getBoundingClientRect().height).map(e => ({ text: e.textContent.slice(0, 90), size: getComputedStyle(e).fontSize })), smallText: [...document.querySelectorAll('p,label,a,button')].filter(e => e.getBoundingClientRect().height && parseFloat(getComputedStyle(e).fontSize) < 12).length }));
                    results.push({ view, width, theme, ...metrics });
                    if ([390, 1440].includes(width))
                        await page.screenshot({ path: path.join(output, phase + '-' + view + '-' + theme + '-' + width + '.png'), fullPage: true });
                    console.log(view, width, theme, metrics.rendered ? 'rendered' : 'EMPTY', metrics.overflow ? 'OVERFLOW' : 'ok');
                }
            }
        }
        await page.goto('http://127.0.0.1:3040/?view=projects-populated',{waitUntil:'networkidle'});
        await require('@playwright/test').expect(page.getByRole('button',{name:/^Active/})).toContainText('7');
        await page.getByRole('button',{name:/Needs you/}).click();
        await require('@playwright/test').expect(page.locator('article')).toHaveCount(3);
        await page.getByRole('textbox',{name:'Search projects'}).fill('no matching title');
        await require('@playwright/test').expect(page.getByRole('heading',{name:'No matching projects'})).toBeVisible();
        await page.getByRole('button',{name:'Reset filters'}).click();
        await require('@playwright/test').expect(page.locator('article')).toHaveCount(9);
        await require('@playwright/test').expect(page.getByRole('link',{name:'Review delivery: Fixture recording 1'})).toHaveAttribute('href','/studio/orders/fixture-1');
        await page.goto('http://127.0.0.1:3040/?view=broken-art',{waitUntil:'networkidle'});
        await require('@playwright/test').expect(page.locator('main img')).toHaveCount(0);
        await require('@playwright/test').expect(page.locator('main svg')).toBeVisible();
        await page.goto('http://127.0.0.1:3040/?view=library-error',{waitUntil:'networkidle'});
        await require('@playwright/test').expect(page.locator('[data-workspace-empty]')).toHaveCount(0);
        await require('@playwright/test').expect(page.getByRole('alert')).toContainText('could not be loaded');
        await page.goto('http://127.0.0.1:3040/?view=library-embedded',{waitUntil:'networkidle'});
        await require('@playwright/test').expect(page.getByRole('heading',{name:'My library',exact:true})).toHaveCount(1);
        await require('@playwright/test').expect(page.getByRole('heading',{name:/0 KB of/})).toBeVisible();
        if(await page.locator('[data-workspace-empty]').evaluate(e=>getComputedStyle(e).borderTopWidth)!=='0px')throw Error('Library empty state adds a nested border');
        console.log('PASS one embedded library heading, accurate zero storage and no nested empty-state border');
        await page.goto('http://127.0.0.1:3040/?view=home',{waitUntil:'networkidle'});
        for(let i=0;i<6;i++)await page.getByRole('button',{name:'Refresh dashboard',exact:true}).click();
        await require('@playwright/test').expect(page.getByRole('region',{name:'Your next actions',exact:true})).toHaveCount(1);
        console.log('PASS dashboard maintains one next-actions panel across repeated rerenders');
        await page.goto('http://127.0.0.1:3040/?view=admin-action',{waitUntil:'networkidle'});
        for(const theme of ['light','dark']){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);const colors=await page.getByRole('button',{name:'Apply filters'}).evaluate(e=>{const s=getComputedStyle(e);return {color:s.color,background:s.backgroundColor}});const luminance=c=>{const rgb=c.match(/[0-9.]+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722};const a=luminance(colors.color),b=luminance(colors.background);if((Math.max(a,b)+.05)/(Math.min(a,b)+.05)<4.5)throw Error('Admin action contrast fails in '+theme);console.log('PASS Admin action foreground',theme,colors);}
        console.log('PASS project filters, search recovery, real order link, artwork fallback, library error distinction');

        await fs.writeFile(path.join(output, process.argv.includes('--interactions-only') ? 'interactions.json' : phase + '-fixtures.json'), JSON.stringify({ results, errors }, null, 2));
        if (errors.length)
            console.log('Fixture errors:', [...new Set(errors)].slice(0, 8));
        if (errors.length || results.some(r => !r.rendered || r.overflow))
            process.exitCode = 1;
    }
    finally {
        await browser.close();
        server.close();
    }
})().catch(e => { console.error(e); process.exitCode = 1; });
