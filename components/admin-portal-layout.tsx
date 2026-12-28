"use client";
import {OperationsPlaybook} from "./operations-playbook";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, Search, ShieldCheck, X } from "lucide-react";
import { adminNavigation } from "@/lib/admin-workspace-navigation";
import { adminRoleGuidance } from "@/lib/admin-role-policy";
import { WorkspaceCommandPalette } from "./workspace-command-palette";
import { AdminNavigationGroups } from "./admin-navigation-groups";
import { adminModuleKey } from "@/lib/navigation-sections";
import { InternalWorkspaceSwitcher } from "./internal-workspace-switcher";
import team from "./team/workspace.module.css";
import styles from "./admin-workspace.module.css";
import { useSidebarVisibility } from "./use-sidebar-visibility";
import { SidebarHandle } from "./sidebar-handle";

export function AdminPortalLayout({ children, permissions, role = "unassigned", name = "Administrator" }: { children: React.ReactNode; permissions: string[]; role?: string; name?: string }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!permissions.length) return;
    let active = true, reading = false; const refresh = async () => { if (!active || document.hidden || reading) return; reading = true; try { const response = await fetch('/api/admin/navigation-counts', {cache:'no-store'}); if(response.ok) { const data = await response.json(); if(active && data.counts && typeof data.counts === "object" && !Array.isArray(data.counts) && Object.values(data.counts).every(value => typeof value === "number" && Number.isFinite(value))) setCounts(data.counts); } } catch { /* Preserve counts during a temporary outage. */ } finally { reading = false; } };
    void refresh(); const timer = setInterval(() => void refresh(), 60_000); window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [permissions]);
  const pathname = usePathname(), query = useSearchParams(), router=useRouter();
  const [mobile, setMobile] = useState(false), [search, setSearch] = useState("");
  const {collapsed,setCollapsed,desktop,toggle} = useSidebarVisibility({breakpoint:1001,onMobileToggle:()=>setMobile(value=>!value)}); const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setMobile(false); }, [pathname, query]);


  if (pathname === "/admin/login") return children;
  if (!permissions.length) return <section className={styles.denied}><ShieldCheck /><h1>Admin Workspace access required</h1><p>An active platform administrator role is required. Team OS membership does not grant admin access.</p><Link href="/admin/login">Sign in as administrator</Link><Link href="/team">Return to Team OS</Link></section>;
  const nav = adminNavigation(permissions).map(n => ({ ...n, href: n.href || `/admin?tab=${n.key}` }));
  const active = pathname === "/admin" ? query.get("tab") || "overview" : nav.filter(n => n.href.startsWith("/admin/") && pathname.startsWith(n.href)).sort((a,b) => b.href.length - a.href.length)[0]?.key;
  const current = nav.find(n => n.key === adminModuleKey(active)) || nav[0]; const guidance = adminRoleGuidance[role];
  return <div className={`${team.workspace} ${styles.workspace} `} data-admin-workspace data-dashboard-surface="admin" data-sidebar-shell data-sidebar-kind="admin" data-sidebar-hidden={collapsed} data-sidebar-desktop={desktop}>
    <SidebarHandle collapsed={collapsed} onToggle={toggle} controls="admin-side-menu"/>
    {mobile ? <button className={styles.backdrop} aria-label="Close admin navigation" onClick={() => setMobile(false)} /> : null}
    <aside id="admin-side-menu" data-sidebar-rail data-dashboard-sidebar className={`${team.sidebar} ${styles.sidebar} ${mobile ? team.mobileOpen : ""}`}><button className={team.railClose} aria-label="Close navigation" onClick={() => setMobile(false)}><X size={18} /></button><div className={styles.switcher}><InternalWorkspaceSwitcher current="admin" name="HYMN Admin OS" /></div><div data-dashboard-search className={styles.finder}><Search size={15} /><input ref={searchRef} aria-label="Find admin module" placeholder="Find a module · ⌘K" value={search} onChange={e => { setSearch(e.target.value); setCollapsed(false); }} /></div><nav aria-label="Admin workspace"><AdminNavigationGroups items={nav} active={active} search={search} counts={counts}/></nav><Link href="/" className={team.return}><ArrowUpRight size={16} /><span>Back to HYMN</span></Link></aside>
    <div data-sidebar-main data-dashboard-main className={team.main}><header className={team.topbar}><button className={team.mobileMenu} aria-label="Open admin navigation" onClick={() => setMobile(true)}><Menu size={20} /></button><div><span className={team.eyebrow}>Admin Workspace / {current?.group}</span><p>{current?.label || "Administration"}</p></div><WorkspaceCommandPalette commands={nav.map(item=>({id:item.key,title:item.label,detail:item.group,href:item.href}))} recordEndpoint="/api/admin/search" onSelect={id=>{const item=nav.find(value=>value.key===id);if(item)router.push(item.href);}}/><div className={styles.identity}><ShieldCheck size={16} /><div><strong>{name}</strong><span>{role.replaceAll("_", " ")} · {permissions.length} permissions</span></div></div></header><div data-dashboard-content className={`${team.content} ${styles.content}`}><div className={styles.access}><ShieldCheck size={15} /><p><strong>{current?.label || "Administration"}</strong> {current?.description || "Your authorised operational workspace."}</p><OperationsPlaybook module={current?.key||"overview"} links={nav}/><details className="admin-access-details"><summary>Role &amp; access</summary><p>{guidance?.purpose || "Explicit administrator permissions"}. {guidance?.boundary || "Only assigned modules and actions are available."}</p></details>{permissions.includes("system.manage") ? <Link href="/admin?tab=team">View access map</Link> : null}</div>{children}</div></div>
  </div>;
}
