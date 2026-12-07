import { z } from 'zod';
import { beatSpecialTermsSchema, specialTermsClauses } from './beat-special-terms';

export const AGREEMENT_VERSION='2026-12-07';
export const agreementTemplates=[
  {id:'beat',name:'Beat licence',tag:'License your sound',description:'Exclusive or non-exclusive use, source rights and credits.',useWhen:'An artist is licensing an existing beat for a new recording.',parties:'Producer / licensor + artist / licensee',includes:'Licence scope · source permissions · credits · optional royalties',icon:'disc'},
  {id:'production',name:'Producer × artist',tag:'Define the collaboration',description:'Deliverables, fees, master royalties and publishing shares.',useWhen:'A producer and artist are creating a track together.',parties:'Producer + artist',includes:'Deliverables · production fees · composition and master shares',icon:'headphones'},
  {id:'splits',name:'Two-party split sheet',tag:'Credit every contribution',description:'Record two writers’ composition shares and master ownership.',useWhen:'Two collaborators need to document ownership before release.',parties:'Two contributors',includes:'Composition percentages · master ownership · registrations',icon:'users'},
  {id:'session',name:'Session musician release',tag:'Clear the performance',description:'Recording consent, a session fee and performer credit.',useWhen:'A musician contributes a recorded performance to your track.',parties:'Session performer + commissioning artist / producer',includes:'Performance consent · session fee · agreed credit',icon:'mic'},
] as const;
export const agreementPrice=(plan:'standard'|'custom')=>plan==='standard'?10000:50000;
const short=z.string().trim().min(2).max(160);
const standardAgreementInputSchema=z.object({
  template:z.enum(['beat','production','splits','session']),plan:z.enum(['standard','custom']),
  contactEmail:z.string().trim().email().max(254).transform(v=>v.toLowerCase()),
  partyA:short,partyB:short,partyAEmail:z.string().trim().email().max(254),partyBEmail:z.string().trim().email().max(254),
  partyAAddress:z.string().trim().min(5).max(500),partyBAddress:z.string().trim().min(5).max(500),
  workTitle:short,date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Choose a valid date.'),
  licence:z.enum(['non-exclusive','exclusive']),feeINR:z.number().min(0).max(100000000),
  territory:short,termMonths:z.number().int().min(1).max(1200),credit:short,
  deliverables:z.string().trim().min(5).max(2000),jurisdiction:short,
  compositionShareA:z.number().min(0).max(100),masterShareA:z.number().min(0).max(100),
  source:z.enum(['original','licensed','unresolved']),sourceDetails:z.string().trim().max(3000),
  authorizationNeeded:z.boolean(),authorizationAttested:z.boolean(),rightsAttested:z.literal(true),adultConfirmed:z.literal(true),serviceTermsAccepted:z.literal(true),
  brief:z.string().trim().max(6000),specialTerms:beatSpecialTermsSchema.optional(),
}).strict().superRefine((v,ctx)=>{
  if(v.source==='unresolved')ctx.addIssue({code:'custom',path:['source'],message:'Resolve source permissions before purchasing a document.'});
  if(v.source==='licensed'&&v.sourceDetails.length<10)ctx.addIssue({code:'custom',path:['sourceDetails'],message:'Identify the authorized source, material, licence reference and usage restrictions.'});
  if(v.source==='licensed'&&v.licence==='exclusive')ctx.addIssue({code:'custom',path:['licence'],message:'Non-exclusive source material cannot be offered as exclusive. Choose non-exclusive or request guidance before proceeding.'});
  if(v.authorizationNeeded&&!v.authorizationAttested)ctx.addIssue({code:'custom',path:['authorizationAttested'],message:'Confirm you hold the required contributor authorizations.'});
  if(v.plan==='custom'&&v.brief.length<30)ctx.addIssue({code:'custom',path:['brief'],message:'Describe the custom clauses and outcome in at least 30 characters.'});
});
const optionalText=(max=160)=>z.string().trim().max(max).default('');
const customAgreementInputSchema=z.object({
 ...standardAgreementInputSchema.shape,
 template:z.enum(['custom','beat','production','splits','session']).default('custom'),plan:z.literal('custom'),
 partyA:optionalText(),partyB:optionalText(),partyAEmail:optionalText(254),partyBEmail:optionalText(254),partyAAddress:optionalText(500),partyBAddress:optionalText(500),
 workTitle:z.string().trim().max(160).default('Custom agreement request'),date:optionalText(40),licence:z.enum(['non-exclusive','exclusive']).default('non-exclusive'),
 feeINR:z.number().min(0).max(100000000).default(0),territory:z.string().trim().max(160).default('Worldwide'),termMonths:z.number().int().min(1).max(1200).default(36),credit:optionalText(),deliverables:optionalText(2000),jurisdiction:optionalText(),
 compositionShareA:z.number().min(0).max(100).default(50),masterShareA:z.number().min(0).max(100).default(50),source:z.enum(['original','licensed','unresolved']).default('unresolved'),sourceDetails:optionalText(3000),authorizationNeeded:z.boolean().default(false),authorizationAttested:z.boolean().default(false),rightsAttested:z.boolean().default(false),brief:optionalText(6000),
}).strict();
export const agreementInputSchema=z.union([standardAgreementInputSchema,customAgreementInputSchema]);
export type AgreementInput=z.infer<typeof agreementInputSchema>;
export const agreementDocumentSchema=z.object({title:z.string().trim().min(3).max(180),clauses:z.array(z.object({title:z.string().trim().min(2).max(180),body:z.string().trim().min(5).max(6000)}).strict()).min(3).max(40)}).strict();
export type AgreementDocument=z.infer<typeof agreementDocumentSchema>;
export const agreementStatusLabel=(status:string)=>({DRAFT:'Draft',AWAITING_PAYMENT:'Payment pending',AWAITING_BRIEF:'Tell us what you need',QUEUED:'Brief received',DRAFTING:'Being drafted',DELIVERED:'Ready to review',REVISION_REQUESTED:'Revision requested',COMPLETED:'Completed',REFUNDED:'Payment reversed',PAYMENT_REVIEW:'Payment under review'} as Record<string,string>)[status]||status;

