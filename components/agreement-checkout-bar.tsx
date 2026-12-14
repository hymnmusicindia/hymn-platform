"use client";
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import { agreementQuote, type AgreementInput } from '@/lib/agreement-studio';
import { AgreementHelp } from './agreement-help';
import s from './agreement-checkout-bar.module.css';

export function AgreementCheckoutBar({input,busy,onReview}:{input:Partial<AgreementInput>;busy:boolean;onReview:()=>void}) {
  const [mounted,setMounted] = useState(false);
  useEffect(()=>setMounted(true),[]);
  const quote = agreementQuote(input);
  if (!mounted) return null;
  return createPortal(<section className={s.bar} aria-label="Document total and payment"><div className={s.total}><span>Document total <AgreementHelp topic="total"/></span><strong>₹{quote.totalMinor/100}</strong><small>₹100 base · {quote.items.length} optional {quote.items.length===1?'clause':'clauses'} · music fees separate</small></div><div className={s.actions}><button type="button" onClick={onReview}>Review & evidence</button><button type="submit" form="agreement-details" disabled={busy}>{busy?'Saving…':'Continue to payment'}<ArrowRight size={16}/></button></div></section>,document.body);
}
