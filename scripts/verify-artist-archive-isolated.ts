import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync,mkdtempSync } from 'node:fs';
import path from 'node:path';
mkdirSync('.cache',{recursive:true});
const reuse=process.argv.find(arg=>arg.startsWith('--reuse='))?.slice(8),fixture=reuse?path.resolve(reuse):mkdtempSync(path.resolve('.cache/artist-archive-'));
if(!fixture.startsWith(path.resolve('.cache/artist-archive-'))&&!fixture.startsWith(path.resolve('.cache/agreement-composer-')))throw Error('Disposable cluster must stay inside the workspace cache.');
const existingDatabase=process.argv.find(arg=>arg.startsWith('--database='))?.slice(11);
if(existingDatabase&&!/^artist_archive_\d+$/.test(existingDatabase))throw Error('Only the disposable artist archive database can be reused.');
const databaseDir=path.join(fixture,'pg'),port=55449,name=existingDatabase||'artist_archive_'+Date.now();
const env={...process.env,DATABASE_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/${name}`,DIRECT_URL:`postgresql://fixture:fixture@127.0.0.1:${port}/${name}`,NODE_ENV:'test',EMAIL_ENABLED:'false',GOOGLE_SHEETS_ENABLED:'false'};
function run(args:string[],exe=process.execPath){return new Promise<void>((resolve,reject)=>{const child=spawn(exe,args,{env,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('Artist archive test exited '+code)))});}
async function main(){const pg=new EmbeddedPostgres({databaseDir,port,user:'fixture',password:'fixture',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});if(!reuse)await pg.initialise();await pg.start();try{if(!existingDatabase){await pg.createDatabase(name);await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);}await run(['--conditions=react-server','--import','tsx','scripts/verify-artist-archive-recreate.ts']);await run(['--conditions=react-server','--import','tsx','scripts/verify-artist-archive-delivery.ts']);await run(['--conditions=react-server','--import','tsx','scripts/verify-artist-deletion.ts']);}finally{if(process.platform==='win32')await run(['-D',databaseDir,'-m','fast','-w','stop'],path.resolve('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'));else await pg.stop();}}
main().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)});
