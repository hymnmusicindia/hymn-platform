const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { chromium } = require('@playwright/test');
const { PrismaClient } = require('@prisma/client');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const origin = 'http://127.0.0.1:3044';
const output = path.resolve('artifacts/visual-refinement');
const fixtureUserSecret = 'hymn-local-visual-audit-fixture-user-secret-only';
const fixtureAdminSecret = 'hymn-local-visual-audit-fixture-admin-secret-only';
(async () => {
    if (!/^postgresql:\/\/fixture:fixture@127\.0\.0\.1:\d+\/visual_audit$/.test(process.env.VISUAL_AUDIT_DATABASE_URL || ''))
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
        const suffix = crypto.randomUUID();
        const user = await db.user.create({ data: { googleId: 'visual-' + suffix, name: 'Visual audit fixture', email: suffix + '@example.test', role: 'CUSTOMER', onboardingCompletedAt: new Date() } });
        const sid = crypto.randomUUID();
        await db.session.create({ data: { userId: user.id, tokenHash: crypto.createHash('sha256').update(sid).digest('hex'), expiresAt: new Date(Date.now() + 3600000) } });
        await db.$disconnect();
        const userToken = jwt.sign({ sub: user.id, name: user.name, email: user.email, role: 'customer', sid }, fixtureUserSecret, { expiresIn: '1h' });
        const adminToken = jwt.sign({ role: 'admin', username: 'admin' }, fixtureAdminSecret, { expiresIn: '1h' });
        browser = await chromium.launch();
        const page = await browser.newPage({ reducedMotion: 'reduce', extraHTTPHeaders: { 'x-forwarded-host': 'hymnmusic.fun', 'x-forwarded-proto': 'https' } });
        const inventory = JSON.parse(fs.readFileSync('docs/visual-refinement-routes.json', 'utf8'));
        const routes = [...new Set(inventory.filter(r => !r.route.includes('[') && !r.route.startsWith('/desktop') && !r.route.includes('/test')).map(r => r.route))];
        routes.push('/dashboard/playlists?reviewView=curator');
        for (const route of routes) {
            await page.context().clearCookies();
            if (route.startsWith('/admin'))
                await page.context().addCookies([{ name: 'hymn_admin_session', value: adminToken, url: origin }]);
            else if (inventory.some(r => r.route === route && r.group === 'authenticated') || route.startsWith('/dashboard'))
                await page.context().addCookies([{ name: 'hymn_session', value: userToken, url: origin }]);
            for (const width of [390, 1440]) {
                try {
                    await page.setViewportSize({ width, height: 1000 });
                    const response = await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
                    await page.waitForTimeout(300);
                    const state = await page.evaluate(() => ({ origin: location.origin, destination: location.pathname, overflow: document.documentElement.scrollWidth > innerWidth + 1, headings: [...document.querySelectorAll('h1,h2')].filter(e => e.getBoundingClientRect().height).map(e => e.textContent.trim().slice(0, 90)) }));
                    if (state.origin !== origin)
                        throw Error('Navigation left isolated local origin: ' + state.origin);
                    results.push({ route, width, status: response.status(), ...state });
                    if (['/', '/pricing', '/beat-store', '/studio', '/login', '/dashboard', '/admin'].includes(route))
                        await page.screenshot({ path: path.join(output, 'live-after-' + route.replace(/[^a-z0-9]/gi, '_') + '-' + width + '.png'), fullPage: true });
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
        fs.writeFileSync(path.join(output, 'live-after.json'), JSON.stringify(results, null, 2));
    }
})().catch(e => { console.error(e); process.exitCode = 1; });
