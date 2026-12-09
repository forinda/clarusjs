---
'@clarusjs/content': minor
---

New option: `copy: { tag, from, label: true }`. With it, the copy component in each code block gets the block's title, else its language, as its `label` prop (#916), to use in its accessible name ("Copy code: a.ts"), so each copy button has its own name. The component must declare a `label` prop; `@clarusjs/theme-docs/copy.tscl` does. Without `label: true` nothing changes: no label is passed, and a copy component without one keeps passing `clarusjs check`.
