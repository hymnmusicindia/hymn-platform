'use client';
import Image from 'next/image';
import { DistributionAutomationInsight } from '../distribution-automation-insight';
import {ReviewSnippets} from '../review-snippets';
import {ReleaseReviewContext} from '../release-review-context';
import type { Release } from '@/lib/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import styles from './workspace.module.css';
type Item = { id: string; title: string; status: string; version: number; recordId: number; owner: { user: { name: string } }; followUpContext?: { delivery?: string; deliveryMessage?: string } };
type Detail = { task: Item; release: { id: number; title: string; artistName: string; status: string; version: number; genre: string; language: string; releaseDate: string; upc?: string; artworkUrl?: string; metadata: Record<string, unknown>; tracks: { id: number; title: string; primaryArtist?: string; audioUrl?: string; isrc?: string; metadata: Record<string, unknown> }[] }; assets: { id: number; originalFilename: string; mimeType: string; assetType: string }[] };
const checks = ['Audio listened to and checked', 'Artwork and titles checked', 'Artists, profile links and credits checked', 'Ownership, samples and licences checked', 'Language, genre, date and destinations checked'];
const pending = ['SUBMITTED', 'UNDER_REVIEW', 'IN_QC_QUEUE', 'RESUBMITTED'];
export function TeamReleaseQc({ api, initialTask = '' }: { api: <T>(resource: string, body?: unknown) => Promise<T>; initialTask?: string }) {
  const [items, setItems] = useState<Item[]>([]), [selected, setSelected] = useState(initialTask), [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [decision, setDecision] = useState('approved'), [issue, setIssue] = useState('other');
  const [reviewNote,setReviewNote]=useState('');
  const [fields,setFields]=useState<string[]>([]);
  const correctionFields=["releaseTitle","releaseDate","artwork","primaryArtist","artistProfiles","genre","language","songwriters","composers","producers","audio","lyrics","rights","licenseReceiptUrl","platforms"];
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true); setDetail(null);
    try {
      const list = await api<{ items: Item[] }>('release-qc');
      const next = selected ? await api<Detail>(`release-qc?task=${encodeURIComponent(selected)}`) : null;
      if (current !== request.current) return;
      setItems(list.items); setDetail(next); setError('');
    } catch (e) {
      if (current === request.current) { setDetail(null); setError(e instanceof Error ? e.message : 'QC queue unavailable.'); }
    } finally { if (current === request.current) setLoading(false); }
  }, [api, selected]);
  useEffect(() => { void load(); return () => { request.current++; }; }, [load]);
  useEffect(() => { setFields([]); setReviewNote(''); setDecision('approved'); setIssue('other'); }, [selected]);
  useEffect(() => { setSelected(initialTask); }, [initialTask]);
  useEffect(()=>{
    if(selected||busy)return;
    let mounted=true;
    const refresh=async()=>{if(document.visibilityState==='hidden')return;try{const list=await api<{items:Item[]}>('release-qc');if(mounted){setItems(list.items);setError('');}}catch{if(mounted)setError('Live updates are paused. Your last queue is retained; use Refresh to retry.');}};
    const timer=window.setInterval(()=>void refresh(),30000);
    return ()=>{mounted=false;window.clearInterval(timer);};
  },[api,selected,busy]);
  return <section className={styles.panel}><header className={styles.toolbar}><ShieldCheck size={22}/><h2>Release QC</h2><button disabled={busy || loading} onClick={() => void load()}><RefreshCw size={14}/>Refresh</button></header><p>Review assigned releases, give clear correction notes, or approve QC to continue HYMN delivery automatically.</p>{message && <p role="status" className={styles.notice}>{message}</p>}{error && <p role="alert" className={styles.error}>{error}</p>}{loading && <p role="status">Loading assigned review…</p>}
    {!selected ? <div className={styles.cards}>{items.map(item => <button key={item.id} className={styles.taskCard} onClick={() => setSelected(item.id)}><small>{item.status.replaceAll('_', ' ')} · {item.owner.user.name}</small><strong>{item.title}</strong><span>Release #{item.recordId}</span>{item.followUpContext?.delivery && <span>Delivery: {item.followUpContext.delivery}</span>}</button>)}{!loading && !items.length && <p>No QC assignments yet. New eligible releases are allocated automatically.</p>}</div> : <button onClick={() => setSelected('')}><ArrowLeft size={14}/>All assignments</button>}
    {detail && <div key={`${detail.task.id}:${detail.task.version}`}><div className={styles.toolbar}>{detail.release.artworkUrl && <Image unoptimized src={detail.release.artworkUrl} alt={`${detail.release.title} artwork`} width={180} height={180} style={{ objectFit: 'cover', borderRadius: 12 }}/>}<div><h2>{detail.release.title}</h2><p>{detail.release.artistName} · {detail.release.status.replaceAll('_', ' ')}</p><p>{detail.release.genre} · {detail.release.language} · {new Date(detail.release.releaseDate).toLocaleDateString('en-IN')}</p><p>UPC: {detail.release.upc || 'Assigned during delivery'}</p></div></div>
      <ReleaseReviewContext key={`history:${detail.task.id}`} release={{id:detail.release.id,status:detail.release.status.toLowerCase() as Release['status'],recordVersion:detail.release.version}} endpoint={`/api/team/release-qc/history?task=${encodeURIComponent(detail.task.id)}&workspace=${encodeURIComponent(new URLSearchParams(location.search).get('workspace')||'')}`}/>
      {detail.release.tracks.map(track => <article key={track.id} className={styles.prospect}><h3>{track.title}</h3><p>{track.primaryArtist} · ISRC: {track.isrc || 'Assigned during delivery'}</p>{track.audioUrl ? <audio controls preload="none" src={track.audioUrl} style={{ maxWidth: '100%', width: 420 }}/> : <p>Audio is missing. Request a correction before approval.</p>}<details><summary>Submitted track metadata, credits and rights</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12 }}>{JSON.stringify(track.metadata, null, 2)}</pre></details></article>)}
      <details className={styles.prospect}><summary>Release metadata and artist profiles</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12 }}>{JSON.stringify(detail.release.metadata, null, 2)}</pre></details>
      <DistributionAutomationInsight release={{...detail.release,status:detail.release.status.toLowerCase(),releaseTitle:detail.release.title} as unknown as Release}/><h3>Private source files and rights evidence</h3>{detail.assets.map(asset => <p key={asset.id}><a href={`/api/assets/${asset.id}/download?download=1`} target="_blank" rel="noreferrer">{asset.originalFilename} ↗</a><small> · {asset.assetType.replaceAll('private_', '').replaceAll('_', ' ')}</small></p>)}{!detail.assets.length && <p>No linked private files found. Check the submitted sources and request missing evidence when required.</p>}
      {detail.task.followUpContext?.delivery && <p className={styles.notice}>Delivery: {detail.task.followUpContext.delivery}. {detail.task.followUpContext.deliveryMessage}</p>}
      {pending.includes(detail.release.status) && !['COMPLETED', 'CANCELLED'].includes(detail.task.status) ? <form className={styles.workbenchForm} onSubmit={async e => { e.preventDefault(); if (busy) return; const form = new FormData(e.currentTarget); if (decision === 'approved' && form.getAll('checked').length !== checks.length) { setError('Complete every QC check before recording the decision.'); return; } setBusy(true); setMessage(''); try { const result = await api<{ message: string }>('release-qc', { taskId: detail.task.id, taskVersion: detail.task.version, releaseVersion: detail.release.version, decision, note: form.get('note'), issueType: issue, fields: fields.map(field=>({field,label:field.replace(/([a-z])([A-Z])/g,'$1 $2')})), checklistConfirmed: form.getAll('checked').length === checks.length }); setMessage(result.message);setFields([]);setDetail(null);setSelected(''); } catch (e) { setError(e instanceof Error ? e.message : 'QC decision could not be saved.'); } finally { setBusy(false); } }}><h3>QC decision</h3>{checks.map(check => <label key={check} className={styles.checkbox}><input type="checkbox" name="checked" value={check} required={decision === 'approved'}/>{check}</label>)}<label>Decision<select value={decision} onChange={e => setDecision(e.target.value)}><option value="approved">Approve QC and continue delivery</option><option value="changes_requested">Request customer corrections</option><option value="rejected">Reject release</option></select></label>{decision !== 'approved' && <><label>Issue type<select value={issue} onChange={e => setIssue(e.target.value)}>{['other', 'metadata', 'artwork', 'audio', 'rights_ownership', 'contributor_credits', 'release_date', 'genre_language', 'artist_profile', 'license_ai_proof', 'platform_destination'].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label><fieldset><legend>Fields requiring correction</legend><div className={styles.toolbar}>{correctionFields.map(field=><button key={field} type="button" aria-pressed={fields.includes(field)} onClick={()=>setFields(values=>values.includes(field)?values.filter(v=>v!==field):[...values,field])}>{field.replace(/([a-z])([A-Z])/g,'$1 $2')}</button>)}</div>{issue==='metadata'&&!fields.length&&<small>Select at least one metadata field.</small>}</fieldset></>}<label>{decision === 'approved' ? 'Review evidence and approval note' : 'Clear customer-facing explanation'}<textarea name="note" required minLength={5} maxLength={3000} value={reviewNote} onChange={e=>setReviewNote(e.target.value)}/></label><ReviewSnippets notes={reviewNote} onInsert={text=>setReviewNote(value=>value?`${value}\n\n${text}`:text)} disabled={busy}/><button className={styles.primary} disabled={busy}>{busy ? 'Saving review…' : <><CheckCircle2 size={16}/>Save QC decision</>}</button><small>Only this assigned release is affected. Payment, rights, artist-profile and platform validation still apply.</small></form> : <p>This review is closed or the release has moved to another stage. Refresh to see its latest status.</p>}
    </div>}
  </section>;
}
