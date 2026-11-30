'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { calendarDays, dayKey, type CareerEvent, type PersonalWorkspace as WorkspaceData } from '@/lib/personal-workspace-policy';
import {WorkspaceBookmarks} from './workspace-bookmarks';
import { RecordDrawer } from './record-drawer';
import styles from './personal-workspace.module.css';

export function PersonalWorkspace({ calendar = false }: { calendar?: boolean }) {
  const [anchor, setAnchor] = useState(new Date().toISOString().slice(0,10)), [view,setView] = useState<'month'|'week'|'agenda'>('agenda');
  const [data,setData] = useState<WorkspaceData|null>(null), [error,setError] = useState(''), [retry,setRetry] = useState(0), [selected,setSelected] = useState<CareerEvent|null>(null);
  const [kind,setKind] = useState('all');
  useEffect(() => {
    if (!calendar) return;
    const query = new URLSearchParams(location.search), date = query.get('date'), mode = query.get('view');
    if (date && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date) && Number.isFinite(Date.parse(date+'T12:00:00Z'))&&new Date(date+'T12:00:00Z').toISOString().slice(0,10)===date) setAnchor(date);
    if (['month','week','agenda'].includes(mode || '')) setView(mode as typeof view);

  }, [calendar]);
  useEffect(()=>{if(!calendar)return;const pop=()=>{const query=new URLSearchParams(location.search);setSelected(data?.events.find(event=>event.id===query.get('event'))||null);};window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop);},[calendar,data]);
  const month = anchor.slice(0,7);
  useEffect(() => {
    const abort = new AbortController(); setData(null); setError('');
    fetch(`/api/personal-workspace?month=${month}`,{cache:'no-store',signal:abort.signal}).then(async response => {const body=await response.json();if(!response.ok)throw Error(body.error);return body;}).then(body => { setData(body); const id = new URLSearchParams(location.search).get('event'); if(calendar && id) setSelected(body.events.find((event:CareerEvent)=>event.id===id)||null); }).catch(cause => {if(!abort.signal.aborted)setError(cause.message||'Could not load your activity.');});
    return () => abort.abort();
  }, [month,retry,calendar]);
  function navigate(date:string,mode=view) { setAnchor(date);setView(mode);setSelected(null);const url=new URL(location.href);url.searchParams.set('date',date);url.searchParams.set('view',mode);url.searchParams.delete('event');history.replaceState(history.state,'',url); }
  function move(direction:number) {const date=new Date(anchor+'T12:00:00Z');if(view==='week')date.setUTCDate(date.getUTCDate()+direction*7);else{date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+direction);}navigate(date.toISOString().slice(0,10));}
  function inspect(event:CareerEvent){setSelected(event);const url=new URL(location.href);url.searchParams.set('event',event.id);history.pushState(history.state,'',url);}
  function close(){setSelected(null);const url=new URL(location.href);url.searchParams.delete('event');history.replaceState(history.state,'',url);}
  const events=(data?.events||[]).filter(event=>kind==='all'||event.kind===kind).sort((a,b)=>a.at.localeCompare(b.at));
  const days=calendarDays(anchor,view==='week'?'week':'month');
  return <section className={styles.workspace} aria-label={calendar?'Artist calendar':'Your next actions'}>
    <header className={styles.heading}><div><p>{calendar?'Your music, in time':'Connected to your actual work'}</p><h2>{calendar?'Artist calendar':'Pick up your next step'}</h2></div>{calendar?<button aria-label="Refresh calendar" onClick={()=>setRetry(value=>value+1)}><RefreshCw size={17}/></button>:<Link href="/calendar"><CalendarDays size={16}/> Calendar</Link>}</header>
    {error?<div className={styles.notice} role="alert">{error}<button onClick={()=>setRetry(value=>value+1)}>Retry</button></div>:!data?<p role="status" className={styles.notice}>Loading your releases, projects and reviews...</p>:<>
      {data.incomplete.length>0&&<p className={styles.notice} role="status">Some activity could not load: {data.incomplete.join(', ')}. <button onClick={()=>setRetry(value=>value+1)}>Retry missing sources</button></p>}
      {data.limited&&<p className={styles.notice}>Showing a bounded activity sample. Open each service workspace for its full history.</p>}
      {!calendar?<div className={styles.actions}>{data.actions.slice(0,4).map(action=><Link key={action.id} href={action.href} className={styles.action} data-urgency={action.urgency}><div><small>{action.urgency==='attention'?'Needs your attention':action.urgency==='continue'?'Saved work':'Optional next step'}</small><strong>{action.title}</strong><p>{action.reason}</p></div><ArrowRight size={18}/></Link>)}{!data.actions.length&&<div className={styles.notice}><strong>No outstanding actions in the loaded sources.</strong><p>Start a release, explore beats or open your artist journey when you are ready.</p><Link href="/artist-journey">Open artist journey <ArrowRight size={14}/></Link></div>}</div>:<>
        <div className={styles.toolbar}><div className={styles.period}><button aria-label="Previous period" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><strong>{new Date(anchor+'T12:00:00Z').toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'UTC'})}</strong><button aria-label="Next period" onClick={()=>move(1)}><ChevronRight size={18}/></button></div><button onClick={()=>navigate(new Date().toISOString().slice(0,10))}>Today</button><label>View<select aria-label="Calendar view" value={view} onChange={event=>navigate(anchor,event.target.value as typeof view)}><option value="agenda">Agenda</option><option value="week">Week</option><option value="month">Month</option></select></label><label>Activity<select aria-label="Calendar activity" value={kind} onChange={event=>setKind(event.target.value)}><option value="all">All activity</option><option value="release">Releases</option><option value="project">Projects</option><option value="review">Playlist reviews</option></select></label></div>
        <p className={styles.caption}>Timed deadlines use Asia/Kolkata. Release dates are all-day plans; a planned date does not confirm store availability. Open the record for allowed changes.</p>
        {view==='agenda'?<div className={styles.agenda}>{events.map(event=><button key={event.id} onClick={()=>inspect(event)}><time>{dayKey(event.at,event.allDay)}</time><div><small>{event.kind} / {event.status.replaceAll('_',' ').toLowerCase()}</small><strong>{event.title}</strong>{!event.allDay&&<span>{new Date(event.at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})} IST</span>}</div><ArrowRight size={16}/></button>)}{!events.length&&<div className={styles.notice}>No recorded dates in this calendar window. Your planned releases and active project or review deadlines will appear here.</div>}</div>:<div className={styles.calendar} role="region" tabIndex={0} aria-label={`${view} calendar`}><div className={styles.grid}>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><div className={styles.weekday} key={day}>{day}</div>)}{days.map(day=><div key={day} className={styles.day} data-outside={!day.startsWith(month)} data-today={day===new Date().toISOString().slice(0,10)}><time dateTime={day}>{Number(day.slice(-2))}</time>{events.filter(event=>dayKey(event.at,event.allDay)===day).map(event=><button key={event.id} data-kind={event.kind} onClick={()=>inspect(event)}><small>{event.kind}</small>{event.title}</button>)}</div>)}</div></div>}
      </>}
      {!calendar&&events.filter(event=>dayKey(event.at,event.allDay)>=dayKey(new Date().toISOString())).length>0&&<div className={styles.agenda}><h3 className={styles.caption}>Upcoming recorded dates</h3>{events.filter(event=>dayKey(event.at,event.allDay)>=dayKey(new Date().toISOString())).slice(0,3).map(event=><Link key={event.id} className={styles.upcoming} href={event.href}><time>{dayKey(event.at,event.allDay)}</time><span>{event.title}</span><small>{event.kind}</small><ArrowRight size={14}/></Link>)}</div>}
      <WorkspaceBookmarks records={data.records}/>
    </>}
    {selected&&<RecordDrawer title={selected.title} description={selected.kind+' / '+selected.status.replaceAll('_',' ').toLowerCase()} href={selected.href} onClose={close}><dl className={styles.facts}><dt>Recorded date</dt><dd>{selected.allDay?dayKey(selected.at,true):new Date(selected.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'}</dd><dt>Source</dt><dd>Your authorized {selected.kind} record</dd></dl><p className={styles.caption}>This calendar does not change release dates, delivery commitments or review decisions. Use the full workspace to inspect requirements and available actions.</p></RecordDrawer>}
  </section>;
}
