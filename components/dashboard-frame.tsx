"use client";

import { Bell, ChevronDown, ChevronUp, Command, Menu, PanelLeftClose, PanelLeftOpen, Search, X, Plus, Disc3, TrendingUp, Headphones, Store, LayoutGrid, Folder } from "lucide-react";
import clsx from "clsx";
import "@/app/styles/workspace-system.css";
import {WorkspaceCommandPalette} from "@/components/workspace-command-palette";
import { WorkspaceFooter } from "@/components/workspace-footer";
import { WorkspaceDestinations } from "@/components/workspace-destinations";
import { consistentWorkspaceNavigation, workspaceNavigation, workspaceGroupDestination } from "@/lib/workspace-navigation";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {showsStudioLibrary} from "@/lib/studio-navigation";
import { ModuleTabs } from "./module-tabs";
import { SubscriptionButton, openSubscriptions } from "@/components/subscription-options";
import { useSubscriptionLabel } from "@/components/subscription-label-context";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAccessibleDialog } from "@/components/ui/use-accessible-dialog";

type DashboardNavItem<T extends string> = {
  key: T | string;
  label: string;
  description?: string;
  group?: string;
  href?: string;
};

type DashboardNavGroup<T extends string> = {
  label: string;
  description?: string;
  items: DashboardNavItem<T>[];
};

