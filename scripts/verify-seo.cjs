const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const origin='https://hymn.fixture';
let missing=false;
const stub=new Proxy(()=>null,{get:()=>stub});
const mocks={
  './public-app-url':{getPublicAppUrl:()=>origin},
  '@/lib/public-app-url':{getPublicAppUrl:()=>origin},
  'react':{cache:fn=>fn},
  '@/lib/prisma':{prisma:{
    producerProfile:{findMany:async input=>{assert.equal(input.where.status,'active');assert.equal(input.where.user.status,'ACTIVE');return [{slug:'real-producer',updatedAt:new Date('2026-10-20')}] }},
    engineerProfile:{findMany:async input=>{assert.equal(input.where.sellerState,'ACTIVE');assert.equal(input.where.listings.some.paused,false);return [{slug:'real-engineer',updatedAt:new Date('2026-10-21')}]},findUnique:async()=>missing?null:{slug:'real-engineer',professionalName:'Real Engineer',sellerState:'ACTIVE',bio:'A professional mixing engineer.',profilePhotoUrl:null,listings:[{id:1}]}}
  }},
  '@/lib/policy-content':{policyDocuments:[{slug:'privacy'}]},
  '@/lib/blog-content':{BLOG_ARTICLES:[],BLOG_CATEGORIES:[],slugifyCategory:value=>value.toLowerCase()},
  '@/lib/engineer-applications':{ENGINEER_GENRES:['Hip-Hop','R&B']},
  '@/lib/db':{listBeats:async()=>[],listProducerProfiles:async()=>[]},
  '@/lib/beat-store':{findProducerBySlug:()=>missing?null:{producer:{name:'Real Producer',story:'Music for your next release.',imageUrl:'data:image/svg+xml,poster'}}}
};
function load(file){const box={exports:{},require:name=>name in mocks?mocks[name]:name==='react/jsx-runtime'?require(name):stub,URL,Date,Response,process};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,box);return box.exports;}
(async()=>{
  require('esbuild').buildSync({entryPoints:['lib/share-previews.ts'],outfile:'.cache/seo-share-preview-helper.cjs',bundle:true,platform:'node',format:'cjs'});
  const previews=require('../.cache/seo-share-preview-helper.cjs');mocks['./share-previews']=previews;mocks['@/lib/share-previews']=previews;
  mocks['@/lib/distribution-plans']=load('lib/distribution-plans.ts');
  const seo=load('lib/seo.ts');mocks['@/lib/seo']=seo;
  const metadata=seo.publicPageMetadata('Beat licensing','Learn about licences.','/beat-store');
  assert.equal(metadata.alternates.canonical,origin+'/beat-store');assert.equal(metadata.openGraph.url,metadata.alternates.canonical);assert.equal(metadata.twitter.card,'summary_large_image');assert.equal(metadata.openGraph.images[0].width,1200);
  assert.equal(seo.publicPageMetadata('Profile','Description','/profile','data:image/svg+xml,').openGraph.images[0].url,previews.sharePreviewImage('/profile'));
  assert.equal(seo.publicPageMetadata('Artist','Description','/artist','https://cdn.example.test/artist.png').openGraph.images[0].url,'https://cdn.example.test/artist.png','Page-specific artwork remains intact.');
  const root=load('app/layout.tsx').metadata;
  assert.equal(root.openGraph.title,root.twitter.title);
  assert.equal(root.openGraph.images[0].url,previews.sharePreviewImage('/'));assert.notEqual(root.openGraph.images[0].url,metadata.openGraph.images[0].url);
  assert.equal(root.twitter.images[0],root.openGraph.images[0].url);
  const home=load('app/(public)/page.tsx').metadata;
  assert.equal(home.title,'Music Distribution, Beats & Artist Services','Search-page title is preserved.');
  assert.equal(home.openGraph.title,root.openGraph.title);
  assert.equal(home.twitter.title,home.openGraph.title);
  assert.equal(seo.policyCanonicalPath('privacy'),'/privacy-policy');assert.equal(seo.policyCanonicalPath('terms'),'/terms-of-service');assert.equal(seo.policyCanonicalPath('distribution'),'/policies/distribution');
  const encoded=seo.jsonLd(seo.profileStructuredData('Artist </script>','/profile','Studio','/studio'));assert.ok(!encoded.includes('</script>'));assert.equal(JSON.parse(encoded)['@graph'][1].itemListElement[2].position,3);
  for(const [page,url] of [['page.tsx','/'],['about/page.tsx','/about'],['services/page.tsx','/services'],['beat-store/page.tsx','/beat-store'],['studio/page.tsx','/studio'],['faq/page.tsx','/faq'],['contact/page.tsx','/contact'],['mission/page.tsx','/mission'],['partnership-program/page.tsx','/partnership-program'],['policies/page.tsx','/policies'],['privacy-policy/page.tsx','/privacy-policy'],['terms-of-service/page.tsx','/terms-of-service'],['music-distribution/page.tsx','/music-distribution']]){
    const m=load('app/(public)/'+page).metadata;assert.equal(m.alternates.canonical,origin+url,page);assert.equal(m.openGraph.url,origin+url,page);assert.ok(m.description.length<=160);
  }
  for(const page of ['app/(authenticated)/layout.tsx','app/(admin)/layout.tsx']){const m=load(page).metadata;assert.equal(m.robots.index,false);assert.equal(m.robots.googleBot.index,false);}
  const signIn=await load('app/(public)/login/page.tsx').generateMetadata({searchParams:Promise.resolve({next:'/dashboard/releases/123'})});assert.equal(signIn.robots.index,false);assert.equal(signIn.openGraph.images[0].url,previews.sharePreviewImage('/dashboard/releases'));
  const promotion=load('app/(authenticated)/first-release/page.tsx').metadata;assert.equal(promotion.robots.googleBot.index,true,'The public first-release offer stays indexable.');
  const map=await load('app/sitemap.ts').default();const urls=map.map(item=>item.url);assert.equal(new Set(urls).size,urls.length);assert.ok(urls.includes(origin+'/music-distribution'));assert.ok(urls.includes(origin+'/studio/engineers/real-engineer'));assert.ok(urls.includes(origin+'/beat-store/producers/real-producer'));assert.ok(!urls.some(url=>/dashboard|api\/|\/distribution$/.test(url)));assert.ok(!map.find(item=>item.url===origin).lastModified,'Static pages do not invent modification dates.');
  const producer=load('app/(public)/beat-store/producers/[slug]/page.tsx');let result=await producer.generateMetadata({params:Promise.resolve({slug:'real-producer'})});assert.equal(result.alternates.canonical,origin+'/beat-store/producers/real-producer');
  const engineer=load('app/(public)/studio/engineers/[slug]/page.tsx');result=await engineer.generateMetadata({params:Promise.resolve({slug:'real-engineer'})});assert.equal(result.alternates.canonical,origin+'/studio/engineers/real-engineer');missing=true;assert.equal((await producer.generateMetadata({params:Promise.resolve({slug:'missing'})})).robots.index,false);assert.equal((await engineer.generateMetadata({params:Promise.resolve({slug:'missing'})})).robots.index,false);
  const robots=await load('app/robots.txt/route.ts').GET().text();assert.ok(robots.includes('Sitemap: '+origin+'/sitemap.xml'));assert.ok(robots.includes('Allow: /api/image-preview'));assert.ok(robots.includes('Disallow: /api/'));assert.ok(robots.includes('Content-Signal: search=yes, ai-train=no'));assert.ok(!robots.includes('Disallow: /dashboard/'),'Bots can see the noindex or sign-in response.');
  console.log('PASS SEO: canonical/social metadata, public profile eligibility, sitemap membership, real modification dates, private noindex, public offer override, crawl rules and safe structured data.');
})().catch(error=>{console.error(error);process.exitCode=1;});
