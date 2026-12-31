'use client';
import { useEffect,useState } from 'react';
export function MeasurementPreferences(){
  const [enabled,setEnabled]=useState<boolean|null>(null);
  useEffect(()=>{try{setEnabled(localStorage.getItem('hymn-measurement-opt-out')!=='true');}catch{setEnabled(false);}},[]);
  return <section className="surface-card my-6 p-5" aria-label="Usage measurement preferences"><h2 className="text-lg font-semibold">Help improve your HYMN experience</h2><p className="my-3 text-sm leading-7 text-[var(--text-muted)]">We measure service visits, checkout steps and errors to find confusing journeys. Session measurement excludes message text, files and payment credentials. Confirmed payment records remain part of your order history. We honour Do Not Track and Global Privacy Control for browser measurement.</p><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" disabled={enabled===null} checked={enabled===true} onChange={event=>{const value=event.target.checked;try{localStorage.setItem('hymn-measurement-opt-out',String(!value));if(!value)sessionStorage.removeItem('hymn-conversion-session');setEnabled(value);}catch{setEnabled(false);}}}/>Allow session usage measurement on this browser</label></section>;
}
