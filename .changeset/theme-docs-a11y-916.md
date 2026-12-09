---
'@clarusjs/theme-docs': patch
---

Accessibility fixes (#916): inline `code` breaks a long name instead of widening the page at 320px; `<summary>` gets the theme's focus ring; the inline "On this page" links are 24px targets. Copy buttons are named after their code ("Copy code: vite.config.ts") and announce "Copied" in a polite live region: `copy.tscl` takes a new optional `label` prop (set `copy: { tag, from, label: true }` in `markdown()` to pass it), and its button now sits in a `<span class="copy-root">` (`display: contents`) beside that region.
