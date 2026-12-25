---
'clarusjs': minor
---

An option or export that has no effect where it's written is reported, by `clarusjs check` (code `no-effect`) and `vite build`, on its file (#1819):
- a `+guard.ts` that exports no `guard`, and a `.load.ts` that exports `loader` (or another `load…` name) but no `load`, are errors. They fail the build, as every request under such a guard would answer 500, and such a page would get no data.
- a `routes` pattern that matches no page or endpoint, and a `headers` pattern that matches no route, `public/` file or built asset, are warnings.
