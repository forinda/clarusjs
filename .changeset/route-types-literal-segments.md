---
"clarusjs": patch
---

The route types `clarusjs check` writes (`.clarusjs/routes.d.ts`, `$types.d.ts`) take params only from whole param segments, as the router does: a literal segment such as `[my-id]` or `post-[slug]` has no params. Before, `[my-id]` wrote an invalid declaration that failed every check run (#2024).
