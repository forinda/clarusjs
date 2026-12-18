---
'clarusjs': minor
---

`clarusjs check` reports plugin clashes as errors on `vite.config.ts`: a key two plugins provide (for `app`, `useLocals()` or the browser `app`), and an env variable two plugins declare with different validators. Before, the server found the first at start-up, the browser found a browser key clash at run time, and the build found the env clash.
