'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertTriangle,LoaderCircle,ScanText} from 'lucide-react';
import {useAccessibleDialog} from './ui/use-accessible-dialog';
import {artworkLanguage,artworkOcrLanguages,assessArtworkText,type ArtworkOcrLanguage,type ArtworkTextPass} from '@/lib/artwork-text-policy';
import {scanArtworkText} from '@/lib/artwork-ocr-client';
import s from './artwork-text-check.module.css';

export function ArtworkTextCheck({source,allowedNames,language='English',deferPopup=false}:{source:File|string|null;allowedNames:string[];language?:string;deferPopup?:boolean}) {
  const [selectedLanguage,setSelectedLanguage]=useState<ArtworkOcrLanguage>(()=>artworkLanguage(language));
  const [passes,setPasses]=useState<ArtworkTextPass[]|null>(null);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const [open,setOpen]=useState(false);
  const shown=useRef('');
  const result=useMemo(()=>passes?assessArtworkText(passes,allowedNames):null,[passes,allowedNames]);
  const dialog=useAccessibleDialog(open,()=>setOpen(false));
  useEffect(()=>setSelectedLanguage(artworkLanguage(language)),[language]);
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    setPasses(null);setError('');setOpen(false);shown.current='';
    if(!source){setStatus('');return;}
    setStatus('Preparing cover text check…');
    void scanArtworkText(source,selectedLanguage,controller.signal,message=>{if(active)setStatus(message);}).then(value=>{if(active){setPasses(value);setStatus('');}},()=>{if(active){setStatus('');setError('We could not finish reading this cover. Retry or review its text manually; this is not a passed check.');}});
    return()=>{active=false;controller.abort();};
  },[source,selectedLanguage,attempt]);
  const signature=result?.extra.map(item=>item.text).join('|')||'';
  useEffect(()=>{if(!deferPopup&&signature&&signature!==shown.current){shown.current=signature;setOpen(true);}},[signature,deferPopup]);
  if(!source)return null;
  return <section className={s.check} aria-label="Cover text check">
    <div className={s.heading}><ScanText size={18}/><strong>Cover text check</strong><label>Text language<select aria-label="Cover text language" value={selectedLanguage} onChange={e=>setSelectedLanguage(e.target.value as ArtworkOcrLanguage)}>{Object.entries(artworkOcrLanguages).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label></div>
    <p>Keep only the track or album title and artist names on your cover. Extra wording may cause store rejection.</p>
    {status&&<p role="status" className={s.status}><LoaderCircle size={15} className={s.spinner}/>{status}</p>}
    {error&&<div role="alert"><p>{error}</p><button type="button" className="btn-outline" onClick={()=>setAttempt(value=>value+1)}>Retry text check</button></div>}
    {result&&<>
      {result.extra.length?<div className={s.caution} role="status"><AlertTriangle size={18}/><div><strong>Extra text may cause rejection</strong><p>Detected wording not matched to your release details: {result.extra.map(item=>`“${item.text}”`).join(', ')}.</p><button type="button" onClick={()=>setOpen(true)}>Review caution</button></div></div>:<p role="status">{result.needsReview?(result.detected?'Some cover text could not be verified. Please check the cover manually.':'No text could be read reliably. Please check the cover manually.'):'No extra wording detected in the readable text.'}</p>}
      {result.metadataMissing&&<p>Add your release title and artist details so detected names can be matched correctly.</p>}
      <small>Automatic reading can miss small, stylised or mixed-language text. This check is guidance, not store approval. Choose the cover’s text language above; English is also checked.</small>
    </>}
    {open&&createPortal(<div className={s.backdrop}><section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="cover-text-caution-title" aria-describedby="cover-text-caution-description" tabIndex={-1} className={s.dialog}>
      <AlertTriangle size={28}/><h2 id="cover-text-caution-title">Your track may be rejected</h2>
      <p id="cover-text-caution-description">We found text that does not match the track title, album title or artist names in your release details. Unnecessary wording on cover art can lead to rejection by music stores.</p>
      <div className={s.words}>{result?.extra.map(item=><span key={item.text}>{item.text}{item.confidence<55?' (uncertain reading)':''}</span>)}</div>
      <p>Remove promotional text, links, social handles, contact details, prices or unrelated credits. If this wording is a title or artist name, check that your release details match it.</p>
      <small>You can continue after reviewing this caution. Automatic text recognition can make mistakes; HYMN and music stores still review your release.</small>
      <div className={s.actions}><button type="button" data-autofocus className="btn-primary" onClick={()=>{setOpen(false);document.querySelector<HTMLButtonElement>('[aria-label="Replace cover artwork"]')?.focus();}}>Review artwork</button><button type="button" className="btn-outline" onClick={()=>setOpen(false)}>Keep artwork for now</button></div>
    </section></div>,document.body)}
  </section>;
}
