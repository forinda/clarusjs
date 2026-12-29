---
'@clarusjs/theme-docs': patch
---

The layout's own ids start with `td_` (`td_sidebar`, `td_content`, `td_more`, `td_search-results`, `td_site-menu`, `td_version-menu`…), so no heading shares its id with a theme element (#2029): heading ids never hold an underscore (both sluggers turn it into a dash), so a heading named Sidebar, Content or even TD Sidebar keeps its own, and "On this page" and search results reach it. The skip link targets `#td_content`; the search index reads `main#td_content`, and `main#content` in a layout of your own as before; archived pages' version menus (`id="version-menu"`) are still found. A part you replaced or ejected that names the old ids (`popovertarget="sidebar"`) needs the new ones; an ejected part warns at the next build, as on any change to it.
