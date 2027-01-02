---
"clarusjs": patch
---

The `attribute-name` lint rule knows attributes other specs add to HTML elements: RDFa (`prefix`, as Open Graph documents use it, `vocab`, `typeof`, `resource`, `about`, `datatype`, `inlist`), `<video controlslist disablepictureinpicture disableremoteplayback>`, `<input webkitdirectory>`, `<input switch>`, `<iframe credentialless csp>`, `<img elementtiming attributionsrc>`, `virtualkeyboardpolicy`, `headingoffset` and `shadowrootcustomelementregistry` (#2207).
