---
'clarusjs': patch
---

Dev pages now get what other Vite plugins add with `transformIndexHtml`, such as the Vite DevTools dock: clarusjs runs Vite's page hook and adds its tags to every full page in dev. **Behaviour change:** plugins that add tags to pages now do so on clarusjs pages in dev. Built pages are unchanged (they don't run the hook), and the hook's additions are copied in, never applied to the page's own markup.
