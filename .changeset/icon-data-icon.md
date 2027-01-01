---
'clarusjs': patch
'@clarusjs/language-server': patch
---

`<icon>`'s `<svg>` says which icon it is: `data-icon="set:name"` (`data-icon="lucide:rocket"`), to style or test by, with `svg[data-icon]` for every icon or `[data-icon="lucide:rocket"]` for one. A `data-icon` the tag sets itself is kept instead (#2137).
