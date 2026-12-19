---
'clarusjs': patch
---

A client navigation swaps the head stylesheets a layout writes (`<link rel="stylesheet">`, `<style>`): the new page's go in, the last page's leave, and one both pages have stays as it is, so nothing flashes unstyled. An identical head tag is no longer put in twice.

The new stylesheets load before the old ones leave and the new page goes in, so nothing shows unstyled; the site's viewport always stays.

A navigation that reuses a stylesheet another one put in waits for it to load, and one overtaken while its sheets load doesn't put its page in.
