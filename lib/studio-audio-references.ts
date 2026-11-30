import type { StudioWorkspaceView } from './studio-workspace-view';
export type StudioAudioReference={id:string;name:string;version:number};
export function studioAudioReferences(workspace:Pick<StudioWorkspaceView,'deliveries'|'files'>):StudioAudioReference[]{
  const deliveries=workspace.deliveries.flatMap(delivery=>delivery.files.filter(file=>file.mimeType.startsWith('audio/')).map(file=>({id:String(file.assetId),name:`Delivery v${delivery.version}: ${file.name}`,version:delivery.version})));
  const sources=workspace.files.filter(file=>file.category==='SOURCE'&&file.mimeType.startsWith('audio/')).map(file=>({id:String(file.assetId),name:`Source: ${file.name}`,version:0}));
  return [...deliveries,...sources].filter((file,index,all)=>all.findIndex(item=>item.id===file.id)===index);
}
export type AudioTextPart={text:string;assetId?:string;seconds?:number};
/** Only exact references to files in this authorized workspace become seek controls. */
export function audioCommentParts(body:string,files:StudioAudioReference[]):AudioTextPart[]{
  const result:AudioTextPart[]=[];let position=0;
  for(const match of body.matchAll(/\[([^\]\n]{1,400}) at (\d{1,3}):([0-5]\d)\]/g)){
    if(match.index!>position)result.push({text:body.slice(position,match.index)});
    const matches=files.filter(item=>item.name===match[1]);
    const file=matches.length===1?matches[0]:undefined;
    result.push({text:match[0],...(file?{assetId:file.id,seconds:Number(match[2])*60+Number(match[3])}:{})});
    position=match.index!+match[0].length;
  }
  if(position<body.length)result.push({text:body.slice(position)});
  return result;
}
