---
'@clarusjs/theme-docs': patch
---

Diagrams drawn with Mermaid 13 have an accessible name again. Mermaid 13 marks a diagram `role="img"` and names it only from its `accTitle`; without one, the diagram component now names it by its labels. Mermaid 11 and 12 diagrams are unchanged.
