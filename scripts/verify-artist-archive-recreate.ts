import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { prisma } from '../lib/prisma';
import { archiveArtistProfile,createArtistProfile,getOrCreateArtistCard,listArtistProfilesByUser } from '../lib/db';
async function main(){
 assert.equal(new URL(process.env.DATABASE_URL!).hostname,'127.0.0.1');assert.equal(new URL(process.env.DATABASE_URL!).port,'55449');
 await prisma.$executeRawUnsafe(await readFile('prisma/migrations/20261213010000_artist_active_name_unique/migration.sql','utf8'));
 const key=Date.now(),user=await prisma.user.create({data:{name:'Artist archive fixture',email:`archive-${key}@example.test`,googleId:`archive-${key}`}});
 const old=await prisma.artistCard.create({data:{userId:user.id,artistName:'Verve',spotifyProfileUrl:'https://open.spotify.com/artist/0123456789ABCDEFGHIJKL',instagramUrl:'https://www.instagram.com/vervemusic_/'}});
 const release=await prisma.release.create({data:{userId:user.id,artistProfileId:old.id,title:'Historical recording',artistName:'Verve',status:'CHANGES_REQUESTED',paymentStatus:'paid',genre:'Pop',releaseDate:new Date('2027-04-01'),releaseType:'single',metadata:{historical:true},tracks:{create:{title:'Historical recording',trackNumber:1,primaryArtist:'Verve',metadata:{artistProfileIds:[old.id]}}}}});
 const before=await prisma.release.findUniqueOrThrow({where:{id:release.id},include:{tracks:true}});
 assert(await archiveArtistProfile(user.id,old.id));
 const input={userId:user.id,name:'Verve',isLinked:false,instagramUrl:'https://www.instagram.com/vervemusic_/'};
 const state=globalThis as any;state.archiveUser=user;state.archiveCreate=createArtistProfile;state.archiveList=listArtistProfilesByUser;
 await mkdir('.cache/artist-archive-api',{recursive:true});
 const mocks:Record<string,string>={
  '@/lib/access':`import{NextResponse}from'next/server';export const requireUser=async()=>globalThis.archiveUser?{user:globalThis.archiveUser}:{error:NextResponse.json({error:'Sign in required'},{status:401})};`,
  '@/lib/db':`export const createArtistProfile=(...args)=>globalThis.archiveCreate(...args);export const listArtistProfilesByUser=(...args)=>globalThis.archiveList(...args);`,
  '@/lib/entitlements':`export const getUserEntitlements=async id=>{const cards=await globalThis.archiveList(id);return{artistProfilesUsed:cards.length,artistProfileLimit:21,canCreateArtistProfile:cards.length<21}};`,
  '@/lib/contributor-identity':`export const ensureClaimedContributorParty=async()=>{throw Error('Unexpected producer creation')};`,
  '@/lib/prisma':`export const prisma={};`,
  '@/lib/spotify-artist-photos':`export const refreshSpotifyArtistPhoto=async()=>{throw Error('No Spotify profile was supplied')};`,
  '@/lib/artist-hub':`export const findHubIdentity=async()=>null;export const publicHubCard=value=>value;`,
 };
 await build({entryPoints:['app/api/artists/route.ts'],outfile:'.cache/artist-archive-api/route.cjs',bundle:true,platform:'node',format:'cjs',packages:'external',plugins:[{name:'boundary',setup(b){b.onResolve({filter:/^@\/lib\/(access|db|entitlements|contributor-identity|prisma|spotify-artist-photos|artist-hub)$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],resolveDir:process.cwd()}));}}]});
 const route=await import('../.cache/artist-archive-api/route.cjs');
 const request=()=>new Request('http://fixture/api/artists',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Verve',hasLiveMusic:false,instagramUrl:input.instagramUrl})});
 const response=await route.POST(request());assert.equal(response.status,201);const created=(await response.json()).profile;assert.notEqual(created.id,old.id);assert.equal(created.name,'Verve');assert.equal(created.spotifyUrl,null);assert.equal(created.instagramUrl,input.instagramUrl);
 const duplicateResponse=await route.POST(request());assert.equal(duplicateResponse.status,409);assert.match((await duplicateResponse.json()).error,/existing artist (?:profile|card)/);
 state.archiveUser=null;assert.equal((await route.POST(request())).status,401);state.archiveUser=user;
 const historical=await prisma.artistCard.findUniqueOrThrow({where:{id:old.id}});assert(historical.archivedAt);assert.equal(historical.artistName,'Verve');assert.equal(historical.spotifyProfileUrl,old.spotifyProfileUrl);
 assert.deepEqual(await prisma.release.findUniqueOrThrow({where:{id:release.id},include:{tracks:true}}),before,'Recreation must leave old recording metadata and artist references unchanged.');
 assert.equal((await getOrCreateArtistCard(user.id,'Verve'))?.id,created.id,'Name lookup selects the active replacement, not the archived card.');
 await assert.rejects(createArtistProfile(input),error=>error instanceof Error&&/already saved/.test(error.message)&&(error as any).status===409);
 await assert.rejects(prisma.artistCard.create({data:{userId:user.id,artistName:'Verve'}}),(error:any)=>error.code==='P2002','Database also rejects raw active duplicates.');
 const concurrent=await Promise.allSettled([createArtistProfile({...input,name:'Concurrent Artist'}),createArtistProfile({...input,name:'Concurrent Artist'})]);assert.equal(concurrent.filter(result=>result.status==='fulfilled').length,1);assert.equal(concurrent.filter(result=>result.status==='rejected').length,1);
 assert(await archiveArtistProfile(user.id,created.id));const again=await getOrCreateArtistCard(user.id,'Verve');assert(again);assert.notEqual(again.id,old.id);assert.notEqual(again.id,created.id);assert.equal((await listArtistProfilesByUser(user.id)).filter(card=>card.name==='Verve').length,1);
 console.log('PASS real PostgreSQL: archived Verve name can be recreated; old card and historical releases unchanged; name lookup selects active replacement; duplicate and concurrent active profiles rejected; repeated archival/recreation works.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
