"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const storageKey = "hymn-sidebar-visibility:v1";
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
      if(event.defaultPrevented || event.repeat || innerWidth < breakpoint || document.querySelector('[aria-modal="true"],dialog[open]')) return;
      const background = event.target === document.body || event.target === document.documentElement;
      if(event.key === "Tab" && background && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault(); toggle();
        requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('[data-sidebar-shell][data-sidebar-desktop="true"] > .hymn-sidebar-handle')?.focus());
      }
    };
    window.addEventListener("hymn-toggle-navigation", toggle);
    window.addEventListener("keydown", shortcut);
    return () => { window.removeEventListener("hymn-toggle-navigation", toggle); window.removeEventListener("keydown", shortcut); };
  }, [breakpoint,toggle]);
  useEffect(() => {
    if(!collapsed || !desktop) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { clearTimeout(timer); timer = undefined; };
    const reveal = (event: PointerEvent) => {
      if(event.pointerType !== "mouse" || event.buttons || event.clientX > 6 || event.clientY < 65 || document.querySelector('[aria-modal="true"],dialog[open]')) { clear(); return; }
      if(!timer) timer = setTimeout(() => setCollapsed(false), 240);
    };
    document.addEventListener("pointermove", reveal); document.addEventListener("pointerleave", clear);
    return () => { clear(); document.removeEventListener("pointermove", reveal); document.removeEventListener("pointerleave", clear); };
  }, [collapsed,desktop]);
  return { collapsed, setCollapsed, desktop, toggle };
}
