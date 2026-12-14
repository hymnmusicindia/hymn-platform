"use client";
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useAccessibleDialog } from './ui/use-accessible-dialog';
import { agreementDefinitions } from '@/lib/agreement-definitions';
import s from './agreement-help.module.css';

export function AgreementHelp({topic,title,body}:{topic?:string;title?:string;body?:string}) {
  const [open,setOpen] = useState(false);
  const definition = topic ? agreementDefinitions[topic] : undefined;
  const heading = title || definition?.title || 'Agreement detail';
  const text = body || definition?.body || '';
  const ref = useAccessibleDialog(open,()=>setOpen(false));
  return <><button type="button" className={s.trigger} aria-label={`What is ${heading.toLowerCase()}?`} aria-haspopup="dialog" onClick={event=>{event.preventDefault();event.stopPropagation();setOpen(true)}}>?</button>{open&&createPortal(<div className={s.backdrop} onMouseDown={event=>{if(event.target===event.currentTarget)setOpen(false)}}><section ref={ref} className={s.dialog} role="dialog" aria-modal="true" aria-label={heading} tabIndex={-1}><header><h2>{heading}</h2><button type="button" aria-label="Close definition" onClick={()=>setOpen(false)}><X size={20}/></button></header><p>{text}</p><button className={s.done} type="button" onClick={()=>setOpen(false)}>Got it</button></section></div>,document.body)}</>;
}
