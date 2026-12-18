---
'@clarusjs/create-plugin': minor
---

New package: `pnpm create @clarusjs/plugin my-plugin` (also `npm create`) writes a clarusjs plugin package, with build hooks, a deployment adapter or both (`--kind`). It comes with a test that runs `checkPlugin()` from `clarusjs/plugin/testing` on a fixture site, so the plugin keeps the plugin rules from its first commit. No dependencies.
