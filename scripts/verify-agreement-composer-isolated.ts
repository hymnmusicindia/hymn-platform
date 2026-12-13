import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync,mkdtempSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
mkdirSync('.cache',{recursive:true});
const reuse=process.argv.find(arg=>arg.startsWith('--reuse='))?.slice(8);
const fixturePrefix=process.argv.includes('--system-temp')?path.join(tmpdir(),'hymn-agreement-composer-'):path.resolve('.cache/agreement-composer-');
const fixture=reuse?path.resolve(reuse):mkdtempSync(fixturePrefix),databaseDir=path.join(fixture,'pg'),port=55449;
if(!fixture.startsWith(fixturePrefix))throw Error('The test cluster must remain inside the workspace cache.');
const databaseName='agreement_fixture_'+Date.now();
const env={...process.env,DATABASE_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/${databaseName}`,DIRECT_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/${databaseName}`,NODE_ENV:'test',EMAIL_ENABLED:'false',GOOGLE_SHEETS_ENABLED:'false',HYMN_STORAGE_ROOT:path.join(fixture,'storage')};
function run(args:string[],exe=process.execPath){return new Promise<void>((resolve,reject)=>{const child=spawn(exe,args,{env,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('Agreement test exited '+code)))});}
async function main(){const pg=new EmbeddedPostgres({databaseDir,port,user:'fixture',password:'fixture',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});if(!reuse)await pg.initialise();await pg.start();try{await pg.createDatabase(databaseName);await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);await run(['--conditions=react-server','--import','tsx','scripts/verify-agreement-studio.ts','--signatures']);}finally{if(process.platform==='win32')await run(['-D',databaseDir,'-m','fast','-w','stop'],path.resolve('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'));else await pg.stop();}}
main().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)});
