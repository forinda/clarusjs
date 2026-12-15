---
'@clarusjs/theme-docs': patch
---

The theme's reduced-motion rule (every animation and transition ended at once) now leaves `@clarusjs/ui`'s parts (`data-part`) to their own reduced-motion rules (#910), so a spinner on a themed site turns slowly instead of stopping and still shows that something is loading.
