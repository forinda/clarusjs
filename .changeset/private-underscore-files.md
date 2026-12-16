---
'clarusjs': minor
---

**Breaking:** a file in a pages folder whose name starts with `_` is private: it is no longer a page or an endpoint (#1649). The generated route types already left these files out, so `href('/_draft')` was a type error while the server still served the page. A `_` folder above the project doesn't count; only the file name does. To keep serving `_draft.tscl`, rename it. In dev, `vite dev` warns once for each `_` page, naming the file.