/** Shared between the live preview, frozen purchase and downloadable document. */
export function buildStudioAgreement(input:Partial<AgreementInput>):AgreementDocument {
  if(input.template==='custom'){
    const base=buildStudioAgreement({...input,template:'beat'});
    return {title:input.workTitle&&input.workTitle!=='Custom agreement request'?input.workTitle:'Custom agreement draft',clauses:[
      {title:'Parties and purpose',body:'[Drafting note: identify the actual parties, their roles and the purpose described in the paid brief.]'},
      {title:'Agreed scope and obligations',body:'[Drafting note: write the scope, deliverables, payment obligations and dates after reviewing the customer brief.]'},
      {title:'Rights, permissions and execution',body:'[Drafting note: establish the relevant rights, restrictions, any evidence required and the execution terms for this specific agreement.]'},
      ...base.clauses.filter(clause=>['HYMN’s role and service boundaries','Create your next agreement with HYMN'].includes(clause.title))]};
  }
  const a=input.partyA||'[First party legal name]',b=input.partyB||'[Second party legal name]',work=input.workTitle||'[Work title]';
  const template=agreementTemplates.find(t=>t.id===input.template)||agreementTemplates[0];
  const clauses=[
    {title:'Parties, work and effective date',body:`This agreement is between ${a} (${input.partyAEmail||'[email]'}; ${input.partyAAddress||'[address]'}) and ${b} (${input.partyBEmail||'[email]'}; ${input.partyBAddress||'[address]'}) concerning “${work}”. The proposed effective date is ${input.date||'[date]'}. It takes effect only when both parties validly accept or execute it. The HYMN document-service payment is separate from consideration between these parties.`},
    {title:'Deliverables and consideration',body:`The agreed deliverables and schedule are: ${input.deliverables||'[Describe files, services and delivery date]'}. The fee payable by the second party to the first party is INR ${input.feeINR??0}, due on delivery of the agreed deliverables unless a custom clause states otherwise. No additional revisions or services are implied by this underlying music arrangement.`},
  ];
  if(input.template==='splits')clauses.push({title:'Composition and master splits',body:`For the composition of “${work}”, ${a} holds ${input.compositionShareA??50}% and ${b} holds ${100-(input.compositionShareA??50)}%. For ownership of the new master recording, ${a} holds ${input.masterShareA??50}% and ${b} holds ${100-(input.masterShareA??50)}%. These are distinct rights. Both parties confirm that these percentages account for the entire work between them and that no other contributor is omitted. Registrations and royalty collection mandates must reflect these agreed shares; HYMN does not automatically register or administer them. Works with more contributors require a custom document.`});
  else if(input.template==='session')clauses.push({title:'Performance consent and retained rights',body:`${a} authorizes ${b} to record, edit, mix, reproduce, distribute and commercially exploit the identified session performance as part of “${work}” in ${input.territory||'[territory]'} for ${input.termMonths??36} months from the effective date, subject to the stated fee and credit. This consent concerns only the identified performance and does not transfer unrelated recordings, composition ownership, name or likeness endorsements, or non-waivable statutory performer rights. Additional synchronization and endorsement uses require express written permission.`});
  else clauses.push({title:'Licence grant and scope',body:`${a} grants ${b} a ${input.licence||'non-exclusive'}, non-transferable licence to incorporate the identified beat or production into one new recording, distribute and monetize that recording, and perform it publicly in ${input.territory||'[territory]'} for ${input.termMonths??36} months from the effective date. Standalone resale, sample redistribution, third-party sublicensing and advertising, film or game synchronization require separate written permission. ${input.licence==='exclusive'?'Future conflicting grants are prohibited, but valid earlier non-exclusive licences survive. Exclusivity does not itself assign copyright.':'The first party may continue granting licences to others. No exclusive source ownership or automated Content ID entitlement is created.'}`});
  if(input.template==='production')clauses.push({title:'Authorship and ownership',body:`The parties record composition shares of ${input.compositionShareA??50}% for ${a} and ${100-(input.compositionShareA??50)}% for ${b}; master ownership shares are ${input.masterShareA??50}% and ${100-(input.masterShareA??50)}% respectively. The producer retains any pre-existing beat rights except to the extent expressly licensed above. These shares concern the newly created work only, cannot include rights held by other contributors, and do not themselves configure a distributor split. Any further assignment must be separately signed.`});
  if(input.template==='beat')clauses.push({title:'Retained ownership',body:`${a} retains copyright in the underlying beat recording and composition and all rights not expressly licensed. ${b} retains ownership of their original lyrics, vocals and other additions. No publishing share, copyright assignment or additional payment obligation is inferred; additional producer payments arise only from the special commercial clauses expressly recorded in this agreement.`});
  clauses.push({title:'Source rights, approvals and evidence',body:`The first party declares ${input.source==='licensed'?'licensed third-party source material':'original or exclusively controlled material'}. Source disclosure: ${input.sourceDetails||'No third-party sample or non-exclusive loop is declared.'} Licences from any authorized source may be attached; a provider name alone is not clearance. The party supplying each component warrants that it holds all necessary commercial-use and onward-licensing permissions, and must disclose restrictions. Shared loops and royalty-free sources remain non-exclusive. Relevant authorization evidence is linked below and appended to this document. Missing optional attachments do not waive the obligation to obtain required written contributor permissions.`});
  if(input.specialTerms)clauses.push(...specialTermsClauses(input.specialTerms));
  clauses.push(
    {title:'Credit and registrations',body:`Use the credit “${input.credit||'[Agreed credit]'}” wherever release metadata and platform descriptions permit. Each party must accurately identify authorship and respect the other party’s retained rights. Content ID or similar automated claiming is prohibited for non-exclusive/shared source material and requires a separate documented eligibility review for fully controlled exclusive material. No party may claim rights it does not hold.`},
    {title:'Claims, breach and cooperation',body:'Each party is responsible for its own material and representations and must promptly disclose conflicting grants or copyright claims. The parties must cooperate with reasonable evidence requests and address a material breach within 30 days of written notice, where capable of cure. Unresolved material breach permits termination of the affected grant, subject to accrued obligations and mandatory law. Rights holders and valid earlier licensees retain their rights.'},
    {title:'HYMN’s role and service boundaries',body:'Unless HYMN expressly accepts a specific responsibility in a separate written undertaking issued by an authorized HYMN representative, HYMN acts solely as a facilitator of document preparation, payments, storage and delivery. Merely naming HYMN in a document does not create that undertaking. HYMN is not a party to the underlying music transaction, does not certify ownership, clear samples, guarantee enforceability or guarantee any party’s material, representations, performance or payment. This service does not include legal representation, certified DSC/Aadhaar eSign, notarization, stamp duty, automatic royalty collection or distributor registration. The parties must review the document, obtain suitable independent legal advice where needed, and arrange valid execution and any applicable stamping. Nothing excludes non-excludable liability, mandatory rights or HYMN’s expressly accepted obligations.'},
    {title:'Governing law and resolution',body:`The parties will first try good-faith written resolution. Subject to mandatory consumer rights and applicable law, this agreement is governed by Indian law and disputes are subject to competent courts in ${input.jurisdiction||'[jurisdiction city]'}. Any amendment must be accepted by both parties in writing. Copyright and non-waivable rights remain subject to applicable law.`},
    {title:'Execution',body:`First party: ${a}\nSignature: ____________________    Date: ____________________\n\nSecond party: ${b}\nSignature: ____________________    Date: ____________________\n\nGenerated documents remain unsigned until the parties sign through the optional recorded electronic-signature workflow or arrange another valid form of execution. Required formalities remain applicable. A HYMN service receipt is not a signature or proof of copyright clearance.`},
    {title:'Create your next agreement with HYMN',body:'Want to make an agreement like this? Visit HYMN Agreement Studio at https://hymnmusic.fun/agreements. For inquiries, visit https://hymnmusic.fun/contact or email hymnmusicindia@gmail.com. Separately scoped inquiries or advisory work about existing agreements carry an additional quoted fee, payable only after you accept the quote. The callback and one revision included with the custom drafting service remain included; statutory rights and support for payment, access or delivery problems are unaffected.'},
  );
  return {title:template.name+' agreement',clauses};
}
