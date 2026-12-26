---
'@clarusjs/theme-docs': minor
---

A `:scroll` code group can be scrolled with a plain mouse (#1849):
- The wheel over its tabs scrolls the row, and the page scrolls on once the row ends. Ctrl, Shift and sideways gestures stay the browser's.
- A picked tab comes to the middle of the row, so every tab can be reached by clicking alone (instantly with `prefers-reduced-motion`).
- An arrow at each end of the tab row, shown while tabs go on past that end, scrolls the row a page at a time without picking a tab. It is CSS (`::scroll-button`), in browsers that have scroll buttons.

`code-tabs.tscl` does the first two, in every group: `@clarusjs/content` now puts it in unnamed groups too. Its root is now an empty box of no size (`.td-code-tabs`) instead of a hidden span.
