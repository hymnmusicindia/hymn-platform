"use client";
import Link from "next/link";
import { rankWorkspaceItems } from "@/lib/workspace-search";
import { usePathname } from "next/navigation";
import { LayoutGrid, Star, ChevronRight, Wallet, Disc3, Users, Settings2, Command, Headphones } from "lucide-react";
import { sectionItems, adminModuleKey } from "@/lib/navigation-sections";
import styles from "./internal-navigation.module.css";
import {useWorkspaceShortcuts} from "./use-workspace-shortcuts";
import { InternalSectionMenu } from "./internal-section-menu";
type Item = { key: string; href: string; label: string; description: string; group: string };
export function AdminNavigationGroups({ items, active, search, counts = {} }: { items: Item[]; active?: string; search: string; counts?: Record<string, number> }) {
  const pathname = usePathname();
  const current = items.find(item => item.key === adminModuleKey(active));
  const shortcuts=useWorkspaceShortcuts("admin",current?.key||"",items.map(item=>item.key));
  const categoryIcons:Record<string,typeof LayoutGrid>={Overview:Command,Distribution:Disc3,Finance:Wallet,"Customers & growth":Users,"Marketplace & Studio":Headphones,"Platform & team":Settings2};
  const link = (item: Item, label = item.label, selected = current?.key === item.key, count = counts[item.key] || 0) => <div className={styles.moduleRow} key={item.key}><Link href={item.href} prefetch={false}
    onNavigate={event => { if (pathname === "/admin" && item.href.startsWith("/admin?")) { event.preventDefault(); window.history.pushState(null, "", item.href); } }}
    aria-current={selected ? "page" : undefined} title={item.description} data-admin-module={item.key}><span>{label}</span>{count > 0 ? <small className={styles.count} aria-label={count + " items need attention"}>{count > 99 ? "99+" : count}</small> : null}</Link><button type="button" className={styles.pin} aria-label={`${shortcuts.pinned.includes(item.key)?"Unpin":"Pin"} ${label}`} aria-pressed={shortcuts.pinned.includes(item.key)} onClick={()=>shortcuts.toggle(item.key)}><Star size={12}/></button></div>;
  if (search.trim()) {
    const found = rankWorkspaceItems(items,search,item => item.label + " " + item.description + " " + item.group);
    return <section className={styles.groups}><h2>Module results</h2><div className={styles.links}>{found.map(item => link(item))}</div>{!found.length && <p role="status">No authorised modules match.</p>}</section>;
  }
  return <>{!!shortcuts.pinned.length&&<section className={styles.shortcuts} aria-label="Pinned modules"><h2>Pinned</h2>{shortcuts.pinned.map(key=>{const item=items.find(item=>item.key===key);return item?link(item):null;})}</section>}<InternalSectionMenu active={current?.key || ""} sections={sectionItems(items, item => item.group).map(section => ({
    label: section.label, selected: current?.group === section.label, icon: (()=>{const Icon=categoryIcons[section.label]||LayoutGrid;return <Icon size={16}/>;})(),
    attribute: { "data-admin-section": section.label }, badge: section.items.reduce((sum, item) => sum + (counts[item.key] || 0), 0),
    content: section.items.map(item => link(item))
  }))}/></>;
}
