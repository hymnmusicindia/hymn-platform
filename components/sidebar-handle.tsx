"use client";
import { PanelLeftClose, ChevronRight } from "lucide-react";
export function SidebarHandle({ collapsed, onToggle, controls }: { collapsed: boolean; onToggle: () => void; controls: string }) {
  return <button type="button" className="hymn-sidebar-handle" aria-label={collapsed ? "Show side menu" : "Hide side menu"} aria-expanded={!collapsed} aria-controls={controls} aria-keyshortcuts="Control+m" title={`${collapsed ? "Show" : "Hide"} side menu · Ctrl+M`} onClick={onToggle}>{collapsed ? <ChevronRight size={18} strokeWidth={1.5}/> : <PanelLeftClose size={16} strokeWidth={1.5}/>}<span>{collapsed ? "Show menu" : "Hide menu"} · Ctrl+M</span></button>;
}
