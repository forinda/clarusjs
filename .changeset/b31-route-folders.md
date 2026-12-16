---
'clarusjs': minor
---

Pages and endpoints can come from other folders than `src/pages` (#1620). The plugin's `pages` option lists the page folders, each with an optional `prefix` it is mounted under (`pages: [{ dir: 'src/pages' }, { dir: 'src/marketing', prefix: '/promo' }]`); `api.dirs` lists folders of endpoints only, each with a `prefix` and a `bodyLimit` for every endpoint in it that sets none (`api: { dirs: [{ dir: 'src/api', prefix: '/api' }] }`). Routing, guards, layouts, the dev server, the build, `clarusjs check` (routes.d.ts, endpoints.d.ts), `clarusjs explain` and the OpenAPI document all read them. Endpoints under `src/pages` keep working; one route served by endpoint files in two folders stops the build. New plugin options, so they may still change before 1.0. The editor's folder layouts still know `src/pages` only.
