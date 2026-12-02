const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
(async () => { const { default: EmbeddedPostgres } = await import('embedded-postgres'); const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'hymn-visual-build-')); const databaseDir = path.join(fixture, 'pg'); const port = 56800 + Math.floor(Math.random() * 100); const env = { ...process.env, DATABASE_URL: `postgresql://fixture:fixture@127.0.0.1:${port}/visual_audit`, VISUAL_AUDIT_DATABASE_URL: `postgresql://fixture:fixture@127.0.0.1:${port}/visual_audit`, NEXT_DIST_DIR: '.next-visual-refinement', HYMN_BUILD_DISABLE_CACHE: 'true', EMAIL_ENABLED: 'false', HYMN_CRON_WORKER_ENABLED: 'false', NODE_OPTIONS: '--max-old-space-size=6144' }; const pg = new EmbeddedPostgres({ databaseDir, port, user: 'fixture', password: 'fixture', persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'] }); const run = (args, exe = process.execPath) => new Promise((resolve, reject) => { const child = spawn(exe, args, { env, stdio: 'inherit', windowsHide: true }); child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(Error('Validation command exited ' + code))); }); await pg.initialise(); await pg.start(); try {
    await pg.createDatabase('visual_audit');
    await run(['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate']);
    await run(['node_modules/next/dist/bin/next', 'build', '--webpack']);
    fs.writeFileSync('artifacts/visual-refinement/build-result.json', JSON.stringify({ passed: true, database: 'isolated local PostgreSQL', email: false, cron: false }));
    await run(['scripts/verify-visual-refinement-live.cjs']);
}
finally {
    if (process.platform === 'win32')
        await run(['-D', databaseDir, '-m', 'fast', '-w', 'stop'], path.resolve('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'));
    else
        await pg.stop();
    console.log('Isolated visual build database stopped; no production records used.');
} })().catch(e => { console.error(e); process.exitCode = 1; });
