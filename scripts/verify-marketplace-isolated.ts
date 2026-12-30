import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync,mkdtempSync,readFileSync,writeFileSync } from 'node:fs';
import path from 'node:path';
mkdirSync('.cache',{recursive:true});const fixture=mkdtempSync(path.resolve('.cache/marketplace-')),databaseDir=path.join(fixture,'pg'),port=55579;
const env={...process.env,DATABASE_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/marketplace_fixture`,DIRECT_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/marketplace_fixture`,EMAIL_ENABLED:'false',GOOGLE_SHEETS_ENABLED:'false',GROWTH_ANALYTICS_ENABLED:'false',RAZORPAY_KEY_ID:'fixture',RAZORPAY_KEY_SECRET:'fixture',JWT_SECRET:'marketplace-fixture-only-session-secret-2026',NODE_ENV:'test',TEMP:fixture,TMP:fixture};
const run=(args:string[],executable=process.execPath)=>new Promise<void>((resolve,reject)=>{const child=spawn(executable,args,{env,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error(`Marketplace fixture exited ${code}`)));});
async function main(){const pg=new EmbeddedPostgres({databaseDir,port,user:'fixture',password:'fixture',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});await pg.initialise();await pg.start();try{await pg.createDatabase('marketplace_fixture');
 const baseline=path.join(fixture,'before.prisma');const schema=readFileSync('prisma/schema.prisma','utf8').replace(/^model MarketplacePromotion \{[\s\S]*?^\}/m,'').replace(/^  marketplacePromotions MarketplacePromotion\[\]\r?\n/gm,'');writeFileSync(baseline,schema);
 await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261230010000_marketplace_promotions/migration.sql','--schema','prisma/schema.prisma']);await run(['--conditions=react-server','--import','tsx','scripts/verify-marketplace-promotions.ts']);
 }finally{await run(['-D',databaseDir,'-m','fast','-w','stop'],path.resolve('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'));console.log('Isolated marketplace fixture stopped; no production records, charges or emails used.');}}
main().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1)});
