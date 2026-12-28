'use client';
import {useState} from 'react';
import {BookOpen,Link2} from 'lucide-react';
import {operationsPlaybooks,teamOperationsPlaybooks} from '@/lib/operations-playbooks';
import s from './operations-playbook.module.css';
export function OperationsPlaybook({module,links,kind="admin"}:{kind?:"admin"|"team";module:string;links:{key:string;label:string;href:string}[]}){
 const guide=(kind==='team'?teamOperationsPlaybooks:operationsPlaybooks)[module];const[message,setMessage]=useState('');
 if(!guide)return null;
 return <details className={s.root}><summary><BookOpen size={13}/>Workflow</summary><div className={s.panel}><h3>{guide.purpose}</h3><ol>{guide.steps.map(step=><li key={step}>{step}</li>)}</ol><nav aria-label="Related operational tools">{guide.related.flatMap(key=>{const link=links.find(item=>item.key===key);return link?[<a key={key} href={link.href}>{link.label} →</a>]:[]})}</nav><button type="button" onClick={()=>{void navigator.clipboard.writeText(location.href).then(()=>setMessage('Link copied.')).catch(()=>setMessage('Copy the current address from your browser.'));}}><Link2 size={12}/>Copy workspace link</button>{message&&<p role="status">{message}</p>}</div></details>;
}
