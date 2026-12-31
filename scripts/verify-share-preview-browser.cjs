const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const {parse}=require('dotenv');
const origin=process.env.SHARE_PREVIEW_TEST_ORIGIN||'http://127.0.0.1:3038';
const originalEnv=fs.readFileSync('next-env.d.ts','utf8'),originalConfig=JSON.parse(fs.readFileSync('tsconfig.json','utf8'));
let server,logs='';
const metadata=html=>[...html.matchAll(/<meta\b[^>]*>/gi)].map(match=>Object.fromEntries([...match[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map(part=>[part[1],part[2].replace(/&amp;/g,'&')])));
async function main(){
  if(!process.env.SHARE_PREVIEW_TEST_ORIGIN){
    const secure=fs.existsSync('.env.hostinger')?parse(fs.readFileSync('.env.hostinger')):{};
    server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--webpack','--hostname','127.0.0.1','--port','3038'],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,...secure,NODE_ENV:'development',NEXT_PUBLIC_APP_URL:origin,APP_URL:origin,NEXT_DIST_DIR:'.next-share-preview-check',HYMN_CRON_WORKER_ENABLED:'false',EMAIL_ENABLED:'false',NODE_OPTIONS:'--max-old-space-size=8192'}});
    for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>{logs=(logs+chunk).slice(-12000)});
    for(let attempt=0;attempt<120;attempt++){
      try{if((await fetch(origin+'/robots.txt',{signal:AbortSignal.timeout(3000)})).ok)break}catch{}
      if(attempt===119)throw Error('Preview test server did not become ready');
      await new Promise(resolve=>setTimeout(resolve,1000));
    }
  }
  const cases=[['/','home'],['/beat-store','beat-store'],['/studio','studio'],['/agreements','agreements'],['/creator-tools','creator-tools'],['/consultation','consultation'],['/pricing','pricing'],['/blog/how-to-release-a-song-on-spotify-in-india','article-how-to-release-a-song-on-spotify-in-india'],['/policies/refund-policy','policy-refund-policy'],['/login?next=%2Fdashboard%2Fplaylists','playlist-curation'],['/login?next=%2Fdashboard%2Freleases%2F123%3Ftoken%3Dprivate','releases'],['/admin/login?next=%2Fadmin%2Freleases%2F123','admin-releases'],['/dashboard/playlists','playlist-curation']];
  for(const [route,id] of cases){
    console.log(`Checking crawler metadata: ${route}`);
    const response=await fetch(origin+route,{headers:{'user-agent':'WhatsApp/2.24.1','accept':'text/html'},signal:AbortSignal.timeout(240000)});
    assert.equal(response.status,200,'Expected a public page or safe sign-in destination');
    const html=await response.text(),head=html.split('</head>')[0],tags=metadata(head);
    const images=tags.filter(tag=>tag.property==='og:image').map(tag=>tag.content);
    assert(images.some(image=>image.endsWith(`/${id}-20270101.jpg`)||(id==='home'&&image.includes('/opengraph-image'))),`${route} needs its own image in the crawler-visible head; got ${images.join(',')}`);
    assert(tags.some(tag=>tag.property==='og:title'&&tag.content));
    assert(tags.some(tag=>tag.name==='twitter:image'&&tag.content.includes(`${id}-20270101.jpg`)));
    const chosen=images.find(image=>image.includes(`${id}-20270101.jpg`))||images[0];
    assert(!chosen.includes('private')&&!chosen.includes('/123'),'Private identifiers must not appear in public image URLs');
    const imageResponse=await fetch(origin+new URL(chosen,origin).pathname,{signal:AbortSignal.timeout(30000)});
    assert.equal(imageResponse.status,200);assert(/^image\/(jpeg|png)/.test(imageResponse.headers.get('content-type')||''));
    if(route.includes('/login')||route.startsWith('/dashboard'))assert(tags.some(tag=>tag.name==='robots'&&tag.content.includes('noindex')),'Private routes retain no-index rules');
    console.log(`PASS WhatsApp metadata and public image: ${route} -> ${id}`);
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1}).finally(()=>{
  if(server){
    if(process.platform==='win32')spawnSync('taskkill',['/pid',String(server.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else server.kill('SIGTERM');
    server.stdout.destroy();server.stderr.destroy();server.unref();
    if(fs.readFileSync('next-env.d.ts','utf8').includes('.next-share-preview-check/'))fs.writeFileSync('next-env.d.ts',originalEnv);
    const config=JSON.parse(fs.readFileSync('tsconfig.json','utf8'));const retained=config.include.filter(item=>!item.startsWith('.next-share-preview-check/')||originalConfig.include.includes(item));if(retained.length!==config.include.length)fs.writeFileSync('tsconfig.json',JSON.stringify({...config,include:retained},null,2)+'\n');
  }
});
