---
'@clarusjs/theme-docs': minor
---

The header's links never wrap any more (#1983). Below 1024px, where the sidebar is a drawer, they move into it (they used to stay in the header down to 700px and wrapped onto several lines with many entries). The drawer's links row now lists every header entry its section switch doesn't hold, a header menu as a group that opens in place (open on a page of its sections), then the header's `links`, `menuLinks` and `social`, each address once; `drawerNav(config, path)` in `nav.ts` gives that list. Below 1280px, "On this page" is a compact bar that stays under the header while reading and closes like a menu when a heading is chosen, on Escape and on a click outside.
