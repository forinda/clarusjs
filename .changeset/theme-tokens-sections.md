---
'@clarusjs/theme-docs': minor
---

Tokens per part and an accent per section. The theme's rules read prefixed tokens (`--td-bg`, `--td-fg`, `--td-muted`, `--td-rule`, `--td-accent`, `--td-accent-soft`, `--td-surface`, `--td-code-bg`), each defaulting to its old name, which stays an alias (removing the aliases later will be marked Breaking). The header, sidebar, "On this page" and footer have their own background and text tokens (`--td-header-bg`, `--td-sidebar-fg`…), defaulting to what they show today. A section can set `accent` (a colour, or `{ light, dark }`): its pages carry `data-section` and the accent on `<body>`.

The sidebar (also as a popover and in the mobile drawer) and the inline "On this page" box read their part tokens.
