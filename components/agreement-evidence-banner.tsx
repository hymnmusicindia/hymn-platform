import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowUpRight, FilePenLine } from 'lucide-react';
import s from './agreement-evidence-banner.module.css';
export function AgreementEvidenceBanner({ai=false}:{ai?:boolean}){
 return <aside className={s.banner} aria-label="Prepare an agreement for your rights evidence"><div className={s.icon}><FilePenLine size={23}/></div><div><span>HYMN AGREEMENT STUDIO</span><h3>Give your rights evidence a clearer story.</h3><p>{ai?'Document AI-tool permissions, receipts and collaborator splits in one agreement. Keep the original AI receipt and applicable licence with your submission.':'Prepare a beat licence, collaborator splits and the terms behind your recording in one agreement.'}</p><small>Organized evidence supports review. Approval depends on your recording’s rights, quality and store compatibility.</small></div><Link href={ai?'/agreements?source=ai':'/agreements'} target="_blank" rel="noopener noreferrer">Make an agreement<ArrowUpRight size={16}/><small>₹100 base · ₹50 per optional clause</small></Link></aside>;
}
export function AgreementEvidenceLayout({ai,hasUpload,children}:{ai:boolean;hasUpload:boolean;children:ReactNode}){return <div className={s.layout} data-upload={hasUpload}>{children}<AgreementEvidenceBanner ai={ai}/></div>}
