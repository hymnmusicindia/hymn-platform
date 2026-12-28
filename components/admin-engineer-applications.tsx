import Link from 'next/link';
/** Legacy application records are evidence only; enrollment no longer has an approval queue. */
export function AdminEngineerApplications({applications}:{applications:{id:number;professionalName:string;status:string;reviewNote:string|null}[]}){
 return <details className="surface-card p-4"><summary>Historical engineer applications ? {applications.length}</summary><p className="text-sm text-[var(--text-muted)]">Engineer enrollment is self-service. Manage current profiles and service listings in the engineer roster.</p>{applications.map(item=><article key={item.id} className="border-b border-[var(--border)] py-3"><strong>{item.professionalName}</strong><p className="text-xs text-[var(--text-muted)]">Historical state: {item.status.toLowerCase()}. {item.reviewNote}</p></article>)}<Link href="/admin/studio?section=engineers">Open engineer roster</Link></details>;
}
