const assert=require('node:assert/strict'),path=require('node:path'),{build}=require('esbuild');
async function main(){
 process.env.HYMN_MEDIA_MIGRATION_TEST='true';const out=path.resolve('.cache/media-migration-test.cjs');
 await build({entryPoints:['scripts/migrate-hostinger-media-operations.ts'],outfile:out,bundle:true,platform:'node',format:'cjs',packages:'external',plugins:[{name:'migration-fixtures',setup(b){
 b.onResolve({filter:/^node:timers\/promises$/},()=>({path:'timer',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',contents:'export const setTimeout=async()=>{};'}));
 b.onLoad({filter:/lib[\\/]prisma\.ts$/},()=>({loader:'js',contents:'export const prisma=new Proxy({}, {get:(_,key)=>global.db[key]});'}));
 b.onLoad({filter:/hostinger-operations\.ts$/},()=>({loader:'js',contents:'export const operationsConfigured=()=>true;export const operationsPool=async()=>global.pool;export const operationsRows=async(sql,params)=>global.rows(sql,params);'}));
 }}]});
 const {migrateHostingerMediaOperations}=require(out);let state,replays,observations,copies,corrupt,changed,busy;
 function reset(){state=null;replays=new Map();observations=new Map();copies=0;corrupt=false;changed=false;busy=false;
 const replay={id:'r1',key:'beat-replay:fixture',properties:{bins:[0,3]}};const audit={id:17,entityId:'2',action:'SPOTIFY_PLAYLIST_OBSERVATION',metadata:{at:'2027-01-01T00:00:00Z',followers:0,tracks:null,status:'AVAILABLE'},createdAt:new Date('2027-01-01T00:00:00Z')};
 global.db={growthEvent:{findMany:async args=>args.where.id.gt?[]: [replay],count:async()=>changed?2:1},auditLog:{findMany:async args=>args.where.id.gt?[]:[audit],count:async()=>1}};
 global.rows=async(sql,params=[])=>{
 if(sql.includes('hymn_operations_state'))return state?[{value_json:JSON.stringify(state)}]:[];
 if(sql.includes('COUNT(*)'))return [{n:sql.includes('hymn_replay')?replays.size:observations.size}];
 if(sql.includes('hymn_replay_profiles'))return [{value_json:corrupt?'{}':replays.get(params[0])}];
 return [observations.get(params[0])];};
 global.pool={getConnection:async()=>({query:async sql=>sql.includes('GET_LOCK')?[[{claimed:busy?0:1}]]:[[]],release(){}}),execute:async(sql,p)=>{
 if(sql.includes('hymn_operations_state')){state=JSON.parse(sql.startsWith('UPDATE')?p[0]:p[1]);return [{}];}
 copies++;if(sql.includes('hymn_replay_profiles'))replays.set(p[0],p[1]);else observations.set(p[0],{listing_id:p[1],action:p[2],value_json:p[3],created_at:p[4]});return [{}];}};
 }
 reset();await migrateHostingerMediaOperations();assert.equal(state.phase,'ready');assert.equal(state.replays,1);assert.equal(state.observations,1);const writes=copies;await migrateHostingerMediaOperations();assert.equal(copies,writes,'Rerunning an active migration must never overwrite new observations');
 reset();corrupt=true;await assert.rejects(migrateHostingerMediaOperations(),/Replay copy did not match/);assert.equal(state.phase,'copying');corrupt=false;await migrateHostingerMediaOperations();assert.equal(state.phase,'ready','A verified resume must finish without duplicating copied keys');assert.equal(replays.size,1);
 reset();changed=true;await assert.rejects(migrateHostingerMediaOperations(),/Source changed/);assert.equal(state.phase,'copying');
 reset();busy=true;await assert.rejects(migrateHostingerMediaOperations(),/Another copy/);assert.equal(state,null);assert.equal(copies,0);
 console.log('PASS migration: exact copy, verified activation, corruption prevents activation, resumable failure, source-change detection, exclusive migration lease and rerun does not overwrite live data.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
