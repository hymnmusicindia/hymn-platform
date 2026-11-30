'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, X } from 'lucide-react';
import styles from './record-drawer.module.css';

/** Native modal supplies focus containment, Escape and background inertness. */
export function RecordDrawer({ title, description, href, onClose, children }: { title: string; description?: string; href?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current, previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node?.showModal();
    return () => { node?.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className={styles.drawer} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header className={styles.header}><div><h2>{title}</h2>{description && <p>{description}</p>}</div><button type="button" aria-label="Close record" onClick={onClose}><X size={20}/></button></header>
    {href && <Link className={styles.expand} href={href}>Open full workspace <ArrowUpRight size={15}/></Link>}
    <div className={styles.body}>{children}</div>
  </dialog>;
}
