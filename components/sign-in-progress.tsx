"use client";

import { useEffect, useRef } from 'react';
import styles from './sign-in-progress.module.css';

export function SignInProgress() {
  const status = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    status.current?.focus();
    return () => { document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  return <div ref={status} className={styles.page} role="status" aria-live="polite" aria-busy="true" tabIndex={-1}>
    <img src="/assets/hymn-music-logo-white.png" width="144" height="48" alt="HYMN" />
    <span className={styles.spinner} aria-hidden="true" />
    <h1>Signing you in</h1>
    <p>Opening your HYMN account…</p>
  </div>;
}
