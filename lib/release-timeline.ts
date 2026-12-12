export type ReleaseMilestone={id:string;label:string;date:string;detail:string};
export function validReleaseDate(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const date=new Date(`${value}T12:00:00Z`);return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;}
export function shiftReleaseDate(value:string,days:number){if(!validReleaseDate(value))throw Error('Choose a valid release date.');const date=new Date(`${value}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);}
export function releaseMilestones(target:string,services:readonly string[]):ReleaseMilestone[]{
 if(!validReleaseDate(target))return [];
 const stages=[{id:'rights',label:'Confirm rights & credits',offset:-42,detail:'Agree on collaborators, licences and any required source permissions.'},
 ...(services.includes('mixing')?[{id:'mix',label:'Hand off the final recordings',offset:-35,detail:'Confirm the engineer’s availability, delivery scope and revisions.'}]:[]),
 {id:'master',label:'Lock audio, artwork & metadata',offset:-28,detail:'Review the final master, artwork, artist names and credits.'},
 {id:'delivery',label:'Prepare release submission',offset:-21,detail:'Allow room for quality checks, corrections and store review.'},
 ...(services.includes('curation')?[{id:'curation',label:'Prepare curator submissions',offset:-14,detail:'Check whether each curator accepts upcoming releases or requires a live link.'}]:[]),
 {id:'campaign',label:'Prepare launch content',offset:-7,detail:'Finalize artwork, clips, captions and links that are available.'},
 {id:'launch',label:'Target release day',offset:0,detail:'Confirm live store links before sharing your release.'},
 {id:'followup',label:'Review the first week',offset:7,detail:'Review feedback and available analytics, then plan your next content.'}];
 return stages.map(({offset,...stage})=>({...stage,date:shiftReleaseDate(target,offset)}));
}
const escapeCalendar=(value:string)=>value.replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
export function releaseCalendar(target:string,services:readonly string[]){
 const milestones=releaseMilestones(target,services);if(!milestones.length)throw Error('Choose a valid release date.');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//HYMN//Release Planner//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'],stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
 for(const milestone of milestones)lines.push('BEGIN:VEVENT',`UID:${target}-${milestone.id}@hymnmusic.fun`,`DTSTAMP:${stamp}`,`DTSTART;VALUE=DATE:${milestone.date.replaceAll('-','')}`,`DTEND;VALUE=DATE:${shiftReleaseDate(milestone.date,1).replaceAll('-','')}`,`SUMMARY:${escapeCalendar(`HYMN: ${milestone.label}`)}`,`DESCRIPTION:${escapeCalendar(`${milestone.detail} Suggested planning date only; approvals and service turnaround apply.`)}`,'END:VEVENT');
 lines.push('END:VCALENDAR');
 // RFC 5545 folds at 75 octets; UTF-8 characters must stay intact.
 return lines.flatMap(line=>{const folded:string[]=[];let current='';for(const char of line){if(new TextEncoder().encode(current+char).length>75){folded.push(current);current=' ';}current+=char;}folded.push(current);return folded;}).join('\r\n')+'\r\n';
}
