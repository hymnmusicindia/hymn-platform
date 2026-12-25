"use client";

import Link from 'next/link';
import type {CareerRecord} from '@/lib/personal-workspace-policy';
import { rankWorkspaceItems } from '@/lib/workspace-search';
import {usePathname} from 'next/navigation';
import { useContext, useLayoutEffect, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Bell, ChartNoAxesCombined, CircleHelp, CreditCard, Disc3, Folder, Gift, Headphones, House, Menu, Megaphone, Music2, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Users, Wallet, X } from 'lucide-react';
import { showsStudioLibrary, studioDestinations, studioTools } from '@/lib/studio-navigation';
import s from './hymn-studio.module.css';
import { StudioFrameContext, type StudioFrameConfiguration } from './persistent-workspace-context';
import { SlidingMenu } from './sliding-menu';
import { useSidebarVisibility } from './use-sidebar-visibility';
import { SidebarHandle } from './sidebar-handle';

const icons = { home: House, folder: Folder, disc: Disc3, headphones: Headphones, sliders: SlidersHorizontal, chart: ChartNoAxesCombined, megaphone: Megaphone, shield: ShieldCheck, users: Users, wallet: Wallet, credit: CreditCard, gift: Gift, bell: Bell, settings: Settings2, help: CircleHelp, music: Music2, sparkles: Sparkles };
export function StudioIcon({ name }: { name: string }) { const Icon = icons[name as keyof typeof icons] || Music2; return <Icon size={18} strokeWidth={1.7}/>; }

