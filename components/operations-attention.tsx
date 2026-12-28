'use client';
import {useCallback,useEffect,useState} from 'react';
import {ArrowUpRight,Clock3,RefreshCw} from 'lucide-react';
import type {AttentionItem} from '@/lib/operations-attention';
import {WorkspaceRecords} from './workspace-records';
import {displayDateTime} from '@/lib/display-date-time';
import s from './operations-attention.module.css';
type Snapshot={items:AttentionItem[];unavailable:string[];generatedAt:string;bounded:boolean};
export function OperationsAttention({kind='admin',workspace}:{kind?:'admin'|'team';workspace?:string}){
 const[data,setData]=useState<Snapshot|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[waiting,setWaiting]=useState('HYMN'),[lane,setLane]=useState('all'),[bucket,setBucket]=useState('all');
 const endpoint=`/api/${kind}/attention${workspace?`?workspace=${encodeURIComponent(workspace)}`:''}`;
 const load=useCallback(async(signal?:AbortSignal)=>{setLoading(true);try{const response=await fetch(endpoint,{cache:'no-store',signal});const body=await response.json();if(!response.ok)throw Error(body.error||'Work queue unavailable.');if(!Array.isArray(body.items))throw Error('Work queue returned an incomplete snapshot.');setData(body);setError('');}catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:'Work queue unavailable.');}finally{if(!signal?.aborted)setLoading(false);}},[endpoint]);
 useEffect(()=>{const controller=new AbortController();void load(controller.signal);const timer=setInterval(()=>{if(!document.hidden)void load(controller.signal);},60000);return()=>{controller.abort();clearInterval(timer);};},[load]);
 const now=Date.now(),items=data?.items||[],overdue=(r:AttentionItem)=>Boolean(r.dueAt&&Date.parse(r.dueAt)<now),stale=(r:AttentionItem)=>now-Date.parse(r.updatedAt)>72*3600000;
 const rows=items.filter(r=>(waiting==='all'||r.waitingOn===waiting)&&(lane==='all'||r.lane===lane)&&(bucket==='all'||bucket==='overdue'&&overdue(r)||bucket==='unassigned'&&!r.owner||bucket==='stale'&&stale(r)));
 return <section className={s.root} aria-label="Operational attention queue"><header className={s.heading}><div><span className={s.eyebrow}>{kind==='admin'?'HYMN ADMIN OS':'HYMN TEAM OS'}</span><h1>{kind==='admin'?'Needs attention.':'Your next actions.'}</h1><p>Ownership, waiting time and the next step. Connected to the original record.</p></div><button onClick={()=>void load()} disabled={loading} className="btn-outline"><RefreshCw size={14}/>{loading?'Updating…':'Refresh'}</button></header>
 <div className={s.metrics}>{[['all','In this snapshot',items.length],['overdue','Past target / due',items.filter(overdue).length],['unassigned','Owner not recorded',items.filter(r=>!r.owner).length],['stale','No update in 72h',items.filter(stale).length]].map(([key,label,count])=><button key={String(key)} aria-pressed={bucket===key} onClick={()=>setBucket(String(key))}><span>{label}</span><strong>{count}</strong><ArrowUpRight size={14}/></button>)}</div>
 {error&&<p className={s.error} role="alert">{error} {data?'Your previous snapshot is retained.':''}<button onClick={()=>void load()}>Retry</button></p>}
 {!!data?.unavailable.length&&<p role="status" className={s.error}>Some queues could not load: {data.unavailable.join(', ')}. Other queues remain available.</p>}
 <div className={s.filters}><label>Waiting on<select aria-label="Waiting on" value={waiting} onChange={e=>setWaiting(e.target.value)}><option value="all">Everyone</option><option value="HYMN">HYMN</option><option value="Customer">Customer</option><option value="Partner">Partner</option></select></label><label>Workstream<select aria-label="Workstream" value={lane} onChange={e=>setLane(e.target.value)}><option value="all">All workstreams</option>{[...new Set(items.map(r=>r.lane))].sort().map(v=><option key={v}>{v}</option>)}</select></label><p><Clock3 size={13}/>{data?`Updated ${displayDateTime(data.generatedAt)}`:'Loading source records…'}</p></div>
 <WorkspaceRecords rows={rows} rowKey={r=>r.id} noun="attention records" viewKey={`${kind}-attention-${workspace||'platform'}`} searchText={r=>`${r.title} ${r.status} ${r.owner||'unassigned'} ${r.lane} ${r.nextAction}`} exportable columns={[
  {key:'title',label:'Work item',primary:true,value:r=>r.title,render:r=><><strong>{r.title}</strong><small>{r.lane} · {r.status.toLowerCase().replaceAll('_',' ')}</small></>},
  {key:'owner',label:'Owner / waiting',value:r=>r.owner||'',render:r=><><strong>{r.owner||'Not recorded'}</strong><small>Waiting on {r.waitingOn}</small></>},
  {key:'due',label:'Target / due',value:r=>r.dueAt||'',render:r=><span data-overdue={overdue(r)||undefined}>{r.dueAt?displayDateTime(r.dueAt):'No target recorded'}</span>},
  {key:'next',label:'Next action',value:r=>r.nextAction,render:r=><a className={s.recordLink} href={r.href}>{r.nextAction}<ArrowUpRight size={13}/></a>},
 ]}/>
 <p className={s.footnote}>A bounded snapshot of open source records, not a platform-wide total. Release dates are release targets; task and project dates are recorded due dates. “Owner not recorded” does not establish that no assignment exists elsewhere.</p>
 </section>;
}
