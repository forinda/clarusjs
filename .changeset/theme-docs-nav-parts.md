---
'@clarusjs/theme-docs': minor
---

New parts a site can replace (#1985): `themeDocs({ components: { tabBar, localNav, megaMenu } })`, the phone tab bar, the section bar and a mega-menu panel's contents (`parts/tab-bar.tscl`, `parts/local-nav.tscl`, `parts/mega-menu.tscl`; `clarusjs-docs-eject` copies them). A replaced part is now found wherever the theme imports it, not only in the layout.