type NavItem = { key: string; label: string; group?: string; href?: string; description?: string };
export function StudioFrameView<T extends string>({ children, workspaceKind, activeKey, navItems, onSelect, searchValue = '', onSearchChange, notificationCount = 0, onNotificationsClick, user, setupMode = false, newAction }: {
  children: ReactNode; workspaceKind?: string; activeKey: T; navItems: NavItem[]; onSelect: (key: T) => void;
  title?: string; eyebrow?: string; subtitle?: ReactNode; overviewSubtitle?: ReactNode; searchValue?: string; onSearchChange?: (value: string) => void; searchPlaceholder?: string; quickActions?: ReactNode; workspaceAction?: ReactNode; compactOverview?: boolean; setupMode?: boolean; newAction?: { label: string; onClick: () => void };
  onNotificationsClick?: () => void; notificationCount?: number; user?: { name: string; role: string };
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebar = useSidebarVisibility({breakpoint:801,onMobileToggle:()=>setMobileOpen(value=>!value)});
  const [finderOpen, setFinderOpen] = useState(false);
  const [finder, setFinder] = useState('');
  const [recordResults,setRecordResults]=useState<CareerRecord[]>([]),[recordStatus,setRecordStatus]=useState('');
  useEffect(()=>{if(!finderOpen)return;const abort=new AbortController();setRecordResults([]);setRecordStatus('Loading your records...');fetch('/api/personal-workspace',{cache:'no-store',signal:abort.signal}).then(async response=>{if(!response.ok)throw Error();return response.json();}).then(data=>{setRecordResults(Array.isArray(data.records)?data.records:[]);setRecordStatus(data.incomplete?.length?'Some record sources are unavailable. Open their workspace to retry.':'');}).catch(()=>{if(!abort.signal.aborted)setRecordStatus('Record search is unavailable. Workspace tools are still available.');});return()=>abort.abort();},[finderOpen]);
  const finderInput = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const producer = workspaceKind === 'producer';
  const canProduce = user?.role === 'producer' || user?.role === 'admin';
  const items: NavItem[] = producer ? [...navItems.map(item => ({ ...item, group: item.group === 'Home' ? 'Workspace' : item.group || 'Producer tools' })), {key:'library',label:'My library',group:'Workspace',href:'/library'},{key:'deliveries',label:'Requested buyer files',group:'Beatstore',href:'/producer/deliveries'},{key:'engineer-tools',label:'Engineer workspace',group:'Mixing / Mastering',href:'/studio/engineer'}] : [...studioDestinations];
  const visibleItems = items.filter(item => item.key !== 'library' || showsStudioLibrary(pathname));
  const groups = Array.from(new Set(visibleItems.map(item => item.group)));
  const current = items.find(item => item.key === activeKey);
  useEffect(() => { if (finderOpen) finderInput.current?.focus(); }, [finderOpen]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setFinderOpen(value => !value); }
      if (event.key === 'Escape') { setFinderOpen(false); setMobileOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, []);
  const closeFinder = () => { setFinderOpen(false); setFinder(''); trigger.current?.focus(); };
  const toolLinks = [...visibleItems.map(item => ({ title: item.label, href: item.href, key: item.key })), ...studioTools.map(tool => ({ ...tool, key: undefined })), ...recordResults.map(record=>({title:record.title,href:record.href,key:undefined,detail:record.kind+': '+record.detail}))];
  const matchingTools = rankWorkspaceItems(toolLinks, finder, item => item.title+('detail' in item?' '+item.detail:''));
  return <div className={s.studio} data-hymn-studio="true" data-mode={producer ? 'producer' : 'artist'} data-sidebar-shell data-sidebar-kind="studio" data-sidebar-hidden={sidebar.collapsed} data-sidebar-desktop={sidebar.desktop}>
    <SidebarHandle collapsed={sidebar.collapsed} onToggle={sidebar.toggle} controls="studio-side-menu"/>
    <a className={s.skip} href="#hymn-studio-content">Skip to Studio content</a>
    <div className={s.mobileBar}><button type="button" aria-label="Toggle Studio navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(value => !value)}><Menu size={20}/></button><Link prefetch={false} href="/studio" aria-label="HYMN Studio home"><span>Workspace</span></Link><button type="button" aria-label="Find a Studio tool" onClick={() => setFinderOpen(true)}><Search size={19}/></button></div>
    {mobileOpen && <button className={s.scrim} aria-label="Close Studio navigation" onClick={() => setMobileOpen(false)}/>}
    <aside id="studio-side-menu" data-sidebar-rail className={s.rail} data-open={mobileOpen} aria-label="Studio navigation">
      <button ref={trigger} className={s.finderButton} onClick={() => setFinderOpen(true)}><Search size={16}/>Find a tool<kbd>⌘ K</kbd></button>
      <nav className={s.navigation}><SlidingMenu menuKey={visibleItems.map(item => item.key).join('|')}>{groups.map(group => <div key={group}><p>{group}</p>{visibleItems.filter(item => item.group === group).map(item => {
        const inside = !producer && ['artists','analytics','promotions','content-id','collaborators','subscription','referral','messages','settings','support','account'].includes(item.key);
        const content = <><StudioIcon name={studioDestinations.find(dest => dest.key === item.key)?.icon || (item.key === 'upload' ? 'disc' : 'music')}/><span>{item.label}</span>{item.key === 'messages' && notificationCount > 0 ? <b>{notificationCount}</b> : null}</>;
        return item.href && !inside ? <Link prefetch={false} key={item.key} href={item.href} aria-current={activeKey === item.key ? 'page' : undefined} onClick={() => {setMobileOpen(false);if(item.href === '/studio')window.dispatchEvent(new Event('hymn-enter-studio'));}}>{content}</Link> : <button type="button" key={item.key} aria-current={activeKey === item.key ? 'page' : undefined} onClick={() => { onSelect(item.key as T); setMobileOpen(false); }}>{content}</button>;
      })}</div>)}</SlidingMenu></nav>
      <div className={s.railBottom}><Link prefetch={false} href="/">Back to HYMN <ArrowUpRight size={14}/></Link>{canProduce?<Link prefetch={false} href={producer ? '/studio' : '/producer/dashboard'}>{producer ? 'Artist workspace' : 'Producer tools'} <ArrowUpRight size={14}/></Link>:null}<span>{user?.name || 'Your creative workspace'}</span></div>
    </aside>
    <div className={s.body} data-sidebar-main>
      <main id="hymn-studio-content" data-sidebar-content className={s.content} tabIndex={-1}>
        {activeKey !== 'overview' && !['projects','engineers','promotions'].includes(activeKey) && <div className={s.moduleHeader}><div><p className={s.eyebrow}>{producer ? 'Producer tools' : 'HYMN Studio'}</p><h1>{current?.label || 'Your workspace'}</h1></div>{onSearchChange && <label className={s.moduleSearch}><Search size={16}/><input aria-label="Search current Studio section" value={searchValue} onChange={event => onSearchChange(event.target.value)} placeholder="Search this section"/></label>}</div>}
        <div className={s.modules}>{children}</div>
      </main>
    </div>
    {finderOpen && <div className={s.finderOverlay} onClick={closeFinder}><section className={s.finder} role="dialog" aria-modal="true" aria-label="Find a Studio tool" onClick={event => event.stopPropagation()} onKeyDown={event => { if (['ArrowDown','ArrowUp'].includes(event.key)) { event.preventDefault(); const results=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-studio-tool-result]')); const current=results.findIndex(node=>node===document.activeElement); results[current<0?(event.key==='ArrowDown'?0:results.length-1):(current+(event.key==='ArrowDown'?1:-1)+results.length)%results.length]?.focus(); } if (event.key === 'Enter' && event.target === finderInput.current) { event.preventDefault(); event.currentTarget.querySelector<HTMLElement>('[data-studio-tool-result]')?.click(); } if (event.key === 'Tab') { const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input,button,a[href]')); const first = nodes[0], last = nodes[nodes.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } } }}><header><Search size={19}/><input ref={finderInput} aria-label="Search Studio tools" placeholder="What would you like to do?" value={finder} onChange={event => setFinder(event.target.value)}/><button aria-label="Close tool search" onClick={closeFinder}><X size={18}/></button></header><div>{matchingTools.map((item, index) => item.href ? <Link prefetch={false} href={item.href} data-studio-tool-result key={item.title + index} onClick={closeFinder}><span>{item.title}{'detail' in item&&<small style={{display:'block',fontSize:10,color:'var(--text-muted)'}}>{String(item.detail)}</small>}</span><ArrowUpRight size={15}/></Link> : <button type="button" data-studio-tool-result key={item.title + index} onClick={() => { onSelect(item.key as T); closeFinder(); }}>{item.title}<ArrowUpRight size={15}/></button>)}{!matchingTools.length && <p>No tools found. Try “release”, “licence” or “engineer”.</p>}</div><footer>{recordStatus&&<span role="status">{recordStatus}<br/></span>}Esc to close · Choose a tool to get started</footer></section></div>}
  </div>;
}

/** Pages register their local controls while the root layout owns the persistent chrome. */
export function HymnStudioFrame<T extends string>(props: Parameters<typeof StudioFrameView<T>>[0]) {
  const owner = useContext(StudioFrameContext);
  const { children, ...configuration } = props;
  useLayoutEffect(() => {
    if (!owner) return;
    return owner.register(configuration as unknown as StudioFrameConfiguration);
  }, [owner, props]);
  return owner ? <>{children}</> : <StudioFrameView {...props}/>;
}
