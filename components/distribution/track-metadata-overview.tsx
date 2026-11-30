'use client';
import { useState } from 'react';
import styles from './track-metadata-overview.module.css';
type Row={id:string;title:string;language:string;isrc:string;audio:boolean;writers:number;composers:number;producers:number;issue:string|null;explicit:boolean};
export function TrackMetadataOverview({rows,onOpen}:{rows:Row[];onOpen:(index:number)=>void}) {
  const [needsWork,setNeedsWork]=useState(false);
  if(rows.length<2)return null;
  const visible=rows.map((row,index)=>({row,index})).filter(({row})=>!needsWork||row.issue);
  return <details className={styles.overview}><summary>Compare metadata across {rows.length} tracks</summary><p>Compare the fields already in your draft. Required corrections use the same form validation as each track. Store approval and audio QC happen separately.</p><label className={styles.filter}><input type="checkbox" checked={needsWork} onChange={event=>setNeedsWork(event.target.checked)}/>Only tracks with required corrections</label><div className={styles.scroll}><table><thead><tr><th scope="col">Track</th><th scope="col">Audio</th><th scope="col">Credits supplied</th><th scope="col">Title language / explicit</th><th scope="col">Existing ISRC</th><th scope="col">Next step</th></tr></thead><tbody>{visible.map(({row,index})=><tr key={row.id}><th scope="row">{index+1}. {row.title||'Untitled track'}</th><td>{row.audio?'Uploaded':'Required'}</td><td>{row.writers} writers / {row.composers} composers / {row.producers} producers</td><td>{row.language||'Not provided'} / {row.explicit?'Explicit':'Not explicit'}</td><td>{row.isrc||'Not supplied'}</td><td><button type="button" onClick={()=>onOpen(index)}>{row.issue||'Open track details'}</button></td></tr>)}</tbody></table></div>{!visible.length&&<p>No tracks match this filter.</p>}<small>This view never copies rights, identifiers or credits between tracks.</small></details>;
}
