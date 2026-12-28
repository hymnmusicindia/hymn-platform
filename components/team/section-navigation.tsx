"use client";
import {Star,type LucideIcon} from "lucide-react";
import {useWorkspaceShortcuts} from "../use-workspace-shortcuts";
import styles from "../internal-navigation.module.css";
import { InternalSectionMenu } from "../internal-section-menu";

type Section = { label: string; items: { id: string; title: string; icon: LucideIcon }[] };
export function TeamSectionNavigation({ sections, active, unread, onSelect }: { sections: Section[]; active: string; unread: number; onSelect: (key: string) => void }) {
  const items=sections.flatMap(section=>section.items);
  const shortcuts=useWorkspaceShortcuts("team",active,items.map(item=>item.id));
  const row=(item:typeof items[number])=><div className={styles.moduleRow} key={item.id}><button type="button" aria-current={item.id===active?"page":undefined} onClick={()=>onSelect(item.id)}><span>{item.title}</span>{item.id==="inbox"&&unread>0?<b>{unread}</b>:null}</button><button type="button" className={styles.pin} aria-label={`${shortcuts.pinned.includes(item.id)?"Unpin":"Pin"} ${item.title}`} aria-pressed={shortcuts.pinned.includes(item.id)} onClick={()=>shortcuts.toggle(item.id)}><Star size={12}/></button></div>;
  return <>{!!shortcuts.pinned.length&&<section className={styles.shortcuts} aria-label="Pinned modules"><h2>Pinned</h2>{shortcuts.pinned.map(key=>{const item=items.find(item=>item.id===key);return item?row(item):null;})}</section>}<InternalSectionMenu active={active} sections={sections.filter(section => section.items.length).map(section => {
    const Icon = section.items[0].icon;
    return { label: section.label, selected: section.items.some(item => item.id === active), icon: <Icon size={16}/>,
      attribute: { "data-team-section": section.label }, badge: section.items.some(item => item.id === "inbox") ? unread : 0,
      content: section.items.map(row) };
  })}/></>;
}