export function DashboardFrame<T extends string>({
  workspaceKind = "workspace",
  eyebrow,
  title,
  subtitle,
  overviewSubtitle,
  navItems,
  navGroups,
  activeKey,
  onSelect,
  searchValue = "",
  onSearchChange,
  searchPlaceholder = "Search workspace...",
  quickActions,
  newAction,
  workspaceAction,
  onNotificationsClick,
  notificationCount = 0,
  compactOverview = false,
  setupMode = false,
  hideWorkspaceHeader = false,
  children
}: {
  workspaceKind?: "customer" | "producer" | "workspace";
  eyebrow?: string;
  title: string;
  subtitle: React.ReactNode;
  overviewSubtitle?: React.ReactNode;
  navItems: DashboardNavItem<T>[];
  navGroups?: DashboardNavGroup<T>[];
  activeKey: T;
  onSelect: (key: T) => void;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  quickActions?: React.ReactNode;
  newAction?: {label:string;onClick:()=>void};
  workspaceAction?: React.ReactNode;
  onNotificationsClick?: () => void;
  notificationCount?: number;
  compactOverview?: boolean;
  setupMode?: boolean;
  hideWorkspaceHeader?: boolean;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const subscriptionLabel = useSubscriptionLabel();
  const [newOpen, setNewOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);
  const newDialogRef = useAccessibleDialog(newOpen, () => setNewOpen(false));
  const [createPosition, setCreatePosition] = useState({ top: 80, left: 252, width: 600 });
  useEffect(() => {
    if (!newOpen) return;
    function position() {
      const rect = newMenuRef.current?.getBoundingClientRect();
      const width = Math.min(600, window.innerWidth - 32);
      const left = window.innerWidth < 1024 ? 16 : Math.max(16, Math.min((rect?.right ?? 236) + 16, window.innerWidth - width - 16));
      const top = window.innerWidth < 1024 ? 76 : Math.max(72, Math.min(rect?.top ?? 80, window.innerHeight - 160));
      setCreatePosition({ top, left, width });
    }
    position();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function dismiss(event: MouseEvent) { if (!newMenuRef.current?.contains(event.target as Node) && !newDialogRef.current?.contains(event.target as Node)) setNewOpen(false); }
    document.addEventListener("mousedown", dismiss);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("mousedown", dismiss); window.removeEventListener("resize", position); window.removeEventListener("scroll", position, true); };
  }, [newOpen, newDialogRef]);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    function toggleNavigation() { if (window.innerWidth < 1024) setMobileOpen(value => !value); else setCollapsed(value => !value); }
    window.addEventListener("hymn-toggle-navigation", toggleNavigation);
    return () => window.removeEventListener("hymn-toggle-navigation", toggleNavigation);
  }, []);
  const [openGroup, setOpenGroup] = useState<string | null>(() => {
    if (navGroups?.length) return navGroups.find(group => group.items.some(item => item.key === activeKey))?.label ?? null;
    return consistentWorkspaceNavigation(navItems).find(item => item.key === activeKey)?.group ?? null;
  });
  const navScrollRef = useRef<HTMLDivElement>(null);
  const [navScroll, setNavScroll] = useState({ canUp: false, canDown: false });

  const updateNavScroll = useCallback(() => {
    const element = navScrollRef.current;
    if (!element) return;
    setNavScroll({ canUp: element.scrollTop > 2, canDown: element.scrollTop + element.clientHeight < element.scrollHeight - 2 });
  }, []);

  function scrollNavigation(direction: -1 | 1) {
    const navigation = navScrollRef.current;
    if (!navigation) return;
    const step = Math.min(360, Math.max(220, navigation.clientHeight * 0.78));
    navigation.scrollBy({ top: direction * step, behavior: "smooth" });
  }

  const pathname = usePathname();
  const libraryVisible = showsStudioLibrary(pathname);
  const groups = useMemo<DashboardNavGroup<T>[]>(() => {
    if (navGroups?.length) return navGroups.map(group=>({...group,items:group.items.filter(item=>libraryVisible || item.href!=='/library')})).filter(group=>group.items.length);
    const byGroup = new Map<string, DashboardNavItem<T>[]>();
    consistentWorkspaceNavigation(navItems).filter(item=>libraryVisible || item.href!=='/library').forEach((item) => {
      const label = item.group ?? "Workspace";
      byGroup.set(label, [...(byGroup.get(label) ?? []), item]);
    });
    return Array.from(byGroup.entries()).map(([label, items]) => ({ label, items }));
  }, [navGroups, navItems, libraryVisible]);

  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const effectiveSearch = onSearchChange ? searchValue : workspaceSearch;
  const visibleGroups = groups;

  useEffect(() => {
    updateNavScroll();
    const element = navScrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(updateNavScroll);
    observer.observe(element);
    window.addEventListener("resize", updateNavScroll);
    return () => { observer.disconnect(); window.removeEventListener("resize", updateNavScroll); };
  }, [updateNavScroll, visibleGroups, openGroup, mobileOpen, collapsed]);
  const navigationKey = ['files', 'purchases'].includes(activeKey) ? 'library' : activeKey;
  const activeItem = useMemo(() => flatItems.find((item) => item.key === navigationKey), [navigationKey, flatItems]);
  const activeGroup = useMemo(() => groups.find((group) => group.items.some((item) => item.key === navigationKey)), [navigationKey, groups]);
  useEffect(() => { setOpenGroup(activeGroup?.label ?? null); }, [activeKey, activeGroup?.label]);
  useEffect(() => {
    function reveal(event: Event) { setOpenGroup((event as CustomEvent<string>).detail); setCollapsed(false); setMobileOpen(false); }
    function hide() { setOpenGroup(activeGroup?.label ?? null); setMobileOpen(false); }
    window.addEventListener("hymn-reveal-service", reveal);
    window.addEventListener("hymn-hide-service", hide);
    return () => { window.removeEventListener("hymn-reveal-service", reveal); window.removeEventListener("hymn-hide-service", hide); };
  }, [activeGroup?.label]);
  const displayedGroup = groups.find(group => group.label === openGroup) || activeGroup;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent("hymn-workspace-section", { detail: activeGroup?.label ?? "Workspace" }));
      window.dispatchEvent(new CustomEvent("hymn-workspace-breadcrumbs", { detail: { group: activeGroup?.label ?? "Workspace", label: activeItem?.label, href: activeItem?.href } }));
    });
    return () => cancelAnimationFrame(frame);
  }, [activeGroup?.label, activeItem?.label, activeItem?.href]);

  function handleSelect(key: string) {
    onSelect(key as T);
    setMobileOpen(false);
  }

  const isOverview = activeKey === "overview";
  const adminWorkspace = navItems.some(item => item.group === "Command Center");
  const overviewItem = navItems.find(item => item.key === "overview");

  return (
    <div data-dashboard-surface={workspaceKind} data-workspace={adminWorkspace ? "admin" : "creator"} data-collapsed={collapsed} className="workspace-v2 hymn-portal-frame dashboard-os-shell lg:grid-cols-[var(--dashboard-sidebar-width,236px),minmax(0,1fr)]" style={{ "--dashboard-sidebar-width": collapsed ? "76px" : "236px" } as React.CSSProperties}>
      <div className="dashboard-os-mobile-head lg:hidden">
        <div>
          <h1 className="text-2xl font-semibold" style={{ color: "var(--text)" }}>{title}</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{activeItem?.label}</p>
        </div>
        <button type="button" className="btn-outline pressable" aria-expanded={mobileOpen} aria-controls="workspace-navigation" onClick={() => setMobileOpen(true)}>
          <Menu className="h-4 w-4" />
          Menu
        </button>
      </div>

      <div
        className={clsx(
          "dashboard-backdrop fixed inset-0 z-40 transition-opacity duration-300 lg:hidden",
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        onClick={() => setMobileOpen(false)}
        aria-hidden={!mobileOpen}
      />

      <aside
        id="workspace-navigation" data-dashboard-sidebar
        className={clsx(
          "dashboard-os-sidebar fixed inset-y-0 left-0 z-50 flex w-[min(88vw,340px)] flex-col p-4 shadow-2xl transition-transform duration-300 lg:sticky lg:top-24 lg:z-10 lg:h-[calc(100vh-7rem)] lg:w-full lg:shadow-none",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          collapsed ? "lg:max-w-[96px]" : "lg:max-w-[312px]"
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b pb-4" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
           <div className={clsx("min-w-0", collapsed ? "lg:hidden" : "") }>
            <div className="mb-5 flex items-center gap-3">
              <Image src="/assets/hymn-music-logo-320.webp" alt="HYMN" width={112} height={32} className="h-8 w-auto object-contain" />
               {eyebrow ? <span className="rounded-full border border-border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em]" style={{ background: "var(--bg-soft)", color: "var(--accent)" }}>{eyebrow}</span> : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Close workspace navigation" className="pressable inline-flex h-11 w-11 items-center justify-center rounded-xl border lg:hidden" style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }} onClick={() => setMobileOpen(false)}>
              <X className="h-4 w-4" />
            </button>
            <button type="button" aria-label={collapsed ? "Expand workspace navigation" : "Collapse workspace navigation"} className="dashboard-sidebar-toggle pressable hidden h-9 w-9 items-center justify-center rounded-full border-0 bg-transparent lg:inline-flex" onClick={() => setCollapsed((value) => !value)}>
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="workspace-launch-row">
        {!adminWorkspace ? <div className="portal-create" ref={newMenuRef}>
          <button type="button" className="portal-new-button" aria-label={newAction?.label || "New"} aria-expanded={newAction?undefined:newOpen} aria-controls={newAction?undefined:"portal-create-menu"} onClick={() => {if(newAction){newAction.onClick();setMobileOpen(false);}else setNewOpen(value => !value);}}><Plus size={18} /><span>{newAction?.label||"New"}</span></button>
          {newOpen ? createPortal(<div className="hymn-overlay create-overlay"><button className="create-overlay-backdrop" type="button" aria-label="Dismiss create menu" onClick={() => setNewOpen(false)} /><section ref={newDialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="portal-create-title" id="portal-create-menu" className="portal-create-menu" style={{ ...createPosition, maxHeight: `calc(100dvh - ${createPosition.top + 16}px)` }}><div className="portal-create-heading"><span id="portal-create-title">Create something new</span><button type="button" aria-label="Close create menu" onClick={() => setNewOpen(false)}><X size={18} /></button></div><div className="portal-create-grid">{[
            { href: "/distribution/start", icon: Disc3, title: "Music release", copy: "Get your music ready for worldwide distribution." },
            { href: "/beat-store", icon: Store, title: "Find a beat", copy: "Explore sounds for your next release." },
            { href: "/studio", icon: Headphones, title: "Mixing / Mastering", copy: "Give your music a professional finish." },
            { href: "/managed-services", icon: TrendingUp, title: "Artist services", copy: "Explore support for your next project." }
          ].map(action => <Link key={action.href} href={action.href} onClick={() => { setNewOpen(false); setMobileOpen(false); }}><action.icon /><span><strong>{action.title}</strong><small>{action.copy}</small></span></Link>)}</div></section></div>, document.body) : null}
        </div> : null}

        <WorkspaceDestinations overviewActive={isOverview} overviewHref={overviewItem?.href} onOverview={overviewItem && !overviewItem.href ? () => handleSelect(overviewItem.key) : undefined} onNavigate={() => setMobileOpen(false)} />
        </div>
        {!adminWorkspace && libraryVisible && <Link prefetch={false} href="/library" className="dashboard-os-nav-item workspace-library-link" aria-current={navigationKey === 'library' ? 'page' : undefined} onClick={() => setMobileOpen(false)}><Folder size={17}/><span className={collapsed ? 'lg:hidden' : ''}>My library</span></Link>}
        <div ref={navScrollRef} onScroll={updateNavScroll} className="dashboard-nav-scroll mt-4 min-h-0 flex-1 content-start gap-3 overflow-x-hidden overflow-y-auto pr-1 grid">
          {visibleGroups.map(group => {
            const destination = workspaceGroupDestination(group.label);
            const selected = activeGroup?.label === group.label;
            const entry = (selected ? activeItem : undefined) || group.items.find(item => item.label === destination?.label) || group.items.find(item => item.key !== "overview");
            if (!entry || group.label === "Home" || group.label === 'Library') return null;
            const Icon = workspaceNavigation.find(item => item.group === group.label)?.icon || LayoutGrid;
            const content = <><Icon className="portal-nav-icon"/><span className={clsx(collapsed ? "lg:hidden" : "")}>{group.label}</span></>;
            const className = clsx("dashboard-os-nav-item pressable", selected ? "is-active" : "is-idle");
            const sectionLinks = group.items.filter(item => item.href && item.label !== destination?.label && item.key !== "overview");
            return <div key={group.label} className="dashboard-sidebar-section" data-nav-section={group.label}><div className="dashboard-sidebar-section-heading">{entry.href ? <Link href={entry.href} className={className} title={group.label} aria-current={selected ? "page" : undefined} onClick={() => setMobileOpen(false)}>{content}</Link> : <button type="button" className={className} title={group.label} aria-current={selected ? "page" : undefined} onClick={() => handleSelect(entry.key)}>{content}</button>}</div>{selected && !collapsed && sectionLinks.length ? <nav className="dashboard-sidebar-subnav" aria-label={`${group.label} subsections`}>{sectionLinks.map(item=>{const ItemIcon=workspaceNavigation.find(link=>link.key===item.key)?.icon||LayoutGrid;const active=item.href===pathname;return <Link key={item.key} href={item.href!} className="dashboard-sidebar-subnav-link" aria-current={active?"page":undefined} onClick={()=>setMobileOpen(false)}><ItemIcon size={15}/><span>{item.label}</span></Link>;})}</nav>:null}</div>;
          })}
        </div>
        <div className={clsx("dashboard-nav-controls mt-2 shrink-0 justify-end gap-1", collapsed ? "hidden" : "flex")} aria-label="Navigation scroll controls">
          <button type="button" onClick={() => scrollNavigation(-1)} disabled={!navScroll.canUp} aria-label="Scroll navigation up"><ChevronUp className="h-4 w-4" /></button>
          <button type="button" onClick={() => scrollNavigation(1)} disabled={!navScroll.canDown} aria-label="Scroll navigation down"><ChevronDown className="h-4 w-4" /></button>
        </div>
        {!setupMode && <WorkspaceFooter workspace={adminWorkspace ? "admin" : "creator"} adminActivityAllowed={navItems.some(item => item.key === "activity")} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />}
      </aside>

      <div data-dashboard-main className="portal-workspace grid gap-6">
        {!hideWorkspaceHeader && <div className="dashboard-os-topbar">
          <span className="portal-section-label">{activeGroup?.label ?? "Workspace"}</span>
          {!setupMode && !(compactOverview && isOverview) ? <div data-dashboard-search className="dashboard-os-search">
            <Search className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
            <input
              aria-label="Search dashboard"
              value={effectiveSearch}
              onChange={(event) => onSearchChange ? onSearchChange(event.target.value) : setWorkspaceSearch(event.target.value)}
              placeholder={searchPlaceholder}
            />
            <Command className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
          </div> : <div />}
          <div className="flex items-center gap-2">
            {!adminWorkspace && !setupMode ? <SubscriptionButton className="portal-upgrade" /> : null}
            <WorkspaceCommandPalette commands={flatItems.map(item=>({id:String(item.key),title:item.label,detail:item.description,href:item.href}))} onSelect={id=>handleSelect(id as T)} recordEndpoint={adminWorkspace?"/api/admin/search":undefined}/>
            {workspaceAction}
            {quickActions && isOverview ? <div className="hidden items-center gap-2 xl:flex">{quickActions}</div> : null}
            <button type="button" className="dashboard-os-icon-button" aria-label={notificationCount ? `Notifications, ${notificationCount} unread` : "Notifications"} onClick={onNotificationsClick} disabled={!onNotificationsClick}>
              <Bell className="h-4 w-4" />
              {notificationCount > 0 ? <span /> : null}
            </button>
          </div>
        </div>}

        {!hideWorkspaceHeader && !(compactOverview && isOverview) ? <section className="dashboard-os-hero">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em]" style={{ color: "var(--accent)" }}>{activeGroup?.label ?? eyebrow}</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-5xl">{isOverview ? title : activeItem?.label}</h1>
            <div className="mt-3 max-w-2xl text-sm leading-7" style={{ color: "var(--text-muted)" }}>{isOverview ? (overviewSubtitle ?? subtitle) : activeItem?.description}</div>
            {quickActions && isOverview ? <div className="mt-5 flex flex-wrap gap-2 xl:hidden">{quickActions}</div> : null}
          </div>
        </section> : null}
        

        <ModuleTabs items={(displayedGroup?.items || []).map(item => ({ ...item, label: item.key === "plans" || item.key === "subscriptions" ? subscriptionLabel : item.label }))} active={activeKey} label={displayedGroup?.label || "Workspace"} onSelect={handleSelect} onFollow={item => { if (["plans", "subscriptions"].includes(item.key)) { openSubscriptions(); return true; } return false; }}/>
        <div data-dashboard-content className="portal-page-content" data-workspace-page={isOverview && navItems.some(item => item.key === "overview" && !item.href) ? "dashboard" : undefined}>{children}</div>
      </div>
    </div>
  );
}

// vercel trigger

// vercel trigger 2

// vercel trigger 4
// vercel trigger 7

// vercel trigger 11

// vercel trigger 12

// vercel trigger 14
