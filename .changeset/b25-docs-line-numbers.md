---
'@clarusjs/theme-docs': patch
---

Code blocks with line numbers (#914): scrolled code no longer runs under the numbers. The number column sits over the code's left border, on the code's background, and lines up through a shared `--code-pad-y` instead of a fixed offset.
