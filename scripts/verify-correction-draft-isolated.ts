import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
mkdirSync('.cache',{recursive:true});
const fixture=mkdtempSync(path.resolve('.cache/correction-draft-'));
const databaseDir=path.join(fixture,'pg'),port=55469;
const env={...process.env,DATABASE_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/correction_fixture`,EMAIL_ENABLED:'false',GOOGLE_SHEETS_ENABLED:'false',GROWTH_ANALYTICS_ENABLED:'false',NODE_ENV:'test',HYMN_STORAGE_ROOT:path.join(fixture,'storage')};
function run(args:string[],executable=process.execPath){return new Promise<void>((resolve,reject)=>{const child=spawn(executable,args,{env,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error(`Fixture command exited ${code}`)));});}
async function main(){
const pg=new EmbeddedPostgres({databaseDir,port,user:'fixture',password:'fixture',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});
await pg.initialise();await pg.start();
try{await pg.createDatabase('correction_fixture');await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);await run(['--conditions=react-server','--import','tsx','scripts/verify-correction-draft.ts']);}
finally{if(process.platform==='win32')await run(['-D',databaseDir,'-m','fast','-w','stop'],path.resolve('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'));else await pg.stop();}
}
main().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1);});
