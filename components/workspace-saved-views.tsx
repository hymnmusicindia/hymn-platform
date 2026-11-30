'use client';
import { useState } from 'react';
import type { WorkspacePreferences, WorkspaceView } from '@/lib/workspace-preferences-policy';

/** Only explicit saves reach the server. Search text never enters browser storage. */
export function WorkspaceSavedViews({ namespace, value, onApply }: { namespace: string; value: Omit<WorkspaceView, 'name'>; onApply: (view: WorkspaceView) => void }) {
  const [data, setData] = useState<WorkspacePreferences | null>(null);
  const [name, setName] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError('');
    try { const response = await fetch(`/api/workspace-preferences/${namespace}`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw Error(body.error); setData(body); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load saved views.'); }
    finally { setBusy(false); }
  }
  async function save(views: WorkspaceView[]) {
    if (!data || busy) return;
    setBusy(true); setError(''); setNotice('');
    try { const response = await fetch(`/api/workspace-preferences/${namespace}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: data.version, views }) }); const body = await response.json(); if (!response.ok) throw Error(body.error); setData(body); setName(''); setNotice('Saved for your account. Business records are unchanged.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this view.'); }
    finally { setBusy(false); }
  }
  return <details className="records-views" onToggle={event => { if (event.currentTarget.open && !data && !busy) void load(); }}><summary>Saved views</summary>
    {error && <p role="alert">{error} <button type="button" disabled={busy} onClick={() => void load()}>Reload saved views</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!data ? <p>{busy ? 'Loading your views...' : 'Open to load your saved views.'}</p> : <>
      <div className="records-view-list">{data.views.map(view => <span key={view.name}><button type="button" disabled={busy} onClick={() => { onApply(view); setNotice(`Applied ${view.name}.`); }}>{view.name}</button><button type="button" disabled={busy} aria-label={`Delete saved view ${view.name}`} onClick={() => void save(data.views.filter(item => item.name !== view.name))}>Remove</button></span>)}</div>
      {!data.views.length && <p>No saved views yet. Save filters, columns and sorting for your next visit.</p>}
      <form onSubmit={event => { event.preventDefault(); if (name.trim()) void save([...data.views.filter(view => view.name.toLowerCase() !== name.trim().toLowerCase()), { ...value, name: name.trim() }]); }}><label>View name<input value={name} maxLength={60} required onChange={event => setName(event.target.value)} placeholder="For example: Needs attention"/></label><button type="submit" disabled={busy || !name.trim() || (data.views.length >= 12 && !data.views.some(view => view.name.toLowerCase() === name.trim().toLowerCase()))}>{busy ? 'Saving...' : 'Save current view'}</button></form>
      <small>Up to 12 personal views. Reusing a name updates that view. Data access is checked again whenever records load.</small>
    </>}
  </details>;
}
