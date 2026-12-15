---
'clarusjs': patch
'@clarusjs/language-server': patch
---

A component that declares a `class` or `style` prop now gets a warning at the name (in the build, `clarusjs check` and the editor): a parent's `class="…"` or `style="…"` on the component's tag goes to its root element, never to that prop, so it is set only by page or island props. Name it for what it means (`tone`, `variant`). The editor no longer offers `[class]` or `[style]` completions for such a prop (#1475).
