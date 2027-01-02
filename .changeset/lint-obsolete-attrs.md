---
"clarusjs": patch
---

The `attribute-name` lint rule (CL0092) no longer reports HTML's obsolete presentational attributes on their own elements (`<table border cellpadding cellspacing bgcolor>`, `<td nowrap valign>`, `<iframe frameborder scrolling>`, `<img hspace vspace>`, `<body bgcolor>`…), which browsers still apply and HTML email relies on; it suggested moving them to `data-`, which silently changed the rendering. Its hints are one edit away only (no more `bgcolor` → "did you mean color?"), and "for your own data" is no longer capitalised after a colon (#2206).
