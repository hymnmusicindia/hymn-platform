import EmbeddedPostgres from "embedded-postgres";
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";

// Keep the disposable PostgreSQL fixture inside the workspace on Windows,
// where the embedded server cannot initialise under the profile temp path.
const tempRoot = process.platform === "win32" ? path.resolve(".cache") : path.resolve(os.tmpdir());
mkdirSync(tempRoot, { recursive: true });
const fixture = mkdtempSync(path.join(tempRoot, "hymn-acquisition-"));
const databaseDir = path.join(fixture, "pg"); const port = 55473;
const env = { ...process.env, DATABASE_URL: `postgresql://fixture:fixture@127.0.0.1:${port}/acquisition_fixture`, DIRECT_URL: `postgresql://fixture:fixture@127.0.0.1:${port}/acquisition_fixture`, EMAIL_ENABLED: "false", NODE_ENV: "test" };
const run = (args: string[], executable = process.execPath, childEnv = env) => new Promise<void>((resolve, reject) => {
  const child = spawn(executable, args, { env: childEnv, stdio: "inherit", windowsHide: true });
  child.on("error", reject); child.on("exit", code => code === 0 ? resolve() : reject(new Error(`Acquisition fixture command exited ${code}`)));
});

async function main() {
  const oldSchema = path.join(fixture, "baseline.prisma");
  const artistOnly=process.argv.includes('--artist-journey-only');
  const desktopOnly=process.argv.includes('--admin-desktop-only');
  // Build the pre-feature schema from the base revision, then apply the
  // acquisition SQL migration exactly as production would. Using HEAD here
  // includes the feature models and makes the migration create duplicate tables.
  if(!desktopOnly&&!artistOnly&&!process.argv.includes('--team-chat-only')&&!process.argv.includes('--workstation-mobile-only')&&!process.argv.includes('--work-station-only')&&!process.argv.includes('--distribution-automation-only')&&!process.argv.includes('--beat-engagement-only')&&!process.argv.includes('--team-call-reports-only')&&!process.argv.includes('--team-leadership-only')&&!process.argv.includes('--site-load-only'))writeFileSync(oldSchema, execFileSync("git", ["show", "83ca6fe86ccb00ed78c9c080413e93284a682e7d:prisma/schema.prisma"], { encoding: "utf8", windowsHide: true }));
  const pg = new EmbeddedPostgres({ databaseDir, port, user: "fixture", password: "fixture", persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"] });
  await pg.initialise(); await pg.start();
  try {
    await pg.createDatabase("acquisition_fixture");
    if (process.argv.includes('--admin-desktop-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-admin-desktop.ts']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-admin-desktop-feed.ts']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-desktop-workspaces.ts']);
      return;
    }
    if (process.argv.includes('--support-chat-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-support-chat.ts']);
      return;
    }
    if (process.argv.includes('--income-explorer-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-income-explorer.ts']);
      return;
    }
    if (process.argv.includes('--meetings-only')) {
      const baseline = path.join(fixture, 'meeting-baseline.prisma');
      writeFileSync(baseline, execFileSync('git', ['show', '15a520e1:prisma/schema.prisma'], { encoding: 'utf8', windowsHide: true }));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261111100000_scheduled_meetings/migration.sql','--schema','prisma/schema.prisma']);
      const target = path.join(fixture, 'meeting-target.prisma');
      writeFileSync(target, readFileSync('prisma/schema.prisma','utf8').replaceAll("AT TIME ZONE 'UTC'", "AT TIME ZONE 'UTC'::text"));
      await run(['node_modules/prisma/build/index.js','migrate','diff','--from-url',env.DATABASE_URL,'--to-schema-datamodel',target,'--exit-code']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-scheduled-meetings.ts'], process.execPath, { ...env, JWT_SECRET: 'meeting-fixture-token-encryption-secret-at-least-thirty-two-characters' });
      return;
    }
    if (process.argv.includes('--unified-crm-only')) {
      const baseline = path.join(fixture, 'customer-work-baseline.prisma');
      writeFileSync(baseline, execFileSync('git', ['show', 'd3cceb5a:prisma/schema.prisma'], {encoding:'utf8',windowsHide:true}));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261110190000_unified_customer_calls/migration.sql','--schema','prisma/schema.prisma']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261111100000_scheduled_meetings/migration.sql','--schema','prisma/schema.prisma']);
      const canonicalTarget = path.join(fixture, 'customer-work-target.prisma');
      // PostgreSQL 18 makes the implicit text cast explicit when deparsing defaults.
      writeFileSync(canonicalTarget, readFileSync('prisma/schema.prisma','utf8').replaceAll("AT TIME ZONE 'UTC'", "AT TIME ZONE 'UTC'::text"));
      await run(['node_modules/prisma/build/index.js','migrate','diff','--from-url',env.DATABASE_URL,'--to-schema-datamodel',canonicalTarget,'--exit-code']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-unified-customer-work.ts'],process.execPath,{...env,JWT_SECRET:'unified-calendar-fixture-secret-at-least-thirty-two-characters',APP_URL:'https://hymn.fixture'});
      return;
    }

    if(artistOnly){
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-artist-journey.ts']);
      return;
    }
    if(process.argv.includes('--team-chat-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-chat.ts']);
      return;
    }
    if(process.argv.includes('--workstation-mobile-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-work-station.ts','--mobile-only']);
      return;
    }
    if(process.argv.includes('--daily-calls-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-call-plan.ts']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-daily-call-scheduler.ts']);return;
    }
    if(process.argv.includes('--daily-work-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-daily-work.ts']);
      return;
    }
    if(process.argv.includes('--subscription-recurrence-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-subscription-recurrence-db.ts']);return;
    }
    if(process.argv.includes('--work-station-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      for(const script of ['verify-work-station.ts','verify-team-call-reports.ts','verify-team-leadership.ts'])await run(['--conditions=react-server','--import','tsx','scripts/'+script]);
      return;
    }
    if(process.argv.includes('--beat-engagement-only')) {
      const baseline=path.join(fixture,'beat-engagement-baseline.prisma');
      writeFileSync(baseline,readFileSync('prisma/schema.prisma','utf8').replace(/^model BeatEngagement \{[\s\S]*?^\}\r?\n/gm,'').replace(/^  engagements\s+BeatEngagement\[\]\r?\n/gm,''));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261029110000_beat_engagements/migration.sql','--schema','prisma/schema.prisma']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-beat-engagement.ts'],process.execPath,{...env,APP_URL:'https://hymn.fixture',NEXT_PUBLIC_APP_URL:'https://hymn.fixture'});
      return;
    }
    if (process.argv.includes('--distribution-automation-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','scripts/verify-distribution-automation.cjs'],process.execPath,{...env,HYMN_STORAGE_ROOT:path.join(fixture,'storage'),PRIVATE_STORAGE_ROOT:path.join(fixture,'storage'),JWT_SECRET:'automation-fixture-secret-not-for-production',APP_URL:'https://hymn.fixture'});
      await run(['--conditions=react-server','--import','tsx','scripts/verify-release-support-corrections.ts'],process.execPath,{...env,HYMN_STORAGE_ROOT:path.join(fixture,'storage'),PRIVATE_STORAGE_ROOT:path.join(fixture,'storage')});
      return;
    }
    if (process.argv.includes('--site-load-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-site-load-data.ts']);
      if (process.argv.includes('--build')) await run(['node_modules/next/dist/bin/next','build','--webpack'],process.execPath,{...env,NODE_OPTIONS:'--max-old-space-size=8192',NEXT_DIST_DIR:'.next-site-load',HYMN_CRON_WORKER_ENABLED:'false'});
      return;
    }
    if (process.argv.includes('--team-leadership-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-leadership.ts']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-intake-contact-identity.ts']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-call-reports.ts']);
      return;
    }
    if (process.argv.includes('--team-call-reports-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-call-reports.ts']);
      return;
    }
    if (process.argv.includes('--team-call-plan-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-call-plan.ts']);
      return;
    }
    if (process.argv.includes('--team-mail-policy-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      for (const script of ['verify-team-performance.ts', 'verify-team-client-contacts.ts', 'verify-team-coordinator.ts']) await run(['--conditions=react-server','--import','tsx','scripts/' + script]);
      return;
    }
    if (process.argv.includes('--team-autonomy-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-autonomy.ts']);
      return;
    }
    if (process.argv.includes('--team-coordinator-only')) {
      const baseline=path.join(fixture,'coordinator-baseline.prisma');
      writeFileSync(baseline,readFileSync('prisma/schema.prisma','utf8').replace(/^model TeamWorkIntake \{[\s\S]*?^\}\r?\n/gm,'').replace(/^  workIntakes TeamWorkIntake\[\]\r?\n/gm,''));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261025090000_team_work_coordinator/migration.sql','--schema','prisma/schema.prisma']);
      await run(['node_modules/prisma/build/index.js','migrate','diff','--from-url',env.DATABASE_URL,'--to-schema-datamodel','prisma/schema.prisma','--script','--output',path.join(fixture,'coordinator-diff.sql')]);
      if(/team_work_intakes/.test(readFileSync(path.join(fixture,'coordinator-diff.sql'),'utf8')))throw Error('Coordinator migration does not match the schema.');
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-coordinator.ts']);
      if(process.argv.includes('--browser'))await run(['--import','tsx','scripts/verify-team-coordinator-browser.ts']);
      return;
    }
    if (process.argv.includes('--intake-identity-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-intake-contact-identity.ts']);
      return;
    }
    if (process.argv.includes('--team-cron-recovery-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-cron-recovery.ts']);
      return;
    }
    if (process.argv.includes('--lead-stages-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-team-lead-stages.ts']);
      return;
    }
    if (process.argv.includes('--producer-follows-only')) {
      const baseline=path.join(fixture,'before-producer-follows.prisma');
      writeFileSync(baseline,readFileSync('prisma/schema.prisma','utf8').replace(/^.*producerFollows\s+ProducerFollow\[\].*$/gm,'').replace(/^.*followers\s+ProducerFollow\[\].*$/gm,'').replace(/model ProducerFollow \{[\s\S]*?\n\}/,''));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261112090000_producer_follows/migration.sql','--schema','prisma/schema.prisma']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-producer-follows.ts']);
      if(process.argv.includes('--build')) await run(['node_modules/next/dist/bin/next','build','--webpack'],process.execPath,{...env,NODE_ENV:'production',NODE_OPTIONS:'--max-old-space-size=8192',NEXT_DIST_DIR:'.next-distribution-services-check',HYMN_BUILD_DISABLE_CACHE:'true',DIRENOTE_CLIENT_ID:'build-fixture',DIRENOTE_API_PIN:'build-fixture',DIRENOTE_INGEST_CONTENT_ENDPOINT:'http://127.0.0.1:1/ingest_content',DIRENOTE_RELEASE_INFORMATION_ENDPOINT:'http://127.0.0.1:1/check_release_status',DIRENOTE_REVENUE_REPORT_ENDPOINT:'http://127.0.0.1:1/check_revenue_report'});
      if(process.argv.includes('--api-browser'))await run(['scripts/verify-producer-follows-live.cjs'],process.execPath,{...env,NODE_ENV:'production',NEXT_DIST_DIR:'.next-distribution-services-check',JWT_SECRET:'producer-follow-fixture-secret-2026'});
      return;
    }
    if (process.argv.includes('--distribution-services-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-distribution-services.ts']);
      if(process.argv.includes('--build')) await run(['node_modules/next/dist/bin/next','build','--webpack'],process.execPath,{...env,NODE_ENV:'production',NODE_OPTIONS:'--max-old-space-size=8192',NEXT_DIST_DIR:'.next-distribution-services-check',HYMN_BUILD_DISABLE_CACHE:'true',DIRENOTE_CLIENT_ID:'build-fixture',DIRENOTE_API_PIN:'build-fixture',DIRENOTE_INGEST_ENDPOINT:'http://127.0.0.1:1/ingest_content',DIRENOTE_RELEASE_INFORMATION_ENDPOINT:'http://127.0.0.1:1/check_release_status',DIRENOTE_REVENUE_REPORT_ENDPOINT:'http://127.0.0.1:1/check_revenue_report'});
      if(process.argv.includes('--workspace-browser'))await run(['scripts/verify-workspace-navigation-live.cjs'],process.execPath,{...env,NODE_ENV:'production',NEXT_DIST_DIR:'.next-distribution-services-check',JWT_SECRET:'workspace-fixture-signing-secret-2026',HYMN_CRON_WORKER_ENABLED:'false'});
      return;
    }
    if (process.argv.includes('--release-corrections-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-release-support-corrections.ts'], process.execPath, { ...env, HYMN_STORAGE_ROOT: path.join(fixture, 'storage'), PRIVATE_STORAGE_ROOT: path.join(fixture, 'storage') });
      await run(['--conditions=react-server','--import','tsx','scripts/verify-live-amendment-recovery.ts']);
      return;
    }
    if (process.argv.includes('--catalogue-acceptance-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-direnote-catalogue-acceptance.ts']);
      return;
    }
    if (process.argv.includes('--music-master-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-music-master-save.ts']);
      return;
    }
    if (process.argv.includes('--creator-onboarding-only')) {
      await run(['node_modules/prisma/build/index.js', 'db', 'push', '--schema', 'prisma/schema.prisma', '--skip-generate']);
      await run(['--conditions=react-server', '--import', 'tsx', 'scripts/verify-producer-workflow.ts'], process.execPath, { ...env, HYMN_STORAGE_ROOT: path.join(fixture, 'storage'), PRIVATE_STORAGE_ROOT: path.join(fixture, 'storage') });
      await run(['--conditions=react-server', '--import', 'tsx', 'scripts/verify-creator-approvals.ts']);
      return;
    }
    if (process.argv.includes('--creator-approvals-only')) {
      await run(['node_modules/prisma/build/index.js', 'db', 'push', '--schema', 'prisma/schema.prisma', '--skip-generate']);
      await run(['--conditions=react-server', '--import', 'tsx', 'scripts/verify-creator-approvals.ts']);
      return;
    }
    if (process.argv.includes('--staff-qc-only')) {
      await run(['node_modules/prisma/build/index.js', 'db', 'push', '--schema', 'prisma/schema.prisma', '--skip-generate']);
      await run(['--conditions=react-server', '--import', 'tsx', 'scripts/verify-staff-qc.ts'], process.execPath, { ...env, APP_URL: 'https://hymn.fixture', ADMIN_GOOGLE_EMAILS: 'founder@staff.fixture.invalid' });
      return;
    }
    if (process.argv.includes('--contact-merge-only')) {
      const baseline=path.join(fixture,'contact-merge-baseline.prisma');
      writeFileSync(baseline,execFileSync('git',['show','7a8caf1:prisma/schema.prisma'],{encoding:'utf8',windowsHide:true}));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261023230000_contact_merge_aliases/migration.sql','--schema','prisma/schema.prisma']);
      await run(['node_modules/prisma/build/index.js','migrate','diff','--from-url',env.DATABASE_URL,'--to-schema-datamodel','prisma/schema.prisma','--script','--output',path.join(fixture,'contact-diff.sql')]);
      const contactDiff = readFileSync(path.join(fixture,'contact-diff.sql'),'utf8');
      if(/(?:ALTER TABLE|CREATE (?:UNIQUE )?INDEX) "team_clients/.test(contactDiff)){console.error(contactDiff);throw new Error('Contact migration does not match schema.');}
      await run(['--conditions=react-server','--import','tsx','scripts/verify-contact-merge.ts'],process.execPath,{...env,JWT_SECRET:'contact-merge-fixture-secret-must-be-long-enough',APP_URL:'https://hymn.fixture'});
      return;
    }
    if (process.argv.includes('--support-only')) {
      const baseline=path.join(fixture,'support-baseline.prisma');
      writeFileSync(baseline,execFileSync('git',['show','269c23f:prisma/schema.prisma'],{encoding:'utf8',windowsHide:true}));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261023210000_support_callbacks_and_replies/migration.sql','--schema','prisma/schema.prisma']);
      await run(['node_modules/prisma/build/index.js','migrate','diff','--from-url',env.DATABASE_URL,'--to-schema-datamodel','prisma/schema.prisma','--script','--output',path.join(fixture,'support-diff.sql')]);
      if (/support_replies|support_tickets/.test(readFileSync(path.join(fixture,'support-diff.sql'),'utf8'))){console.log(readFileSync(path.join(fixture,'support-diff.sql'),'utf8'));throw new Error('Support migration does not match schema.');}
      // The workflow also exercises current Team contact logic added after this migration baseline.
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate','--accept-data-loss']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-support-workflow.ts'],process.execPath,{...env,JWT_SECRET:'support-fixture-secret-must-be-long-enough',APP_URL:'https://hymn.fixture'});
      return;
    }
    if (process.argv.includes('--smart-outreach-only')) {
      const baseline = path.join(fixture, 'smart-outreach-baseline.prisma');
      writeFileSync(baseline, readFileSync('prisma/schema.prisma', 'utf8').replace(/^model TeamOutreach(?:Email|Suppression) \{[\s\S]*?^\}\r?\n/gm, '').replace(/^  followUpTaskId String\? @unique @map\("follow_up_task_id"\)\r?\n/gm, ''));
      await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
      await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261023193000_team_smart_outreach/migration.sql','--schema','prisma/schema.prisma']);
      await run(['node_modules/prisma/build/index.js','migrate','diff','--from-url',env.DATABASE_URL,'--to-schema-datamodel','prisma/schema.prisma','--script','--output',path.join(fixture,'schema-diff.sql')]);
      if (/team_outreach|follow_up_task_id/.test(readFileSync(path.join(fixture,'schema-diff.sql'),'utf8'))) throw new Error('Smart outreach migration does not match its Prisma schema.');
      await run(['--conditions=react-server','--import','tsx','scripts/verify-smart-team-outreach.ts'], process.execPath, { ...env, JWT_SECRET: 'isolated-team-outreach-fixture-secret-must-be-long-enough', APP_URL: 'https://hymn.fixture' });
      return;
    }
    if (process.argv.includes('--review-handoff-only')) {
      await run(['node_modules/prisma/build/index.js','db','push','--skip-generate']);
      await run(['--conditions=react-server','--import','tsx','scripts/verify-review-handoff.ts']);
      return;
    }
    if (process.argv.includes('--amendment-identifiers-only')) {
      await run(['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate']);
      await run(['--conditions=react-server', '--import', 'tsx', 'scripts/verify-amendment-identifiers.ts']);
      await run(['--conditions=react-server', '--import', 'tsx', 'scripts/verify-amendment-feedback.ts']);
      await run(['--conditions=react-server', '--import', 'tsx', 'scripts/verify-release-support-corrections.ts'], process.execPath, { ...env, HYMN_STORAGE_ROOT: path.join(fixture, 'storage'), PRIVATE_STORAGE_ROOT: path.join(fixture, 'storage') });
      return;
    }
    if (process.argv.includes("--contacts-followups-only")) {
      writeFileSync(oldSchema, execFileSync("git", ["show", "07ad464:prisma/schema.prisma"], { encoding: "utf8", windowsHide: true }));
      await run(["node_modules/prisma/build/index.js", "db", "push", "--schema", oldSchema, "--skip-generate"]);
      await run(["node_modules/prisma/build/index.js", "db", "execute", "--file", "prisma/migrations/20261022090000_shared_contacts_followups/migration.sql", "--schema", "prisma/schema.prisma"]);
      // The regression also exercises newer contact identity and scheduling
      // code; bring the empty fixture forward after testing the original SQL.
      await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate','--accept-data-loss']);
      await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-team-contacts-followups.ts"]);
      return;
    }
    if (process.argv.includes("--artist-verification-only")) {
      writeFileSync(oldSchema, execFileSync("git", ["show", "2a7c960:prisma/schema.prisma"], { encoding: "utf8", windowsHide: true }));
      await run(["node_modules/prisma/build/index.js", "db", "push", "--schema", oldSchema, "--skip-generate"]);
      await run(["node_modules/prisma/build/index.js", "db", "execute", "--file", "prisma/migrations/20261022150000_release_artist_verification/migration.sql", "--schema", "prisma/schema.prisma"]);
      await run(["node_modules/prisma/build/index.js", "db", "execute", "--file", "prisma/migrations/20261112120000_artist_hub/migration.sql", "--schema", "prisma/schema.prisma"]);
      // This hardcoded disposable database is still empty. Retire obsolete baseline fields
      // after rehearsing the migrations, before seeding the current-code regression.
      await run(["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"]);
      await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-release-artist-verification.ts"]);
      await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-artist-delivery-mapping.ts"]);
      return;
    }
    if (process.argv.includes("--artist-mapping-only")) {
      await run(["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"]);
      await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-artist-delivery-mapping.ts"]);
      return;
    }
    if (process.argv.includes("--performance-only")) {
      await run(["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"]);
      await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-team-performance.ts"]);
      return;
    }
    await run(["node_modules/prisma/build/index.js", "db", "push", "--schema", oldSchema, "--skip-generate"]);
    const migrations = readdirSync("prisma/migrations", { withFileTypes: true }).filter(entry => entry.isDirectory() && /^202610(?:19|22)\d+_/.test(entry.name)).map(entry => path.join("prisma/migrations", entry.name, "migration.sql")).sort();
    for (const migration of migrations) await run(["node_modules/prisma/build/index.js", "db", "execute", "--file", migration, "--schema", "prisma/schema.prisma"]);
    // Historical migration checks above use their original baseline. Domain
    // checks import today's client and need today's schema in this empty fixture.
    await run(["node_modules/prisma/build/index.js", "db", "push", "--schema", "prisma/schema.prisma", "--skip-generate", "--accept-data-loss"]);
    await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-acquisition-domain.ts"]);
    await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-crm-workflow.ts"]);
    await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-team-daily-work.ts"]);
    if (process.argv.includes("--build-browser")) await run(["node_modules/next/dist/bin/next", "build", "--webpack"], process.execPath, { ...env, NODE_ENV: "production" });
    if (process.argv.includes("--browser") || process.argv.includes("--build-browser")) await run(["--conditions=react-server", "--import", "tsx", "scripts/verify-acquisition-browser.ts"]);
  } finally {
    if (process.platform === "win32") await run(["-D", databaseDir, "-m", "fast", "-w", "stop"], path.resolve("node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe")); else await pg.stop();
    if (path.resolve(fixture).startsWith(`${tempRoot}${path.sep}`)) rmSync(fixture, { recursive: true, force: true });
    console.log("Isolated acquisition database stopped; the production database was not used.");
  }
}
main().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); });
