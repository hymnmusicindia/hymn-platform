"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
export function SidebarHandle({ collapsed, onToggle, controls }: { collapsed: boolean; onToggle: () => void; controls: string }) {
  return <button type="button" className="hymn-sidebar-handle" aria-label={collapsed ? "Show side menu" : "Hide side menu"} aria-expanded={!collapsed} aria-controls={controls} title={`${collapsed ? "Show" : "Hide"} side menu · Tab on the page background`} onClick={onToggle}>{collapsed ? <ChevronRight size={17}/> : <ChevronLeft size={17}/>}<span>{collapsed ? "Show menu" : "Hide menu"}</span></button>;
}
