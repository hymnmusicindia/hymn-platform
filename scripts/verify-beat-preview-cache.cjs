const fs = require('node:fs/promises'), path = require('node:path'), assert = require('node:assert/strict');
const { build } = require('esbuild');

function wav(bits = 16, channels = 1, rate = 44100, floating = false) {
  const frames = rate * 2, align = channels * bits / 8, bytes = Buffer.alloc(44 + frames * align);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(floating ? 3 : 1, 20); bytes.writeUInt16LE(channels, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * align, 28); bytes.writeUInt16LE(align, 32);
  bytes.writeUInt16LE(bits, 34); bytes.write('data', 36); bytes.writeUInt32LE(frames * align, 40);
  for (let frame = 0; frame < frames; frame++) for (let channel = 0; channel < channels; channel++) {
    const at = 44 + frame * align + channel * bits / 8, value = Math.sin(frame * 2 * Math.PI * 440 / rate) * .25;
    if (floating) bytes.writeFloatLE(value, at);
    else if (bits === 8) bytes[at] = Math.round(value * 127 + 128);
    else bytes.writeIntLE(Math.round(value * (2 ** (bits - 1) - 1)), at, bits / 8);
  }
  return bytes;
}

(async () => {
  const root = await fs.mkdtemp(path.resolve('.cache/beat-preview-cache-'));
  global.previewRoot = path.join(root, 'managed'); global.masterFile = path.join(root, 'master.wav');
  global.publicFile = path.join(root, 'public.mp3'); global.masterOpens = 0; global.previewQueries = 0;
  await build({ stdin: { contents: `export {openBeatPreview} from './lib/beat-preview';export {encodeBeatPreview} from './lib/beat-preview-encoder';export {GET,HEAD} from './app/api/beats/[id]/preview/route';export {verifyAudioIntegrity} from './lib/media-integrity';`, resolveDir: process.cwd() }, outfile: path.join(root, 'test.cjs'), bundle: true, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'fixture', setup(b) {
    b.onResolve({ filter: /^(?:@\/lib\/|\.\/)(prisma|private-storage|storage|hostinger-storage)$/ }, a => ({ path: a.path, namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: a.path.endsWith('/prisma') ? `export const prisma={beat:{findFirst:async query=>{global.previewQueries++;global.lastPreviewQuery=query;return global.previewBeat}}}`
      : a.path.endsWith('/private-storage') ? `import{open}from'node:fs/promises';export async function openPrivateAssetAudio(){global.masterOpens++;return open(global.masterFile,'r')}`
      : a.path.endsWith('/hostinger-storage') ? `export const managedStorageRoot=()=>global.previewRoot`
      : `export const normalizePublicUploadUrl=x=>x;export const resolvePublicUploadPaths=()=>[global.publicFile]` }));
  } }] });
  const { encodeBeatPreview, openBeatPreview, GET, HEAD, verifyAudioIntegrity } = require(path.join(root, 'test.cjs'));
  for (const [bits, channels, rate, floating] of [[16,1,44100,false],[24,2,48000,false],[32,2,96000,true],[8,1,16000,false]]) {
    const original = wav(bits, channels, rate, floating); await fs.writeFile(global.masterFile, original);
    const source = await fs.open(global.masterFile, 'r'), output = await fs.open(global.publicFile, 'w');
    try { await encodeBeatPreview(source, output); } finally { await source.close(); await output.close(); }
    const mp3 = await fs.readFile(global.publicFile), metadata = await verifyAudioIntegrity(mp3, 'audio/mpeg');
    assert(Math.abs(metadata.duration - 2) < .15); assert(mp3.length < 40000);
    assert.deepEqual(await fs.readFile(global.masterFile), original, 'Encoding must preserve the original master');
  }
  await fs.writeFile(global.masterFile, wav());
  const beat = () => ({ id: 4, userId: 9, preview: null, deliverableAsset: { id: 7, ownerUserId: 9, beatId: 4, assetType: 'private_beat_deliverable', mimeType: 'audio/wav', byteSize: wav().length, checksum: 'fixture-v1', deletedAt: null, retentionUntil: null } });
  global.masterOpens = 0;
  const concurrent = await Promise.all(Array.from({ length: 8 }, () => openBeatPreview(beat())));
  assert.equal(global.masterOpens, 1, 'Concurrent cache misses must share one encoder');
  for (const item of concurrent) { assert.equal(item.mimeType, 'audio/mpeg'); await item.file.close(); }
  const cached = await openBeatPreview(beat()); const cachedPath = path.join(global.previewRoot, 'Audio Previews', 'mp3-128-v1', (await fs.readdir(path.join(global.previewRoot, 'Audio Previews', 'mp3-128-v1'))).find(x=>x.endsWith('.mp3')));
  await cached.file.close(); assert.equal(global.masterOpens, 1);
  await fs.truncate(cachedPath, 1000); const repaired = await openBeatPreview(beat()); assert((await repaired.file.stat()).size > 1000); await repaired.file.close(); assert.equal(global.masterOpens, 2);
  for (const mutate of [b=>b.deliverableAsset.ownerUserId=88,b=>b.deliverableAsset.beatId=88,b=>b.deliverableAsset.deletedAt=new Date(),b=>b.deliverableAsset.retentionUntil=new Date(0),b=>b.deliverableAsset.mimeType='application/zip']) {
    const invalid=beat();mutate(invalid);assert.equal(await openBeatPreview(invalid),null);
  }
  const missingPublic=beat();missingPublic.preview={id:5,userId:9,mimeType:'audio/mpeg',publicUrl:'/api/public-uploads/beats/missing.mp3',sizeBytes:1};
  const fallback=await openBeatPreview(missingPublic);assert.equal(fallback.mimeType,'audio/mpeg');await fallback.file.close();
  global.previewBeat = beat(); const context={params:Promise.resolve({id:'4'})};
  const request = (headers={},method='GET')=>new Request('https://hymn.test/api/beats/4/preview',{headers,method});
  const response=await GET(request({Range:'bytes=0-'}),context);assert.equal(response.status,206);assert(Number(response.headers.get('content-length'))<=65536);assert.equal(response.headers.get('content-type'),'audio/mpeg');await response.arrayBuffer();
  assert.deepEqual(global.lastPreviewQuery.where,{id:4,enabled:true,status:{in:['PUBLISHED','EXCLUSIVE_RESERVED']},user:{status:'ACTIVE'}});
  assert.equal((await GET(request({'If-None-Match':response.headers.get('etag')}),context)).status,304);
  const continued=await GET(request({Range:'bytes=1000-'}),context);assert.equal(continued.status,206);assert(Number(continued.headers.get('content-length'))<=65536);await continued.arrayBuffer();
  assert.equal((await GET(request({Range:'bytes=99999999-'}),context)).status,416);
  assert.equal((await HEAD(request({},'HEAD'),context)).body,null);
  global.previewBeat=null;assert.equal((await GET(request(),context)).status,404);
  const before=global.previewQueries;assert.equal((await GET(request(),{params:Promise.resolve({id:'bad'})})).status,404);assert.equal(global.previewQueries,before);
  for(const bytes of [Buffer.from('not a WAV'),wav().subarray(0,100)]){
    await fs.writeFile(global.masterFile,bytes);const input=await fs.open(global.masterFile,'r'),output=await fs.open(path.join(root,'bad.mp3'),'w');
    try { await assert.rejects(()=>encodeBeatPreview(input,output)); } finally { await input.close();await output.close(); }
  }
  console.log('PASS PCM/float WAV conversion, playable MP3 frames, source preservation, single-flight cache, truncation repair, private ownership/expiry, legacy preview fallback, bounded ranges, ETag, HEAD and publication revalidation');
})().catch(error=>{console.error(error);process.exitCode=1});
