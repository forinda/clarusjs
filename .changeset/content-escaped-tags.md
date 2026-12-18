---
'@clarusjs/content': patch
---

A backslash-escaped `\<Name\>` in Markdown is text, as CommonMark says: it no longer fails the build as an unknown component, nor is it imported or kept as a component tag.
