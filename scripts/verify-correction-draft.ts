import assert from 'node:assert/strict';
import { prisma } from '../lib/prisma';
import { getDetailedReleaseByUserId, saveDraftDistributionRelease } from '../lib/distribution-db';
import { updateArtistProfile } from '../lib/db';
async function main(){
assert.equal(new URL(process.env.DATABASE_URL!).hostname,'127.0.0.1');assert.equal(new URL(process.env.DATABASE_URL!).port,'55469');
const fixtureKey=Date.now();
const user=await prisma.user.create({data:{email:`correction-${fixtureKey}@example.test`,name:'Correction fixture',googleId:`correction-${fixtureKey}`}});
const card=await prisma.artistCard.create({data:{userId:user.id,artistName:'Fixture Artist',spotifyProfileUrl:'https://open.spotify.com/artist/7nQW2TLxs3otw6ZgYP6cjx',appleMusicProfileUrl:'https://music.apple.com/us/artist/fixture/123456',role:JSON.stringify({type:'producer',artistName:'Fixture Producer'})}});
const row=await prisma.release.create({data:{userId:user.id,title:'Original title',artistName:card.artistName,status:'CHANGES_REQUESTED',paymentStatus:'paid',upc:'1234567890123',genre:'Pop',releaseType:'single',releaseDate:new Date('2027-05-01'),correctionReason:'Retain the correction evidence',metadata:{direNote:{correctionIssues:['original evidence']},customEvidence:'keep'},tracks:{create:{title:'Original title',trackNumber:1,primaryArtist:card.artistName,isrc:'INABC2600001',audioUrl:'/api/assets/1/download',metadata:{artistProfileIds:[card.id],historicalEvidence:'keep',clientTrackId:'track-one'}}}}});
const original=await getDetailedReleaseByUserId(user.id,row.id);assert(original);
const metadata:any={artistName:card.artistName,releaseTitle:'Working title',trackName:'Working title',releaseType:'single',releaseDate:'2027-05-01',primaryGenre:'Pop',platforms:['Spotify'],tracks:[{trackTitle:'Working title',trackNumber:1,primaryArtist:card.artistName,audioUrl:'/api/assets/1/download',isrc:'DO-NOT-REPLACE',metadata:{clientTrackId:'track-one'},artistProfileIds:[card.id]}],upcCode:'DO-NOT-REPLACE'};
const saved=await saveDraftDistributionRelease({userId:user.id,draftReleaseId:row.id,saveMode:'correction',expectedUpdatedAt:original.draftVersion,metadata});
assert.equal(saved.status,'changes_requested');assert.equal(saved.paymentStatus,'paid');
const actual=await prisma.release.findUniqueOrThrow({where:{id:row.id},include:{tracks:true}});
assert.equal(actual.title,'Working title');assert.equal(actual.status,'CHANGES_REQUESTED');assert.equal(actual.upc,'1234567890123');assert.equal(actual.tracks[0].isrc,'INABC2600001');assert.equal(actual.correctionReason,row.correctionReason);assert.deepEqual((actual.metadata as any).direNote,{correctionIssues:['original evidence']});assert.equal((actual.metadata as any).customEvidence,'keep');assert.equal((actual.tracks[0].metadata as any).historicalEvidence,'keep');assert.equal(await prisma.distributionSubmissionAttempt.count({where:{releaseId:row.id}}),0);
await assert.rejects(saveDraftDistributionRelease({userId:user.id,draftReleaseId:row.id,saveMode:'correction',expectedUpdatedAt:original.draftVersion,metadata}),/updated elsewhere/);
await assert.rejects(saveDraftDistributionRelease({userId:user.id,draftReleaseId:row.id,metadata}),/no longer open/);
await assert.rejects(saveDraftDistributionRelease({userId:user.id+1000,draftReleaseId:row.id,saveMode:'correction',metadata}),/awaiting corrections/);
const changed=await updateArtistProfile(user.id,card.id,{spotifyUrl:'https://open.spotify.com/artist/0123456789ABCDEFGHIJKL',spotifyArtistId:'0123456789ABCDEFGHIJKL'},{profileLinksEdit:true});assert.equal(changed?.name,card.artistName);assert.equal(changed?.spotifyUrl,'https://open.spotify.com/artist/0123456789ABCDEFGHIJKL');assert.equal(changed?.appleUrl,card.appleMusicProfileUrl);assert.equal(changed?.isProducer,true);
const historical=await prisma.releaseArtistIdentity.findUniqueOrThrow({where:{releaseId_artistCardId:{releaseId:row.id,artistCardId:card.id}}});assert.equal(historical.spotifyUrl,card.spotifyProfileUrl);
await assert.rejects(updateArtistProfile(user.id,card.id,{spotifyUrl:card.spotifyProfileUrl!},{profileLinksEdit:true}),/30 days/);
await prisma.release.update({where:{id:row.id},data:{status:'LIVE'}});
await assert.rejects(saveDraftDistributionRelease({userId:user.id,draftReleaseId:row.id,saveMode:'correction',metadata}),/awaiting corrections/);
console.log('PASS real PostgreSQL: correction draft persists without resubmission; status, payment, identifiers and QC evidence preserved; stale/foreign/live writes rejected; Spotify-only edit preserves identity, other links, producer role and historical mappings; cooldown enforced.');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>prisma.$disconnect());
