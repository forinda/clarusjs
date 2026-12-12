---
'@clarusjs/theme-docs': minor
---

Looks: one stylesheet restyles the whole theme. Its rules go in the new `components.theme-docs-look` layer, after the theme's, so they win whatever the theme's specificity; its tokens sit outside layers, like `@clarusjs/ui`'s, so import a look after `ui.css`. Bridge is the first built-in look (`@clarusjs/theme-docs/looks/bridge.css`): cut corners, hairline rules, diamond markers and an "On this page" rail. Headings and the brand read the theme's `--heading-font`, and keep the page's font without it, so sites that don't use a look don't change (#1352).
