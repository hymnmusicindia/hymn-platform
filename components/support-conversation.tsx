'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Send, Star } from 'lucide-react';
import type { SupportTicket } from '@/lib/types';
import { supportIssueLabel, supportService } from '@/lib/support-catalogue';
import { SupportScreenshots, SupportTicketTools } from './support-ticket-tools';
import styles from './support-center.module.css';

export function SupportPerson({ name, avatar }: { name: string; avatar?: string | null }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar} aria-hidden="true">{avatar && !failed ? <Image unoptimized src={avatar} alt="" width={36} height={36} onError={() => setFailed(true)}/> : name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'H'}</span>;
}
function SupportMessage({ body }: { body: string }) {
  return <>{body.split(/(https:\/\/hymnmusic\.fun\/[^\s<>]*)/g).map((part, index) => part.startsWith('https://hymnmusic.fun/') ? <a key={index} href={part}>{part}</a> : part)}</>;
}
export const supportDate = (date: string) => new Date(date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export function SupportStatus({ status }: { status: string }) { return <span className={styles.status} data-status={status}>{({ open: 'Received', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' } as Record<string, string>)[status] || status}</span>; }

export function SupportConversation({ ticket, onUpdated, reviewer = false, name = 'You', avatar, email = '' }: { ticket: SupportTicket; onUpdated: (ticket: SupportTicket) => void; reviewer?: boolean; name?: string; avatar?: string | null; email?: string }) {
  const [message, setMessage] = useState(''), [confirmClose, setConfirmClose] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [attachments, setAttachments] = useState<number[]>([]), [uploading, setUploading] = useState(false), [stars, setStars] = useState(0), [remarks, setRemarks] = useState(''), [composerKey, setComposerKey] = useState(0);
  const timeline = useRef<HTMLDivElement>(null), pinned = useRef(true);
  useEffect(() => { if (pinned.current && timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight; }, [ticket.replies?.length]);
  const latest = useRef(onUpdated); latest.current = onUpdated;
  const currentTicket = useRef(ticket); currentTicket.current = ticket;
  useEffect(() => { if(ticket.status === 'closed') return; const controller = new AbortController(); let fetching = false; const timer = setInterval(async () => { if (document.hidden || fetching) return; fetching = true; try { const response = await fetch('/api/support-tickets', { cache: 'no-store', signal: controller.signal }); const data = await response.json(); const updated = data.tickets?.find((item: SupportTicket) => item.id === ticket.id); if (response.ok && updated && !controller.signal.aborted && Date.parse(updated.updatedAt) >= Date.parse(currentTicket.current.updatedAt)) latest.current(updated); } catch {} finally { fetching = false; } }, 15000); return () => { clearInterval(timer); controller.abort(); }; }, [ticket.id,ticket.status]);
  const request = useRef({ fingerprint: '', key: '' });
  async function act(action: string) {
    if (busy || uploading) return; setBusy(true); setError(''); setNotice('');
    const fingerprint = JSON.stringify({ action, message, attachments, stars, remarks });
    if (request.current.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const response = await fetch('/api/support-tickets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticketId: ticket.id, action, requestKey: request.current.key, ...(['customer-reply', 'staff-chat'].includes(action) ? { message, screenshotIds: attachments } : {}), ...(action === 'customer-review' ? { stars, remarks } : {}) }) });
      const data = await response.json(); if (!response.ok || !data.ticket) throw Error(data.error || 'Your update could not be saved.');
      pinned.current = true; onUpdated(data.ticket); setMessage(''); setAttachments([]); setComposerKey(value => value + 1); setConfirmClose(false); request.current = { fingerprint: '', key: '' };
      setNotice(action === 'customer-review' ? '' : action === 'customer-close' ? 'Request closed.' : action === 'customer-follow-up' ? 'Follow-up received. It is now visible to HYMN support.' : 'Reply added to your request.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Connection lost. Your message is still here.'); } finally { setBusy(false); }
  }
  const details = ticket.details || {}, service = supportService(details.serviceKey || ticket.category);
  const customer = ticket.customerName || name;
  return <div className={styles.thread}>
    <header className={styles.threadHeading}><div><span className={styles.eyebrow}>REQUEST #{ticket.id}</span><h2>{ticket.subject}</h2><p>{service.title} · {supportIssueLabel(service.id, details.issueKey)}{details.language ? ` · ${details.language}` : ''}</p></div><SupportStatus status={ticket.status}/></header>
    {(ticket.relatedReleaseId || details.projectTitle || details.orderLabel || ticket.relatedPurchaseId || ticket.relatedPayoutId) && <div className={styles.contextCard}><span className={styles.eyebrow}>RELATED RECORD</span>{ticket.relatedReleaseId && <a href={reviewer ? `/admin?tab=releases&releaseId=${ticket.relatedReleaseId}` : `/dashboard/releases/${ticket.relatedReleaseId}`}><strong>{details.releaseTitle || `Release #${ticket.relatedReleaseId}`}</strong><ArrowUpRight size={14}/></a>}{details.trackTitle && <p>Track {details.trackNumber || ''} · <strong>{details.trackTitle}</strong>{details.trackId ? ` · ID ${details.trackId}` : ''}</p>}{details.upc && <small>UPC {details.upc}</small>}{details.projectTitle && <p>Studio · {details.projectTitle}</p>}{details.orderLabel && <p>{details.orderLabel}</p>}{ticket.relatedPurchaseId && <p>Beat purchase #{ticket.relatedPurchaseId}</p>}{ticket.relatedPayoutId && <p>Payout #{ticket.relatedPayoutId}</p>}</div>}
    <div ref={timeline} className={styles.timeline} aria-label="Request conversation" tabIndex={0} onScroll={() => { const node = timeline.current; if (node) pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60; }}><article className={styles.message}><header><SupportPerson name={customer} avatar={ticket.customerAvatar || avatar}/><div><strong>{customer}</strong><small>{supportDate(ticket.createdAt)} IST</small></div><span>Original request</span></header><p>{ticket.message}</p>{details.screenshotIds?.filter(id => !Object.values(details.messageAttachments || {}).flat().includes(id)).map(id => <a key={id} href={`/api/assets/${id}/download`} target="_blank" rel="noreferrer" className={styles.chatAttachment}>View attachment <ArrowUpRight size={14}/></a>)}</article>
      {[...(ticket.replies || [])].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).map(reply => <article key={reply.id} className={styles.message} data-staff={!reply.kind.startsWith('customer-')}><header><SupportPerson name={reply.kind.startsWith('customer-') ? customer : reply.kind.startsWith('assistant') ? 'HYMN AI Support' : 'HYMN Support'} avatar={reply.kind.startsWith('customer-') ? ticket.customerAvatar || avatar : undefined}/><div><strong>{reply.kind.startsWith('customer-') ? customer : reply.kind.startsWith('assistant') ? 'HYMN AI Support' : 'HYMN Support'}</strong><small>{supportDate(reply.createdAt)} IST</small></div><span>{reply.kind.startsWith('assistant') ? (reply.status === 'SENT' ? 'In chat ? email sent' : reply.status === 'CANCELLED' ? 'Email cancelled' : reply.status === 'REVIEW' ? 'In chat ? email needs review' : 'In chat ? email queued') : reply.kind === 'staff-chat' ? 'Delivered in chat' : reply.kind === 'customer-follow-up' ? 'Follow-up' : reply.kind === 'customer-close' ? 'Closed by customer' : reply.kind === 'customer-reply' ? 'Reply received' : reply.status === 'SENT' ? 'Email sent' : reply.status === 'REVIEW' ? 'Delivery unconfirmed' : 'Update queued'}</span></header><p><SupportMessage body={reply.body}/></p>{details.messageAttachments?.[reply.id]?.map(id => <a key={id} href={`/api/assets/${id}/download`} target="_blank" rel="noreferrer" className={styles.chatAttachment}>View attachment <ArrowUpRight size={14}/></a>)}</article>)}
    </div>
    <div className={styles.received}><Check size={16}/><p>{ticket.status === 'closed' ? 'This request is closed. Start a new request if you need help with another issue.' : ticket.status === 'resolved' ? 'Marked resolved. You can reply to reopen this request if you still need help.' : 'Your conversation is saved. HYMN Support will reply here.'}</p></div>
    <SupportTicketTools ticket={ticket} reviewer={reviewer} fallbackEmail={email} onUpdated={onUpdated} hideConversation/>
    {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
    {ticket.status !== 'closed' && <form className={styles.chatComposer} onSubmit={event => { event.preventDefault(); void act(reviewer ? 'staff-chat' : 'customer-reply'); }}>
      <label htmlFor={`chat-${ticket.id}`}>{reviewer ? 'Reply as HYMN Support' : 'Message HYMN Support'}</label>
      <textarea id={`chat-${ticket.id}`} required minLength={1} maxLength={10000} rows={3} value={message} onChange={event => setMessage(event.target.value)} placeholder={reviewer ? 'Write your answer here...' : 'Ask a question or add an update...'} disabled={busy}/>
      {!reviewer && <SupportScreenshots key={composerKey} onChange={setAttachments} onBusy={setUploading}/>}
      <button type="submit" disabled={busy || uploading || !message.trim()}><Send size={16}/>{busy ? 'Sending...' : 'Send message'}</button>
    </form>}
    {ticket.status === 'closed' && (details.review ? <div className={styles.reviewCard}><strong>{reviewer ? 'Customer feedback' : 'Thank you for your feedback'}</strong><p>{details.review.stars} / 5 stars</p>{details.review.remarks && <p>{details.review.remarks}</p>}</div> : !reviewer && <form className={styles.reviewCard} onSubmit={event => { event.preventDefault(); void act('customer-review'); }}><h3>How was your support experience?</h3><p>Your feedback helps us improve. Reviewing is optional.</p><div role="group" aria-label="Rating out of five stars" className={styles.stars}>{[1,2,3,4,5].map(value => <button type="button" key={value} aria-label={`${value} star${value === 1 ? '' : 's'}`} aria-pressed={stars === value} onClick={() => setStars(value)} disabled={busy}><Star size={26} fill={value <= stars ? 'currentColor' : 'none'}/></button>)}</div><label>Remarks (optional)<textarea maxLength={2000} rows={3} value={remarks} onChange={event => setRemarks(event.target.value)} placeholder="Tell us what worked or what could be better."/></label><button type="submit" disabled={busy || !stars}>{busy ? 'Saving...' : 'Submit review'}</button></form>)}
    {!reviewer && ticket.status !== 'closed' && <><div className={styles.threadActions}><button type="button" disabled={busy} onClick={() => void act('customer-follow-up')}>Follow up</button><button type="button" className={styles.quiet} disabled={busy} onClick={() => { setConfirmClose(true); }}>Close request</button></div>
      {confirmClose && <div className={styles.confirm} role="group" aria-label="Confirm closing request"><strong>Has this been sorted out?</strong><p>Closing marks this request as complete. Its conversation stays in your history.</p><div><button type="button" disabled={busy} onClick={() => void act('customer-close')}>Confirm close</button><button type="button" disabled={busy} onClick={() => setConfirmClose(false)}>Keep open</button></div></div>}</>}
  </div>;
}
