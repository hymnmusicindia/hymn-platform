"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { useAccessibleDialog } from "./ui/use-accessible-dialog";
import styles from "./studio-welcome.module.css";

export function StudioWelcome({ name, userId, active, entryKey, onVisibilityChange }: { name: string; userId?: number; active: boolean; entryKey?: string; onVisibilityChange?: (visible: boolean) => void }) {
  const [visible,setVisible] = useState(false);
  const [leaving,setLeaving] = useState(false);
  const finish = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dismiss = useCallback(() => {
    setLeaving(true);
    clearTimeout(finish.current);
    finish.current = setTimeout(()=>setVisible(false),matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 360);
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
  useEffect(() => {if(!visible)return;const timer=setTimeout(dismiss,4200);return()=>clearTimeout(timer);},[visible,dismiss]);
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
    <div className={styles.glow} aria-hidden="true"/>
    <div className={styles.copy}>
      <div className={styles.mark} aria-hidden="true"><span/><span/><span/><span/><span/></div>
      <p className={styles.eyebrow}>Your creative workspace</p>
      <h1 id="studio-welcome-heading">Welcome, <span>{name.trim().split(/\s+/)[0] || "creator"}.</span><br/>to HYMN Studio.</h1>
      <p id="studio-welcome-description" className={styles.description}>A little space.<br className={styles.mobileBreak}/> For your next big idea.</p>
      <button type="button" className={styles.enter} onClick={dismiss}>Enter Studio <ArrowRight size={17}/></button>
      <span className={styles.hint}>Your workspace is ready.</span>
    </div>
    <span className={styles.signature}>HYMN <i/> STUDIO</span>
  </section>;
}
