import { z } from 'zod';
import type { AgreementSignatureRecord } from './agreement-signature';

export const agreementFieldTypes = ['signature', 'initials', 'name', 'date', 'email', 'text'] as const;
export const agreementFieldLabels = { signature: 'Signature', initials: 'Initials', name: 'Full name', date: 'Date signed', email: 'Email', text: 'Text' } as const;
export const agreementFieldSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/), type: z.enum(agreementFieldTypes), party: z.enum(['A', 'B']),
  clause: z.string().trim().min(1).max(180), x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  placement: z.enum(['content']).optional(), fillable: z.boolean().optional(),
  width: z.number().min(.18).max(.65), height: z.number().min(.18).max(.5), value: z.string().trim().max(120).optional(),
}).strict().refine(field => field.x + field.width <= 1.001 && field.y + field.height <= 1.001, 'Keep the entire field inside the document.');
export const agreementFieldsSchema = z.array(agreementFieldSchema).max(60).refine(fields => new Set(fields.map(field => field.id)).size === fields.length, 'Every field needs a unique ID.');
export type AgreementField = z.infer<typeof agreementFieldSchema>;
export function defaultAgreementFields(clause = 'Execution'): AgreementField[] {
  return (['A', 'B'] as const).flatMap((party, index) => [
    { id: `signature-${party}`, type: 'signature' as const, party, clause, x: index * .52, y: .06, width: .46, height: .38 },
    { id: `name-${party}`, type: 'name' as const, party, clause, x: index * .52, y: .49, width: .46, height: .2 },
    { id: `date-${party}`, type: 'date' as const, party, clause, x: index * .52, y: .76, width: .46, height: .2 },
  ]);
}
export function documentSigningFields(document: { clauses: Array<{ title: string }>; fields?: AgreementField[] }): AgreementField[] {
  return document.fields ?? defaultAgreementFields(document.clauses.find(clause => clause.title === 'Execution')?.title || document.clauses.at(-1)?.title);
}
export function agreementFieldText(field: AgreementField, signature?: AgreementSignatureRecord): string {
  if (field.type === 'text') return signature?.fieldValues?.[field.id] || field.value || (field.fillable ? 'Fill in text' : 'Agreed text');
  if (!signature?.mode) return agreementFieldLabels[field.type];
  if (field.type === 'date') return signature.signedAt ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(signature.signedAt)) : 'Date recorded on signing';
  if (field.type === 'email') return signature.partyEmail;
  if (field.type === 'initials') return (signature.name || signature.partyName).split(/\s+/).filter(Boolean).map(name => Array.from(name)[0]).join('').slice(0,12);
  return signature.name || signature.partyName;
}
export function validateDocumentFields(document: { clauses: Array<{ title: string }>; fields?: AgreementField[] }) {
  const fields = documentSigningFields(document);
  if (fields.some(field => !['Document heading', 'Document footer'].includes(field.clause) && document.clauses.filter(clause => clause.title === field.clause).length !== 1)) throw Error('A signing field refers to a removed clause. Place it on the current document.');
  if (fields.some(field => field.type === 'text' && !field.fillable && !field.value?.trim())) throw Error('Enter the agreed text for every text field before saving or sending invitations.');
  for (const party of ['A', 'B']) if (!fields.some(field => field.party === party && field.type === 'signature')) throw Error(`Add a signature field for the ${party === 'A' ? 'first' : 'second'} party before sending invitations.`);
}


export function validateFieldResponses(fields: AgreementField[], party: 'A'|'B', values: Record<string,string>) {
  const allowed=fields.filter(field=>field.party===party&&field.type==='text'&&field.fillable);
  if(Object.keys(values).some(id=>!allowed.some(field=>field.id===id)))throw Error('You can only fill text fields assigned to you.');
  if(allowed.some(field=>!values[field.id]?.trim()))throw Error('Fill every text field assigned to you before signing.');
}
