"use client";

import { useRef, useState, type ReactNode } from 'react';
import { buildStudioAgreement, type AgreementInput } from '@/lib/agreement-studio';
import type { AgreementField } from '@/lib/agreement-fields';
import { AgreementDocumentPreview } from './agreement-document-preview';
import { AgreementAiFields } from './agreement-ai-fields';
import { AgreementHelp } from './agreement-help';
import { agreementCountries } from '@/lib/agreement-countries';
import s from './agreement-inline-document.module.css';

const fields = [
  { key: 'partyA', label: 'First party · legal name', hint: 'Producer / licensor', min: 2 },
  { key: 'partyAEmail', label: 'First party email', type: 'email', max: 254 },
  { key: 'partyAAddress', label: 'First party address', area: true, min: 5, max: 500 },
  { key: 'partyB', label: 'Second party · legal name', hint: 'Artist / licensee', min: 2 },
  { key: 'partyBEmail', label: 'Second party email', type: 'email', max: 254 },
  { key: 'partyBAddress', label: 'Second party address', area: true, min: 5, max: 500 },
  { key: 'workTitle', label: 'Track / work title', min: 2 },
  { key: 'date', label: 'Effective date', type: 'date' },
  { key: 'deliverables', label: 'Deliverables & timeline', hint: 'Files, services and delivery date', area: true, min: 5, max: 2000 },
  { key: 'feeINR', label: 'Music transaction fee (INR)', type: 'number', marker: 99887766.12, min: 0, max: 100000000, step: '0.01' },
  { key: 'territory', label: 'Territory', min: 2 },
  { key: 'termMonths', label: 'Term in months', type: 'number', marker: 1187, min: 1, max: 1200, step: '1' },
  { key: 'compositionShareA', label: 'First party composition share (%)', type: 'number', marker: 37.12345, min: 0, max: 100, step: '0.01' },
  { key: 'masterShareA', label: 'First party master ownership (%)', type: 'number', marker: 43.12345, min: 0, max: 100, step: '0.01' },
  { key: 'credit', label: 'Agreed credit', hint: 'Produced by…', min: 2 },
  { key: 'jurisdiction', label: 'Jurisdiction country', min: 2 },
  { key: 'sourceDetails', label: 'Source, licence reference & usage restrictions', area: true, min: 10, max: 3000 },
] satisfies Array<{ key: keyof AgreementInput; label: string; hint?: string; type?: string; area?: boolean; marker?: number; min?: number; max?: number; step?: string }>;

