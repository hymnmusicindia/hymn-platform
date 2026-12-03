import type { ReactNode } from 'react';
import s from './workspace-empty-state.module.css';

/** Original equipment and collection drawings; decorative, never a data visualization. */
export function WorkspaceIllustration({ kind = 'studio' }: { kind?: 'studio' | 'library' | 'releases' | 'search' }) {
  return <svg viewBox="0 0 360 220" fill="none" aria-hidden="true" className={s.illustration}>
    {kind === 'studio' ? <>
      <rect x="82" y="22" width="196" height="104" rx="8" fill="var(--bg)" stroke="currentColor"/>
      <path d="M94 44h172M94 67h172M94 90h172M94 113h172" stroke="currentColor" opacity=".2"/>
      {[0,1,2,3,4,5,6,7,8,9,10,11].map(i => <path key={i} d={`M${108+i*13} 58v${12+(i%4)*9}`} stroke="currentColor" strokeWidth="5" opacity={.25+(i%3)*.2}/>)}
      <path d="M166 126v15m28-15v15m-45 0h62" stroke="currentColor"/>
      {[28,290].map(x => <g key={x}><rect x={x} y="61" width="42" height="80" rx="5" stroke="currentColor"/><circle cx={x+21} cy="111" r="13" stroke="currentColor"/><circle cx={x+21} cy="79" r="5" fill="currentColor" opacity=".35"/></g>)}
      <path d="M72 151h216l28 53H44l28-53Z" fill="var(--bg)" stroke="currentColor"/>
      {[0,1,2,3,4,5,6,7,8].map(i => <g key={i}><path d={`M${85+i*23} 164l-6 27`} stroke="currentColor" opacity=".35"/><path d={`M${78+i*23} ${173+(i%3)*5}h12`} stroke="currentColor" strokeWidth="4"/></g>)}
    </> : kind === 'search' ? <><circle cx="163" cy="96" r="54" stroke="currentColor" strokeWidth="2"/><path d="m202 136 52 52M137 96h52" stroke="currentColor" strokeWidth="3"/></> : <>
      <rect x="105" y="36" width="170" height="148" rx="10" stroke="currentColor" opacity=".2" transform="rotate(9 190 110)"/>
      <rect x="77" y="36" width="170" height="148" rx="10" fill="var(--bg)" stroke="currentColor"/>
      {kind === 'releases' ? <><circle cx="162" cy="108" r="49" stroke="currentColor"/><circle cx="162" cy="108" r="29" stroke="currentColor" opacity=".3"/><circle cx="162" cy="108" r="8" fill="currentColor"/></> : <>{[0,1,2,3].map(i => <g key={i}><rect x="95" y={56+i*29} width="20" height="20" rx="3" stroke="currentColor" opacity=".5"/><path d={`M128 ${61+i*29}h94m-94 10h62`} stroke="currentColor" opacity=".5"/></g>)}</>}
    </>}
  </svg>;
}

export function WorkspaceEmptyState({ title, description, kind = 'studio', actions, children, inset = false }: { title: string; description: string; kind?: 'studio' | 'library' | 'releases' | 'search'; actions?: ReactNode; children?: ReactNode; inset?: boolean }) {
  return <section className={s.empty} data-workspace-empty={kind} data-inset={inset}>
    <div className={s.visual}><WorkspaceIllustration kind={kind}/></div>
    <div className={s.copy}><h2>{title}</h2><p>{description}</p>{actions && <div className={s.actions}>{actions}</div>}{children}</div>
  </section>;
}
