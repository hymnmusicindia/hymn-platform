import 'server-only';
import { prisma } from './prisma';
import { listeningSummary, readJourneyProfile } from './artist-journey';
import { meaningfulListen } from './artist-journey-policy';
import { soundTaste, soundMatch, type SoundSignal } from './marketplace-ranking';
export async function discoveryTaste(userId?:number){
 if(!userId)return soundTaste([]);
 const [releases,purchases,profile]=await Promise.all([
  prisma.release.findMany({where:{userId,archivedAt:null},select:{genre:true,bpm:true},orderBy:{updatedAt:'desc'},take:30}),
  prisma.beatPurchase.findMany({where:{userId,hasAccess:true},select:{beat:{select:{genre:true,bpm:true,mood:true,keySignature:true}}},orderBy:{purchasedAt:'desc'},take:30}),readJourneyProfile(userId)
 ]);
 const signals:SoundSignal[]=[...releases.map(row=>({genre:row.genre,bpm:row.bpm,weight:3})),...purchases.map(row=>({...row.beat,weight:2}))];
 if(profile.analytics){const listens=await listeningSummary(userId);signals.push(...listens.filter(meaningfulListen).map(row=>({genre:row.genre,bpm:row.bpm,weight:1})));}
 return soundTaste(signals);
}
export async function beatDiscovery(beats:{id:number;genre:string;bpm:number;mood:string;keySignature?:string}[],userId?:number){
 const taste=await discoveryTaste(userId);return {personalized:taste.count>0,scores:Object.fromEntries(beats.map(beat=>[beat.id,soundMatch(beat,taste)]))};
}
