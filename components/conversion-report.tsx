import Link from 'next/link';
import { conversionReport } from '@/lib/conversion';
import { conversionLabels, conversionServices } from '@/lib/conversion-domain';
import s from './conversion-report.module.css';

export async function ConversionReport({days,device}:{days:number;device:string}){
  let rows:Awaited<ReturnType<typeof conversionReport>>;
  try {rows=await conversionReport(new Date(Date.now()-days*86400000),device);}
  catch {return <section className={s.report}><h2>Purchase journeys</h2><p role="status">Measurement storage is being connected or is temporarily unavailable. Existing history is preserved. Refresh shortly.</p></section>;}
  const totals=conversionServices.map(service=>({service,...rows.filter(r=>r.service===service).reduce((a,r)=>({views:a.views+r.views,actions:a.actions+r.actions,checkouts:a.checkouts+r.checkouts,attempts:a.attempts+r.attempts,paid:a.paid+r.paid,failures:a.failures+r.failures,cancellations:a.cancellations+r.cancellations,confirmed:a.confirmed+r.confirmed,amount:a.amount+r.amount}),{views:0,actions:0,checkouts:0,attempts:0,paid:0,failures:0,cancellations:0,confirmed:0,amount:0})}));
  return <section className={s.report} aria-labelledby="purchase-funnel-heading"><header><div><span className={s.eyebrow}>PURCHASE JOURNEYS</span><h2 id="purchase-funnel-heading">Where customers move forward.</h2><p>Find the step that needs attention, by service and device.</p></div><nav aria-label="Funnel device filter">{['all','mobile','tablet','desktop'].map(d=><Link key={d} href={`?days=${days}&device=${d}#purchase-funnel-heading`} aria-current={device===d?'page':undefined}>{d==='all'?'All devices':d}</Link>)}</nav></header>
  <p className={s.note}>Sessions reaching each step in order within this reporting window. A missing later step means “not yet progressed”, not a confirmed abandonment. Privacy opt-outs and untracked visits are excluded. Measurement begins with this update.</p>
  <div className={s.grid}>{totals.map(row=>{
    const stages=[['Viewed',row.views],['Selected',row.actions],['Checkout',row.checkouts],['Payment',row.attempts],['Paid',row.paid]] as const;
    const losses=stages.slice(1).map(([label,count],i)=>({label,previous:stages[i][1],lost:Math.max(0,stages[i][1]-count)}));
    const biggest=losses.filter(x=>x.previous>0).sort((a,b)=>b.lost-a.lost)[0];
    return <article key={row.service}><div className={s.title}><h3>{conversionLabels[row.service]}</h3><span>{row.views?`${Math.round(row.paid/row.views*100)}% paid`:'Awaiting activity'}</span></div><ol>{stages.map(([label,count],i)=><li key={label}><div><span>{label}</span><strong>{count}</strong></div><progress max={Math.max(1,row.views)} value={count} aria-label={`${conversionLabels[row.service]} ${label}: ${count} sessions`}/><small>{i>0&&stages[i-1][1]>0?`${Math.max(0,stages[i-1][1]-count)} not yet at this step`:' '}</small></li>)}</ol>
    <p className={s.insight}>{biggest&&biggest.lost>0?`Review ${biggest.label.toLowerCase()}: ${biggest.lost} sessions have not progressed.`:'More activity is needed to identify a drop-off.'}</p>
    <footer><span>{row.failures} sessions with an error · {row.cancellations} dismissed</span><strong>{row.confirmed} verified payments · ₹{(row.amount/100).toLocaleString('en-IN')}</strong></footer></article>;
  })}</div><p className={s.note}>Verified payments are server-confirmed gross receipts, not profit or net revenue. They include payments without a matched browser session; the ordered “Paid” step includes matched sessions only. Device is viewport size when activity occurs. No message text, filenames, payment credentials or full URLs are collected.</p></section>;
}
