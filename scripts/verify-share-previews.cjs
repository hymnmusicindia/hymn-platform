const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {build}=require('esbuild');
const registry=require('../lib/share-previews.json');
function jpegSize(buffer){let offset=2;while(offset<buffer.length){if(buffer[offset]!==255){offset++;continue;}const marker=buffer[offset+1];if(marker===216||marker===217){offset+=2;continue;}const length=buffer.readUInt16BE(offset+2);if([192,193,194].includes(marker))return {width:buffer.readUInt16BE(offset+7),height:buffer.readUInt16BE(offset+5)};offset+=2+length;}throw Error('No JPEG frame found');}
(async()=>{
  const outfile=path.resolve('.cache/share-preview-policy-test.cjs');
  await build({stdin:{contents:"export * from './lib/share-previews';export * from './lib/seo';",resolveDir:process.cwd(),loader:'ts'},outfile,bundle:true,platform:'node',format:'cjs'});
  const {sharePreviewImage,sharePreviewForPath,publicPageMetadata}=require(outfile);
  const ids=new Set(),paths=new Set(),hashes=new Set();let bytes=0;
  for(const page of registry.pages){
    assert(/^[a-z0-9-]+$/.test(page.id));assert(!ids.has(page.id));ids.add(page.id);assert(!paths.has(page.path));paths.add(page.path);
    assert.equal(sharePreviewForPath(page.path).id,page.id,'Every registered page selects its own image');
    const image=sharePreviewImage(page.path);assert(!/https?:|\.\./.test(image));
    const buffer=await fs.readFile(path.join('public',image));assert.deepEqual(jpegSize(buffer),{width:1200,height:630});assert(buffer.length<500000,'Social cards should stay lightweight');bytes+=buffer.length;
    const hash=crypto.createHash('sha256').update(buffer).digest('hex');assert(!hashes.has(hash),'Each registered page needs a distinct card');hashes.add(hash);
    const metadata=publicPageMetadata(page.title,page.description,page.path);assert.equal(metadata.openGraph.images[0].url,image);assert.equal(metadata.twitter.images[0],image);assert.equal(metadata.openGraph.images[0].width,1200);
  }
  assert.equal(sharePreviewForPath('/beatstore').id,'beat-store');
  assert.equal(sharePreviewForPath('/dashboard?tab=support&token=private').id,'support');
  assert.equal(sharePreviewForPath('/admin?tab=revenue').id,'admin-revenue');
  assert.equal(sharePreviewForPath('/dashboard/releases/123?token=private').id,'releases');
  assert(!sharePreviewImage('/dashboard/releases/123?token=private').includes('private'));
  assert.equal(sharePreviewForPath('https://example.invalid/private').id,'home');
  assert.equal(publicPageMetadata('Producer','Public profile','/p/example','/portrait.jpg').openGraph.images[0].url,'/portrait.jpg','Existing public identity images stay intact');
  console.log(`PASS ${ids.size} distinct 1200x630 cards (${(bytes/1048576).toFixed(1)} MB), page/alias mapping, Open Graph/Twitter metadata, safe return paths and public profile images.`);
  const root=path.resolve('.cache/share-preview-root-test.cjs');
  await build({entryPoints:['app/opengraph-image.tsx'],outfile:root,bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['next/og','react','react/jsx-runtime']});
  const response=await require(root).default();assert.equal(response.status,200);const png=Buffer.from(await response.arrayBuffer());assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);await fs.writeFile('.cache/share-preview-root.png',png);console.log('PASS root Open Graph image renders successfully.');
})().catch(error=>{console.error(error);process.exitCode=1});
