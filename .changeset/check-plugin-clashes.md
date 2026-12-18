---
'clarusjs': minor
---

`clarusjs check` reports plugin clashes as errors on `vite.config.ts`, the ones a build or server start would fail on:

- a key two plugins provide (for `app`, `useLocals()` or the browser `app`);
- an env variable declared with different validators by two plugins, or by a plugin and the app's own contract;
- two plugins adding the same option entry.

Before, a provide clash stopped the server at start-up, and a browser key clash showed up only in the browser. `check` also exits once its output is written, even if a plugin module it imported left a timer open.
