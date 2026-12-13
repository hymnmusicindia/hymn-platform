"use client";
import Image from 'next/image';
import { useState, type ReactNode } from 'react';
import { AgreementSignatureEditor, type AgreementSignatureDraft } from './agreement-signature-editor';
import { agreementDisplayContent, type AgreementDocument } from '@/lib/agreement-studio';
import type { AgreementSignatureRecord } from '@/lib/agreement-signature';
import { documentSigningFields, type AgreementField } from '@/lib/agreement-fields';
import { AgreementFieldArea, AgreementFieldPalette, type FieldTool } from './agreement-fields';
import f from './agreement-fields.module.css';
import s from './agreement-studio.module.css';
export function AgreementDocumentPreview({document:agreement,reference='LIVE PREVIEW',evidence=[],signatures=[],parties,previewSignatures=false,signableParty,onSign,executionActions,onFieldsChange,onSaveFields,fieldsDirty=false,fieldsSaving=false,fieldValues={},onFill}:{fieldValues?:Record<string,string>;onFill?:(id:string,value:string)=>void;document:AgreementDocument;reference?:string;evidence?:Array<{id:string;filename:string;href?:string}>;signatures?:AgreementSignatureRecord[];parties?:Array<{party:'A'|'B';name:string;email?:string}>;previewSignatures?:boolean;signableParty?:'A'|'B';onSign?:(party:'A'|'B')=>void;executionActions?:ReactNode;onFieldsChange?:(fields:AgreementField[])=>void;onSaveFields?:()=>void;fieldsDirty?:boolean;fieldsSaving?:boolean}) {
 const [editing,setEditing]=useState<'A'|'B'|null>(null),[marks,setMarks]=useState<Partial<Record<'A'|'B',AgreementSignatureDraft>>>({});
 const [party,setParty]=useState<'A'|'B'>('A'),[tool,setTool]=useState<FieldTool|null>(null);
 const names=parties||(['A','B'] as const).map(party=>({party,name:signatures.find(item=>item.party===party)?.partyName||`${party==='A'?'First':'Second'} party`,email:signatures.find(item=>item.party===party)?.partyEmail}));
 const {clauses,footer}=agreementDisplayContent(agreement);
 const [pendingFields,setPendingFields]=useState<AgreementField[]|null>(null),[pendingTool,setPendingTool]=useState<FieldTool|null>(null);
 function changeTool(next:FieldTool|null){if(next?.party==='A'&&(next.type==='signature'||next.type==='initials')&&!marks.A&&!signatures.some(s=>s.party==='A'&&s.mode)){setPendingTool(next);setEditing('A');return;}setTool(next)}
 function changeFields(next:AgreementField[]){if(next.some(field=>field.party==='A'&&(field.type==='signature'||field.type==='initials')&&!fields.some(existing=>existing.id===field.id))&&!marks.A&&!signatures.some(s=>s.party==='A'&&s.mode)){setPendingFields(next);setEditing('A');return;}onFieldsChange?.(next)}
 const fields=documentSigningFields(agreement);
 const count=signatures.filter(item=>item.signedAt).length;
 const displayed=[...signatures];
 for(const person of names){const mark=marks[person.party];if(mark&&!displayed.some(item=>item.party===person.party&&item.signedAt))displayed.push({id:`preview-${person.party}`,party:person.party,partyName:person.name,partyEmail:person.email||'',documentNumber:0,documentHash:'',...mark,strokes:mark.strokes||null,image:mark.image||null,signedAt:null,mailState:'PREVIEW',expiresAt:'',consentVersion:''})}
 function selectSignature(target:'A'|'B'){if(previewSignatures)setEditing(target);else onSign?.(target)}
 function area({clause,content=false,children}:{clause:string;content?:boolean;children?:ReactNode}){return <AgreementFieldArea clause={clause} content={content} fields={fields.filter(field=>field.clause===clause&&Boolean(field.placement==='content')===content)} allFields={fields} onChange={onFieldsChange?changeFields:undefined} tool={tool} onToolUsed={()=>setTool(null)} signatures={displayed} signableParty={signableParty} onSign={selectSignature} previewOnly={previewSignatures||Boolean(marks.A)} values={fieldValues} onFill={onFill}>{children}</AgreementFieldArea>}
 return <div>
 {onFieldsChange&&<div className={f.toolbar}><div><strong>Design the signing experience</strong><br/><span>Fields belong to the selected party. Invitations follow after payment.</span></div>{previewSignatures&&<button type="button" onClick={()=>setEditing('A')}>Preview signature</button>}{onSaveFields&&<button type="button" disabled={!fieldsDirty||fieldsSaving} onClick={onSaveFields}>{fieldsSaving?'Saving…':fieldsDirty?'Save field layout':'Layout saved'}</button>}</div>}
 <div className={f.workspace} data-editable={Boolean(onFieldsChange)}>{onFieldsChange&&<AgreementFieldPalette party={party} onPartyChange={setParty} tool={tool} onToolChange={changeTool} fields={fields} onChange={changeFields} names={names}/>}
 <article className={s.paper} aria-label="Agreement preview"><header><Image className={s.paperLogo} src="/assets/hymn-music-logo-white.png" alt="HYMN Music" width={104} height={35}/><span>AGREEMENT STUDIO<br/>{reference}</span></header>
 {area({clause:"Document heading",content:true,children:<div className={s.paperTitle}><span>{count?`${count}/2 ELECTRONIC SIGNING RECORDS`:'PREPARED FOR REVIEW · UNSIGNED'}</span><h2>{agreement.title}</h2><p>Review your terms and assigned fields. Each party signs through a private invitation. Only the initiator sets field positions; invited signers fill their own assigned fields.</p></div>})}
 <ol>{clauses.map((clause,index)=><li key={clause.title}><span>{String(index+1).padStart(2,'0')}</span><div>{area({clause:clause.title,content:true,children:<><h3>{clause.title}</h3><p><LinkedText text={clause.body}/></p></>})}{area({clause:clause.title})}{(clause.title==='Execution'||index===clauses.length-1&&!clauses.some(item=>item.title==='Execution'))&&executionActions}</div></li>)}</ol>
 {evidence.length>0&&<section className={s.paperEvidence}><h3>Authorization evidence</h3>{evidence.map((item,index)=>item.href?<a key={item.id} href={item.href}>Appendix {index+1} · {item.filename}</a>:<p key={item.id}>Appendix {index+1} · {item.filename}</p>)}<small>PDF downloads include clickable links to these appendices.</small></section>}
 <footer>{footer&&area({clause:footer.title})}{area({clause:"Document footer",content:true,children:<>{footer&&<><h3>{footer.title}</h3><p><LinkedText text={footer.body}/></p></>}<p>{count?'Prepared through HYMN · Electronic signing marks recorded for the identified parties.':'Prepared through HYMN · An unsigned document for the identified parties.'}</p></>})}</footer></article>
 </div>{editing&&<AgreementSignatureEditor name={names.find(person=>person.party===editing)?.name||''} previewOnly onClose={()=>{setEditing(null);setPendingFields(null);setPendingTool(null)}} onApply={mark=>{setMarks(current=>({...current,[editing]:mark}));if(pendingFields){onFieldsChange?.(pendingFields);setPendingFields(null)}if(pendingTool){setTool(pendingTool);setPendingTool(null)}setEditing(null)}}/>}</div>;
}

function LinkedText({text}:{text:string}){return text.split(/(https:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/g).map((part,i)=>/^https:\/\//.test(part)?<a key={i} href={part.replace(/[.,;]$/,'')} target="_blank" rel="noopener noreferrer">{part}</a>:/^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(part)?<a key={i} href={`mailto:${part}`}>{part}</a>:part)}
