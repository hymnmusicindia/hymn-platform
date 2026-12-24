"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const storageKey = "hymn-sidebar-visibility:v1";
function hasVisibleModal() {
  return Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"],dialog[open]')).some(dialog => {
    if(!dialog.getClientRects().length || dialog.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
    for(let node: HTMLElement | null = dialog; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if(style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0) return false;
    }
    return true;
  });
}
export function useSidebarVisibility({ breakpoint = 1024, onMobileToggle }: { breakpoint?: number; onMobileToggle?: () => void } = {}) {
  const [collapsed, setCollapsed] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [ready, setReady] = useState(false);
  const mobileToggle = useRef(onMobileToggle);
  mobileToggle.current = onMobileToggle;
  useEffect(() => {
    try { setCollapsed(localStorage.getItem(storageKey) === "hidden"); } catch { /* Private browsing can disable storage. */ }
    const media = matchMedia(`(min-width:${breakpoint}px)`);
    const update = () => setDesktop(media.matches);
    update(); setReady(true); media.addEventListener("change", update);
    const sync = (event: StorageEvent) => { if(event.key === storageKey) setCollapsed(event.newValue === "hidden"); };
    window.addEventListener("storage", sync);
    return () => { media.removeEventListener("change", update); window.removeEventListener("storage", sync); };
  }, [breakpoint]);
  useEffect(() => { if(ready) try { localStorage.setItem(storageKey, collapsed ? "hidden" : "shown"); } catch {} }, [collapsed, ready]);
  const toggle = useCallback(() => {
    if(innerWidth >= breakpoint) setCollapsed(value => !value);
    else mobileToggle.current?.();
  }, [breakpoint]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if(event.defaultPrevented || event.repeat || innerWidth < breakpoint || hasVisibleModal()) return;
      if(event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && (event.code === "KeyM" || event.key.toLowerCase() === "m")) {
        event.preventDefault(); toggle(); return;
      }
      const background = event.target === document.body || event.target === document.documentElement;
      if(event.key === "Tab" && background && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault(); toggle();
        requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('[data-sidebar-shell][data-sidebar-desktop="true"] > .hymn-sidebar-handle')?.focus());
      }
    };
    window.addEventListener("hymn-toggle-navigation", toggle);
    window.addEventListener("keydown", shortcut, true);
    return () => { window.removeEventListener("hymn-toggle-navigation", toggle); window.removeEventListener("keydown", shortcut, true); };
  }, [breakpoint,toggle]);
  useEffect(() => {
    if(!collapsed || !desktop) return;
    const shell = document.querySelector<HTMLElement>('[data-sidebar-shell][data-sidebar-desktop="true"]');
    const rail = shell?.querySelector<HTMLElement>('[data-sidebar-rail]');
    if(rail) rail.inert = true;
    let enterTimer: ReturnType<typeof setTimeout> | undefined;
    let leaveTimer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { clearTimeout(enterTimer); clearTimeout(leaveTimer); enterTimer = leaveTimer = undefined; shell?.removeAttribute('data-sidebar-preview'); };
    const leave = () => {
      clearTimeout(enterTimer); enterTimer = undefined;
      if(!leaveTimer) leaveTimer = setTimeout(clear, 260);
    };
    const reveal = (event: PointerEvent) => {
      if(event.pointerType !== "mouse" || event.buttons || hasVisibleModal()) { clear(); return; }
      const previewing = shell?.hasAttribute('data-sidebar-preview');
      if(event.clientX > (previewing ? 80 : 24)) { leave(); return; }
      clearTimeout(leaveTimer); leaveTimer = undefined;
      if(!previewing && !enterTimer) enterTimer = setTimeout(() => { enterTimer = undefined; shell?.setAttribute('data-sidebar-preview','true'); }, 180);
    };
    document.addEventListener("pointermove", reveal, true); document.addEventListener("pointerleave", leave); window.addEventListener('blur', clear);
    return () => { clear(); if(rail) rail.inert = false; document.removeEventListener("pointermove", reveal, true); document.removeEventListener("pointerleave", leave); window.removeEventListener('blur', clear); };
  }, [collapsed,desktop]);
  return { collapsed, setCollapsed, desktop, toggle };
}
