---
'clarusjs': patch
---

A client navigation swaps the head stylesheets a layout writes (`<link rel="stylesheet">`, `<style>`): the new page's go in, the last page's leave, and one both pages have stays as it is, so nothing flashes unstyled. An identical head tag is no longer put in twice.