export function AgreementInlineDocument({input,onChange,evidence,children}:{input:Partial<AgreementInput>;onChange:(patch:Partial<Omit<AgreementInput,'plan'|'template'>>)=>void;evidence:Array<{id:string;filename:string}>;children?:ReactNode}) {
  const [attempted,setAttempted] = useState(false);
  const [invalidFields,setInvalidFields]=useState<Set<string>>(new Set());
  const editorRef=useRef<HTMLElement>(null);
  function validity(key:string,invalid:boolean){setInvalidFields(current=>{const next=new Set(current);if(invalid)next.add(key);else next.delete(key);return next;});}
  const activeFields = fields.filter(field => field.key !== 'sourceDetails' || input.source === 'licensed');
  const marked = { ...input };
  const tokens = new Map<string,{field:typeof fields[number];remainder?:boolean}>();
  for (const field of activeFields) {
    const token = typeof field.marker === 'number' ? field.marker : `⟦hymn:${field.key}⟧`;
    Object.assign(marked, { [field.key]: token });
    tokens.set(String(token), { field });
    if (typeof field.marker === 'number' && ['compositionShareA','masterShareA'].includes(field.key)) tokens.set(String(100 - field.marker), { field, remainder: true });
  }
  const template = buildStudioAgreement(marked);
  const document = buildStudioAgreement(input);
  const used = new Set<string>();
  const pattern = new RegExp(`(${[...tokens.keys()].map(token=>token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})`, 'g');
  const clauseBodies: Record<string,ReactNode> = {};
  for (const clause of template.clauses) {
    const parts = clause.body.split(pattern);
    if (!parts.some(part=>tokens.has(part))) continue;
    clauseBodies[clause.title] = <div className={s.prose}>{parts.map((part,index)=>{
      const token = tokens.get(part);
      if (!token) return part;
      const {field,remainder} = token;
      const value = input[field.key];
      if (remainder) return <span key={index}>{100 - Number(value ?? 50)}</span>;
      if (used.has(field.key)) return <span key={index} className={!String(value??'').trim()?s.unfilled:undefined}>{String(value??'').trim()||`[${field.label}]`}</span>;
      used.add(field.key);
      const isEmpty = !String(value??'').trim();
      const control = { id:`agreement-${field.key}`,name:field.key,'aria-label':field.label,required:true,value:String(value??''),'aria-invalid':invalidFields.has(field.key)||undefined,onBlur:(event:React.FocusEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>validity(field.key,!event.currentTarget.validity.valid),onInvalid:()=>validity(field.key,true),onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>{onChange({[field.key]:'type' in field&&field.type==='number'?(event.target.value===''?undefined:Number(event.target.value)):event.target.value});if(invalidFields.has(field.key))validity(field.key,!event.currentTarget.validity.valid);},maxLength:'type' in field&&field.type==='number'?undefined:field.max||160,minLength:'type' in field&&field.type==='number'?undefined:field.min };
      return <label key={index} className={s.field} data-agreement-field={field.key} data-invalid={invalidFields.has(field.key)} data-kind={'type' in field?field.type:'text'} data-empty={isEmpty} data-wide={'area' in field&&field.area}>
        <span>{field.label}<small>Mandatory</small><AgreementHelp topic={field.key}/></span>
        {field.key==='jurisdiction'?<select id={control.id} name="jurisdiction" aria-label="Jurisdiction country" required aria-invalid={control['aria-invalid']} onBlur={control.onBlur} onInvalid={control.onInvalid} value={String(value??'')} onChange={event=>{onChange({jurisdiction:event.target.value,jurisdictionCountryCode:agreementCountries.find(country=>country.name===event.target.value)?.code});validity(field.key,!event.currentTarget.validity.valid);}}><option value="">Choose country</option><optgroup label="Frequently selected">{agreementCountries.filter(country=>['IN','PK'].includes(country.code)).map(country=><option key={country.code} value={country.name}>{country.name}</option>)}</optgroup><optgroup label="All countries">{agreementCountries.filter(country=>!['IN','PK'].includes(country.code)).map(country=><option key={country.code} value={country.name}>{country.name}</option>)}</optgroup></select>:'area' in field&&field.area?<textarea {...control} rows={1} placeholder={'hint' in field?field.hint:'Enter '+field.label.toLowerCase()}/>:<input {...control} type={'type' in field?field.type:'text'} min={'type' in field&&field.type==='number'?field.min:undefined} max={'type' in field&&field.type==='number'?field.max:undefined} step={'step' in field?field.step:undefined} placeholder={'hint' in field?field.hint:'Enter '+field.label.toLowerCase()}/>}
      </label>;
    })}</div>;
  }
  const missing = activeFields.filter(field=>used.has(field.key)&&!String(input[field.key]??'').trim());
  const invalidCount=activeFields.filter(field=>used.has(field.key)&&invalidFields.has(field.key)).length;
  function focusMissing() {
    setAttempted(true);
    const invalid=editorRef.current?.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('[data-agreement-field] input:invalid,[data-agreement-field] textarea:invalid,[data-agreement-field] select:invalid');
    setInvalidFields(new Set(Array.from(invalid||[]).map(control=>control.name)));
    const target = editorRef.current?.querySelector<HTMLElement>('[data-agreement-field] :invalid') || window.document.querySelector<HTMLElement>('#agreement-details :invalid');
    target?.scrollIntoView({behavior:'smooth',block:'center'}); target?.focus({preventScroll:true});
  }
  return <section ref={editorRef} className={s.editor} aria-label="Edit your agreement" data-attempted={attempted}>
    <div className={s.editorHeader}><div><span className={s.eyebrow}>YOUR LIVE AGREEMENT</span><h2>Make it yours. Right here.</h2><p>Fill the highlighted spaces as you read. Show or hide signing tools in the preview header.</p></div></div>
    <div className={s.progress}><span>{missing.length?`${missing.length} mandatory details to fill`:invalidCount?`${invalidCount} ${invalidCount===1?'detail needs':'details need'} a correction`:'Document details filled · review before payment'}</span><button type="button" onClick={focusMissing}>{missing.length?'Go to next blank':'Check required details'} →</button></div>
    <div className={s.documentFrame}>
      <AgreementDocumentPreview scrollClassName={s.documentScroll} document={document} earlySignature onPreviewMark={mark=>{if(!input.partyA?.trim())onChange({partyA:mark.name})}} reference="EDITABLE DRAFT · UNSIGNED" clauseBodies={clauseBodies} clauseExtras={{
        'Licence grant and scope':<label className={s.selectField}><span>Rights offered <small>Mandatory</small><AgreementHelp topic="licence"/></span><select name="licence" aria-label="Rights offered" value={input.licence} onChange={event=>onChange({licence:event.target.value as AgreementInput['licence']})}><option value="non-exclusive">Non-exclusive licence</option><option value="exclusive" disabled={input.source!=='original'}>Exclusive · controlled original material</option></select>{input.source!=='original'&&<small>AI and third-party source material require a non-exclusive licence.</small>}</label>,
        'AI content disclosure, evidence and approval limitations':<div className={s.evidenceFields}><AgreementAiFields input={input} onChange={onChange}/></div>,
      }} onFieldsChange={(signingFields:AgreementField[])=>onChange({signingFields})} previewSignatures parties={[{party:'A',name:input.partyA||'First party',email:input.partyAEmail},{party:'B',name:input.partyB||'Second party',email:input.partyBEmail}]} evidence={evidence}/>
      {children}
    </div>
  </section>;
}
