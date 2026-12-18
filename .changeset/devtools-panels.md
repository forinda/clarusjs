---
'clarusjs': minor
'@clarusjs/devtools': minor
---

Plugins can add their own devtools panel with `ctx.devtools.panel({ id, title, icon, url })`: a page the plugin serves on the dev server. With Vite DevTools, each panel is a dock entry of its own; without it, the plugin's card on the Plugins tab opens the panel in a frame. `api.devtools.panels()` lists them, and each plugin's report carries its panels.
