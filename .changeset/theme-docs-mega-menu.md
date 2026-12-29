---
'@clarusjs/theme-docs': minor
---

Header menus can open as mega-menu panels (#1985): give a menu's sections a `description` (one line) and an `icon`, and the menu shows them in columns, each with its icon, title and description (two lines at most), inside the window. Arrow keys, Home and End move through the panel, and Tab out of it closes it. A menu without descriptions stays the compact list. New: `Section.description`, `Section.icon`, and `isMega()` in `nav.ts`.
