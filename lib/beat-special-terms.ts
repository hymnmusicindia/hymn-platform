import { z } from 'zod';

export const beatSpecialTermsSchema = z.object({
  royalty: z.object({
    percent: z.number().min(0.01).max(100),
    basis: z.enum(['NET_RECEIPTS', 'NET_PROFIT']),
    startsAtStreams: z.number().int().min(0).max(2147483647),
    accounting: z.enum(['QUARTERLY', 'SEMIANNUAL', 'ANNUAL']),
    recoupmentCapINR: z.number().min(0).max(100000000),
  }).strict().optional(),
  fee: z.object({
    amountINR: z.number().min(1).max(100000000),
    cadence: z.enum(['ONCE', 'MONTHLY', 'ANNUAL']),
    startsAtStreams: z.number().int().min(0).max(2147483647),
  }).strict().optional(),
}).strict();
export type BeatSpecialTerms = z.infer<typeof beatSpecialTermsSchema>;

export function specialTermsClauses(value: unknown): Array<{title:string;body:string}> {
  if (value == null) return [];
  const terms = beatSpecialTermsSchema.parse(value);
  const clauses: Array<{title:string;body:string}> = [];
  const money = (amount:number) => `INR ${amount.toLocaleString('en-IN',{maximumFractionDigits:2})}`;
  const trigger = (streams:number) => streams ? `the first day of the next calendar month after the licensed recording(s) collectively reach ${streams.toLocaleString('en-IN')} legitimate cumulative audio streams across all services, supported by distributor statements` : 'the first commercial release of a licensed recording';
  if (terms.royalty) {
    const r=terms.royalty;
    const basis=r.basis==='NET_PROFIT'
      ? `net recording profit: recording receipts after platform/distributor fees, taxes collected for authorities, refunds and chargebacks, less documented third-party recording, mixing, mastering and marketing costs up to a cumulative deduction cap of ${money(r.recoupmentCapINR)} per purchase. No overhead, unrelated expenses or double deductions are permitted; no negative balance is payable by the producer`
      : 'net recording receipts actually received by the buyer after platform/distributor fees, taxes collected for authorities, refunds and chargebacks only; recording and marketing costs are not deductible';
    clauses.push({title:'Additional producer royalty',body:`The buyer owes the producer ${r.percent}% of ${basis} attributable solely to the new recording(s) made under this purchase, including audio/video monetisation, downloads and master sync receipts. Composition/publishing income, live performance fees, merchandise and unrelated works are excluded. Accrual starts on ${trigger(r.startsAtStreams)} and applies prospectively, with no retroactive charge. Statements and payment are due within 45 days after each ${r.accounting==='QUARTERLY'?'calendar quarter':r.accounting==='SEMIANNUAL'?'calendar half-year':'calendar year'} end, including nil statements, for the remaining licence term while covered income is received.`});
  }
  if (terms.fee) {
    const f=terms.fee;
    clauses.push({title:'Additional contractual fee',body:`In addition to the checkout licence price, the buyer owes the producer ${money(f.amountINR)} ${f.cadence==='ONCE'?'once only':f.cadence==='MONTHLY'?'per month':'per year'}. The obligation starts on ${trigger(f.startsAtStreams)}. The first payment is due within 30 days of that date${f.cadence==='ONCE'?'':`; later payments fall due on each ${f.cadence==='MONTHLY'?'monthly':'annual'} anniversary for the remaining licence term, without proration`}. This is a separate fee, not an advance against royalties; no amount is charged automatically by HYMN.`});
  }
  if (clauses.length) clauses.push({title:'Accounting, audit and administration',body:'The buyer must notify the producer of a threshold within 30 days, retain recording-specific statements and permitted cost receipts for three years, and provide reasonable supporting records. Once per calendar year, the producer may have an independent accountant inspect only relevant records on 30 days notice at the producer cost, subject to confidentiality. Payments are made directly between the parties through an agreed lawful method, subject to mandatory withholding and tax documentation. HYMN does not monitor external streams, collect these additional amounts, guarantee payment or automatically configure distribution splits. These obligations apply to every licence tier and are separate from HYMN marketplace fees. They do not assign publishing or change contributor splits; those require a separate signed split sheet. Amendments require both parties written agreement and cannot retroactively alter an issued licence.'});
  return clauses;
}
