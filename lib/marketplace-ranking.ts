export type SoundSignal = {genre?:string|null;mood?:string|null;bpm?:number|null;keySignature?:string|null;weight?:number};
export type SoundCandidate = SoundSignal & {id:number;createdAt?:string|Date;producerId?:number};
export type SoundTaste = {genres:Record<string,number>;moods:Record<string,number>;keys:Record<string,number>;bpm:number|null;count:number};
const tokens=(text?:string|null)=>[...new Set((text||'').toLowerCase().split(/[,/|;]+/).map(x=>x.trim().replace(/hip[ -]?hop/g,'hip hop')).filter(Boolean))];
export function soundTaste(signals:SoundSignal[]):SoundTaste {
 const taste:SoundTaste={genres:{},moods:{},keys:{},bpm:null,count:signals.length};let bpm=0,weight=0;
 for(const signal of signals){const w=Math.max(0,Math.min(5,signal.weight??1));for(const [field,value] of [['genres',signal.genre],['moods',signal.mood],['keys',signal.keySignature]] as const)for(const token of tokens(value))taste[field][token]=(taste[field][token]||0)+w;if(signal.bpm&&signal.bpm>=30&&signal.bpm<=300){bpm+=signal.bpm*w;weight+=w;}}
 if(weight)taste.bpm=bpm/weight;return taste;
}
export function soundMatch(beat:SoundSignal,taste:SoundTaste) {
 const affinity=(map:Record<string,number>,value?:string|null)=>{const max=Math.max(1,...Object.values(map));return Math.max(0,...tokens(value).map(token=>(map[token]||0)/max));};
 const genre=affinity(taste.genres,beat.genre),mood=affinity(taste.moods,beat.mood),key=affinity(taste.keys,beat.keySignature);
 const distance=taste.bpm&&beat.bpm?Math.min(Math.abs(beat.bpm-taste.bpm),Math.abs(beat.bpm*2-taste.bpm),Math.abs(beat.bpm/2-taste.bpm)):null;
 const tempo=distance===null?0:Math.max(0,1-distance/35);
 return {score:genre*60+tempo*22+mood*12+key*6,reason:genre?'Matches your musical style':tempo>.65?'Close to your usual tempo':mood?'Fits your recent moods':null};
}
/** Traffic-based rate in paise, frozen at checkout. No seller performance promises. */
export function promotionDailyMinor(uniqueDailyAverage:number,impressions:number,clicks:number) {
 const traffic=Math.floor(Math.max(0,uniqueDailyAverage)/25);
 const engagement=impressions>=500?Math.min(5,Math.floor(Math.min(clicks,impressions)/impressions*100)):0;
 return Math.min(8000,4000+Math.min(40,traffic+engagement)*100);
}
/** At most one sponsored slot per five results; preserve explicit user filters and order. */
export function sponsoredOrder<T extends {id:number}>(organic:T[],sponsoredIds:Set<number>,seed:number) {
 const sponsored=organic.filter(item=>sponsoredIds.has(item.id));if(!sponsored.length)return organic;
 const rotated=[...sponsored.slice(seed%sponsored.length),...sponsored.slice(0,seed%sponsored.length)];
 const limit=organic.length>1?Math.max(1,Math.floor(organic.length/5)):0;if(!limit)return organic;
 const selected=rotated.slice(0,limit),ids=new Set(selected.map(item=>item.id)),rest=organic.filter(item=>!ids.has(item.id));
 for(let i=0;i<selected.length;i++)rest.splice(1+i*5,0,selected[i]);return rest;
}
