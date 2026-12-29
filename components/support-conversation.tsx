'use client';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { ArrowUpRight, Check, MessageCircle, Send } from 'lucide-react';
import type { SupportTicket } from '@/lib/types';
import { supportIssueLabel, supportService } from '@/lib/support-catalogue';
import { SupportTicketTools } from './support-ticket-tools';
import styles from './support-center.module.css';

export function SupportPerson({ name, avatar }: { name: string; avatar?: string | null }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar} aria-hidden="true">{avatar && !failed ? <Image unoptimized src={avatar} alt="" width={36} height={36} onError={() => setFailed(true)}/> : name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'H'}</span>;
}
export const supportDate = (date: string) => new Date(date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export function SupportStatus({ status }: { status: string }) { return <span className={styles.status} data-status={status}>{({ open: 'Received', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' } as Record<string, string>)[status] || status}</span>; }

export function SupportConversation({ ticket, onUpdated, reviewer = false, name = 'You', avatar, email = '' }: { ticket: SupportTicket; onUpdated: (ticket: SupportTicket) => void; reviewer?: boolean; name?: string; avatar?: string | null; email?: string }) {
  const [replying, setReplying] = useState(false), [message, setMessage] = useState(''), [confirmClose, setConfirmClose] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const request = useRef({ fingerprint: '', key: '' });
  async function act(action: string) {
    if (busy) return; setBusy(true); setError(''); setNotice('');
    const fingerprint = JSON.stringify({ action, message: action === 'customer-reply' ? message : undefined });
    if (request.current.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const response = await fetch('/api/support-tickets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticketId: ticket.id, action, requestKey: request.current.key, ...(action === 'customer-reply' ? { message } : {}) }) });
      const data = await response.json(); if (!response.ok || !data.ticket) throw Error(data.error || 'Your update could not be saved.');
      onUpdated(data.ticket); setMessage(''); setReplying(false); setConfirmClose(false); request.current = { fingerprint: '', key: '' };
      setNotice(action === 'customer-close' ? 'Request closed.' : action === 'customer-follow-up' ? 'Follow-up received. It is now visible to HYMN support.' : 'Reply added to your request.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Connection lost. Your message is still here.'); } finally { setBusy(false); }
  }
  const details = ticket.details || {}, service = supportService(details.serviceKey || ticket.category);
  const customer = ticket.customerName || name;
  return <div className={styles.thread}>
    <header className={styles.threadHeading}><div><span className={styles.eyebrow}>REQUEST #{ticket.id}</span><h2>{ticket.subject}</h2><p>{service.title} · {supportIssueLabel(service.id, details.issueKey)}{details.language ? ` · ${details.language}` : ''}</p></div><SupportStatus status={ticket.status}/></header>
    {(ticket.relatedReleaseId || details.projectTitle || details.orderLabel || ticket.relatedPurchaseId || ticket.relatedPayoutId) && <div className={styles.contextCard}><span className={styles.eyebrow}>RELATED RECORD</span>{ticket.relatedReleaseId && <a href={reviewer ? `/admin?tab=releases&releaseId=${ticket.relatedReleaseId}` : `/dashboard/releases/${ticket.relatedReleaseId}`}><strong>{details.releaseTitle || `Release #${ticket.relatedReleaseId}`}</strong><ArrowUpRight size={14}/></a>}{details.trackTitle && <p>Track {details.trackNumber || ''} · <strong>{details.trackTitle}</strong>{details.trackId ? ` · ID ${details.trackId}` : ''}</p>}{details.upc && <small>UPC {details.upc}</small>}{details.projectTitle && <p>Studio · {details.projectTitle}</p>}{details.orderLabel && <p>{details.orderLabel}</p>}{ticket.relatedPurchaseId && <p>Beat purchase #{ticket.relatedPurchaseId}</p>}{ticket.relatedPayoutId && <p>Payout #{ticket.relatedPayoutId}</p>}</div>}
    <div className={styles.timeline} aria-label="Request conversation"><article className={styles.message}><header><SupportPerson name={customer} avatar={ticket.customerAvatar || avatar}/><div><strong>{customer}</strong><small>{supportDate(ticket.createdAt)} IST</small></div><span>Original request</span></header><p>{ticket.message}</p></article>
      {[...(ticket.replies || [])].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).map(reply => <article key={reply.id} className={styles.message} data-staff={!reply.kind.startsWith('customer-')}><header><SupportPerson name={reply.kind.startsWith('customer-') ? customer : 'HYMN Support'} avatar={reply.kind.startsWith('customer-') ? ticket.customerAvatar || avatar : undefined}/><div><strong>{reply.kind.startsWith('customer-') ? customer : 'HYMN Support'}</strong><small>{supportDate(reply.createdAt)} IST</small></div><span>{reply.kind === 'customer-follow-up' ? 'Follow-up' : reply.kind === 'customer-close' ? 'Closed by customer' : reply.kind === 'customer-reply' ? 'Reply received' : reply.status === 'SENT' ? 'Email sent' : reply.status === 'REVIEW' ? 'Delivery unconfirmed' : 'Update queued'}</span></header><p>{reply.body}</p></article>)}
    </div>
    <div className={styles.received}><Check size={16}/><p>{ticket.status === 'closed' ? 'This request is closed. Start a new request if you need help with another issue.' : ticket.status === 'resolved' ? 'Marked resolved. You can reply to reopen this request if you still need help.' : 'Your request is saved. HYMN support will respond here; email delivery status is shown with each support update.'}</p></div>
    <SupportTicketTools ticket={ticket} reviewer={reviewer} fallbackEmail={email} onUpdated={onUpdated} hideConversation/>
    {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
    {!reviewer && ticket.status !== 'closed' && <><div className={styles.threadActions}><button type="button" disabled={busy} onClick={() => { setReplying(!replying); setConfirmClose(false); }}><MessageCircle size={16}/>Reply</button><button type="button" disabled={busy} onClick={() => void act('customer-follow-up')}>Follow up</button><button type="button" className={styles.quiet} disabled={busy} onClick={() => { setConfirmClose(true); setReplying(false); }}>Close request</button></div>
      {replying && <form className={styles.replyForm} onSubmit={event => { event.preventDefault(); void act('customer-reply'); }}><label>Your reply<textarea autoFocus required minLength={10} maxLength={10000} rows={5} value={message} onChange={event => setMessage(event.target.value)} placeholder="Add an update or tell us what you still need help with." disabled={busy}/></label><button disabled={busy}><Send size={15}/>{busy ? 'Saving…' : 'Send reply'}</button></form>}
      {confirmClose && <div className={styles.confirm} role="group" aria-label="Confirm closing request"><strong>Has this been sorted out?</strong><p>Closing marks this request as complete. Its conversation stays in your history.</p><div><button type="button" disabled={busy} onClick={() => void act('customer-close')}>Confirm close</button><button type="button" disabled={busy} onClick={() => setConfirmClose(false)}>Keep open</button></div></div>}</>}
  </div>;
}
