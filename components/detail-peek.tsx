'use client';
import { useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Plus } from 'lucide-react';
import { CustomerDialog } from './customer-dialog';
import { useAccessibleDialog } from './ui/use-accessible-dialog';
import s from './quick-view.module.css';

/** Keep the decision in view; reveal secondary information without losing context. */
export function DetailPeek({title,label='View details',eyebrow='A closer look',children,actionLabel,actionHref,onAction,className}:{title:string;label?:string;eyebrow?:string;children:ReactNode;actionLabel?:string;actionHref?:string;onAction?:()=>void;className?:string}) {
  const [open,setOpen]=useState(false),id=useId();
  const ref=useAccessibleDialog(open,()=>setOpen(false));
  return <><button type="button" className={className||s.peek} aria-label={`${label} for ${title}`} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>{label}<Plus size={15}/></button>
    <CustomerDialog open={open} titleId={`detail-${id}`} title={title} eyebrow={eyebrow} dialogRef={ref} onClose={()=>setOpen(false)} sheet footer={<>{actionLabel&&(actionHref?<Link href={actionHref} className="btn-primary">{actionLabel}<ArrowUpRight size={15}/></Link>:onAction?<button type="button" className="btn-primary" onClick={()=>{onAction();setOpen(false);}}>{actionLabel}</button>:null)}<button type="button" className="btn-outline" onClick={()=>setOpen(false)}>Done</button></>}><div className={s.content}>{children}</div></CustomerDialog>
  </>;
}
