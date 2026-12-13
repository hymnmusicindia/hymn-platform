"use client";
import { useState, useEffect } from 'react';
import { beatSpecialTermsSchema, specialTermsClauses, type BeatSpecialTerms } from '@/lib/beat-special-terms';
import s from './beat-special-terms-fields.module.css';

export function BeatSpecialTermsFields({value,onChange,formId}:{formId?:string;value?:BeatSpecialTerms|null;onChange?:(value:BeatSpecialTerms)=>void}) {
  const [royalty,setRoyalty]=useState(Boolean(value?.royalty));
  const [fee,setFee]=useState(Boolean(value?.fee));
  const [percent,setPercent]=useState(String(value?.royalty?.percent??5));
  const [basis,setBasis]=useState<'NET_RECEIPTS'|'NET_PROFIT'>(value?.royalty?.basis??'NET_RECEIPTS');
  const [streams,setStreams]=useState(String(value?.royalty?.startsAtStreams??30000));
  const [accounting,setAccounting]=useState<'QUARTERLY'|'SEMIANNUAL'|'ANNUAL'>(value?.royalty?.accounting??'QUARTERLY');
  const [cap,setCap]=useState(String(value?.royalty?.recoupmentCapINR??0));
  const [amount,setAmount]=useState(String(value?.fee?.amountINR??1000));
  const [cadence,setCadence]=useState<'ONCE'|'MONTHLY'|'ANNUAL'>(value?.fee?.cadence??'ONCE');
  const [feeStreams,setFeeStreams]=useState(String(value?.fee?.startsAtStreams??0));
  const terms:BeatSpecialTerms={...(royalty?{royalty:{percent:Number(percent),basis,startsAtStreams:Number(streams),accounting,recoupmentCapINR:basis==='NET_PROFIT'?Number(cap):0}}:{}),...(fee?{fee:{amountINR:Number(amount),cadence,startsAtStreams:Number(feeStreams)}}:{})};
  const serialized=JSON.stringify(terms);
  useEffect(()=>{const result=beatSpecialTermsSchema.safeParse(JSON.parse(serialized));if(result.success)onChange?.(result.data);},[serialized,onChange]);
  const parsed=beatSpecialTermsSchema.safeParse(terms);
  return <details className={s.root} open={royalty||fee||undefined}><summary>Special commercial terms <span>Optional</span></summary><p className={s.help}>Set additional obligations for every licence tier. Buyers see these before payment. These are paid directly between buyer and producer; HYMN does not collect or track them.</p><input form={formId} type="hidden" name="specialTerms" value={JSON.stringify(terms)}/>
    <label className={s.toggle}><input type="checkbox" checked={royalty} onChange={e=>setRoyalty(e.target.checked)}/>Producer royalty / recording profit share</label>
    {royalty&&<div className={s.grid}>
      <label>Producer share (%)<input className="field" type="number" min="0.01" max="100" step="0.01" required value={percent} onChange={e=>setPercent(e.target.value)}/></label>
      <label>Calculate share on<select className="field" value={basis} onChange={e=>setBasis(e.target.value as typeof basis)}><option value="NET_RECEIPTS">Net recording receipts</option><option value="NET_PROFIT">Net recording profit</option></select></label>
      <label>Start after total audio streams<input className="field" type="number" min="0" max="2147483647" step="1" required value={streams} onChange={e=>setStreams(e.target.value)}/><small>0 = from first commercial release</small></label>
      <label>Statements & payment<select className="field" value={accounting} onChange={e=>setAccounting(e.target.value as typeof accounting)}><option value="QUARTERLY">Quarterly · within 45 days</option><option value="SEMIANNUAL">Half-yearly · within 45 days</option><option value="ANNUAL">Annually · within 45 days</option></select></label>
      {basis==='NET_PROFIT'&&<label>Maximum deductible costs (INR)<input className="field" type="number" min="0" max="100000000" step="0.01" required value={cap} onChange={e=>setCap(e.target.value)}/><small>Documented recording, mix, master and marketing costs only; cumulative per purchase.</small></label>}
    </div>}
    <label className={s.toggle}><input type="checkbox" checked={fee} onChange={e=>setFee(e.target.checked)}/>Additional one-time or recurring fee</label>
    {fee&&<div className={s.grid}><label>Fee amount (INR)<input className="field" type="number" min="1" max="100000000" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Payment schedule<select className="field" value={cadence} onChange={e=>setCadence(e.target.value as typeof cadence)}><option value="ONCE">One time</option><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annually</option></select></label><label>Start after total audio streams<input className="field" type="number" min="0" max="2147483647" step="1" required value={feeStreams} onChange={e=>setFeeStreams(e.target.value)}/><small>0 = from first commercial release</small></label></div>}
    {(royalty||fee)&&<div className={s.preview} aria-label="Special terms preview"><strong>Agreement preview</strong>{parsed.success?specialTermsClauses(parsed.data).map(clause=><p key={clause.title}><b>{clause.title}.</b> {clause.body}</p>):<p role="alert">Check the percentages, amounts and stream thresholds.</p>}</div>}
  </details>;
}
