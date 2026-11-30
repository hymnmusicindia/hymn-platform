'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { RecordRelation } from '@/lib/admin-record-context';
import styles from './record-relationships.module.css';
function RelationList({nodes}:{nodes:RecordRelation[]}){return <ul>{nodes.map(node=><li key={node.id}>{node.href?<Link href={node.href}>{node.label}</Link>:<strong>{node.label}</strong>}{node.detail&&<p>{node.detail}</p>}{node.children&&(node.children.length?<RelationList nodes={node.children}/>:<small>No linked records in this authorized scope.</small>)}</li>)}</ul>;}
export function RecordRelationships({kind,id}:{kind:'release'|'project'|'user';id:number|string}){
  const [open,setOpen]=useState(false),[data,setData]=useState<{title:string;nodes:RecordRelation[]}|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{if(!open)return;const abort=new AbortController();setData(null);setError('');fetch(`/api/admin/record-context?kind=${kind}&id=${encodeURIComponent(id)}`,{cache:'no-store',signal:abort.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);return body;}).then(setData).catch(cause=>{if(!abort.signal.aborted)setError(cause.message||'Relationships could not load.');});return()=>abort.abort();},[kind,id,open,retry]);
  return <details className={styles.context} onToggle={event=>setOpen(event.currentTarget.open)}><summary>Record relationships &amp; assigned work</summary>{open&&<div className={styles.body}><p>Linked records and dependencies from existing data. Every destination checks its own permissions.</p>{error?<p role="alert">{error}<button type="button" onClick={()=>setRetry(value=>value+1)}>Retry</button></p>:data?<><h3>{data.title}</h3><RelationList nodes={data.nodes}/><button type="button" onClick={()=>setRetry(value=>value+1)}>Refresh relationships</button></>:<p role="status">Loading authorized relationships...</p>}</div>}</details>;
}
