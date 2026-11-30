import styles from './playlist-submission-timeline.module.css';
type Props={createdAt?:string;paidAt?:string|null;dueAt?:string|null;reviewedAt?:string|null;status:string};
const date=(value?:string|null)=>value?new Date(value).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})+' IST':null;
export function PlaylistSubmissionTimeline({createdAt,paidAt,dueAt,reviewedAt,status}:Props) {
  const steps=[{label:'Request created',at:date(createdAt),done:!!createdAt},{label:'Payment recorded',at:date(paidAt),done:!!paidAt},{label:'Feedback deadline',at:date(dueAt),done:!!dueAt},{label:'Feedback delivered',at:date(reviewedAt),done:!!reviewedAt}];
  return <div className={styles.timeline} aria-label="Submission activity">{steps.map(step=><div key={step.label} data-recorded={step.done}><span aria-hidden="true"/><strong>{step.label}</strong><small>{step.at||'Not recorded yet'}</small></div>)}{['WAITING_FOR_RELEASE','WAITING_FOR_LINK'].includes(status)&&<p>The listening window starts after the recording is live and its listening link is ready. A reservation is not a delivered review.</p>}</div>;
}
