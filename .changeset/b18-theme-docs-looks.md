---
'@clarusjs/theme-docs': minor
---

Looks: a stylesheet in the new `components.theme-docs-look` layer, after the theme's, restyles the whole theme whatever its rules' specificity. Bridge is the first built-in look (`@clarusjs/theme-docs/looks/bridge.css`): cut corners, hairline rules, diamond markers and an "On this page" rail. Headings and the brand read `--ui-font-display`, and keep the page's font without it, so sites that don't use a look don't change (#1352).
