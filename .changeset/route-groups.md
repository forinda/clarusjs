---
"clarusjs": minor
---

**Breaking:** a folder named in parentheses is a route group: it organises pages and scopes their folder layouts, `+guard.ts` and `+config.ts` as any folder does, and leaves the URL (#847). `src/pages/(marketing)/pricing.tscl` is `/pricing`, no longer `/(marketing)/pricing`. A page in a group and one outside it at the same URL are a route clash, an error naming both files. The warning the dev server, the build and `clarusjs check` gave at each such folder since 0.35 (`route-group`) is gone. To keep the segment, rename the folder; `routes` and `layouts` patterns that named the group drop it.
