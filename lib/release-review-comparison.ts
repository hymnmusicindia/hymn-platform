/** Business-field comparisons only: never show credentials or signed delivery links. */
export type ReviewChange={key:string;label:string;before:string|null;after:string|null;kind:'added'|'removed'|'changed'};
const excluded=/^(pin|client_id|idempotency_key|token|secret|authorization|password|signature)$/i;
const labels:Record<string,string>={albumname:'Release title',trackReleaseDate:'Release date',releasePreviouslyReleased:'Previously released',albumGenre:'Genre',albumSubgenre:'Subgenre',albumLanguage:'Language',albumMood:'Mood',labelName:'Label',contenttype:'Content rights',cover_art_url:'Artwork',audio_url:'Audio recording',license_receipt_url:'Licence / rights evidence',suno_receipt_url:'AI receipt',trackName:'Title',trackLanguage:'Language',trackGenre:'Genre',trackSubgenre:'Subgenre',explicitLyrics:'Explicit lyrics',artists:'Artists',featuring_artists:'Featured artists',songwriters:'Songwriters',composers:'Composers',contributors:'Contributors',producers:'Producers',name:'Name',role:'Role',youtubeContentID:'YouTube Content ID',spotify_url:'Spotify profile',apple_url:'Apple Music profile',instagram_url:'Instagram profile',youtube_url:'YouTube profile',owner_email:'Owner email',cLine:'Copyright owner',pLine:'Recording owner',typeOfRelease:'Release type',upc:'UPC',upc_code:'UPC',isrc:'ISRC'};
export function reviewValue(value:unknown):string|null {
  if(value===null||value===undefined||value==='')return null;
  if(typeof value==='string') {
    const asset=value.match(/\/(?:distribution-assets|assets)\/(\d+)(?:\/|$)/);
    if(asset)return `HYMN file #${asset[1]}`;
    if(/^https?:\/\//i.test(value))try{const u=new URL(value);u.username='';u.password='';u.hash='';for(const key of [...u.searchParams.keys()])if(/token|sig|credential|key|expires|authorization/i.test(key))u.searchParams.delete(key);return u.toString();}catch{return '[Invalid link]';}
    return value.trim();
  }
  return String(value);
}
function flatten(value:unknown,path:string[]=[],out=new Map<string,string|null>()) {
  if(Array.isArray(value)){if(!value.length)out.set(path.join('.'),null);value.forEach((item,i)=>flatten(item,[...path,String(i)],out));}
  else if(value&&typeof value==='object'){for(const [key,item]of Object.entries(value))if(!excluded.test(key))flatten(item,[...path,key],out);}
  else out.set(path.join('.'),reviewValue(value));
  return out;
}
export function reviewFieldLabel(path:string){return path.split('.').map((part,i,parts)=>/^\d+$/.test(part)?`${parts[i-1]==='tracks'?'Track':'Entry'} ${Number(part)+1}`:part==='tracks'?'':labels[part]||part.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ')).filter(Boolean).join(' · ');}
export function releaseReviewChanges(before:unknown,after:unknown):ReviewChange[]{
  const old=flatten(before),next=flatten(after);
  return [...new Set([...old.keys(),...next.keys()])].sort().flatMap(key=>{
    const a=old.get(key)??null,b=next.get(key)??null;
    return a===b?[]:[{key,label:reviewFieldLabel(key),before:a,after:b,kind:a===null?'added' as const:b===null?'removed' as const:'changed' as const}];
  });
}
