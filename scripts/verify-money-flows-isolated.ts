import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
mkdirSync('.cache',{recursive:true});
const fixture=mkdtempSync(path.resolve('.cache/money-audit-'));
const databaseDir=path.join(fixture,'pg'), port=55543;
const env={...process.env,DATABASE_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/money_audit_fixture`,DIRECT_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/money_audit_fixture`,EMAIL_ENABLED:'false',GOOGLE_SHEETS_ENABLED:'false',GROWTH_ANALYTICS_ENABLED:'false',RAZORPAY_KEY_ID:'',RAZORPAY_KEY_SECRET:'',MINIMUM_PAYOUT_USD:'5',ALLOW_PAYOUT_REQUESTS_DURING_OPEN_QUARTER:'true',PRIVATE_STORAGE_ROOT:path.join(fixture,'private'),HYMN_STORAGE_ROOT:path.join(fixture,'storage'),TEMP:fixture,TMP:fixture,NODE_ENV:'test'};
const run=(args:string[],executable=process.execPath)=>new Promise<void>((resolve,reject)=>{const child=spawn(executable,args,{env,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error(`Audit fixture command exited ${code}`)));});
async function main(){
 const pg=new EmbeddedPostgres({databaseDir,port,user:'fixture',password:'fixture',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});
 await pg.initialise();await pg.start();
 try{
  await pg.createDatabase('money_audit_fixture');
  const baseline=path.join(fixture,'before-precision.prisma');
  const schema=readFileSync('prisma/schema.prisma','utf8').replace(/model SplitEarningLineItem \{[\s\S]*?^\}/m,block=>block.replaceAll('@db.Decimal(18, 6)','@db.Decimal(12, 2)'));
  writeFileSync(baseline,schema);
  await run(['node_modules/prisma/build/index.js','db','push','--schema',baseline,'--skip-generate']);
  await run(['node_modules/prisma/build/index.js','db','execute','--file','prisma/migrations/20261229193000_split_earning_precision/migration.sql','--schema','prisma/schema.prisma']);
  for(const script of ['verify-money-audit-regressions.ts','verify-royalty-ledger-integration.ts','verify-payout-kyc-integration.ts','verify-income-explorer.ts']) await run(['--conditions=react-server','--import','tsx',`scripts/${script}`]);
 }finally{await run(['-D',databaseDir,'-m','fast','-w','stop'],path.resolve('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'));console.log('Audit fixture stopped. Production balances, payments and payouts were not modified.');}
}
main().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1)});
