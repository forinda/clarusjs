---
'clarusjs': patch
---

`vite build`: Vite resolves the config once more for each environment, so the plugin's config hook ran three times per build, reading, styling and checking every component each time. The later runs now reuse the first's component list and client entries while no file it read and nothing under `src/` has changed (about 1.2–1.6 s per run on the docs site, 2.5–2.8 s on the UI site) (#887).
