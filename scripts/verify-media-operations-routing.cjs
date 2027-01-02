const assert=require('node:assert/strict'),path=require('node:path'),{build}=require('esbuild');
async function main(){
 const out=path.resolve('.cache/media-routing.cjs');
 await build({entryPoints:['lib/beat-replays.ts'],outfile:out,bundle:true,platform:'node',format:'cjs',packages:'external',plugins:[{name:'routing-fixtures',setup(b){
 b.onLoad({filter:/media-operations-store\.ts$/},()=>({loader:'js',contents:`export async function mediaOperationsMode(){if(global.unavailable)throw Error('Paused or unavailable');return global.mode;}export const readHostedReplay=async()=>{global.hostReads++;return [8];};export const writeHostedReplay=async()=>{global.hostWrites++;return [9];};`}));
 b.onLoad({filter:/lib[\\/]prisma\.ts$/},()=>({loader:'js',contents:`export const prisma={growthEvent:{findUnique:async()=>{global.neonReads++;return {properties:{bins:[2]}}}}};`}));
 b.onLoad({filter:/beat-waveform\.ts$/},()=>({loader:'js',contents:'export const beatWaveform=async()=>null;'}));
 }}]});
 const {readReplayBins,writeReplayBins}=require(out);global.neonReads=0;global.hostReads=0;global.hostWrites=0;
 global.mode='legacy';assert.deepEqual(await readReplayBins('same-key'),[2]);assert.equal(global.neonReads,1);
 global.mode='hosted';assert.deepEqual(await readReplayBins('same-key'),[8],'Legacy cache must not leak across cutover');assert.equal(global.neonReads,1);assert.equal(global.hostReads,1);
 assert.deepEqual(await writeReplayBins('same-key','fixture',{},20),[9]);assert.equal(global.hostWrites,1);assert.deepEqual(await readReplayBins('same-key'),[9]);
 global.unavailable=true;await assert.rejects(readReplayBins('same-key'),/unavailable/);await assert.rejects(writeReplayBins('same-key','fixture',{},20),/unavailable/);assert.equal(global.neonReads,1,'Outage or copying phase cannot fall back to Neon');
 const gateOut=path.resolve('.cache/media-gate.cjs');await build({entryPoints:['lib/media-operations-store.ts'],outfile:gateOut,bundle:true,platform:'node',format:'cjs',packages:'external',plugins:[{name:'gate-fixtures',setup(b){b.onLoad({filter:/hostinger-operations\.ts$/},()=>({loader:'js',contents:'export const operationsConfigured=()=>global.configured;export const operationsRows=async()=>{if(global.storageFailure)throw Error("storage unavailable");return global.stateRows;};export const operationsPool=async()=>{};'}));}}]});
 const {mediaOperationsMode}=require(gateOut);global.configured=false;assert.equal(await mediaOperationsMode(),'legacy');global.configured=true;global.stateRows=[];assert.equal(await mediaOperationsMode(),'legacy');global.stateRows=[{value_json:'{"phase":"copying"}'}];await assert.rejects(mediaOperationsMode(),/paused/);global.stateRows=[{value_json:'{"phase":"ready"}'}];assert.equal(await mediaOperationsMode(),'hosted');global.stateRows=[{value_json:'bad JSON'}];await assert.rejects(mediaOperationsMode());global.storageFailure=true;await assert.rejects(mediaOperationsMode(),/unavailable/);
 console.log('PASS storage routing: legacy before activation, hosted reads/writes without Neon, isolated cache, migration pause, malformed state and outage fail closed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
