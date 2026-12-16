---
'clarusjs': patch
---

`vite build` writes an empty `dist/client/.nojekyll` (#917). GitHub Pages deployed from a branch runs Jekyll, which leaves out files starting with `_`, such as a client route's `__data.json`; the file turns that off. Other hosts ignore it. One the app ships in `public/`, or a folder a redirect makes there, is kept.
