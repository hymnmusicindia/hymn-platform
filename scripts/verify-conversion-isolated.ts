import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync,mkdtempSync,readFileSync,writeFileSync } from 'node:fs';
import path from 'node:path';

async function main(){
  const root=path.resolve(process.env.HYMN_TEST_TMP||'.cache');mkdirSync(root,{recursive:true});
  const reuse=process.argv.includes('--reuse');
  const dir=reuse?path.resolve(readFileSync('.cache/conversion-fixture-path.txt','utf8').trim()):mkdtempSync(path.join(root,'conversion-fixture-'));
  if(!dir.startsWith(root+path.sep)||!path.basename(dir).startsWith('conversion-fixture-'))throw Error('Fixture must stay inside the chosen temporary root.');
  writeFileSync('.cache/conversion-fixture-path.txt',dir);
  const pg=new EmbeddedPostgres({databaseDir:path.join(dir,'pg'),port:55479,user:'fixture',password:'fixture',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});
  const env={...process.env,DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1:55479/conversion_fixture',DIRECT_URL:'postgresql://fixture:fixture@127.0.0.1:55479/conversion_fixture',EMAIL_ENABLED:'false',NODE_ENV:'test'};
  const run=(args:string[])=>new Promise<void>((resolve,reject)=>{const child=spawn(process.execPath,args,{env,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error(`Fixture exited ${code}`)));});
  if(!reuse)await pg.initialise();await pg.start();
  try{if(!reuse){await pg.createDatabase('conversion_fixture');await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);}await run(['--conditions=react-server','--import','tsx','scripts/verify-conversion-funnel.ts']);}
  finally{await pg.stop();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
