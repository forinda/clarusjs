---
'clarusjs': patch
---

A config layout written `./src/layouts/site.tscl` now resolves from the app root like `/src/layouts/site.tscl`: its `<style>` is linked in dev and the server build finds it. Any other relative `layouts[i].layout` (`src/…`, `../…`) is an error when the config loads, naming the option and the `/src/layouts/…` form.
