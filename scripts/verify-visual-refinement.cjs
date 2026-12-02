const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { build } = require('esbuild');
const { chromium } = require('@playwright/test');
const phase = process.argv.includes('--after') ? 'after' : 'before';
const output = path.resolve('artifacts/visual-refinement');
const entry = `import React from 'react';import{createRoot}from'react-dom/client';import{VisitorReleaseHero}from'./components/visitor-release-hero';import{HomeCreatorInvitation}from'./components/home-creator-invitation';import{CuratorPlaylistApplication}from'./components/curator-playlist-application';import{PlaylistReviewMarketplace}from'./components/playlist-review-marketplace';import Dashboard from './scripts/fixtures/workspace-dashboard';import {HymnStudioHome} from './components/hymn-studio-home';import {HymnStudioFrame} from './components/hymn-studio-frame';import './app/globals.css';import './app/styles/theme-tokens.css';import './app/styles/dashboard-design-system.css';import './app/styles/theme-accessibility.css';import './app/styles/premium-foundation.css';const view=new URLSearchParams(location.search).get('view');function App(){if(view==='home')return <main className="hymn-landing"><VisitorReleaseHero releases={[]}/><HomeCreatorInvitation/></main>;if(view==='curator')return <main style={{maxWidth:1100,margin:'auto',padding:24}}><CuratorPlaylistApplication busy={false} onSubmit={async e=>e.preventDefault()}/></main>;if(view==='playlists')return <main style={{maxWidth:1200,margin:'auto',padding:24}}><PlaylistReviewMarketplace page/></main>;if(new URLSearchParams(location.search).get('role')==='artist')return <HymnStudioFrame activeKey="overview" navItems={[]} onSelect={()=>{}} user={{name:'Fixture Artist',role:'customer'}}><HymnStudioHome user={{name:'Fixture Artist',id:1}} releases={[]} notifications={[]} projects={[]} onTab={()=>{}}/></HymnStudioFrame>;return <Dashboard/>}createRoot(document.getElementById('root')).render(<App/>);`;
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
        for (const view of process.argv.includes('--interactions-only') ? [] : (process.env.VISUAL_AUDIT_VIEWS || 'home,curator,playlists,artist,producer,admin,team').split(',')) {
            for (const width of phase === 'before' ? [390, 768, 1440] : [360, 390, 768, 1024, 1280, 1440, 1920]) {
                await page.setViewportSize({ width, height: 1000 });
                const query = view === 'home' || view === 'curator' || view === 'playlists' ? 'view=' + view : 'role=' + view;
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
        if (phase === 'after' && !process.env.VISUAL_AUDIT_VIEWS) {
            await page.goto('http://127.0.0.1:3040/?view=home', { waitUntil: 'networkidle' });
            for (const [index, label] of ['Distribution', 'Your sound', 'Discovery', 'Creators'].entries()) {
                await page.getByRole('button', { name: 'Show ' + label + ' slide', exact: true }).click();
                await require('@playwright/test').expect(page.locator('[data-hero-slide]')).toHaveAttribute('data-hero-slide', String(index));
            }
            await page.goto('http://127.0.0.1:3040/?view=playlists', { waitUntil: 'networkidle' });
            await page.getByRole('button', { name: 'Add your playlist', exact: true }).click();
            await require('@playwright/test').expect(page.locator('.curator-artwork-button')).toBeFocused();
            console.log('PASS manual hero selection and Add your playlist application focus');
        }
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
