import EmbeddedPostgres from 'embedded-postgres';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
const root=path.resolve('.cache');mkdirSync(root,{recursive:true});
const fixture=mkdtempSync(path.join(root,'bundle-commerce-')),databaseDir=path.join(fixture,'pg');
const env={...process.env,DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1:55439/direnote_virtual?connection_limit=12',DIRECT_URL:'postgresql://fixture:fixture@127.0.0.1:55439/direnote_virtual',NODE_ENV:'test',EMAIL_ENABLED:'false',RAZORPAY_KEY_ID:'rzp_test_fixture',RAZORPAY_KEY_SECRET:'fixture-razorpay-secret',RAZORPAY_WEBHOOK_SECRET:'fixture-bulk-webhook-secret',JWT_SECRET:'fixture-user-session-secret-long-enough',ADMIN_JWT_SECRET:'fixture-admin-session-secret-long-enough',NEXT_PUBLIC_APP_URL:'http://127.0.0.1:55441',HYMN_STORAGE_ROOT:path.join(fixture,'storage'),HYMN_ALLOW_STORAGE_ROOT_OVERRIDE:'true',TEMP:root,TMP:root,HTTP_PROXY:'',HTTPS_PROXY:'',ALL_PROXY:''};
const run=(args:string[],exe=process.execPath,childEnv=env)=>new Promise<void>((resolve,reject)=>{const child=spawn(exe,args,{env:childEnv,stdio:'inherit',windowsHide:true});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error(`Bundle fixture exited ${code}`)));});
async function main(){
 const pg=new EmbeddedPostgres({databaseDir,port:55439,user:'fixture',password:'fixture',persistent:true,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1']});
 await pg.initialise();await pg.start();
 try{await pg.createDatabase('direnote_virtual');await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate']);await run(['--conditions=react-server','--import','./scripts/mock-razorpay-transport.mjs','--import','tsx','scripts/verify-bundle-commerce-integration.ts']);await pg.createDatabase('studio_fixture');const studioEnv={...env,DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1:55439/studio_fixture?connection_limit=12',DIRECT_URL:'postgresql://fixture:fixture@127.0.0.1:55439/studio_fixture',RAZORPAY_KEY_ID:'',RAZORPAY_KEY_SECRET:'',PRIVATE_STORAGE_ROOT:path.join(fixture,'studio-storage')};await run(['node_modules/prisma/build/index.js','db','push','--schema','prisma/schema.prisma','--skip-generate'],process.execPath,studioEnv);await run(['--conditions=react-server','--import','tsx','scripts/verify-studio-services-integration.ts'],process.execPath,studioEnv);}
 finally{if(process.platform==='win32')await run(['-D',databaseDir,'-m','fast','-w','stop'],path.resolve('node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'));else await pg.stop();if(!path.resolve(fixture).startsWith(root+path.sep))throw Error('Unsafe fixture cleanup path');rmSync(fixture,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
