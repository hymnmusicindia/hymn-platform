export type ReviewEvent={releaseId:number;newStatus:string;createdAt:Date};
export function reviewPerformance(events:ReviewEvent[]){
 const starts=new Map<number,number>(),durations:number[]=[],days=new Map<string,{date:string;approved:number;corrections:number;rejected:number}>();
 let decisions=0,correctionRounds=0;
 for(const event of [...events].sort((a,b)=>a.createdAt.getTime()-b.createdAt.getTime())){
  if(event.newStatus==='UNDER_REVIEW'&&!starts.has(event.releaseId))starts.set(event.releaseId,event.createdAt.getTime());
  if(!['APPROVED','CHANGES_REQUESTED','REJECTED'].includes(event.newStatus))continue;
  decisions++;if(event.newStatus==='CHANGES_REQUESTED')correctionRounds++;
  const date=event.createdAt.toISOString().slice(0,10),day=days.get(date)||{date,approved:0,corrections:0,rejected:0};
  day[event.newStatus==='APPROVED'?'approved':event.newStatus==='CHANGES_REQUESTED'?'corrections':'rejected']++;days.set(date,day);
  const start=starts.get(event.releaseId);if(start!==undefined&&event.createdAt.getTime()>=start)durations.push((event.createdAt.getTime()-start)/3600000);starts.delete(event.releaseId);
 }
 durations.sort((a,b)=>a-b);const percentile=(p:number)=>durations.length?durations[Math.max(0,Math.ceil(durations.length*p)-1)]:null;
 return {decisions,correctionRounds,measuredReviews:durations.length,medianReviewHours:percentile(.5),p90ReviewHours:percentile(.9),daily:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date))};
}
