'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
export function FirstReleaseAdminToggle({active,canManage}:{active:boolean;canManage:boolean}) {
  const router=useRouter();const [pending,setPending]=useState(false);const [message,setMessage]=useState('');
  async function change(){
    setPending(true);setMessage('');
    try{const response=await fetch('/api/admin/promotions/first-release',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({active:!active})});const data=await response.json();if(!response.ok)throw Error(data.error||'Could not change the offer.');setMessage(data.active?'First-release offer enabled.':'First-release offer paused.');router.refresh();}
    catch(error){setMessage(error instanceof Error?error.message:'Could not change the offer.');}finally{setPending(false);}
  }
  return <section className="my-6 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5" aria-label="First-release offer controls"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-lg font-semibold">First-release offer</h2><p className="mt-1 text-sm text-[var(--text-muted)]">{active?'Enabled for eligible artists.':'Paused. New releases use normal pricing.'}</p></div>{canManage&&<button type="button" className={active?'btn-outline':'btn-primary'} disabled={pending} onClick={()=>void change()}>{pending?'Saving…':active?'Pause first-release offer':'Enable first-release offer'}</button>}</div><p className="mt-3 text-sm text-[var(--text-muted)]">Pausing stops new claims. Existing redemptions and previously issued checkout quotes are preserved. Enabling keeps the existing eligibility rules, campaign dates and usage limits.</p><p role="status" className="mt-2 text-sm">{message}</p></section>;
}
