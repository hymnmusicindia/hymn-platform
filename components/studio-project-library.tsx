'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AudioLines, CalendarDays, Headphones, Search } from 'lucide-react';
import { WorkspaceEmptyState } from './workspace-empty-state';
import s from './studio-project-library.module.css';

export type StudioProjectSummary = { publicId: string; projectTitle: string; status: string; updatedAt: string; engineerName: string; deliveryCount: number; serviceType?: string; deliveryDueAt?: string | null; activeRevisionCount?: number };
const closed = new Set(['COMPLETED','CANCELLED','REFUNDED','EXPIRED']);
const attention = new Set(['DRAFT','AWAITING_PAYMENT','AWAITING_SOURCE_FILES','DELIVERED','REVISION_PAYMENT_REQUIRED']);
const labels: Record<string,string> = { DRAFT:'Draft', AWAITING_PAYMENT:'Payment needed', PAID:'Payment received', AWAITING_ENGINEER_ACCEPTANCE:'Awaiting engineer', ACCEPTED:'Accepted', AWAITING_SOURCE_FILES:'Source files needed', IN_PROGRESS:'In progress', DELIVERED:'Ready to review', REVISION_PAYMENT_REQUIRED:'Revision payment needed', REVISION_REQUESTED:'Revision in progress', CUSTOMER_APPROVED:'Approved', COMPLETED:'Completed', CANCELLED:'Cancelled', REFUND_PENDING:'Refund pending', REFUNDED:'Refunded', DISPUTED:'Under review', EXPIRED:'Expired' };
const date = (value: string) => new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
function nextAction(status:string) { return status === 'DRAFT' ? 'Continue project' : status.includes('PAYMENT') ? 'Review payment' : status === 'AWAITING_SOURCE_FILES' ? 'Upload source files' : status === 'DELIVERED' ? 'Review delivery' : closed.has(status) ? 'View project' : 'Open workspace'; }

export function StudioProjectList({projects}: {projects:StudioProjectSummary[]}) {
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('all');
  const counts={all:projects.length,active:projects.filter(p=>!closed.has(p.status)).length,attention:projects.filter(p=>attention.has(p.status)).length,completed:projects.filter(p=>closed.has(p.status)).length};
  const visible=useMemo(()=>projects.filter(p=>(filter==='all'||filter==='active'&&!closed.has(p.status)||filter==='attention'&&attention.has(p.status)||filter==='completed'&&closed.has(p.status))&&`${p.projectTitle} ${p.engineerName} ${labels[p.status]||p.status}`.toLowerCase().includes(query.toLowerCase().trim())).sort((a,b)=>new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime()),[projects,filter,query]);
  if(!projects.length)return <WorkspaceEmptyState title="No projects yet." description="Find an engineer and take your recording from first mix to final master." actions={<><Link className={s.primary} href="/studio?view=engineers">Find an engineer</Link><Link href="/studio/readiness">Check your recording</Link></>}><ol className={s.preparation}><li>Choose your engineer</li><li>Share your recordings</li><li>Review your master</li></ol></WorkspaceEmptyState>;
  return <div className={s.library}>
    <div className={s.toolbar}><nav aria-label="Project status">{(['all','active','attention','completed'] as const).map(key=><button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{key==='all'?'All projects':key==='attention'?'Needs you':key==='completed'?'Closed':'Active'}<span>{counts[key]}</span></button>)}</nav><label className={s.search}><Search size={16}/><input aria-label="Search projects" placeholder="Search projects or engineers" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    <p className={s.count} role="status">{visible.length} {visible.length===1?'project':'projects'}{filter==='attention'?' awaiting your action':''}</p>
    <div className={s.grid}>{visible.map(project=><article className={s.card} key={project.publicId}>
      <div className={s.projectVisual} aria-hidden="true"><span><Headphones size={32}/></span><div>{[12,24,18,34,26,42,32,20,28,38,22,14].map((height,i)=><i key={i} style={{height}}/>)}</div></div>
      <div className={s.cardBody}><span className={s.status} data-attention={attention.has(project.status)}>{labels[project.status]||project.status.replaceAll('_',' ').toLowerCase()}</span><h2>{project.projectTitle}</h2><p>{project.engineerName}</p><dl><div><dt>Service</dt><dd>{(project.serviceType||'Mixing & mastering').replaceAll('_',' ').toLowerCase()}</dd></div><div><dt><AudioLines size={14}/>Deliveries</dt><dd>{project.deliveryCount}{project.activeRevisionCount ? ` · ${project.activeRevisionCount} revisions` : ''}</dd></div>{project.deliveryDueAt&&<div><dt><CalendarDays size={14}/>Due</dt><dd>{date(project.deliveryDueAt)}</dd></div>}</dl><footer><small>Updated {date(project.updatedAt)}</small><Link href={`/studio/orders/${project.publicId}`} aria-label={`${nextAction(project.status)}: ${project.projectTitle}`}>{nextAction(project.status)}</Link></footer></div>
    </article>)}</div>
    {!visible.length&&<WorkspaceEmptyState kind="search" title="No matching projects" description="Try another name or show all project statuses." actions={<button className={s.primary} type="button" onClick={()=>{setFilter('all');setQuery('');}}>Reset filters</button>}/>}
  </div>;
}
