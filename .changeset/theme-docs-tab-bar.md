---
'@clarusjs/theme-docs': minor
---

A phone tab bar (#1985): with `mobileNav: 'tabs'`, below 1024px a bar at the bottom of the window holds the header's first two entries, Search and More (a sheet: the current menu's sections as tiles, each other menu as a panel that slides in, then the other links). `Section.tab` shortens a title there; a long label takes two lines, then ends in …. It sits above the phone's own navigation, with the safe area as padding, and the page keeps room for it; lessons keep their own bar instead. Scrolling down hides the header and the tab bar, scrolling up brings them back, and the tab bar steps aside while a text field has focus. The default, `'drawer'`, is unchanged. Inside a section, a bar under the header holds ☰ (the section and page) and "On this page", which opens the headings as a sheet. New: the `tab-bar.tscl` and `local-nav.tscl` parts, `tabsOf()` and `moreOf()` in `nav.ts`, the `tabBar` label.
