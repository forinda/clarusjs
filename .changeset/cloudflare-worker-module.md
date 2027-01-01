---
'@clarusjs/deploy': minor
---

`cloudflare({ worker: 'src/worker.ts' })`: a module of the app's whose exports join the generated worker's: `scheduled()` and `queue()` handlers beside the adapter's `fetch`, and Durable Object classes. It's built with the server, so it imports the app's own modules, and `cloudflare:` modules stay the runtime's. A module that exports its own `fetch` stops the worker from starting, with a message naming it. The Scheduled work guide's Cloudflare section now runs the jobs in the site's own worker (#2162).
