"use client";
import { Check, Disc3, Layers3, Plus } from 'lucide-react';
import { agreementClauseOptions, agreementQuote, type AgreementInput, type AgreementClauseId } from '@/lib/agreement-studio';
import s from './agreement-studio.module.css';
export function AgreementClausePicker({input,onChange}:{input:Partial<AgreementInput>;onChange:(value:AgreementClauseId[])=>void}){
 const selected=input.additionalClauses||[],quote=agreementQuote(input);
 return <section className={s.clausePicker} aria-label="Build your beat licence"><div className={s.baseLicence}><span><Disc3 size={24}/></span><div><small>YOUR BASE AGREEMENT</small><h3>Beat licence</h3><p>Licence scope, source rights, credit and execution. One agreement for both parties.</p></div><strong>₹100<small>base document</small></strong></div><div className={s.clauseHeading}><div><Layers3 size={16}/><h3>Make room for the details.</h3></div><p>Add only the clauses your deal needs. <strong>₹50 per selected clause.</strong></p></div><div className={s.clauseOptions}>{agreementClauseOptions.map(option=>{const active=selected.includes(option.id);return <button type="button" key={option.id} aria-pressed={active} onClick={()=>onChange(active?selected.filter(id=>id!==option.id):[...selected,option.id])}><span className={s.clauseTick}>{active?<Check size={14}/>:<Plus size={14}/>}</span><span><strong>{option.name}</strong><small>{option.description}</small></span><b>+ ₹50</b></button>})}</div><div className={s.clauseTotal}><span>One agreement · {quote.items.length} optional {quote.items.length===1?'clause':'clauses'}</span><strong>₹{quote.totalMinor/100}</strong></div></section>;
}
export function AgreementPriceSummary({input}:{input:Partial<AgreementInput>}){
 const quote=agreementQuote(input);
 return <section className={s.priceBreakdown} aria-label="Agreement price breakdown"><h3>Your document, clearly priced.</h3><dl><div><dt>Beat licence document</dt><dd>₹{quote.baseMinor/100}</dd></div>{quote.items.map(item=><div key={item.id}><dt>{item.label}</dt><dd>₹50</dd></div>)}<div className={s.priceTotal}><dt>HYMN document service total</dt><dd>₹{quote.totalMinor/100}</dd></div></dl><p>One document. Optional clauses cost ₹50 each. The music transaction fee and any royalties between the parties are separate.</p></section>;
}
