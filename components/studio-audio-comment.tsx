'use client';
import { audioCommentParts, type StudioAudioReference } from '@/lib/studio-audio-references';
export function StudioAudioComment({body,files,onSeek}:{body:string;files:StudioAudioReference[];onSeek:(assetId:string,seconds:number)=>void}){
  return <>{audioCommentParts(body,files).map((part,index)=>part.assetId!==undefined&&part.seconds!==undefined?<button key={index} type="button" className="studio-audio-timestamp" aria-label={`Seek to ${part.text}`} onClick={()=>onSeek(part.assetId!,part.seconds!)}>{part.text}</button>:<span key={index}>{part.text}</span>)}</>;
}
