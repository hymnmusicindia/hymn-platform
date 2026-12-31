"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { useAccessibleDialog } from "./ui/use-accessible-dialog";
import styles from "./studio-entry.module.css";

export function StudioWelcome({ name, avatarUrl, userId, active, entryKey, onVisibilityChange }: { name: string; avatarUrl?: string|null; userId?: number; active: boolean; entryKey?: string; onVisibilityChange?: (visible: boolean) => void }) {
  const [visible,setVisible] = useState(false);
  const [leaving,setLeaving] = useState(false);
  const [imageFailed,setImageFailed] = useState(false);
  const finish = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dismiss = useCallback(() => {
    setLeaving(true);
    clearTimeout(finish.current);
    finish.current = setTimeout(()=>setVisible(false),matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 720);
  },[]);
  const dialog = useAccessibleDialog(visible,dismiss);
  useEffect(() => {
    if(!active) {setVisible(false);return;}
    const show = () => {clearTimeout(finish.current);setLeaving(false);setVisible(true);};
    show();
    window.addEventListener('hymn-enter-studio',show);
    return ()=>{clearTimeout(finish.current);window.removeEventListener('hymn-enter-studio',show);};
  },[active,entryKey,userId]);
  useEffect(()=>{
    if(visible) {onVisibilityChange?.(true);return;}
    // Let the dialog restore its trigger before a queued account prompt opens.
    const frame=requestAnimationFrame(()=>onVisibilityChange?.(false));
    return()=>cancelAnimationFrame(frame);
  },[visible,onVisibilityChange]);
  useEffect(() => {setImageFailed(false);},[avatarUrl]);
  useEffect(() => {if(!visible||leaving)return;const timer=setTimeout(dismiss,2800);return()=>clearTimeout(timer);},[visible,leaving,dismiss]);
  useEffect(() => {
    if(!visible)return;
    const overflow=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const workspace=document.querySelector<HTMLElement>('[data-sidebar-shell]');
    const wasInert=workspace?.inert;
    if(workspace)workspace.inert=true;
    return()=>{document.body.style.overflow=overflow;if(workspace)workspace.inert=wasInert??false;};
  },[visible]);
  if(!visible)return null;
  return <section ref={dialog as React.RefObject<HTMLElement | null>} className={styles.welcome} data-leaving={leaving} role="dialog" aria-modal="true" aria-labelledby="studio-welcome-heading" aria-describedby="studio-welcome-description" tabIndex={-1}>
    <button type="button" className={styles.skip} aria-label="Skip Studio introduction" onClick={dismiss}><span>Skip introduction</span><X size={16}/></button>
    <div className={styles.brand} aria-label="HYMN Studio"><img src="/assets/hymn-music-logo-320.webp" alt="HYMN Music"/><span>STUDIO</span></div>
    <div className={styles.copy}>
      <div className={styles.identity}>
        <div className={styles.avatar}>{avatarUrl&&!imageFailed?<img src={avatarUrl} alt="" referrerPolicy="no-referrer" onError={()=>setImageFailed(true)}/>:<span aria-hidden="true">{name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'H'}</span>}</div>
        <div className={styles.greeting}><p className={styles.eyebrow}>Welcome to HYMN Studio</p><h1 id="studio-welcome-heading">{name.trim().split(/\s+/)[0] || "Creator"}<span>.</span></h1><p id="studio-welcome-description" className={styles.description}>Make room for your next idea.</p></div>
      </div>
      <button type="button" className={styles.enter} onClick={dismiss}>Enter your workspace <ArrowRight size={16}/></button>
    </div>
    <span className={styles.signature}><i aria-hidden="true"/>Your space. Your next chapter.</span>
  </section>;
}
