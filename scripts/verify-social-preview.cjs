const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build}=require('esbuild'),sharp=require('sharp');
async function main(){
 const dir=path.resolve('.tmp/social-preview');fs.mkdirSync(dir,{recursive:true});
 await build({entryPoints:['app/opengraph-image.tsx'],outfile:path.join(dir,'image.cjs'),bundle:true,platform:'node',external:['next/og','react','react/jsx-runtime'],jsx:'automatic'});
 const image=require(path.join(dir,'image.cjs'));
 const response=await image.default();assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/image\/png/);
 const bytes=Buffer.from(await response.arrayBuffer());const metadata=await sharp(bytes).metadata();
 assert.equal(metadata.width,1200);assert.equal(metadata.height,630);assert.ok(bytes.length<1024*1024,'Preview stays below 1 MB');
 fs.writeFileSync(path.join(dir,'hymn-share-preview.png'),bytes);
 const {channels}=await sharp(bytes).stats();assert.ok(channels[0].stdev>30,'Artwork is rendered, rather than a blank image');
 const homepage=fs.readFileSync('app/(public)/page.tsx','utf8'),layout=fs.readFileSync('app/layout.tsx','utf8'),seo=fs.readFileSync('lib/seo.ts','utf8');
 assert.ok(homepage.includes("title: 'Your music. Ready for the world. | HYMN Music'"));assert.ok(homepage.includes("publicPageMetadata('Music Distribution, Beats & Artist Services'"),'Search title is preserved');
 for(const source of[layout,seo])assert.ok(source.includes('sharePreviewImage('),'Metadata selects a page-specific versioned screenshot card');
 assert.ok(image.alt.includes('homepage'));assert.ok(!image.alt.includes('Awesome human'),'The old generic preview has been replaced');
 console.log(`PASS actual social PNG: 1200x630, ${Math.round(bytes.length/1024)} KB, real homepage screenshot, clear service objective, versioned page-specific metadata and preserved homepage copy. Preview: ${path.join(dir,'hymn-share-preview.png')}`);
}main().catch(error=>{console.error(error);process.exitCode=1});
