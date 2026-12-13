import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowUpRight, FilePenLine } from 'lucide-react';
import s from './agreement-evidence-banner.module.css';
export function AgreementEvidenceBanner({ai=false}:{ai?:boolean}){
 return <aside className={s.banner} aria-label="Prepare an agreement for your rights evidence"><div className={s.icon}><FilePenLine size={21}/></div><div className={s.copy}><span>HYMN AGREEMENT STUDIO</span><h3>A clear deal. A confident next step.</h3><p>{ai?'Put your AI permissions and collaborator terms in writing. Keep the original tool receipt with your release.':'Agree on the beat licence, credits and splits before your music goes out.'}</p><small>Saved in HYMN Cloud after payment. Invite both parties to sign.</small></div><div className={s.action}><Link href={ai?'/agreements?source=ai':'/agreements'} target="_blank" rel="noopener noreferrer">Create an agreement<ArrowUpRight size={16}/></Link><small>₹100 document · ₹50 per optional clause</small></div></aside>;
}
export function AgreementEvidenceLayout({ai,hasUpload,children}:{ai:boolean;hasUpload:boolean;children:ReactNode}){return <div className={s.layout} data-upload={hasUpload}>{children}<AgreementEvidenceBanner ai={ai}/></div>}
