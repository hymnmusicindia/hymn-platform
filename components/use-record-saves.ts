'use client';
import { useCallback, useEffect, useState } from 'react';
import type { WorkspacePreferences } from '@/lib/workspace-preferences-policy';
/** Explicit personal collections; membership never grants access to a record. */
export function useRecordSaves(namespace:string,enabled=true) {
  const [data,setData]=useState<WorkspacePreferences|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{if(!enabled)return;const abort=new AbortController();setData(null);setError('');fetch(`/api/workspace-preferences/${namespace}`,{cache:'no-store',signal:abort.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error||'Your collection could not load.');return body;}).then(setData).catch(cause=>{if(!abort.signal.aborted)setError(cause instanceof SyntaxError ? 'Your saved collection is temporarily unavailable. Please try again.' : cause.message);});return()=>abort.abort();},[namespace,enabled,retry]);
  const toggle=useCallback(async(id:string)=>{if(!data||busy)return;setBusy(true);setError('');const ids=data.bookmarks||[],bookmarks=ids.includes(id)?ids.filter(value=>value!==id):[...ids,id];if(bookmarks.length>24){setError('Your collection can hold up to 24 records. Remove one first.');setBusy(false);return;}try{const response=await fetch(`/api/workspace-preferences/${namespace}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,bookmarks})}),body=await response.json();if(!response.ok)throw Error(body.error||'The collection could not save.');setData(body);}catch(cause){setError(cause instanceof Error?cause.message:'The collection could not save.');}finally{setBusy(false);}},[data,busy,namespace]);
  return {ids:data?.bookmarks||[],loaded:!!data,busy,error,toggle,reload:()=>setRetry(value=>value+1)};
}
