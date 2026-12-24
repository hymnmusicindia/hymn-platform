# Sidebar visibility and Studio introduction

Studio, public service pages, Admin OS and Team OS share `useSidebarVisibility` and `SidebarHandle`. Hiding the desktop sidebar removes its layout column; showing it restores the column and lets the main content reflow. Content is never scaled or rendered at a lower resolution. Each shell retains its existing mobile breakpoint and drawer.

Users can click the edge arrow, use the existing header navigation control, or hold the mouse at the left viewport edge for 240 ms to reveal a hidden sidebar. A plain Tab on the page background toggles the sidebar and focuses its control; subsequent Tabs follow the normal focus order. Inputs, links, buttons, contenteditable elements and open dialogs retain normal Tab behaviour. Edge reveal is disabled during dialogs and mouse drags.

The browser preference is saved under `hymn-sidebar-visibility:v1` and shared across these shells. It is a local browser preference, not an account setting. Blocked browser storage does not prevent operation. Reduced-motion preferences disable the layout transition.

The Studio introduction appears on the primary Studio/dashboard entry routes, once per user per tab session after it is completed. It shows the user's first name using escaped React text, can be skipped or entered immediately, and automatically finishes after approximately four seconds. It has no audio. During the introduction, the underlying workspace is inert and keyboard focus stays in the dialog. Account eligibility prompts wait until it finishes and restores focus. Revisiting sections does not replay it.

Checks: `verify-sidebar-and-studio-welcome.cjs` covers actual Studio, service and Admin shells, width changes, remembered preferences, edge reveal, safe keyboard handling, mobile drawers, reduced motion and the welcome. `verify-persistent-workspace-browser.cjs` covers light/dark, mobile/desktop, persistent header/navigation and the introduction-to-account-prompt focus handoff.
